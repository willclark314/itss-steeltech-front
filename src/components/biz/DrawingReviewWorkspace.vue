<script setup lang="ts">
import '@/styles/biz-page-card.css'
import '@/styles/biz-data-table.css'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  ElImageViewer,
  ElMessage,
  ElMessageBox,
  type UploadRawFile,
  type UploadUserFile,
} from 'element-plus'
import {
  addDrawingReviewComment,
  createDrawingReview,
  deleteDrawingReview,
  deleteDrawingReviewComment,
  fetchDrawingReview,
  fetchDrawingReviewList,
  previewDrawingReviewNo,
  readFileAsBase64,
  updateDrawingReview,
  updateDrawingReviewComment,
  updateDrawingReviewProcess,
} from '@/api/drawingReviews'
import { fetchProjectList } from '@/api/projects'
import { usePersonnelCache } from '@/composables/usePersonnelCache'
import { DrawingReviewForm } from '@/models/biz/drawingReview'
import type {
  CommentKind,
  CommentStage,
  DrawingReviewComment,
  DrawingReviewCommentForm,
  DrawingReviewEditForm,
  DrawingReviewRecord,
  DrawingReviewType,
  ProcessStatus,
} from '@/models/biz/drawingReview'
import type { ProjectRecord } from '@/models/biz/project'
import { getUser } from '@/utils/auth'

const props = defineProps<{
  reviewType: DrawingReviewType
}>()

const route = useRoute()
const { personnelOptions, loadActivePersonnel } = usePersonnelCache()

