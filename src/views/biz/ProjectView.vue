<script setup lang="ts">
import '@/styles/biz-page-card.css'
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
} from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { DeleteFilled, Plus } from '@element-plus/icons-vue'
import {
  ElMessage,
  ElMessageBox,
  type FormInstance,
  type UploadFile,
  type UploadUserFile,
} from 'element-plus'
import {
  createUploadFilesFromClipboard,
  extractClipboardImageFiles,
  revokeUploadObjectUrls,
} from '@/utils/clipboardImages'
import {
  copyProject,
  createProject,
  deleteProject,
  deleteProjectRemarkImage,
  fetchProjectList,
  readRemarkImageAsBase64,
  splitProject,
  updateProject,
  uploadProjectRemarkImages,
} from '@/api/projects'
import ProjectTable from '@/components/biz/ProjectTable.vue'
import TagSelect from '@/components/biz/TagSelect.vue'
import { DesignWorkflowForm, DetailWorkflowForm, ProjectForm } from '@/models/biz/project'
import { ProjectWorkPath } from '@/models/biz/ProjectWorkPath'
import { fetchSystemConfig } from '@/api/system'
import { BusinessSystemConfig } from '@/models/biz'
import type { LocalWorkPathConfig } from '@/models/biz'
import type {
  ProjectAssignee,
  ProjectNatureCode,
  ProjectRecord,
  ProjectRemarkImage,
} from '@/models/biz/project'
import { BIZ_ROUTES } from '@/models/biz/navigation'
import { usePaginatedListCache } from '@/composables/usePaginatedListCache'
import { usePersonnelCache } from '@/composables/usePersonnelCache'
import { PAGE_SIZE_OPTIONS } from '@/constants/pagination'

/** 编辑弹窗内重组件按需加载，避免挤进项目管理首屏 chunk */
const PersonnelAssignSelect = defineAsyncComponent(
  () => import('@/components/biz/PersonnelAssignSelect.vue'),
)
const ProjectDetailWorkflowPanel = defineAsyncComponent(
  () => import('@/components/biz/ProjectDetailWorkflowPanel.vue'),
)
const ProjectDesignWorkflowPanel = defineAsyncComponent(
  () => import('@/components/biz/ProjectDesignWorkflowPanel.vue'),
)
const ProjectContactFormSelect = defineAsyncComponent(
  () => import('@/components/biz/ProjectContactFormSelect.vue'),
)

const route = useRoute()
const router = useRouter()
const submitting = ref(false)
const splitting = ref(false)
const uploadingRemarkImages = ref(false)
const projectTableRef = ref<InstanceType<typeof ProjectTable>>()
const highlightedProjectNo = ref('')
const editingProjectNo = ref<string | null>(null)
const copySourceNo = ref<string | null>(null)
type DialogMode = 'create' | 'edit' | 'copy'
const dialogMode = ref<DialogMode>('create')
const editingRecord = ref<ProjectRecord | null>(null)
const dialogVisible = ref(false)
const activeTab = ref<'basic' | 'workflow'>('basic')
const formRef = ref<FormInstance>()
const form = reactive(ProjectForm.createEmptyForm())
/** 流程面板按表单当前项目性质显隐；未保存时也展示提示 */
const workflowDisplayRecord = computed(() => {
  if (!editingRecord.value) return null
  return {
    ...editingRecord.value,
    natures: [...form.natures],
  }
})
const naturesSnapshot = ref<ProjectNatureCode[]>([])
const existingRemarkImages = ref<ProjectRemarkImage[]>([])
const removedRemarkImageIds = ref<string[]>([])
const remarkUploadFileList = ref<UploadUserFile[]>([])
const maxRemarkImages = ProjectForm.MAX_REMARK_IMAGES
const remarkImageUploadLimit = computed(() =>
  Math.max(0, maxRemarkImages - existingRemarkImages.value.length),
)

function resetRemarkImages(record: ProjectRecord | null) {
  revokeUploadObjectUrls(remarkUploadFileList.value)
  existingRemarkImages.value = (record?.remarkImages || []).map((item) => ({ ...item }))
  removedRemarkImageIds.value = []
  remarkUploadFileList.value = []
}

function handleRemoveExistingRemarkImage(image: ProjectRemarkImage) {
  removedRemarkImageIds.value.push(image.id)
  existingRemarkImages.value = existingRemarkImages.value.filter((item) => item.id !== image.id)
}

function handleRemarkImageChange(_uploadFile: UploadFile, uploadFiles: UploadUserFile[]) {
  const prevUrls = new Set(
    remarkUploadFileList.value.map((item) => item.url).filter(Boolean) as string[],
  )
  remarkUploadFileList.value = uploadFiles.filter((item) => {
    const raw = item.raw
    if (!(raw instanceof File)) return false
    const type = raw.type || ''
    return /^image\//.test(type) || /\.(png|jpe?g|gif|webp)$/i.test(raw.name)
  })
  for (const url of prevUrls) {
    if (url.startsWith('blob:') && !remarkUploadFileList.value.some((item) => item.url === url)) {
      URL.revokeObjectURL(url)
    }
  }
}

function handleRemarkImageExceed() {
  ElMessage.warning(`每个项目备注最多上传 ${maxRemarkImages} 张图片`)
}