const loading = ref(false)
const rows = ref<DrawingReviewRecord[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(20)

const searchForm = reactive({
  keyword: '',
  status: '',
  projectNo: '',
})

const editVisible = ref(false)
const editSaving = ref(false)
/** 列表行真正唯一身份：数据库主键 id，不展示；编辑时用它定位，项目可切换 */
const editingId = ref<number | null>(null)
const form = reactive<DrawingReviewEditForm>(DrawingReviewForm.createEmptyForm())
const projectOptions = ref<ProjectRecord[]>([])
const projectSearchLoading = ref(false)
/** 打开编辑弹窗灌入数据时跳过编号预览，避免未改项目就覆盖原编号 */
const skipReviewNoPreview = ref(false)

const detailVisible = ref(false)
const detailDrawerExpanded = ref(false)
const detailLoading = ref(false)
const detail = ref<DrawingReviewRecord | null>(null)
const detailDrawerSize = computed(() => (detailDrawerExpanded.value ? '100%' : '720px'))
const DRAFT_COMMENT_ID = '__draft__'

const commentFilterKind = ref<CommentKind | 'all'>('all')
const commentFilterStage = ref<CommentStage | 'all'>('all')
const commentForm = reactive<DrawingReviewCommentForm>(
  DrawingReviewForm.createEmptyCommentForm(props.reviewType),
)
type CommentEditableProp = 'commentStage' | 'commentKind' | 'locationRef' | 'content' | 'images'

const COMMENT_EDITABLE_PROPS = new Set<CommentEditableProp>([
  'commentStage',
  'commentKind',
  'locationRef',
  'content',
  'images',
])

const commentFiles = ref<UploadUserFile[]>([])
const commentSaving = ref(false)
/** 表底草稿是否已点选并套用上一行默认值（占用时阻止筛选与其它行编辑） */
const draftPrimed = ref(false)
const editingCommentId = ref<string | null>(null)
const editingCell = ref<{ id: string; prop: CommentEditableProp } | null>(null)

const commentDialogVisible = ref(false)
const dialogCommentId = ref<string | null>(null)
const dialogSaving = ref(false)
const dialogForm = reactive<DrawingReviewCommentForm>(
  DrawingReviewForm.createEmptyCommentForm(props.reviewType),
)
const dialogFiles = ref<UploadUserFile[]>([])
const dialogExistingImages = ref<DrawingReviewComment['images']>([])

const pageTitle = computed(() => DrawingReviewForm.pageTitle(props.reviewType))
const kindOptions = computed(() => DrawingReviewForm.kindOptions(props.reviewType))
const drawingSetOptions = computed(() => DrawingReviewForm.drawingSetOptions(props.reviewType))
const teamFilter = computed(() => (props.reviewType === 'design' ? '设计组' : '细化组'))

function queryDrawingSetSuggestions(query: string, callback: (items: Array<{ value: string }>) => void) {
  const keyword = (query || '').trim().toLowerCase()
  const options = drawingSetOptions.value
    .filter((name) => !keyword || name.toLowerCase().includes(keyword))
    .map((name) => ({ value: name }))
  callback(options.length ? options : drawingSetOptions.value.map((name) => ({ value: name })))
}

const proofComments = computed(() =>
  (detail.value?.comments || []).filter((item) => item.commentStage === 'proof'),
)
const auditComments = computed(() =>
  (detail.value?.comments || []).filter((item) => item.commentStage === 'audit'),
)

const filteredComments = computed(() => {
  const list =
    commentFilterStage.value === 'proof'
      ? proofComments.value
      : commentFilterStage.value === 'audit'
        ? auditComments.value
        : detail.value?.comments || []
  return list.filter((item) => {
    if (commentFilterKind.value !== 'all' && item.commentKind !== commentFilterKind.value) return false
    return true
  })
})

const commentTableRows = computed<DrawingReviewComment[]>(() => {
  const list = filteredComments.value
  if (!detail.value) return list
  const draft: DrawingReviewComment = {
    id: DRAFT_COMMENT_ID,
    reviewId: detail.value.id,
    commentStage: commentForm.commentStage,
    commentKind: commentForm.commentKind,
    authorId: '',
    authorName: '',
    targetName: commentForm.targetName,
    locationRef: commentForm.locationRef,
    content: commentForm.content,
    images: [],
    createdAt: '',
  }
  return [...list, draft]
})

function revokeUploadObjectUrls(files: UploadUserFile[]) {
  for (const file of files) {
    if (file.url?.startsWith('blob:')) {
      URL.revokeObjectURL(file.url)
    }
  }
}

function clearCommentFiles() {
  revokeUploadObjectUrls(commentFiles.value)
  commentFiles.value = []
}

function resetDraftPlaceholder() {
  draftPrimed.value = false
  editingCommentId.value = null
  if (editingCell.value?.id === DRAFT_COMMENT_ID) {
    editingCell.value = null
  }
  Object.assign(commentForm, DrawingReviewForm.createEmptyCommentForm(props.reviewType, 'proof'))
  clearCommentFiles()
}

function primeDraftFromPrevious() {
  const previous = filteredComments.value[filteredComments.value.length - 1] || null
  Object.assign(
    commentForm,
    DrawingReviewForm.createCommentFormFromPrevious(
      props.reviewType,
      previous,
      commentFilterStage.value,
    ),
  )
  clearCommentFiles()
  draftPrimed.value = true
}

type CommentThumb = { key: string; url: string }

function ensureUploadFileUrl(file: UploadUserFile): string {
  if (file.url) return file.url
  if (!(file.raw instanceof File)) return ''
  const url = URL.createObjectURL(file.raw)
  file.url = url
  return url
}

function localCommentThumbs(files: UploadUserFile[]): CommentThumb[] {
  return files
    .map((file, index) => {
      const url = ensureUploadFileUrl(file)
      if (!url) return null
      return { key: `local-${file.uid ?? index}`, url }
    })
    .filter((item): item is CommentThumb => !!item)
}

function commentCellThumbs(row: DrawingReviewComment): CommentThumb[] {
  if (isDraftRow(row)) {
    if (!draftPrimed.value) return []
    return localCommentThumbs(commentFiles.value)
  }
  const saved = (row.images || []).map((image) => ({
    key: image.id,
    url: imageSrc(image.url),
  }))
  if (editingCommentId.value === row.id && commentFiles.value.length) {
    return [...saved, ...localCommentThumbs(commentFiles.value)]
  }
  return saved
}

function commentThumbPreviewList(row: DrawingReviewComment) {
  return commentCellThumbs(row).map((item) => item.url)
}

const imageViewerVisible = ref(false)
const imageViewerIndex = ref(0)
const imageViewerList = ref<string[]>([])

/** 预览用稳定地址：优先 raw→dataURL，避免 popover 关闭 revoke blob 后大图破损 */
async function uploadFileToPreviewUrl(file: UploadUserFile): Promise<string> {
  if (file.raw instanceof File && file.raw.size > 0) {
    try {
      const { content, mimeType } = await readFileAsBase64(file.raw)
      return `data:${mimeType};base64,${content}`
    } catch {
      // fall through
    }
  }
  const url = ensureUploadFileUrl(file)
  if (url.startsWith('blob:')) {
    try {
      const response = await fetch(url)
      const blob = await response.blob()
      if (!blob.size) return ''
      const { content, mimeType } = await readFileAsBase64(
        new File([blob], file.name || 'preview.png', { type: blob.type || 'image/png' }),
      )
      return `data:${mimeType};base64,${content}`
    } catch {
      return ''
    }
  }
  return imageSrc(url)
}

function showImageViewer(urls: string[], index = 0) {
  const list = urls.filter(Boolean)
  if (!list.length) return
  imageViewerList.value = list
  imageViewerIndex.value = Math.min(Math.max(index, 0), list.length - 1)
  imageViewerVisible.value = true
}

function openImageViewer(urls: string[], index = 0) {
  showImageViewer(urls, index)
}

async function openCommentThumbViewer(row: DrawingReviewComment, index = 0) {
  const savedUrls = isDraftRow(row)
    ? []
    : (row.images || []).map((image) => imageSrc(image.url)).filter(Boolean)
  // 先快照：outside-click 可能同步清空 commentFiles
  const localFiles = [
    ...(isDraftRow(row) || editingCommentId.value === row.id ? commentFiles.value : []),
  ]
  if (!localFiles.length) {
    showImageViewer(savedUrls.length ? savedUrls : commentThumbPreviewList(row), index)
    return
  }
  const localUrls = (
    await Promise.all(localFiles.map((file) => uploadFileToPreviewUrl(file)))
  ).filter(Boolean)
  showImageViewer([...savedUrls, ...localUrls], index)
}

async function previewUploadFile(file: UploadUserFile, files: UploadUserFile[]) {
  const snapshot = [...files]
  const list = (await Promise.all(snapshot.map((item) => uploadFileToPreviewUrl(item)))).filter(
    Boolean,
  )
  if (!list.length) return
  const current = await uploadFileToPreviewUrl(file)
  const index = Math.max(0, current ? list.indexOf(current) : 0)
  showImageViewer(list, index)
}

function closeImageViewer() {
  imageViewerVisible.value = false
  imageViewerList.value = []
}

const isDialogDrawingKind = computed(() =>
  DrawingReviewForm.isDrawingPageKind(dialogForm.commentKind),
)
const isCommentPasteReady = computed(
  () =>
    commentDialogVisible.value ||
    editingCell.value?.prop === 'images',
)

function isCellEditing(row: DrawingReviewComment, prop: CommentEditableProp) {
  return editingCell.value?.id === row.id && editingCell.value?.prop === prop
}

function isDraftRow(row: DrawingReviewComment) {
  return row.id === DRAFT_COMMENT_ID
}

function locationDisplayText(comment: DrawingReviewComment) {
  if (DrawingReviewForm.isDrawingPageKind(comment.commentKind)) {
    return comment.locationRef ? `第 ${comment.locationRef} 页` : '-'
  }
  const parts = [comment.targetName, comment.locationRef].filter(Boolean)
  return parts.length ? parts.join(' · ') : '-'
}

function locationCellText(row: DrawingReviewComment) {
  if (isDraftRow(row)) {
    if (!draftPrimed.value) return ''
    return locationDisplayText({
      ...row,
      commentKind: commentForm.commentKind,
      targetName: commentForm.targetName,
      locationRef: commentForm.locationRef,
    })
  }
  return locationDisplayText(row)
}

function contentCellText(row: DrawingReviewComment) {
  if (isDraftRow(row)) {
    if (!draftPrimed.value) return ''
    return commentForm.content || ''
  }
  return row.content || ''
}

/** 仅当意见内容实际超出单元格宽度时显示悬停提示 */
const contentTooltipRowId = ref<string | null>(null)
let contentTooltipTimer: ReturnType<typeof setTimeout> | null = null

function clearContentTooltipTimer() {
  if (!contentTooltipTimer) return
  clearTimeout(contentTooltipTimer)
  contentTooltipTimer = null
}

function hideContentTooltip() {
  clearContentTooltipTimer()
  contentTooltipRowId.value = null
}

function onContentCellEnter(row: DrawingReviewComment, el: EventTarget | null) {
  clearContentTooltipTimer()
  if (isCellEditing(row, 'content') || !(el instanceof HTMLElement)) {
    contentTooltipRowId.value = null
    return
  }
  const text = contentCellText(row).trim()
  const overflowing = !!text && el.scrollWidth > el.clientWidth + 1
  if (!overflowing) {
    contentTooltipRowId.value = null
    return
  }
  contentTooltipTimer = setTimeout(() => {
    contentTooltipRowId.value = row.id
    contentTooltipTimer = null
  }, 300)
}

function onContentCellLeave() {
  hideContentTooltip()
}

function contentCellTooltip(row: DrawingReviewComment) {
  return contentCellText(row).trim()
}

function cellKindIsDrawing(row: DrawingReviewComment) {
  if (isCellEditing(row, 'locationRef') || isCellEditing(row, 'commentKind') || isDraftRow(row)) {
    return DrawingReviewForm.isDrawingPageKind(commentForm.commentKind)
  }
  return DrawingReviewForm.isDrawingPageKind(row.commentKind)
}


let pasteFileUid = Date.now()

function normalizeClipboardImage(file: File): File | null {
  if (!file.size) return null
  let type = file.type
  if (!type || type === 'application/octet-stream') {
    type = 'image/png'
  }
  if (!type.startsWith('image/')) return null
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const ext = type.split('/')[1]?.replace('jpeg', 'jpg') || 'png'
  const name =
    file.name && file.name !== 'image.png' && file.name.includes('.')
      ? file.name
      : `clipboard-${stamp}.${ext}`
  if (file.type === type && file.name === name) return file
  return new File([file], name, { type, lastModified: Date.now() })
}

function createUploadFilesFromClipboard(files: File[]): UploadUserFile[] {
  const created: UploadUserFile[] = []
  for (const file of files) {
    const normalized = normalizeClipboardImage(file)
    if (!normalized) continue
    pasteFileUid += 1
    const raw = Object.assign(normalized, { uid: pasteFileUid }) as UploadRawFile
    created.push({
      name: normalized.name,
      percentage: 0,
      status: 'ready' as const,
      size: normalized.size,
      raw,
      uid: pasteFileUid,
      url: URL.createObjectURL(normalized),
    })
  }
  return created
}

function appendClipboardImages(files: File[], target: 'inline' | 'dialog' = 'inline') {
  const created = createUploadFilesFromClipboard(files)
  if (!created.length) return 0
  if (target === 'dialog') {
    dialogFiles.value = [...dialogFiles.value, ...created]
  } else {
    commentFiles.value = [...commentFiles.value, ...created]
  }
  return created.length
}

function handleCommentPaste(event: ClipboardEvent) {
  if (!isCommentPasteReady.value) return
  const items = event.clipboardData?.items
  if (!items?.length) return
  const imageFiles: File[] = []
  for (const item of items) {
    if (!item.type.startsWith('image/')) continue
    const file = item.getAsFile()
    if (file) imageFiles.push(file)
  }
  if (!imageFiles.length) return
  event.preventDefault()
  const target = commentDialogVisible.value ? 'dialog' : 'inline'
  const count = appendClipboardImages(imageFiles, target)
  if (!count) {
    ElMessage.warning('剪切板中没有可用图片')
    return
  }
  ElMessage.success(`已粘贴 ${count} 张截图`)
}

watch(isCommentPasteReady, (ready) => {
  if (ready) {
    window.addEventListener('paste', handleCommentPaste)
  } else {
    window.removeEventListener('paste', handleCommentPaste)
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('paste', handleCommentPaste)
  hideContentTooltip()
  revokeUploadObjectUrls(commentFiles.value)
  revokeUploadObjectUrls(dialogFiles.value)
})

const personSelectOptions = computed(() =>
  personnelOptions.value.map((person) => ({
    label: `${person.name}${person.team ? `（${person.team}）` : ''}`,
    value: person.id,
    name: person.name,
    team: person.team,
  })),
)

const filteredPersonOptions = computed(() => {
  const team = teamFilter.value
  const matched = personSelectOptions.value.filter((item) => item.team === team)
  return matched.length ? matched : personSelectOptions.value
})

watch(
  () => [form.projectNo, form.drawingSetName, form.drawingVersion],
  async () => {
    if (!editVisible.value || skipReviewNoPreview.value) return
    const setRequired = DrawingReviewForm.drawingSetRequired(props.reviewType)
    if (!form.projectNo || (setRequired && !form.drawingSetName)) {
      if (!editingId.value) form.reviewNo = ''
      return
    }
    try {
      const preview = await previewDrawingReviewNo({
        reviewType: props.reviewType,
        projectNo: form.projectNo,
        drawingSetName: form.drawingSetName,
        drawingVersion: form.drawingVersion || 'v1',
      })
      form.reviewNo = preview.reviewNo
    } catch {
      /* ignore preview errors while typing */
    }
  },
)

async function searchProjects(query = '') {
  projectSearchLoading.value = true
  try {
    const keyword = query.trim()
    const result = await fetchProjectList({
      keyword: keyword || undefined,
      page: 1,
      pageSize: keyword ? 50 : 200,
      all: !keyword,
    })
    const list = result.list
    const selected = form.projectNo || searchForm.projectNo
    if (selected && !list.some((item) => item.projectNo === selected)) {
      const current = projectOptions.value.find((item) => item.projectNo === selected)
      if (current) list.unshift(current)
    }
    projectOptions.value = list
  } catch {
    // 保留已有选项，避免输入时闪空
  } finally {
    projectSearchLoading.value = false
  }
}

async function loadProjects() {
  await searchProjects('')
}

async function loadList(pageNo = page.value) {
  loading.value = true
  try {
    const result = await fetchDrawingReviewList({
      reviewType: props.reviewType,
      keyword: searchForm.keyword || undefined,
      status: searchForm.status || undefined,
      projectNo: searchForm.projectNo || undefined,
      page: pageNo,
      pageSize: pageSize.value,
    })
    rows.value = result.list
    total.value = result.total
    page.value = result.page
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '加载校审列表失败')
  } finally {
    loading.value = false
  }
}

function handleSearch() {
  loadList(1)
}

function handleReset() {
  searchForm.keyword = ''
  searchForm.status = ''
  searchForm.projectNo = ''
  loadList(1)
}

function findPersonByName(name: string) {
  const target = name.trim()
  if (!target) return null
  return personSelectOptions.value.find((item) => item.name === target) || null
}

function findPersonById(id: string) {
  const target = id.trim()
  if (!target) return null
  return personSelectOptions.value.find((item) => item.value === target) || null
}

/** 新建时校对人/审核人默认当前登录人；无人员绑定时回退到系统默认姓名 */
function applyReviewerDefaults() {
  const user = getUser()
  const me = user?.personnelId ? findPersonById(user.personnelId) : null
  if (me) {
    form.proofreaderIds = [me.value]
    form.proofreaderName = me.name
    form.auditorIds = [me.value]
    form.auditorName = me.name
    return
  }

  const proofreader = findPersonByName(DrawingReviewForm.DEFAULT_PROOFREADER_NAME)
  if (proofreader) {
    form.proofreaderIds = [proofreader.value]
    form.proofreaderName = proofreader.name
  }
  const auditor = findPersonByName(DrawingReviewForm.DEFAULT_AUDITOR_NAME)
  if (auditor) {
    form.auditorIds = [auditor.value]
    form.auditorName = auditor.name
  }
}

function openCreate() {
  skipReviewNoPreview.value = true
  editingId.value = null
  Object.assign(form, DrawingReviewForm.createEmptyForm())
  if (searchForm.projectNo) form.projectNo = searchForm.projectNo
  applyReviewerDefaults()
  editVisible.value = true
  void searchProjects(form.projectNo || '')
  void nextTick(() => {
    skipReviewNoPreview.value = false
  })
}

function openEdit(row: DrawingReviewRecord) {
  skipReviewNoPreview.value = true
  editingId.value = row.id
  Object.assign(form, DrawingReviewForm.fromRecord(row))
  editVisible.value = true
  void searchProjects(form.projectNo || '')
  void nextTick(() => {
    skipReviewNoPreview.value = false
  })
}

function resolvePersonName(id: string) {
  return personSelectOptions.value.find((item) => item.value === id)?.name || ''
}

function resolvePersonNames(ids: string[]) {
  return ids.map((id) => resolvePersonName(id)).filter(Boolean).join('、')
}

async function saveEdit() {
  if (!form.projectNo) {
    ElMessage.warning('请选择项目')
    return
  }
  if (DrawingReviewForm.drawingSetRequired(props.reviewType) && !form.drawingSetName.trim()) {
    ElMessage.warning('请填写套图名称')
    return
  }
  editSaving.value = true
  try {
    const modelerIds = props.reviewType === 'detail' ? [...form.modelerIds] : []
    const issuerIds = [...form.issuerIds]
    const proofreaderIds = [...form.proofreaderIds]
    const auditorIds = [...form.auditorIds]
    const payload = {
      reviewType: props.reviewType,
      projectNo: form.projectNo,
      // 细化无套图概念；设计仍按套图区分
      drawingSetName: props.reviewType === 'detail' ? '' : form.drawingSetName.trim(),
      drawingVersion: form.drawingVersion.trim() || 'v1',
      reviewNo: form.reviewNo.trim(),
      issueNote: form.issueNote,
      issueDate: form.issueDate,
      remark: form.remark,
      modelerIds,
      modelerId: modelerIds.join(','),
      modelerName: props.reviewType === 'detail' ? resolvePersonNames(modelerIds) : '',
      issuerIds,
      issuerId: issuerIds.join(','),
      issuerName: resolvePersonNames(issuerIds),
      proofreaderIds,
      proofreaderId: proofreaderIds.join(','),
      proofreaderName: resolvePersonNames(proofreaderIds),
      auditorIds,
      auditorId: auditorIds.join(','),
      auditorName: resolvePersonNames(auditorIds),
    }
    if (editingId.value) {
      await updateDrawingReview(editingId.value, payload)
      ElMessage.success('校审项目已更新')
    } else {
      const created = await createDrawingReview(payload)
      ElMessage.success('校审项目已创建')
      editVisible.value = false
      await loadList(1)
      await openDetail(created.id)
      return
    }
    editVisible.value = false
    await loadList()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保存失败')
  } finally {
    editSaving.value = false
  }
}

async function handleDelete(row: DrawingReviewRecord) {
  try {
    await ElMessageBox.confirm(`确定删除校审项目「${row.reviewNo}」吗？`, '删除确认', {
      type: 'warning',
    })
  } catch {
    return
  }
  try {
    await deleteDrawingReview(row.id)
    ElMessage.success('已删除')
    await loadList()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '删除失败')
  }
}

function toggleDetailDrawerExpanded() {
  detailDrawerExpanded.value = !detailDrawerExpanded.value
}

function handleDetailDrawerClosed() {
  detailDrawerExpanded.value = false
  resetDraftPlaceholder()
}

async function openDetail(id: number) {
  detailVisible.value = true
  detailDrawerExpanded.value = false
  detailLoading.value = true
  editingCell.value = null
  commentFilterStage.value = 'proof'
  commentFilterKind.value = 'all'
  resetDraftPlaceholder()
  try {
    detail.value = await fetchDrawingReview(id)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '加载详情失败')
    detailVisible.value = false
  } finally {
    detailLoading.value = false
  }
}

function handleRowClick(row: DrawingReviewRecord) {
  openDetail(row.id)
}

async function refreshDetail() {
  if (!detail.value) return
  detail.value = await fetchDrawingReview(detail.value.id)
}

async function changeProofStatus(value: ProcessStatus) {
  if (!detail.value) return
  try {
    detail.value = await updateDrawingReviewProcess(detail.value.id, { proofStatus: value })
    ElMessage.success('校对状态已更新')
    await loadList()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '更新校对状态失败')
    await refreshDetail()
  }
}

async function changeAuditStatus(value: ProcessStatus) {
  if (!detail.value) return
  try {
    detail.value = await updateDrawingReviewProcess(detail.value.id, { auditStatus: value })
    ElMessage.success('审核状态已更新')
    await loadList()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '更新审核状态失败')
    await refreshDetail()
  }
}

async function buildCommentFiles(fileList: UploadUserFile[]) {
  const files = []
  for (const item of fileList) {
    if (!(item.raw instanceof File)) continue
    const encoded = await readFileAsBase64(item.raw)
    files.push({
      fileName: item.name || item.raw.name,
      content: encoded.content,
      mimeType: encoded.mimeType,
    })
  }
  return files
}

function fillCommentForm(
  target: DrawingReviewCommentForm,
  comment: Pick<
    DrawingReviewComment,
    'commentStage' | 'commentKind' | 'targetName' | 'locationRef' | 'content'
  >,
) {
  target.commentStage = comment.commentStage
  target.commentKind = comment.commentKind
  target.targetName = comment.targetName || ''
  target.locationRef = comment.locationRef || ''
  target.content = comment.content || ''
}

function validateCommentForm(form: DrawingReviewCommentForm) {
  if (DrawingReviewForm.requiresDrawingPage(form.commentKind) && !form.locationRef.trim()) {
    ElMessage.warning('请填写图纸页数')
    return false
  }
  if (!form.content.trim()) {
    ElMessage.warning('请填写意见内容')
    return false
  }
  return true
}

function defaultCommentTargetName(form: DrawingReviewCommentForm) {
  if (form.commentKind === 'detail_drawing') return '加工详图'
  return detail.value?.drawingSetName || ''
}