/** 弹窗打开时支持 Ctrl+V 粘贴备注截图（参考校审页） */
function handleRemarkPaste(event: ClipboardEvent) {
  if (!dialogVisible.value || remarkImageUploadLimit.value <= 0) return
  const imageFiles = extractClipboardImageFiles(event)
  if (!imageFiles.length) return
  event.preventDefault()

  const remaining = remarkImageUploadLimit.value - remarkUploadFileList.value.length
  if (remaining <= 0) {
    handleRemarkImageExceed()
    return
  }

  const overflowed = imageFiles.length > remaining
  const created = createUploadFilesFromClipboard(imageFiles.slice(0, remaining))
  if (!created.length) {
    ElMessage.warning('剪切板中没有可用图片')
    return
  }
  remarkUploadFileList.value = [...remarkUploadFileList.value, ...created]
  if (overflowed) {
    handleRemarkImageExceed()
  }
  ElMessage.success(`已粘贴 ${created.length} 张截图`)
}

watch(dialogVisible, (open) => {
  if (open) {
    window.addEventListener('paste', handleRemarkPaste)
  } else {
    window.removeEventListener('paste', handleRemarkPaste)
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('paste', handleRemarkPaste)
  revokeUploadObjectUrls(remarkUploadFileList.value)
})

async function syncRemarkImages(projectNo: string): Promise<ProjectRemarkImage[]> {
  for (const imageId of removedRemarkImageIds.value) {
    try {
      await deleteProjectRemarkImage(projectNo, imageId)
    } catch {
      /* ignore individual failures */
    }
  }

  const newFiles = remarkUploadFileList.value.filter((item) => item.raw instanceof File)
  if (existingRemarkImages.value.length + newFiles.length > maxRemarkImages) {
    throw new Error(`每个项目备注最多上传 ${maxRemarkImages} 张图片`)
  }

  let uploaded: ProjectRemarkImage[] = []
  if (newFiles.length) {
    uploadingRemarkImages.value = true
    try {
      const uploadItems = []
      for (const item of newFiles) {
        const raw = item.raw
        if (!(raw instanceof File)) continue
        const { content, mimeType } = await readRemarkImageAsBase64(raw)
        uploadItems.push({
          fileName: item.name || raw.name,
          content,
          mimeType,
        })
      }
      if (uploadItems.length) {
        const result = await uploadProjectRemarkImages(projectNo, uploadItems)
        uploaded = result.images || []
      }
    } finally {
      uploadingRemarkImages.value = false
    }
  }

  return [...existingRemarkImages.value, ...uploaded]
}
function syncNaturesSnapshot() {
  naturesSnapshot.value = [...form.natures]
}

function isSameNatures(left: ProjectNatureCode[], right: ProjectNatureCode[]) {
  if (left.length !== right.length) return false
  return left.every((item) => right.includes(item))
}

function syncWorkPathsForNatureChange() {
  const nextNatures = [...form.natures]
  if (isSameNatures(nextNatures, naturesSnapshot.value)) return

  const synced = ProjectWorkPath.syncWorkPathsForNatures(
    {
      ...form,
      natures: nextNatures,
      isJiagongdan: editingRecord.value?.isJiagongdan ?? false,
      receivedDate: editingRecord.value?.receivedDate ?? form.plannedStartDate ?? '',
    },
    naturesSnapshot.value,
    localWorkPathConfig.value.pathPatterns,
  )
  form.designWorkPath = synced.designWorkPath
  form.detailWorkPath = synced.detailWorkPath
  form.localWorkPath = synced.localWorkPath
  naturesSnapshot.value = nextNatures
}

const formRules = ProjectForm.FORM_RULES
const dialogTitle = computed(() => {
  if (dialogMode.value === 'edit') return '编辑项目'
  if (dialogMode.value === 'copy') return '复制为新项目'
  return '新建项目'
})
const localWorkPathConfig = ref<LocalWorkPathConfig>({
  ...BusinessSystemConfig.LOCAL_WORK_PATH,
})
const designWorkPathPreview = computed(() =>
  ProjectForm.buildLocalWorkPathFull(form.designWorkPath, localWorkPathConfig.value),
)
const detailWorkPathPreview = computed(() =>
  ProjectForm.buildLocalWorkPathFull(form.detailWorkPath, localWorkPathConfig.value),
)

const searchForm = reactive({
  keyword: '',
  status: '',
  tags: [] as string[],
  assignedPersonnelId: '',
  flowFilter: [] as string[],
  natureFilter: [] as string[],
})

const statusOptions = ProjectForm.STATUS_OPTIONS
const statusFormOptions = ProjectForm.STATUS_FORM_OPTIONS
const natureOptions = ProjectForm.NATURE_OPTIONS
const structureTypeOptions = ProjectForm.STRUCTURE_TYPE_OPTIONS

const { personnelOptions, loadActivePersonnel } = usePersonnelCache()
let personnelFilterReady = false
let suppressPersonnelFilterWatch = false

// ── 分页列表（按筛选条件分桶缓存，切换筛选时保留已查数据）──
const {
  pageSize,
  filteredData,
  total,
  page,
  loading,
  loadPage: loadCachedPage,
  loadMergedFilteredPage,
  loadAroundAnchor: loadCachedAroundAnchor,
  clearFilterCache,
  patchItem,
  getGlobalCachedItems,
  getFilters,
} = usePaginatedListCache<ProjectRecord>({
  getItemKey: (item) => item.projectNo,
  sortList: ProjectForm.sortForDisplay,
})

type PaginatedFilters = {
  keyword?: string
  status?: string
  tags?: string[]
  assignedPersonnelId?: string
  flowFilters?: string[]
  natures?: string[]
}

function hasColumnFilters() {
  return (
    searchForm.flowFilter.length > 0 ||
    searchForm.natureFilter.length > 0 ||
    Boolean(searchForm.assignedPersonnelId)
  )
}

function getCachedMatchingColumnFiltered() {
  return getGlobalCachedItems().filter((record) => {
    if (
      searchForm.assignedPersonnelId &&
      !ProjectForm.matchesAssignedPersonnelFilter(record, searchForm.assignedPersonnelId)
    ) {
      return false
    }
    if (
      searchForm.flowFilter.length &&
      !ProjectForm.matchesFlowFilters(record, searchForm.flowFilter)
    ) {
      return false
    }
    if (
      searchForm.natureFilter.length &&
      !ProjectForm.matchesNatureFilters(record, searchForm.natureFilter)
    ) {
      return false
    }
    return true
  })
}

function buildListQuery(params: PaginatedFilters & { page?: number; pageSize?: number; anchor?: string; all?: boolean; excludeProjectNos?: string[] }) {
  return {
    keyword: params.keyword,
    status: params.status,
    tags: params.tags,
    assignedPersonnelId: params.assignedPersonnelId,
    flowFilters: params.flowFilters,
    natures: params.natures,
    excludeProjectNos: params.excludeProjectNos,
    page: params.page,
    pageSize: params.pageSize,
    anchor: params.anchor,
    all: params.all,
  }
}

async function loadPage(pageNo = 1, nextFilters?: PaginatedFilters, force = false) {
  return loadCachedPage(
    (params) => fetchProjectList(buildListQuery(params)),
    pageNo,
    nextFilters,
    force,
  )
}

async function loadAroundAnchor(anchor: string, nextFilters?: PaginatedFilters, force = false) {
  return loadCachedAroundAnchor(
    (params) => fetchProjectList(buildListQuery(params)),
    anchor,
    nextFilters,
    force,
  )
}

function buildViewFilters(): PaginatedFilters {
  return {
    keyword: searchForm.keyword,
    status: searchForm.status,
    tags: searchForm.tags.length ? [...searchForm.tags] : undefined,
    assignedPersonnelId: searchForm.assignedPersonnelId || undefined,
    ...(searchForm.flowFilter.length ? { flowFilters: [...searchForm.flowFilter] } : {}),
    ...(searchForm.natureFilter.length ? { natures: [...searchForm.natureFilter] } : {}),
  }
}

async function loadColumnFilteredPage(pageNo = 1, nextFilters?: PaginatedFilters, force = false) {
  const filters = nextFilters ?? buildViewFilters()
  return loadMergedFilteredPage(
    (params) => fetchProjectList(buildListQuery(params)),
    pageNo,
    filters,
    getCachedMatchingColumnFiltered(),
    force,
  )
}

async function loadViewPage(pageNo = 1, nextFilters?: PaginatedFilters, force = false) {
  const filters = nextFilters ?? buildViewFilters()
  if (hasColumnFilters()) {
    return loadColumnFilteredPage(pageNo, filters, force)
  }
  return loadPage(pageNo, filters, force)
}

async function reloadCurrentView(pageNo = page.value || 1, force = false) {
  await loadViewPage(pageNo, buildViewFilters(), force)
}

const editingAssignedPersonnel = ref<ProjectAssignee[]>([])

async function loadProjects(force = false) {
  try {
    await reloadCurrentView(page.value || 1, force)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '加载项目数据失败')
  }
}