function buildCommentPayload(
  form: DrawingReviewCommentForm,
  files: Array<{ fileName: string; content: string; mimeType: string }>,
) {
  if (!detail.value) return null
  const keptStage = form.commentStage
  const proofreaderIds = DrawingReviewForm.splitPersonIds(
    detail.value.proofreaderIds ?? detail.value.proofreaderId,
  )
  const auditorIds = DrawingReviewForm.splitPersonIds(
    detail.value.auditorIds ?? detail.value.auditorId,
  )
  const issuerIds = DrawingReviewForm.splitPersonIds(
    detail.value.issuerIds ?? detail.value.issuerId,
  )
  const firstProofreaderName =
    (detail.value.proofreaderName || '').split(/[、,，]/)[0]?.trim() || ''
  const firstAuditorName = (detail.value.auditorName || '').split(/[、,，]/)[0]?.trim() || ''
  const firstIssuerName = (detail.value.issuerName || '').split(/[、,，]/)[0]?.trim() || ''
  const isProof = keptStage === 'proof'
  return {
    keptStage,
    payload: {
      ...form,
      targetName: form.targetName.trim() || defaultCommentTargetName(form),
      locationRef: form.locationRef.trim(),
      content: form.content.trim(),
      authorId: (isProof ? proofreaderIds[0] : auditorIds[0]) || issuerIds[0] || '',
      authorName: isProof
        ? firstProofreaderName || firstIssuerName
        : firstAuditorName || firstIssuerName,
      files,
    },
  }
}

async function submitDraftComment() {
  if (!detail.value || !draftPrimed.value) return
  if (!validateCommentForm(commentForm)) return
  commentSaving.value = true
  try {
    const files = await buildCommentFiles(commentFiles.value)
    const built = buildCommentPayload(commentForm, files)
    if (!built) return
    await addDrawingReviewComment(detail.value.id, built.payload)
    ElMessage.success(built.keptStage === 'proof' ? '校对记录已添加' : '审核意见已添加')
    commentFilterStage.value = built.keptStage
    resetDraftPlaceholder()
    await refreshDetail()
    await loadList()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保存意见失败')
  } finally {
    commentSaving.value = false
  }
}

let cellCommitLock: Promise<boolean> | null = null

async function commitExistingCellEdit() {
  if (cellCommitLock) return cellCommitLock
  if (!detail.value || !editingCommentId.value) return true
  if (!validateCommentForm(commentForm)) return false
  commentSaving.value = true
  cellCommitLock = (async () => {
    try {
      const files = await buildCommentFiles(commentFiles.value)
      const built = buildCommentPayload(commentForm, files)
      if (!built || !detail.value || !editingCommentId.value) return false
      await updateDrawingReviewComment(detail.value.id, editingCommentId.value, built.payload)
      editingCell.value = null
      editingCommentId.value = null
      clearCommentFiles()
      await refreshDetail()
      await loadList()
      return true
    } catch (error) {
      ElMessage.error(error instanceof Error ? error.message : '保存意见失败')
      return false
    } finally {
      commentSaving.value = false
      cellCommitLock = null
    }
  })()
  return cellCommitLock
}

async function onInlineSelectCommit() {
  if (!editingCell.value || editingCell.value.id === DRAFT_COMMENT_ID) return
  await commitExistingCellEdit()
}

async function handleCellPopoverHide(row: DrawingReviewComment, prop: CommentEditableProp) {
  if (!editingCell.value || editingCell.value.id !== row.id || editingCell.value.prop !== prop) return
  if (commentSaving.value) return
  if (row.id === DRAFT_COMMENT_ID) {
    editingCell.value = null
    return
  }
  // 截图列需点「完成」再提交；关闭浮层时保留待传文件，避免点缩略图预览时被清空/revoke
  if (prop === 'images') {
    editingCell.value = null
    if (!commentFiles.value.length) {
      editingCommentId.value = null
    }
    return
  }
  await commitExistingCellEdit()
}

async function handleCellPopoverToggle(
  visible: boolean,
  row: DrawingReviewComment,
  prop: CommentEditableProp,
) {
  if (visible) {
    await openCellEdit(row, prop)
    return
  }
  await handleCellPopoverHide(row, prop)
}

async function submitCommentDialog() {
  if (!detail.value || !dialogCommentId.value) return
  if (!validateCommentForm(dialogForm)) return
  dialogSaving.value = true
  try {
    const files = await buildCommentFiles(dialogFiles.value)
    const built = buildCommentPayload(dialogForm, files)
    if (!built) return
    await updateDrawingReviewComment(detail.value.id, dialogCommentId.value, built.payload)
    ElMessage.success('意见已更新')
    commentFilterStage.value = built.keptStage
    commentDialogVisible.value = false
    await refreshDetail()
    await loadList()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保存意见失败')
  } finally {
    dialogSaving.value = false
  }
}

async function openCellEdit(row: DrawingReviewComment, prop: CommentEditableProp) {
  if (!COMMENT_EDITABLE_PROPS.has(prop)) return
  if (commentDialogVisible.value || commentSaving.value) return

  if (
    editingCell.value &&
    (editingCell.value.id !== row.id || editingCell.value.prop !== prop)
  ) {
    if (editingCell.value.id !== DRAFT_COMMENT_ID) {
      if (editingCell.value.prop === 'images') {
        editingCell.value = null
        editingCommentId.value = null
        clearCommentFiles()
      } else {
        const ok = await commitExistingCellEdit()
        if (!ok) return
      }
    } else if (row.id !== DRAFT_COMMENT_ID) {
      if (draftPrimed.value) {
        ElMessage.warning('请先保存或取消新增')
        return
      }
      editingCell.value = null
    } else {
      if (!draftPrimed.value) primeDraftFromPrevious()
      editingCell.value = { id: DRAFT_COMMENT_ID, prop }
      return
    }
  }

  if (editingCell.value?.id === row.id && editingCell.value?.prop === prop) return

  if (row.id === DRAFT_COMMENT_ID) {
    if (!draftPrimed.value) primeDraftFromPrevious()
    editingCell.value = { id: DRAFT_COMMENT_ID, prop }
    return
  }

  if (draftPrimed.value) {
    ElMessage.warning('请先保存或取消新增')
    return
  }

  fillCommentForm(commentForm, row)
  const keepPendingImages =
    prop === 'images' &&
    editingCommentId.value === row.id &&
    commentFiles.value.length > 0
  editingCommentId.value = row.id
  if (!keepPendingImages) {
    clearCommentFiles()
  }
  editingCell.value = { id: row.id, prop }
}

function openCommentEditDialog(comment: DrawingReviewComment) {
  if (comment.id === DRAFT_COMMENT_ID) return
  if (draftPrimed.value) {
    ElMessage.warning('请先保存或取消新增')
    return
  }
  dialogCommentId.value = comment.id
  fillCommentForm(dialogForm, comment)
  dialogFiles.value = []
  dialogExistingImages.value = comment.images || []
  commentDialogVisible.value = true
}

function resetCommentDialog() {
  dialogCommentId.value = null
  dialogExistingImages.value = []
  dialogFiles.value = []
  Object.assign(dialogForm, DrawingReviewForm.createEmptyCommentForm(props.reviewType, 'proof'))
}

async function removeComment(commentId: string) {
  if (!detail.value) return
  try {
    await ElMessageBox.confirm('确定删除这条意见吗？', '删除确认', { type: 'warning' })
  } catch {
    return
  }
  try {
    await deleteDrawingReviewComment(detail.value.id, commentId)
    ElMessage.success('意见已删除')
    await refreshDetail()
    await loadList()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '删除意见失败')
  }
}

function imageSrc(url: string) {
  if (!url) return ''
  if (
    url.startsWith('http') ||
    url.startsWith('data:') ||
    url.startsWith('blob:')
  ) {
    return url
  }
  return url.startsWith('/') ? url : `/${url}`
}

function workflowText(record: DrawingReviewRecord | null) {
  if (!record?.workflow) return '-'
  if (record.reviewType === 'design') {
    const status = record.workflow.designStatus || ''
    const map: Record<string, string> = {
      not_started: '未设计',
      in_progress: '设计中',
      completed: '设计完',
    }
    return map[status] || status || '-'
  }
  const modeling = record.workflow.modelingStatus || ''
  const drawing = record.workflow.drawingStatus || ''
  const map: Record<string, string> = {
    not_started: '未开始',
    in_progress: '进行中',
    completed: '已完成',
  }
  return `建模 ${map[modeling] || modeling || '-'} / 调图 ${map[drawing] || drawing || '-'}`
}

onMounted(async () => {
  const projectNo = String(route.query.projectNo || '').trim()
  if (projectNo) searchForm.projectNo = projectNo
  await Promise.all([loadActivePersonnel(), loadProjects()])
  await loadList(1)
  const reviewId = Number(route.query.reviewId || 0)
  if (reviewId) await openDetail(reviewId)
})

watch(
  () => route.query.projectNo,
  (value) => {
    const projectNo = String(value || '').trim()
    if (projectNo === searchForm.projectNo) return
    searchForm.projectNo = projectNo
    loadList(1)
  },
)
</script>