async function handlePageChange(nextPage: number) {
  try {
    await loadViewPage(nextPage)
    highlightedProjectNo.value = ''
    nextTick(() => projectTableRef.value?.tableRef?.setScrollTop(0))
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '加载项目数据失败')
  }
}

async function handleSizeChange() {
  try {
    await loadViewPage(1)
    highlightedProjectNo.value = ''
    nextTick(() => projectTableRef.value?.tableRef?.setScrollTop(0))
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '加载项目数据失败')
  }
}

async function handleColumnFilterChange() {
  try {
    await loadViewPage(1, buildViewFilters(), true)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '加载项目数据失败')
  }
}

function stillMatchesColumnFilters(record: ProjectRecord) {
  if (
    searchForm.assignedPersonnelId &&
    !ProjectForm.matchesAssignedPersonnelFilter(record, searchForm.assignedPersonnelId)
  ) {
    return false
  }
  if (
    searchForm.flowFilter.length &&
    !ProjectForm.matchesFlowFilters(record, searchForm.flowFilter)
  ) {
    return false
  }
  if (
    searchForm.natureFilter.length &&
    !ProjectForm.matchesNatureFilters(record, searchForm.natureFilter)
  ) {
    return false
  }
  return true
}

async function handleSearch() {
  if (route.query.projectNo || route.query.projectNos) {
    router.replace({ path: BIZ_ROUTES.project })
  }
  try {
    await loadViewPage(1, buildViewFilters(), true)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '加载项目数据失败')
  }
}

async function handleReset() {
  suppressPersonnelFilterWatch = true
  searchForm.keyword = ''
  searchForm.status = ''
  searchForm.tags = []
  searchForm.assignedPersonnelId = ''
  searchForm.flowFilter = []
  searchForm.natureFilter = []
  highlightedProjectNo.value = ''
  if (route.query.projectNo || route.query.projectNos) {
    router.replace({ path: BIZ_ROUTES.project })
  }
  try {
    await loadProjects()
  } finally {
    suppressPersonnelFilterWatch = false
  }
}

function handlePathUpdated(
  projectNo: string,
  localWorkPath: string,
  designWorkPath: string,
  detailWorkPath: string,
) {
  patchItem(projectNo, (item) => ({
    ...item,
    localWorkPath,
    designWorkPath,
    detailWorkPath,
  }))
}

function handleNatureUpdated(updated: ProjectRecord) {
  patchItem(updated.projectNo, (item) => ({
    ...item,
    ...updated,
  }))
  if (hasColumnFilters() && !stillMatchesColumnFilters(updated)) {
    void reloadCurrentView(page.value, true)
  }
}

function handleDateUpdated(updated: ProjectRecord) {
  patchItem(updated.projectNo, (item) => ({
    ...item,
    ...updated,
  }))
}

function handlePersonnelUpdated(updated: ProjectRecord) {
  patchItem(updated.projectNo, (item) => ({
    ...item,
    ...updated,
  }))
  if (hasColumnFilters() && !stillMatchesColumnFilters(updated)) {
    void reloadCurrentView(page.value, true)
  }
}

function handleStatusUpdated(updated: ProjectRecord) {
  patchItem(updated.projectNo, (item) => ({
    ...item,
    ...updated,
  }))
  if (hasColumnFilters() && !stillMatchesColumnFilters(updated)) {
    void reloadCurrentView(page.value, true)
  }
}

async function handleDelete(row: ProjectRecord) {
  const displayNo = ProjectForm.getDisplayProjectNo(row)
  const label = row.name ? `「${row.name}」（${displayNo}）` : `「${displayNo}」`

  try {
    await ElMessageBox.confirm(`确定删除项目 ${label} 吗？此操作不可恢复。`, '删除确认', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }

  try {
    await deleteProject(row.projectNo)
    const activeFilters = getFilters()
    clearFilterCache(activeFilters)
    if (highlightedProjectNo.value === row.projectNo) {
      highlightedProjectNo.value = ''
    }
    const nextPage = filteredData.value.length <= 1 && page.value > 1 ? page.value - 1 : page.value
    await loadViewPage(nextPage, activeFilters, true)
    ElMessage.success('项目已删除')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '删除项目失败')
  }
}

async function ensurePersonnelOptions() {
  await loadActivePersonnel()
}

async function bootstrapProjects() {
  const projectNo = route.query.projectNo
  const projectNosParam = route.query.projectNos
  if (projectNo || projectNosParam) {
    await applyProjectNoFromRoute()
    return
  }
  await loadProjects()
}

async function loadSystemConfig() {
  try {
    const response = await fetchSystemConfig()
    localWorkPathConfig.value = { ...response.localWorkPath }
  } catch {
    // 保留默认配置，避免接口不可用时无法编辑项目
  }
}

onMounted(async () => {
  await Promise.all([
    loadSystemConfig(),
    bootstrapProjects(),
  ])
  personnelFilterReady = true
})

async function openCreateDialog() {
  dialogMode.value = 'create'
  copySourceNo.value = null
  editingProjectNo.value = null
  editingRecord.value = null
  editingAssignedPersonnel.value = []
  Object.assign(form, ProjectForm.createEmptyForm())
  resetRemarkImages(null)
  syncNaturesSnapshot()
  dialogVisible.value = true
  void ensurePersonnelOptions()
}

async function openEditDialog(row: ProjectRecord) {
  dialogMode.value = 'edit'
  copySourceNo.value = null
  editingProjectNo.value = row.projectNo
  editingRecord.value = ProjectForm.cloneRecord(row)
  editingAssignedPersonnel.value = row.assignedPersonnel.map((person) => ({ ...person }))
  Object.assign(form, ProjectForm.createFormFromRecord(row))
  resetRemarkImages(row)
  syncNaturesSnapshot()
  dialogVisible.value = true
  void ensurePersonnelOptions()
}

async function openCopyDialog(row: ProjectRecord) {
  dialogMode.value = 'copy'
  copySourceNo.value = row.projectNo
  editingProjectNo.value = null
  editingRecord.value = ProjectForm.cloneRecord(row)
  editingAssignedPersonnel.value = row.assignedPersonnel.map((person) => ({ ...person }))
  try {
    const result = await fetchProjectList({ all: true })
    Object.assign(
      form,
      ProjectForm.createFormForCopy(
        row,
        result.list.map((item) => item.projectNo),
      ),
    )
    resetRemarkImages(null)
    syncNaturesSnapshot()
    dialogVisible.value = true
    void ensurePersonnelOptions()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '加载项目列表失败')
  }
}

async function handleCopyAsNew() {
  if (!editingRecord.value) return
  await openCopyDialog(editingRecord.value)
}

async function refreshAfterProjectMutation() {
  const activeFilters = getFilters()
  clearFilterCache(activeFilters)
  await loadViewPage(1, activeFilters, true)
}

async function handleSplit() {
  if (!editingProjectNo.value) return

  try {
    await ElMessageBox.confirm(
      '将把当前项目拆分为两个独立项目：原项目保留联系单，新项目不复制联系单。若项目号尚无 -1 后缀，将自动改名为「根号-1」并创建「根号-2」。是否继续？',
      '拆分项目',
      { type: 'warning', confirmButtonText: '拆分', cancelButtonText: '取消' },
    )
  } catch {
    return
  }

  splitting.value = true
  try {
    const { original, clone } = await splitProject(editingProjectNo.value)
    dialogVisible.value = false
    await refreshAfterProjectMutation()
    ElMessage.success(`已拆分：${original.projectNo}、${clone.projectNo}`)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '拆分项目失败')
  } finally {
    splitting.value = false
  }
}

function handleDialogClose() {
  dialogMode.value = 'create'
  copySourceNo.value = null
  activeTab.value = 'basic'
  editingProjectNo.value = null
  editingRecord.value = null
  editingAssignedPersonnel.value = []
  Object.assign(form, ProjectForm.createEmptyForm())
  naturesSnapshot.value = []
  resetRemarkImages(null)
  formRef.value?.clearValidate()
}