<template>
  <el-card shadow="never" class="biz-page-card">
    <template #header>
      <div class="card-header">
        <div class="card-header__title">
          <span class="card-title">{{ pageTitle }}</span>
        </div>
        <el-button type="primary" @click="openCreate">新建校审项目</el-button>
      </div>
    </template>

    <div class="search-toolbar">
      <el-form :inline="true" :model="searchForm" class="search-form">
        <el-form-item label="搜索">
          <el-input
            v-model="searchForm.keyword"
            clearable
            :placeholder="
              reviewType === 'detail'
                ? '项目号/名称/校审编号'
                : '项目号/名称/套图/校审编号'
            "
            style="width: 220px"
            @keyup.enter="handleSearch"
          />
        </el-form-item>
        <el-form-item label="项目">
          <el-select
            v-model="searchForm.projectNo"
            clearable
            filterable
            remote
            :remote-method="searchProjects"
            :loading="projectSearchLoading"
            placeholder="项目号/名称"
            style="width: 220px"
          >
            <el-option
              v-for="project in projectOptions"
              :key="project.projectNo"
              :label="`${project.projectNo} ${project.name}`"
              :value="project.projectNo"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="状态">
          <el-select v-model="searchForm.status" clearable placeholder="全部" style="width: 140px">
            <el-option
              v-for="item in DrawingReviewForm.STATUS_OPTIONS"
              :key="item.value"
              :label="item.label"
              :value="item.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" @click="handleSearch">查询</el-button>
          <el-button @click="handleReset">重置</el-button>
        </el-form-item>
      </el-form>
      <span class="search-total">共 {{ total }} 条</span>
    </div>

    <div v-loading="loading" class="table-scroll">
      <el-table
        :data="rows"
        stripe
        style="width: 100%; min-width: 1000px"
        class="biz-data-table review-table"
        :empty-text="loading ? '' : '暂无校审项目'"
        @row-click="handleRowClick"
      >
        <el-table-column prop="projectNo" label="项目号" width="90" fixed class-name="text-column" />
        <el-table-column prop="projectName" label="项目名称" min-width="300" show-overflow-tooltip class-name="text-column" />
        <el-table-column
          v-if="reviewType === 'design'"
          prop="drawingSetName"
          label="套图名称"
          width="90"
          show-overflow-tooltip
          class-name="text-column"
        />
        <el-table-column prop="drawingVersion" label="版本" width="60" align="center" class-name="text-column" />
        <el-table-column prop="reviewNo" label="校审编号" width="200" show-overflow-tooltip class-name="text-column" />
        <el-table-column
          prop="issueDate"
          label="校对日期"
          width="120"
          align="center"
          header-align="center"
          class-name="date-column"
        >
          <template #default="{ row }">
            {{ row.issueDate || '-' }}
          </template>
        </el-table-column>
        <el-table-column
          v-if="reviewType === 'detail'"
          prop="modelerName"
          label="建模人"
          min-width="100"
          show-overflow-tooltip
          class-name="text-column"
        />
        <el-table-column
          prop="issuerName"
          label="出图人"
          min-width="100"
          show-overflow-tooltip
          class-name="text-column"
        />
        <el-table-column
          prop="proofreaderName"
          label="校对人"
          min-width="100"
          show-overflow-tooltip
          class-name="text-column"
        />
        <el-table-column
          prop="remark"
          label="备注"
          min-width="140"
          show-overflow-tooltip
          class-name="text-column"
        />
        <!-- @vue-generic {DrawingReviewRecord} -->
        <el-table-column label="意见" width="80" align="center" class-name="text-column">
          <template #default="{ row }">
            {{ row.proofCommentCount }}/{{ row.auditCommentCount }}
          </template>
        </el-table-column>
        <!-- @vue-generic {DrawingReviewRecord} -->
        <el-table-column label="操作" width="160" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click.stop="openDetail(row.id)">记录</el-button>
            <el-button link type="primary" @click.stop="openEdit(row)">编辑</el-button>
            <el-button
              v-if="
                DrawingReviewForm.normalizeProcess(row.proofStatus) === 'not_started' &&
                DrawingReviewForm.normalizeProcess(row.auditStatus) === 'not_started'
              "
              link
              type="danger"
              @click.stop="handleDelete(row)"
            >
              删除
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <div class="table-pagination">
      <el-pagination
        v-model:current-page="page"
        v-model:page-size="pageSize"
        background
        layout="total, sizes, prev, pager, next"
        :total="total"
        :page-sizes="[10, 20, 50]"
        @current-change="loadList"
        @size-change="() => loadList(1)"
      />
    </div>

    <el-dialog
      v-model="editVisible"
      :title="editingId ? '编辑校审项目' : '新建校审项目'"
      width="720px"
      destroy-on-close
    >
      <el-form label-width="96px">
        <el-form-item label="项目" required>
          <el-select
            v-model="form.projectNo"
            filterable
            remote
            :remote-method="searchProjects"
            :loading="projectSearchLoading"
            placeholder="输入项目号或名称搜索，可切换项目"
            style="width: 100%"
          >
            <el-option
              v-for="project in projectOptions"
              :key="project.projectNo"
              :label="`${project.projectNo} ${project.name}`"
              :value="project.projectNo"
            />
          </el-select>
        </el-form-item>
        <el-form-item
          v-if="reviewType === 'design'"
          label="套图名称"
          required
        >
          <el-autocomplete
            v-model="form.drawingSetName"
            :fetch-suggestions="queryDrawingSetSuggestions"
            clearable
            placeholder="下拉选择后可继续修改"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item label="版本" required>
          <el-input v-model="form.drawingVersion" placeholder="如：v1" />
        </el-form-item>
        <el-form-item label="校审编号">
          <el-input v-model="form.reviewNo" placeholder="自动生成，可修改" />
        </el-form-item>
        <el-form-item label="校对日期">
          <el-date-picker
            v-model="form.issueDate"
            type="date"
            value-format="YYYY-MM-DD"
            placeholder="选择日期"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item label="出图说明">
          <el-input v-model="form.issueNote" type="textarea" :rows="2" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="form.remark" type="textarea" :rows="2" placeholder="校审项目备注" />
        </el-form-item>
        <el-form-item v-if="reviewType === 'detail'" label="建模人">
          <el-select
            v-model="form.modelerIds"
            multiple
            filterable
            clearable
            collapse-tags
            collapse-tags-tooltip
            placeholder="可选择多人"
            style="width: 100%"
          >
            <el-option
              v-for="person in filteredPersonOptions"
              :key="person.value"
              :label="person.label"
              :value="person.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="出图人">
          <el-select
            v-model="form.issuerIds"
            multiple
            filterable
            clearable
            collapse-tags
            collapse-tags-tooltip
            placeholder="可选择多人"
            style="width: 100%"
          >
            <el-option
              v-for="person in filteredPersonOptions"
              :key="person.value"
              :label="person.label"
              :value="person.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="校对人">
          <el-select
            v-model="form.proofreaderIds"
            multiple
            filterable
            clearable
            collapse-tags
            collapse-tags-tooltip
            placeholder="可选择多人"
            style="width: 100%"
          >
            <el-option
              v-for="person in personSelectOptions"
              :key="person.value"
              :label="person.label"
              :value="person.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="审核人">
          <el-select
            v-model="form.auditorIds"
            multiple
            filterable
            clearable
            collapse-tags
            collapse-tags-tooltip
            placeholder="可选择多人"
            style="width: 100%"
          >
            <el-option
              v-for="person in personSelectOptions"
              :key="person.value"
              :label="person.label"
              :value="person.value"
            />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editVisible = false">取消</el-button>
        <el-button type="primary" :loading="editSaving" @click="saveEdit">保存</el-button>
      </template>
    </el-dialog>

    <el-drawer
      v-model="detailVisible"
      direction="ltr"
      :size="detailDrawerSize"
      destroy-on-close
      class="review-detail-drawer"
      :class="{ 'review-detail-drawer--expanded': detailDrawerExpanded }"
      @closed="handleDetailDrawerClosed"
    >
      <template #header>
        <div class="drawer-title">
          <span>校审记录信息</span>
          <div class="drawer-title__actions">
            <el-button
              link
              :title="detailDrawerExpanded ? '收起为侧栏' : '全屏展开'"
              @click="toggleDetailDrawerExpanded"
            >
              <el-icon :size="18">
                <ScaleToOriginal v-if="detailDrawerExpanded" />
                <FullScreen v-else />
              </el-icon>
            </el-button>
          </div>
        </div>
      </template>

      <div
        v-loading="detailLoading"
        class="detail-body"
        :class="{ 'detail-body--expanded': detailDrawerExpanded }"
      >
        <template v-if="detail">
          <div v-if="detailDrawerExpanded" class="detail-meta-compact">
            <div class="detail-meta-compact__grid">
              <div class="meta-item">
                <span class="meta-label">ID</span>
                <span class="meta-value">{{ detail.id }}</span>
              </div>
              <div class="meta-item">
                <span class="meta-label">状态</span>
                <el-tag :type="DrawingReviewForm.statusType(detail.status)" size="small">
                  {{ DrawingReviewForm.statusLabel(detail.status) }}
                </el-tag>
              </div>
              <div class="meta-item">
                <span class="meta-label">项目号</span>
                <span class="meta-value" :title="detail.projectNo">{{ detail.projectNo }}</span>
              </div>
              <div class="meta-item">
                <span class="meta-label">项目</span>
                <span class="meta-value" :title="detail.projectName">{{ detail.projectName }}</span>
              </div>
              <div v-if="reviewType === 'design'" class="meta-item">
                <span class="meta-label">套图</span>
                <span class="meta-value">{{ detail.drawingSetName }}</span>
              </div>
              <div class="meta-item">
                <span class="meta-label">版本</span>
                <span class="meta-value">{{ detail.drawingVersion }}</span>
              </div>
              <div class="meta-item">
                <span class="meta-label">校审编号</span>
                <span class="meta-value" :title="detail.reviewNo">{{ detail.reviewNo }}</span>
              </div>
              <div v-if="reviewType === 'detail'" class="meta-item">
                <span class="meta-label">建模人</span>
                <span class="meta-value">{{ detail.modelerName || '-' }}</span>
              </div>
              <div class="meta-item">
                <span class="meta-label">出图人</span>
                <span class="meta-value">{{ detail.issuerName || '-' }}</span>
              </div>
              <div class="meta-item">
                <span class="meta-label">校对日期</span>
                <span class="meta-value">{{ detail.issueDate || '-' }}</span>
              </div>
              <div class="meta-item">
                <span class="meta-label">校对人</span>
                <span class="meta-value">{{ detail.proofreaderName || '-' }}</span>
              </div>
              <div class="meta-item">
                <span class="meta-label">审核人</span>
                <span class="meta-value">{{ detail.auditorName || '-' }}</span>
              </div>
              <div class="meta-item">
                <span class="meta-label">流程</span>
                <span class="meta-value" :title="workflowText(detail)">{{ workflowText(detail) }}</span>
              </div>
              <div class="meta-item meta-item--wide">
                <span class="meta-label">路径</span>
                <span class="meta-value" :title="detail.workPath || '-'">{{ detail.workPath || '-' }}</span>
              </div>
              <div class="meta-item meta-item--wide">
                <span class="meta-label">说明</span>
                <span class="meta-value" :title="detail.issueNote || '-'">{{ detail.issueNote || '-' }}</span>
              </div>
              <div class="meta-item meta-item--wide">
                <span class="meta-label">备注</span>
                <span class="meta-value" :title="detail.remark || '-'">{{ detail.remark || '-' }}</span>
              </div>
            </div>
            <div class="process-panel process-panel--compact">
              <div class="process-panel__item">
                <span class="process-panel__label">校对进度</span>
                <el-select
                  :model-value="DrawingReviewForm.normalizeProcess(detail.proofStatus)"
                  style="width: 120px"
                  size="small"
                  @change="(value: ProcessStatus) => changeProofStatus(value)"
                >
                  <el-option
                    v-for="item in DrawingReviewForm.PROCESS_OPTIONS"
                    :key="item.value"
                    :label="item.label"
                    :value="item.value"
                  />
                </el-select>
              </div>
              <div class="process-panel__item">
                <span class="process-panel__label">审核进度</span>
                <el-select
                  :model-value="DrawingReviewForm.normalizeProcess(detail.auditStatus)"
                  style="width: 120px"
                  size="small"
                  @change="(value: ProcessStatus) => changeAuditStatus(value)"
                >
                  <el-option
                    v-for="item in DrawingReviewForm.PROCESS_OPTIONS"
                    :key="item.value"
                    :label="item.label"
                    :value="item.value"
                  />
                </el-select>
              </div>
              <el-button size="small" @click="openEdit(detail)">编辑抬头</el-button>
            </div>
          </div>

          <template v-else>
            <el-descriptions :column="2" border size="small">
              <el-descriptions-item label="系统ID">{{ detail.id }}</el-descriptions-item>
              <el-descriptions-item label="综合状态">
                <el-tag :type="DrawingReviewForm.statusType(detail.status)" size="small">
                  {{ DrawingReviewForm.statusLabel(detail.status) }}
                </el-tag>
              </el-descriptions-item>
              <el-descriptions-item label="项目号">{{ detail.projectNo }}</el-descriptions-item>
              <el-descriptions-item label="项目名称">{{ detail.projectName }}</el-descriptions-item>
              <el-descriptions-item v-if="reviewType === 'design'" label="套图名称">
                {{ detail.drawingSetName }}
              </el-descriptions-item>
              <el-descriptions-item label="版本">{{ detail.drawingVersion }}</el-descriptions-item>
              <el-descriptions-item label="校审编号" :span="2">{{ detail.reviewNo }}</el-descriptions-item>
              <el-descriptions-item v-if="reviewType === 'detail'" label="建模人">
                {{ detail.modelerName || '-' }}
              </el-descriptions-item>
              <el-descriptions-item label="出图人">{{ detail.issuerName || '-' }}</el-descriptions-item>
              <el-descriptions-item label="校对日期">{{ detail.issueDate || '-' }}</el-descriptions-item>
              <el-descriptions-item label="校对人">{{ detail.proofreaderName || '-' }}</el-descriptions-item>
              <el-descriptions-item label="审核人">{{ detail.auditorName || '-' }}</el-descriptions-item>
              <el-descriptions-item label="工作路径" :span="2">{{ detail.workPath || '-' }}</el-descriptions-item>
              <el-descriptions-item label="项目流程" :span="2">{{ workflowText(detail) }}</el-descriptions-item>
              <el-descriptions-item label="出图说明" :span="2">{{ detail.issueNote || '-' }}</el-descriptions-item>
              <el-descriptions-item label="备注" :span="2">{{ detail.remark || '-' }}</el-descriptions-item>
            </el-descriptions>

            <div class="process-panel">
              <div class="process-panel__item">
                <span class="process-panel__label">校对进度</span>
                <el-select
                  :model-value="DrawingReviewForm.normalizeProcess(detail.proofStatus)"
                  style="width: 140px"
                  size="small"
                  @change="(value: ProcessStatus) => changeProofStatus(value)"
                >
                  <el-option
                    v-for="item in DrawingReviewForm.PROCESS_OPTIONS"
                    :key="item.value"
                    :label="item.label"
                    :value="item.value"
                  />
                </el-select>
                <span class="muted">{{ detail.proofreaderName || '未指定校对人' }}</span>
              </div>
              <div class="process-panel__item">
                <span class="process-panel__label">审核进度</span>
                <el-select
                  :model-value="DrawingReviewForm.normalizeProcess(detail.auditStatus)"
                  style="width: 140px"
                  size="small"
                  @change="(value: ProcessStatus) => changeAuditStatus(value)"
                >
                  <el-option
                    v-for="item in DrawingReviewForm.PROCESS_OPTIONS"
                    :key="item.value"
                    :label="item.label"
                    :value="item.value"
                  />
                </el-select>
                <span class="muted">{{ detail.auditorName || '未指定审核人' }}</span>
              </div>
              <el-button size="small" @click="openEdit(detail)">编辑抬头</el-button>
            </div>
          </template>


          <div class="section-title">校对 / 审核记录</div>
          <div class="comment-filters">
            <el-radio-group v-model="commentFilterStage" size="small" :disabled="draftPrimed">
              <el-radio-button label="all">全部</el-radio-button>
              <el-radio-button label="proof">校对</el-radio-button>
              <el-radio-button label="audit">审核</el-radio-button>
            </el-radio-group>
            <el-radio-group v-model="commentFilterKind" size="small" :disabled="draftPrimed">
              <el-radio-button label="all">全部类型</el-radio-button>
              <el-radio-button
                v-for="item in kindOptions"
                :key="item.value"
                :label="item.value"
              >
                {{ item.label }}
              </el-radio-button>
            </el-radio-group>
          </div>

          <el-table
            :data="commentTableRows"
            stripe
            size="small"
            class="biz-data-table comment-table"
            :empty-text="'暂无记录。点击底行可新增。'"
            row-key="id"
          >
            <!-- @vue-generic {DrawingReviewComment} -->
            <el-table-column prop="commentStage" label="阶段" width="88" align="center" class-name="tag-column">
              <template #default="{ row }">
                <el-popover
                  :visible="isCellEditing(row, 'commentStage')"
                  placement="bottom"
                  :width="120"
                  trigger="click"
                  :show-arrow="false"
                  popper-class="comment-cell-popper"
                  @update:visible="(visible: boolean) => handleCellPopoverToggle(visible, row, 'commentStage')"
                >
                  <template #reference>
                    <button type="button" class="comment-cell-trigger" @click.stop>
                      <span
                        v-if="isDraftRow(row) && !draftPrimed"
                        class="text-muted"
                      >点击添加</span>
                      <el-tag v-else size="small" class="cell-tag cell-tag--clickable">
                        {{
                          isDraftRow(row)
                            ? DrawingReviewForm.STAGE_LABELS[commentForm.commentStage]
                            : DrawingReviewForm.STAGE_LABELS[row.commentStage]
                        }}
                      </el-tag>
                    </button>
                  </template>
                  <div v-if="isCellEditing(row, 'commentStage')" class="comment-cell-editor" @click.stop>
                    <el-select
                      v-model="commentForm.commentStage"
                      size="small"
                      style="width: 100%"
                      :teleported="false"
                      @change="onInlineSelectCommit"
                    >
                      <el-option label="校对" value="proof" />
                      <el-option label="审核" value="audit" />
                    </el-select>
                  </div>
                </el-popover>
              </template>
            </el-table-column>
            <!-- @vue-generic {DrawingReviewComment} -->
            <el-table-column prop="commentKind" label="意见类型" width="90" class-name="text-column">
              <template #default="{ row }">
                <el-popover
                  :visible="isCellEditing(row, 'commentKind')"
                  placement="bottom-start"
                  :width="160"
                  trigger="click"
                  :show-arrow="false"
                  popper-class="comment-cell-popper"
                  @update:visible="(visible: boolean) => handleCellPopoverToggle(visible, row, 'commentKind')"
                >
                  <template #reference>
                    <button
                      type="button"
                      class="comment-cell-trigger"
                      :class="{
                        'is-empty':
                          (isDraftRow(row) && !draftPrimed) ||
                          !DrawingReviewForm.KIND_LABELS[
                            isDraftRow(row) ? commentForm.commentKind : row.commentKind
                          ],
                      }"
                      @click.stop
                    >
                      <template v-if="isDraftRow(row) && !draftPrimed">点击添加</template>
                      <template v-else>
                        {{
                          DrawingReviewForm.KIND_LABELS[
                            isDraftRow(row) ? commentForm.commentKind : row.commentKind
                          ] || '-'
                        }}
                      </template>
                    </button>
                  </template>
                  <div v-if="isCellEditing(row, 'commentKind')" class="comment-cell-editor" @click.stop>
                    <el-select
                      v-model="commentForm.commentKind"
                      size="small"
                      style="width: 100%"
                      :teleported="false"
                      @change="onInlineSelectCommit"
                    >
                      <el-option
                        v-for="item in kindOptions"
                        :key="item.value"
                        :label="item.label"
                        :value="item.value"
                      />
                    </el-select>
                  </div>
                </el-popover>
              </template>
            </el-table-column>
            <!-- @vue-generic {DrawingReviewComment} -->
            <el-table-column prop="locationRef" label="图纸页码" width="90" class-name="text-column">
              <template #default="{ row }">
                <el-popover
                  :visible="isCellEditing(row, 'locationRef')"
                  placement="bottom-start"
                  :width="220"
                  trigger="click"
                  :show-arrow="false"
                  popper-class="comment-cell-popper"
                  @update:visible="(visible: boolean) => handleCellPopoverToggle(visible, row, 'locationRef')"
                >
                  <template #reference>
                    <button
                      type="button"
                      class="comment-cell-trigger"
                      :class="{
                        'is-empty':
                          (isDraftRow(row) && !draftPrimed) ||
                          !locationCellText(row) ||
                          locationCellText(row) === '-',
                      }"
                      @click.stop
                    >
                      <template v-if="isDraftRow(row) && !draftPrimed">点击添加</template>
                      <template v-else>{{ locationCellText(row) || '-' }}</template>
                    </button>
                  </template>
                  <div v-if="isCellEditing(row, 'locationRef')" class="comment-cell-editor inline-stack" @click.stop>
                    <el-input
                      v-if="cellKindIsDrawing(row)"
                      v-model="commentForm.locationRef"
                      size="small"
                      placeholder="如：3 或 3-5"
                      @keydown.enter.prevent="handleCellPopoverHide(row, 'locationRef')"
                    />
                    <template v-else>
                      <el-input
                        v-model="commentForm.targetName"
                        size="small"
                        :placeholder="DrawingReviewForm.targetNameLabel(commentForm.commentKind)"
                      />
                      <el-input
                        v-model="commentForm.locationRef"
                        size="small"
                        :placeholder="DrawingReviewForm.locationLabel(commentForm.commentKind)"
                        @keydown.enter.prevent="handleCellPopoverHide(row, 'locationRef')"
                      />
                    </template>
                  </div>
                </el-popover>
              </template>
            </el-table-column>
            <!-- @vue-generic {DrawingReviewComment} -->
            <el-table-column prop="content" label="意见内容" min-width="220" class-name="text-column">
              <template #default="{ row }">
                <el-popover
                  :visible="isCellEditing(row, 'content')"
                  placement="bottom-start"
                  :width="320"
                  trigger="click"
                  :show-arrow="false"
                  popper-class="comment-cell-popper"
                  @update:visible="(visible: boolean) => handleCellPopoverToggle(visible, row, 'content')"
                >
                  <template #reference>
                    <button
                      type="button"
                      class="comment-cell-trigger"
                      :class="{
                        'is-empty':
                          (isDraftRow(row) && !draftPrimed) || !contentCellText(row),
                      }"
                      :title="
                        contentTooltipRowId === row.id ? contentCellTooltip(row) : undefined
                      "
                      @mouseenter="onContentCellEnter(row, $event.currentTarget)"
                      @mouseleave="onContentCellLeave"
                      @click.stop="hideContentTooltip"
                    >
                      <template v-if="isDraftRow(row) && !draftPrimed">点击添加</template>
                      <template v-else>
                        {{ contentCellText(row) || (isDraftRow(row) ? '点击编辑' : '-') }}
                      </template>
                    </button>
                  </template>
                  <div v-if="isCellEditing(row, 'content')" class="comment-cell-editor" @click.stop>
                    <el-input
                      v-model="commentForm.content"
                      type="textarea"
                      :rows="4"
                      size="small"
                      placeholder="填写本页/本处的校对或审核意见"
                    />
                  </div>
                </el-popover>
              </template>
            </el-table-column>
            <!-- @vue-generic {DrawingReviewComment} -->
            <el-table-column prop="images" label="截图" width="148" class-name="tag-column">
              <template #default="{ row }">
                <div class="comment-thumb-cell">
                  <div v-if="commentCellThumbs(row).length" class="comment-thumbs" @click.stop>
                    <button
                      v-for="(thumb, index) in commentCellThumbs(row).slice(0, 3)"
                      :key="thumb.key"
                      type="button"
                      class="comment-thumb-btn"
                      @click.stop="openCommentThumbViewer(row, index)"
                    >
                      <img :src="thumb.url" alt="" class="comment-thumb" />
                    </button>
                    <span
                      v-if="commentCellThumbs(row).length > 3"
                      class="comment-thumb-more"
                    >
                      +{{ commentCellThumbs(row).length - 3 }}
                    </span>
                  </div>
                  <el-popover
                    :visible="isCellEditing(row, 'images')"
                    placement="bottom-start"
                    :width="300"
                    trigger="click"
                    :show-arrow="false"
                    popper-class="comment-cell-popper"
                    @update:visible="(visible: boolean) => handleCellPopoverToggle(visible, row, 'images')"
                  >
                    <template #reference>
                      <button
                        type="button"
                        class="comment-cell-trigger comment-thumb-upload-trigger"
                        :class="{
                          'is-empty': !commentCellThumbs(row).length,
                        }"
                        @click.stop
                      >
                        <span class="text-muted">
                          {{
                            isDraftRow(row) && !draftPrimed
                              ? '点击添加'
                              : commentCellThumbs(row).length
                                ? '上传'
                                : isDraftRow(row)
                                  ? '点击上传'
                                  : '-'
                          }}
                        </span>
                      </button>
                    </template>
                    <div
                      v-if="isCellEditing(row, 'images')"
                      class="comment-cell-editor inline-upload"
                      tabindex="0"
                      @click.stop
                      @paste.stop="handleCommentPaste"
                    >
                      <div v-if="row.images?.length" class="comment-images">
                        <button
                          v-for="(image, index) in row.images"
                          :key="image.id"
                          type="button"
                          class="comment-image-btn"
                          @click.stop="
                            openImageViewer(
                              row.images.map((item) => imageSrc(item.url)),
                              index,
                            )
                          "
                        >
                          <img :src="imageSrc(image.url)" alt="" class="comment-image" />
                        </button>
                      </div>
                      <el-upload
                        v-model:file-list="commentFiles"
                        list-type="picture-card"
                        :auto-upload="false"
                        accept="image/*"
                        multiple
                        class="comment-upload"
                        :on-preview="(file) => previewUploadFile(file, commentFiles)"
                      >
                        <span>+</span>
                      </el-upload>
                      <div class="paste-hint">支持点击上传，或 Ctrl+V 粘贴剪切板截图</div>
                      <el-button
                        v-if="!isDraftRow(row)"
                        type="primary"
                        size="small"
                        :loading="commentSaving"
                        @click.stop="commitExistingCellEdit"
                      >
                        完成
                      </el-button>
                    </div>
                  </el-popover>
                </div>
              </template>
            </el-table-column>
            <!-- @vue-generic {DrawingReviewComment} -->
            <el-table-column label="记录人" width="100" show-overflow-tooltip class-name="text-column">
              <template #default="{ row }">
                {{ isDraftRow(row) ? '-' : row.authorName || '未署名' }}
              </template>
            </el-table-column>
            <!-- @vue-generic {DrawingReviewComment} -->
            <el-table-column label="时间" width="160" show-overflow-tooltip class-name="text-column">
              <template #default="{ row }">
                {{ isDraftRow(row) && !draftPrimed ? '' : row.createdAt || '-' }}
              </template>
            </el-table-column>
            <!-- @vue-generic {DrawingReviewComment} -->
            <el-table-column label="操作" width="140" fixed="right" align="center">
              <template #default="{ row }">
                <template v-if="isDraftRow(row)">
                  <template v-if="draftPrimed">
                    <el-button
                      link
                      type="primary"
                      :loading="commentSaving"
                      @click.stop="submitDraftComment"
                    >
                      保存
                    </el-button>
                    <el-button link :disabled="commentSaving" @click.stop="resetDraftPlaceholder">
                      取消
                    </el-button>
                  </template>
                  <span v-else class="text-muted">点击添加</span>
                </template>
                <template v-else>
                  <el-button link type="primary" @click.stop="openCommentEditDialog(row)">
                    修改
                  </el-button>
                  <el-button
                    link
                    type="danger"
                    :disabled="draftPrimed"
                    @click.stop="removeComment(row.id)"
                  >
                    删除
                  </el-button>
                </template>
              </template>
            </el-table-column>
          </el-table>
        </template>
      </div>
    </el-drawer>

    <el-dialog
      v-model="commentDialogVisible"
      title="编辑意见"
      width="560px"
      destroy-on-close
      append-to-body
      @closed="resetCommentDialog"
    >
      <el-form label-width="88px" class="comment-edit-dialog">
        <el-form-item label="阶段">
          <el-radio-group v-model="dialogForm.commentStage">
            <el-radio-button label="proof">校对</el-radio-button>
            <el-radio-button label="audit">审核</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="意见类型">
          <el-select v-model="dialogForm.commentKind" style="width: 100%">
            <el-option
              v-for="item in kindOptions"
              :key="item.value"
              :label="item.label"
              :value="item.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item
          v-if="isDialogDrawingKind"
          label="图纸页数"
          :required="DrawingReviewForm.requiresDrawingPage(dialogForm.commentKind)"
        >
          <el-input v-model="dialogForm.locationRef" placeholder="如：3 或 3-5" />
        </el-form-item>
        <template v-else>
          <el-form-item :label="DrawingReviewForm.targetNameLabel(dialogForm.commentKind)">
            <el-input
              v-model="dialogForm.targetName"
              :placeholder="
                dialogForm.commentKind === 'detail_drawing'
                  ? '加工详图'
                  : detail?.drawingSetName || ''
              "
            />
          </el-form-item>
          <el-form-item :label="DrawingReviewForm.locationLabel(dialogForm.commentKind)">
            <el-input v-model="dialogForm.locationRef" />
          </el-form-item>
        </template>
        <el-form-item label="意见内容" required>
          <el-input
            v-model="dialogForm.content"
            type="textarea"
            :rows="4"
            placeholder="填写本页/本处的校对或审核意见"
          />
        </el-form-item>
        <el-form-item label="截图">
          <div class="inline-upload" tabindex="0" @paste.stop="handleCommentPaste">
            <div v-if="dialogExistingImages.length" class="comment-images">
              <button
                v-for="(image, index) in dialogExistingImages"
                :key="image.id"
                type="button"
                class="comment-image-btn"
                @click.stop="
                  openImageViewer(
                    dialogExistingImages.map((item) => imageSrc(item.url)),
                    index,
                  )
                "
              >
                <img :src="imageSrc(image.url)" alt="" class="comment-image" />
              </button>
            </div>
            <el-upload
              v-model:file-list="dialogFiles"
              list-type="picture-card"
              :auto-upload="false"
              accept="image/*"
              multiple
              class="comment-upload"
              :on-preview="(file) => previewUploadFile(file, dialogFiles)"
            >
              <span>+</span>
            </el-upload>
            <div class="paste-hint">支持点击上传，或 Ctrl+V 粘贴剪切板截图</div>
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="commentDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="dialogSaving" @click="submitCommentDialog">
          保存
        </el-button>
      </template>
    </el-dialog>

    <el-image-viewer
      v-if="imageViewerVisible"
      :url-list="imageViewerList"
      :initial-index="imageViewerIndex"
      teleported
      @close="closeImageViewer"
    />
  </el-card>