function handleWorkflowUpdated(record: ProjectRecord) {
  editingRecord.value = ProjectForm.cloneRecord(record)
  form.designCompleted = record.designCompleted
  form.detailCompleted = record.detailCompleted
  form.status = record.status
  replaceProjectInTable(record)
}

function replaceProjectInTable(updated: ProjectRecord, originalProjectNo?: string) {
  patchItem(originalProjectNo ?? updated.projectNo, () => updated)
}

async function handleSubmit() {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return

  submitting.value = true
  try {
    const primaryWorkPath = form.detailWorkPath || form.designWorkPath
    if (dialogMode.value === 'copy' && copySourceNo.value) {
      const created = await copyProject(copySourceNo.value, {
        projectNo: form.projectNo.trim(),
        name: form.name.trim(),
        status: form.status,
        designCompleted: form.designCompleted,
        detailCompleted: form.detailCompleted,
        natures: [...form.natures],
        tagIds: [...form.tagIds],
        assignedPersonnelIds: [...form.assignedPersonnelIds],
        plannedStartDate: form.plannedStartDate,
        plannedEndDate: form.plannedEndDate,
        actualStartDate: form.actualStartDate,
        actualEndDate: form.actualEndDate,
        designWorkPath: form.designWorkPath,
        detailWorkPath: form.detailWorkPath,
        localWorkPath: primaryWorkPath,
        drawingIssueEnabled: form.drawingIssueEnabled,
        drawingIssueYearMonth: form.drawingIssueYearMonth,
        structureType: form.structureType || '',
        estimatedWeightTons: form.estimatedWeightTons,
        remark: form.remark.trim(),
        clearActualDates: true,
      })
      await syncRemarkImages(created.projectNo)
      await refreshAfterProjectMutation()
      dialogVisible.value = false
      ElMessage.success(`已复制为新项目：${created.projectNo}`)
      return
    }

    if (editingProjectNo.value) {
      const originalProjectNo = editingProjectNo.value
      const updated = await updateProject(originalProjectNo, {
        projectNo: form.projectNo.trim(),
        name: form.name.trim(),
        status: form.status,
        designCompleted: form.designCompleted,
        detailCompleted: form.detailCompleted,
        natures: [...form.natures],
        tagIds: [...form.tagIds],
        assignedPersonnelIds: [...form.assignedPersonnelIds],
        contactFormIds: [...form.contactFormIds],
        plannedStartDate: form.plannedStartDate,
        plannedEndDate: form.plannedEndDate,
        actualStartDate: form.actualStartDate,
        actualEndDate: form.actualEndDate,
        designWorkPath: form.designWorkPath,
        detailWorkPath: form.detailWorkPath,
        localWorkPath: primaryWorkPath,
        drawingIssueEnabled: form.drawingIssueEnabled,
        drawingIssueYearMonth: form.drawingIssueYearMonth,
        structureType: form.structureType || '',
        estimatedWeightTons: form.estimatedWeightTons,
        remark: form.remark.trim(),
      })
      const remarkImages = await syncRemarkImages(updated.projectNo)
      replaceProjectInTable(
        { ...updated, remark: form.remark.trim(), remarkImages },
        originalProjectNo,
      )
      dialogVisible.value = false
      ElMessage.success('项目已更新')
      return
    }

    const created = await createProject({
      projectNo: form.projectNo.trim(),
      name: form.name.trim(),
      status: form.status,
      designCompleted: form.designCompleted,
      detailCompleted: form.detailCompleted,
      natures: [...form.natures],
      tagIds: [...form.tagIds],
      assignedPersonnelIds: [...form.assignedPersonnelIds],
      plannedStartDate: form.plannedStartDate,
      plannedEndDate: form.plannedEndDate,
      actualStartDate: form.actualStartDate,
      actualEndDate: form.actualEndDate,
      designWorkPath: form.designWorkPath,
      detailWorkPath: form.detailWorkPath,
      localWorkPath: primaryWorkPath,
      drawingIssueEnabled: form.drawingIssueEnabled,
      drawingIssueYearMonth: form.drawingIssueYearMonth,
      structureType: form.structureType || '',
      estimatedWeightTons: form.estimatedWeightTons,
      remark: form.remark.trim(),
    })
    await syncRemarkImages(created.projectNo)
    await refreshAfterProjectMutation()
    dialogVisible.value = false
    ElMessage.success('项目已创建')
  } catch (error) {
    ElMessage.error(
      error instanceof Error
        ? error.message
        : dialogMode.value === 'copy'
          ? '复制项目失败'
          : editingProjectNo.value
            ? '更新项目失败'
            : '创建项目失败',
    )
  } finally {
    submitting.value = false
    uploadingRemarkImages.value = false
  }
}

function scrollToProject(projectNo: string) {
  const displayNo = ProjectForm.parseBaseProjectNo(projectNo)
  if (!filteredData.value.some((item) => ProjectForm.getDisplayProjectNo(item) === displayNo)) return

  nextTick(() => {
    const row = document.querySelector('.biz-data-table .el-table__row.is-highlighted')
    row?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  })
}

function normalizeHighlightProjectNo(projectNo: string) {
  return ProjectForm.parseBaseProjectNo(projectNo)
}