</template>

<style scoped>
.page-tip {
  font-size: 12px;
  font-weight: 400;
  line-height: 1.2;
  color: var(--el-text-color-secondary);
}

.review-table {
  font-size: 12px;
}

.review-table :deep(.el-table__header .cell),
.review-table :deep(.el-table__body .cell) {
  font-size: 12px;
}

.review-table :deep(.el-table__row) {
  cursor: pointer;
}

.drawer-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding-right: 12px;
}

.drawer-title__actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.detail-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.detail-body--expanded {
  gap: 10px;
}

.detail-meta-compact {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 10px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  background: var(--el-fill-color-blank);
}

.detail-meta-compact__grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 4px 14px;
  font-size: 12px;
  line-height: 1.35;
}

.meta-item {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.meta-item--wide {
  grid-column: span 3;
}

.meta-label {
  flex-shrink: 0;
  color: var(--el-text-color-secondary);
}

.meta-value {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--el-text-color-primary);
}

.process-panel--compact {
  gap: 8px 16px;
  padding-top: 2px;
  border-top: 1px dashed var(--el-border-color-lighter);
}

.comment-table {
  width: 100%;
}

.comment-table :deep(.el-popover__reference),
.comment-table :deep(.el-tooltip__trigger) {
  display: flex !important;
  align-items: center;
  width: 100%;
  max-width: 100%;
  height: 100%;
}