async function applyProjectNoFromRoute() {
  const projectNo = route.query.projectNo
  const projectNosParam = route.query.projectNos

  if (typeof projectNosParam === 'string' && projectNosParam) {
    const anchor =
      (typeof projectNo === 'string' && projectNo) ||
      projectNosParam.split(',')[0]?.trim() ||
      ''

    if (!anchor) return

    searchForm.keyword = ''
    searchForm.status = ''
    searchForm.flowFilter = []
    searchForm.natureFilter = []
    highlightedProjectNo.value = normalizeHighlightProjectNo(
      typeof projectNo === 'string' && projectNo ? projectNo : anchor,
    )

    try {
      await loadAroundAnchor(anchor, {})
      nextTick(() => scrollToProject(highlightedProjectNo.value))
    } catch (error) {
      ElMessage.error(error instanceof Error ? error.message : '加载项目数据失败')
    }
    return
  }

  if (typeof projectNo === 'string' && projectNo) {
    searchForm.keyword = ''
    searchForm.status = ''
    searchForm.flowFilter = []
    searchForm.natureFilter = []
    highlightedProjectNo.value = normalizeHighlightProjectNo(projectNo)

    try {
      await loadAroundAnchor(projectNo, {})
      nextTick(() => scrollToProject(projectNo))
    } catch (error) {
      ElMessage.error(error instanceof Error ? error.message : '加载项目数据失败')
    }
    return
  }

  highlightedProjectNo.value = ''
}

watch(
  () => [route.query.projectNo, route.query.projectNos],
  () => {
    void applyProjectNoFromRoute()
  },
)

watch(
  () => [...form.natures],
  (natures) => {
    if (!natures.includes(ProjectForm.NATURE.DESIGN)) {
      form.designCompleted = false
    }
    if (!ProjectForm.hasDetailGroupNature({ natures })) {
      form.detailCompleted = false
    }
    syncWorkPathsForNatureChange()
  },
)

watch(
  () => form.drawingIssueEnabled,
  (enabled) => {
    if (!enabled) {
      form.drawingIssueYearMonth = ''
    }
  },
)

watch(
  () => searchForm.assignedPersonnelId,
  () => {
    if (!personnelFilterReady || suppressPersonnelFilterWatch) return
    void handleColumnFilterChange()
  },
)
</script>