.comment-edit-dialog {
  padding-right: 8px;
}

.section-title {
  font-weight: 600;
  margin-top: 4px;
}

.process-panel {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 20px;
  align-items: center;
}

.process-panel__item {
  display: flex;
  align-items: center;
  gap: 8px;
}

.process-panel__label {
  font-size: 13px;
  color: var(--el-text-color-regular);
  white-space: nowrap;
}

.comment-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
}

.comment-cell-trigger {
  display: flex;
  align-items: center;
  width: 100%;
  height: var(--biz-table-row-height, 35px);
  padding: 0 2px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--el-text-color-regular);
  font-size: 13px;
  line-height: var(--biz-table-row-height, 35px);
  text-align: left;
  cursor: pointer;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.comment-cell-trigger:hover {
  background: var(--el-fill-color-light);
}

.comment-cell-trigger.is-empty {
  color: var(--el-text-color-placeholder);
}

.inline-stack {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.inline-upload {
  display: flex;
  flex-direction: column;
  gap: 6px;
  outline: none;
}

.paste-hint {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  line-height: 1.3;
}

.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

.comment-thumb-cell {
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
  min-width: 0;
  height: 100%;
}

.comment-thumbs {
  display: flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
}

.comment-thumb-btn,
.comment-image-btn {
  padding: 0;
  border: none;
  background: transparent;
  cursor: zoom-in;
  line-height: 0;
}

.comment-thumb {
  display: block;
  width: 28px;
  height: 28px;
  border-radius: 3px;
  object-fit: cover;
}

.comment-thumb-more {
  font-size: 11px;
  color: var(--el-text-color-secondary);
  line-height: 1;
}

.comment-thumb-upload-trigger {
  flex: 1;
  min-width: 0;
  width: auto !important;
}

.comment-images {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.comment-image {
  display: block;
  width: 48px;
  height: 48px;
  border-radius: 4px;
  object-fit: cover;
}

.comment-upload :deep(.el-upload--picture-card),
.comment-upload :deep(.el-upload-list--picture-card .el-upload-list__item) {
  width: 48px;
  height: 48px;
}

.comment-upload :deep(.el-upload--picture-card) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
</style>

<style>
.comment-cell-popper.el-popover.el-popper {
  padding: 8px;
  box-shadow: var(--el-box-shadow-light);
  border: 1px solid var(--el-border-color-light);
}

.comment-cell-popper .comment-cell-editor {
  min-width: 0;
}

.comment-cell-popper .el-input__wrapper {
  min-height: 24px;
  box-shadow: 0 0 0 1px var(--el-input-hover-border-color) inset;
}

.comment-cell-popper .el-select .el-input__wrapper {
  min-height: 24px;
}

</style>