<template>
  <el-card shadow="never" class="biz-page-card">
    <template #header>
      <div class="card-header">
        <div class="card-header__title">
          <span class="card-title">项目管理</span>
        </div>
        <el-button type="primary" @click="openCreateDialog">新建项目</el-button>
      </div>
    </template>

    <div class="search-toolbar">
      <el-form :inline="true" :model="searchForm" class="search-form">
        <el-form-item label="关键词">
          <el-input
            v-model="searchForm.keyword"
            placeholder="项目号 / 名称 / 联系单编号 / 分配人员"
            clearable
            @keyup.enter="handleSearch"
          />
        </el-form-item>
        <el-form-item label="流程状态">
          <el-select v-model="searchForm.status" placeholder="全部" style="width: 120px">
            <el-option
              v-for="item in statusOptions"
              :key="item.value"
              :label="item.label"
              :value="item.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="标签">
          <TagSelect v-model="searchForm.tags" :allow-create="false" width="200px" placeholder="全部" />
        </el-form-item>
        <el-form-item>
          <el-button type="primary" @click="handleSearch">查询</el-button>
          <el-button @click="handleReset">重置</el-button>
        </el-form-item>
      </el-form>
      <span class="search-total">共 {{ total }} 条</span>
    </div>

    <div class="project-view-body project-list-panel">
      <div class="table-scroll">
        <ProjectTable
          ref="projectTableRef"
          v-model:assigned-personnel-id="searchForm.assignedPersonnelId"
          v-model:flow-status-filter="searchForm.flowFilter"
          v-model:nature-filter="searchForm.natureFilter"
          :data="filteredData"
          :loading="loading"
          :show-nature="true"
          :show-personnel="true"
          :personnel-options="personnelOptions"
          :highlighted-project-no="highlightedProjectNo"
          @column-filter-change="handleColumnFilterChange"
          @edit="openEditDialog"
          @delete="handleDelete"
          @nature-updated="handleNatureUpdated"
          @personnel-updated="handlePersonnelUpdated"
          @status-updated="handleStatusUpdated"
          @date-updated="handleDateUpdated"
          @path-updated="handlePathUpdated"
        />
      </div>
      <div class="table-pagination">
        <el-pagination
          v-model:current-page="page"
          v-model:page-size="pageSize"
          :page-sizes="[...PAGE_SIZE_OPTIONS]"
          :total="total"
          layout="total, sizes, prev, pager, next, jumper"
          background
          @size-change="handleSizeChange"
          @current-change="handlePageChange"
        />
      </div>
    </div>
  </el-card>

  <el-dialog
    v-model="dialogVisible"
    :title="dialogTitle"
    width="760px"
    top="4vh"
    destroy-on-close
    @closed="handleDialogClose"
  >
    <el-form
      ref="formRef"
      class="project-edit-form"
      :model="form"
      :rules="formRules"
      label-width="100px"
    >
      <el-tabs v-model="activeTab" class="project-edit-tabs">
        <el-tab-pane label="基本信息" name="basic">
          <el-form-item label="项目号" prop="projectNo">
            <el-input v-model="form.projectNo" placeholder="请输入项目号" />
          </el-form-item>
          <el-form-item label="项目名称" prop="name">
            <el-input v-model="form.name" placeholder="请输入项目名称" />
          </el-form-item>
          <el-form-item v-if="dialogMode === 'edit'" label="关联联系单">
            <ProjectContactFormSelect
              v-model="form.contactFormIds"
              :display-project-no="ProjectForm.getDisplayProjectNo(editingRecord || { projectNo: form.projectNo, baseProjectNo: form.projectNo })"
            />
          </el-form-item>
          <el-form-item label="标签">
            <TagSelect v-model="form.tagIds" />
          </el-form-item>
          <el-form-item label="项目性质">
            <el-checkbox-group v-model="form.natures">
              <el-checkbox
                v-for="item in natureOptions"
                :key="item.value"
                :value="item.value"
              >
                {{ item.label }}
              </el-checkbox>
            </el-checkbox-group>
          </el-form-item>
          <el-form-item label="本地路径">
            <div class="local-path-group">
              <template v-if="form.natures.includes(ProjectForm.NATURE.DESIGN)">
                <div class="local-path-item">
                  <div class="local-path-item__label">设计归档路径</div>
                  <el-input
                    v-model="form.designWorkPath"
                    type="textarea"
                    :rows="2"
                    placeholder="设计归档相对路径"
                    class="local-path-input"
                  />
                  <div class="form-hint">
                    全局配置：{{ localWorkPathConfig.ip }}
                    <template v-if="designWorkPathPreview">
                      · 完整路径 {{ designWorkPathPreview }}
                    </template>
                  </div>
                </div>
              </template>
              <template v-if="ProjectForm.hasDetailGroupNature(form)">
                <div class="local-path-item">
                  <div class="local-path-item__label">细化归档路径</div>
                  <el-input
                    v-model="form.detailWorkPath"
                    type="textarea"
                    :rows="2"
                    placeholder="细化归档相对路径"
                    class="local-path-input"
                  />
                  <div class="form-hint">
                    全局配置：{{ localWorkPathConfig.ip }}
                    <template v-if="detailWorkPathPreview">
                      · 完整路径 {{ detailWorkPathPreview }}
                    </template>
                  </div>
                </div>
              </template>
              <div v-if="!form.natures.length" class="form-hint">
                请先选择项目性质，再填写对应的设计归档路径或细化归档路径。
              </div>
            </div>
          </el-form-item>
          <el-form-item label="分配人员">
            <PersonnelAssignSelect
              v-model="form.assignedPersonnelIds"
              :personnel-options="personnelOptions"
              :extra-assignees="editingAssignedPersonnel"
              :collapse-tags="!editingProjectNo"
              :collapse-tags-tooltip="!editingProjectNo"
              placeholder="从人员系统选择分配人员"
              class="personnel-select"
            />
          </el-form-item>
          <div class="structure-weight-row">
            <el-form-item label="结构形式" class="structure-weight-row__item">
              <el-select
                v-model="form.structureType"
                clearable
                placeholder="选择结构形式"
                style="width: 100%"
              >
                <el-option
                  v-for="item in structureTypeOptions"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                />
              </el-select>
            </el-form-item>
            <el-form-item label="预估重量" class="structure-weight-row__item">
              <div class="weight-field">
                <el-input-number
                  v-model="form.estimatedWeightTons"
                  :min="0"
                  :precision="3"
                  :controls="false"
                  placeholder="0"
                  class="weight-field__input"
                />
                <span class="weight-field__unit">吨</span>
              </div>
            </el-form-item>
          </div>
          <el-form-item label="项目备注">
            <div class="project-remark-block">
              <el-input
                v-model="form.remark"
                type="textarea"
                :rows="4"
                maxlength="2000"
                show-word-limit
                placeholder="可填写项目说明，例如暂停/取消原因、特殊约定等"
              />
              <div
                class="remark-image-upload"
                tabindex="0"
                @paste.stop="handleRemarkPaste"
              >
                <div v-if="existingRemarkImages.length > 0" class="image-preview-list">
                  <div
                    v-for="img in existingRemarkImages"
                    :key="img.id"
                    class="image-preview-item"
                  >
                    <el-image
                      :src="img.url"
                      :preview-src-list="existingRemarkImages.map((item) => item.url)"
                      fit="cover"
                      style="width: 100px; height: 100px; border-radius: 4px;"
                    />
                    <el-button
                      class="image-remove-btn"
                      type="danger"
                      size="small"
                      circle
                      :icon="DeleteFilled"
                      @click="handleRemoveExistingRemarkImage(img)"
                    />
                  </div>
                </div>
                <el-upload
                  v-if="remarkImageUploadLimit > 0"
                  v-model:file-list="remarkUploadFileList"
                  list-type="picture-card"
                  accept="image/png,image/jpeg,image/jpg,image/gif,image/webp"
                  :auto-upload="false"
                  multiple
                  :limit="remarkImageUploadLimit"
                  :on-change="handleRemarkImageChange"
                  :on-exceed="handleRemarkImageExceed"
                  class="remark-image-upload__picker"
                >
                  <el-icon><Plus /></el-icon>
                </el-upload>
                <div class="form-hint">
                  最多上传 {{ maxRemarkImages }} 张图片，支持 PNG、JPG、GIF、WebP；可点击上传，或 Ctrl+V 粘贴剪切板截图
                </div>
              </div>
            </div>
          </el-form-item>
        </el-tab-pane>

        <el-tab-pane label="流程计划" name="workflow">
          <el-form-item label="流程状态">
            <el-radio-group v-model="form.status">
              <el-radio
                v-for="item in statusFormOptions"
                :key="item.value"
                :value="item.value"
              >
                {{ item.label }}
              </el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item
            v-if="!DetailWorkflowForm.needsDetailWorkflow(form.natures) && ProjectForm.hasDetailGroupNature(form)"
            label="完成状态"
          >
            <div class="completion-status-grid">
              <el-checkbox v-model="form.detailCompleted">
                细化已完成
              </el-checkbox>
            </div>
          </el-form-item>
          <el-form-item
            v-if="dialogMode === 'edit' && workflowDisplayRecord && DesignWorkflowForm.needsDesignWorkflow(form.natures)"
            label="设计流程"
          >
            <ProjectDesignWorkflowPanel
              :record="workflowDisplayRecord"
              @updated="handleWorkflowUpdated"
            />
          </el-form-item>
          <el-form-item
            v-if="dialogMode === 'edit' && workflowDisplayRecord && DetailWorkflowForm.needsDetailWorkflow(form.natures)"
            label="细化流程"
          >
            <ProjectDetailWorkflowPanel
              :record="workflowDisplayRecord"
              @updated="handleWorkflowUpdated"
            />
          </el-form-item>
          <el-form-item label="发图计划">
            <div class="drawing-issue-fields">
              <el-checkbox v-model="form.drawingIssueEnabled">
                是否发图
              </el-checkbox>
              <el-date-picker
                v-model="form.drawingIssueYearMonth"
                type="month"
                placeholder="选择发图年月"
                value-format="YYYY-MM"
                format="YYYY年M月"
                :disabled="!form.drawingIssueEnabled"
                style="width: 180px"
              />
            </div>
          </el-form-item>
          <el-form-item label="项目日期">
            <div class="project-date-grid">
              <div class="project-date-field">
                <span>计划开始</span>
                <el-date-picker
                  v-model="form.plannedStartDate"
                  type="date"
                  size="small"
                  placeholder="计划开始"
                  value-format="YYYY-MM-DD"
                  style="width: 100%"
                />
              </div>
              <div class="project-date-field">
                <span>计划结束</span>
                <el-date-picker
                  v-model="form.plannedEndDate"
                  type="date"
                  size="small"
                  placeholder="计划结束"
                  value-format="YYYY-MM-DD"
                  style="width: 100%"
                />
              </div>
              <div class="project-date-field">
                <span>实际开始</span>
                <el-date-picker
                  v-model="form.actualStartDate"
                  type="date"
                  size="small"
                  placeholder="实际开始"
                  value-format="YYYY-MM-DD"
                  style="width: 100%"
                />
              </div>
              <div class="project-date-field">
                <span>实际结束</span>
                <el-date-picker
                  v-model="form.actualEndDate"
                  type="date"
                  size="small"
                  placeholder="实际结束"
                  value-format="YYYY-MM-DD"
                  style="width: 100%"
                />
              </div>
            </div>
          </el-form-item>
        </el-tab-pane>
      </el-tabs>
    </el-form>

    <template #footer>
      <div class="project-dialog-footer">
        <div v-if="dialogMode === 'edit'" class="project-dialog-footer__left">
          <el-button @click="handleCopyAsNew">复制为新项目</el-button>
          <el-button :loading="splitting" @click="handleSplit">拆分项目</el-button>
        </div>
        <div class="project-dialog-footer__right">
          <el-button @click="dialogVisible = false">取消</el-button>
          <el-button
            type="primary"
            :loading="submitting || uploadingRemarkImages"
            @click="handleSubmit"
          >
            {{ dialogMode === 'edit' ? '保存' : dialogMode === 'copy' ? '复制' : '提交' }}
          </el-button>
        </div>
      </div>
    </template>
  </el-dialog>
</template>

<style scoped>
.project-edit-form :deep(.el-form-item__label) {
  pointer-events: none;
}

.project-edit-tabs :deep(.el-tabs__header) {
  margin-bottom: 16px;
}

.project-edit-tabs :deep(.el-tabs__content) {
  overflow: visible;
}

.structure-weight-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 12px;
}

.structure-weight-row__item {
  margin-bottom: 18px;
}

.weight-field {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
}

.weight-field__input {
  flex: 1;
  min-width: 0;
  width: 100%;
}

.weight-field__unit {
  flex-shrink: 0;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

.local-path-input :deep(.el-textarea__inner) {
  font-family: var(--el-font-family);
  line-height: 1.5;
  word-break: break-all;
}

.local-path-group {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 100%;
}

.local-path-item {
  width: 100%;
}

.local-path-item__label {
  margin-bottom: 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-regular);
}

.form-hint {
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-text-color-secondary);
  word-break: break-all;
}

/* 列表内容区高度，避免 card 撑高导致页面级滚动 */
.project-view-body {
  --project-pagination-height: 48px;
  --project-table-height: calc(100vh - 300px);
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}

.project-list-panel .table-scroll {
  height: var(--project-table-height);
  overflow: hidden;
}

.personnel-select {
  width: 100%;
}

.personnel-select :deep(.el-select__tags) {
  flex-wrap: wrap;
  max-width: 100%;
}

.completion-status-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 20px;
}

.drawing-issue-fields {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}

.project-date-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 12px;
  width: 100%;
}

.project-date-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.project-dialog-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
}

.project-dialog-footer__left,
.project-dialog-footer__right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.project-remark-block {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 100%;
}

.remark-image-upload {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: flex-start;
  width: 100%;
  outline: none;
}

.remark-image-upload__picker :deep(.el-upload--picture-card) {
  --el-upload-picture-card-size: 100px;
}

.image-preview-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.image-preview-item {
  position: relative;
  width: 100px;
  height: 100px;
}

.image-remove-btn {
  position: absolute;
  top: -8px;
  right: -8px;
  z-index: 1;
}

.image-preview-item :deep(.el-image) {
  width: 100%;
  height: 100%;
}

</style>
