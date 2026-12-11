<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { DeleteFilled, Plus } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox, type FormInstance, type UploadFile, type UploadUserFile } from 'element-plus'
import {
  createUploadFilesFromClipboard,
  extractClipboardImageFiles,
  revokeUploadObjectUrls,
} from '@/utils/clipboardImages'
import {
  copyProject,
  deleteProjectRemarkImage,
  fetchProjectList,
  readRemarkImageAsBase64,
  splitProject,
  updateProject,
  uploadProjectRemarkImages,
} from '@/api/projects'
import { fetchPersonnelList } from '@/api/personnel'
import { fetchSystemConfig } from '@/api/system'
import PersonnelAssignSelect from '@/components/biz/PersonnelAssignSelect.vue'
import ProjectDetailWorkflowPanel from '@/components/biz/ProjectDetailWorkflowPanel.vue'
import ProjectDesignWorkflowPanel from '@/components/biz/ProjectDesignWorkflowPanel.vue'
import ProjectTileLayoutWorkflowPanel from '@/components/biz/ProjectTileLayoutWorkflowPanel.vue'
import ProjectFloorDeckLayoutWorkflowPanel from '@/components/biz/ProjectFloorDeckLayoutWorkflowPanel.vue'
import ProjectContactFormSelect from '@/components/biz/ProjectContactFormSelect.vue'
import TagSelect from '@/components/biz/TagSelect.vue'
import {
  DesignWorkflowForm,
  DetailWorkflowForm,
  FloorDeckLayoutWorkflowForm,
  ProjectForm,
  TileLayoutWorkflowForm,
} from '@/models/biz/project'
import { ProjectWorkPath } from '@/models/biz/ProjectWorkPath'
import { BusinessSystemConfig } from '@/models/biz'
import type { LocalWorkPathConfig } from '@/models/biz'
import type { PersonnelRecord } from '@/models/personnel'
import type {
  ProjectAssignee,
  ProjectNatureCode,
  ProjectRecord,
  ProjectRemarkImage,
} from '@/models/biz/project'
import type { SplitProjectResult } from '@/api/projects'

const visible = defineModel<boolean>('visible', { default: false })

const props = defineProps<{
  record: ProjectRecord | null
}>()

const emit = defineEmits<{
  saved: [record: ProjectRecord, previousProjectNo?: string]
  split: [result: SplitProjectResult]
}>()

type DialogMode = 'edit' | 'copy'

const submitting = ref(false)
const splitting = ref(false)
const uploadingRemarkImages = ref(false)
const dialogMode = ref<DialogMode>('edit')
const copySourceNo = ref<string | null>(null)
const activeTab = ref<'basic' | 'localPath' | 'workflow'>('basic')
const formRef = ref<FormInstance>()
const form = reactive(ProjectForm.createEmptyForm())
const naturesSnapshot = ref<ProjectNatureCode[]>([])
const formRules = ProjectForm.FORM_RULES
const statusFormOptions = ProjectForm.STATUS_FORM_OPTIONS
const natureOptions = ProjectForm.NATURE_OPTIONS
const structureTypeOptions = ProjectForm.STRUCTURE_TYPE_OPTIONS
const personnelOptions = ref<PersonnelRecord[]>([])
const editingAssignedPersonnel = ref<ProjectAssignee[]>([])
const existingRemarkImages = ref<ProjectRemarkImage[]>([])
const removedRemarkImageIds = ref<string[]>([])
const remarkUploadFileList = ref<UploadUserFile[]>([])
const localWorkPathConfig = ref<LocalWorkPathConfig>({
  ...BusinessSystemConfig.LOCAL_WORK_PATH,
})
const maxRemarkImages = ProjectForm.MAX_REMARK_IMAGES
const remarkImageUploadLimit = computed(() =>
  Math.max(0, maxRemarkImages - existingRemarkImages.value.length),
)

const designWorkPathPreview = computed(() =>
  ProjectForm.buildLocalWorkPathFull(form.designWorkPath, localWorkPathConfig.value),
)
const detailWorkPathPreview = computed(() =>
  ProjectForm.buildLocalWorkPathFull(form.detailWorkPath, localWorkPathConfig.value),
)

const dialogTitle = computed(() => {
  if (dialogMode.value === 'copy') return '复制为新项目'
  if (props.record) {
    return `编辑项目 · ${ProjectForm.getDisplayProjectNo(props.record)}`
  }
  return '编辑项目'
})

const currentRecord = ref<ProjectRecord | null>(null)
const usesDetailWorkflow = computed(() =>
  DetailWorkflowForm.needsDetailWorkflow(form.natures),
)
const usesDesignWorkflow = computed(() =>
  DesignWorkflowForm.needsDesignWorkflow(form.natures),
)
const usesTileLayoutWorkflow = computed(() =>
  TileLayoutWorkflowForm.needsTileLayoutWorkflow(form.natures),
)
const usesFloorDeckLayoutWorkflow = computed(() =>
  FloorDeckLayoutWorkflowForm.needsFloorDeckLayoutWorkflow(form.natures),
)
/** 流程面板按表单当前项目性质显隐；未保存时也展示提示 */
const workflowDisplayRecord = computed(() => {
  if (!currentRecord.value) return null
  return {
    ...currentRecord.value,
    natures: [...form.natures],
  }
})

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
      isJiagongdan: currentRecord.value?.isJiagongdan ?? false,
      receivedDate: currentRecord.value?.receivedDate ?? form.plannedStartDate ?? '',
    },
    naturesSnapshot.value,
    localWorkPathConfig.value.pathPatterns,
  )
  form.designWorkPath = synced.designWorkPath
  form.detailWorkPath = synced.detailWorkPath
  form.localWorkPath = synced.localWorkPath
  naturesSnapshot.value = nextNatures
}

async function loadOptions() {
  try {
    personnelOptions.value = await fetchPersonnelList({ status: 'active' })
  } catch {
    personnelOptions.value = []
  }
  try {
    const systemConfig = await fetchSystemConfig()
    localWorkPathConfig.value = { ...systemConfig.localWorkPath }
  } catch {
    // 无系统配置权限时保留默认路径预览，不影响分配人员
  }
}

function resetRemarkImages(record: ProjectRecord | null) {
  revokeUploadObjectUrls(remarkUploadFileList.value)
  existingRemarkImages.value = (record?.remarkImages || []).map((item) => ({ ...item }))
  removedRemarkImageIds.value = []
  remarkUploadFileList.value = []
}

function resetForm(record: ProjectRecord | null) {
  dialogMode.value = 'edit'
  copySourceNo.value = null
  currentRecord.value = record ? ProjectForm.cloneRecord(record) : null
  if (!record) {
    Object.assign(form, ProjectForm.createEmptyForm())
    editingAssignedPersonnel.value = []
    naturesSnapshot.value = []
    resetRemarkImages(null)
    return
  }
  editingAssignedPersonnel.value = record.assignedPersonnel.map((person) => ({ ...person }))
  Object.assign(form, ProjectForm.createFormFromRecord(record))
  resetRemarkImages(record)
  syncNaturesSnapshot()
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
  if (!visible.value || remarkImageUploadLimit.value <= 0) return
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

watch(
  () => [visible.value, props.record] as const,
  ([open, record]) => {
    if (!open) {
      window.removeEventListener('paste', handleRemarkPaste)
      return
    }
    resetForm(record)
    void loadOptions()
    window.addEventListener('paste', handleRemarkPaste)
  },
)

onBeforeUnmount(() => {
  window.removeEventListener('paste', handleRemarkPaste)
  revokeUploadObjectUrls(remarkUploadFileList.value)
})

watch(
  () => [...form.natures],
  (natures) => {
    if (!natures.includes(ProjectForm.NATURE.DESIGN)) {
      form.designCompleted = false
    }
    if (!ProjectForm.hasDetailGroupNature({ natures })) {
      form.detailCompleted = false
    }
    if (!natures.includes(ProjectForm.NATURE.TILE_LAYOUT)) {
      form.tileLayoutCompleted = false
    }
    if (!natures.includes(ProjectForm.NATURE.FLOOR_DECK_LAYOUT)) {
      form.floorDeckLayoutCompleted = false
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

function handleClosed() {
  dialogMode.value = 'edit'
  copySourceNo.value = null
  activeTab.value = 'basic'
  currentRecord.value = null
  Object.assign(form, ProjectForm.createEmptyForm())
  naturesSnapshot.value = []
  editingAssignedPersonnel.value = []
  resetRemarkImages(null)
  formRef.value?.clearValidate()
}

function handleWorkflowUpdated(record: ProjectRecord) {
  currentRecord.value = ProjectForm.cloneRecord(record)
  form.designCompleted = record.designCompleted
  form.detailCompleted = record.detailCompleted
  form.tileLayoutCompleted = record.tileLayoutCompleted
  form.floorDeckLayoutCompleted = record.floorDeckLayoutCompleted
  form.status = record.status
  emit('saved', record)
}

async function openCopyMode() {
  if (!props.record) return
  dialogMode.value = 'copy'
  copySourceNo.value = props.record.projectNo
  try {
    const result = await fetchProjectList({ all: true })
    Object.assign(
      form,
      ProjectForm.createFormForCopy(
        props.record,
        result.list.map((item) => item.projectNo),
      ),
    )
    // 复制为新项目时不带原备注附图，可重新上传
    resetRemarkImages(null)
    syncNaturesSnapshot()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '加载项目列表失败')
  }
}

async function handleSplit() {
  if (!props.record) return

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
    const result = await splitProject(props.record.projectNo)
    emit('split', result)
    visible.value = false
    ElMessage.success(`已拆分：${result.original.projectNo}、${result.clone.projectNo}`)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '拆分项目失败')
  } finally {
    splitting.value = false
  }
}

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

async function handleSubmit() {
  if (!props.record) return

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
        tileLayoutCompleted: form.tileLayoutCompleted,
        floorDeckLayoutCompleted: form.floorDeckLayoutCompleted,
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
      const remarkImages = await syncRemarkImages(created.projectNo)
      emit('saved', { ...created, remark: form.remark.trim(), remarkImages })
      visible.value = false
      ElMessage.success(`已复制为新项目：${created.projectNo}`)
      return
    }

    const updated = await updateProject(props.record.projectNo, {
      projectNo: form.projectNo.trim(),
      name: form.name.trim(),
      status: form.status,
      designCompleted: form.designCompleted,
      detailCompleted: form.detailCompleted,
      tileLayoutCompleted: form.tileLayoutCompleted,
      floorDeckLayoutCompleted: form.floorDeckLayoutCompleted,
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
    emit(
      'saved',
      { ...updated, remark: form.remark.trim(), remarkImages },
      props.record.projectNo,
    )
    visible.value = false
    ElMessage.success('项目已更新')
  } catch (error) {
    ElMessage.error(
      error instanceof Error
        ? error.message
        : dialogMode.value === 'copy'
          ? '复制项目失败'
          : '更新项目失败',
    )
  } finally {
    submitting.value = false
    uploadingRemarkImages.value = false
  }
}
</script>

<template>
  <el-dialog
    v-model="visible"
    :title="dialogTitle"
    width="760px"
    top="4vh"
    destroy-on-close
    @closed="handleClosed"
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
              :display-project-no="ProjectForm.getDisplayProjectNo(currentRecord || { projectNo: form.projectNo, baseProjectNo: form.projectNo })"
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
          <el-form-item label="分配人员">
            <PersonnelAssignSelect
              v-model="form.assignedPersonnelIds"
              :personnel-options="personnelOptions"
              :extra-assignees="editingAssignedPersonnel"
              placeholder="从人员系统选择分配人员"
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

        <el-tab-pane label="本地路径" name="localPath">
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
            v-if="dialogMode === 'edit' && workflowDisplayRecord && usesDesignWorkflow"
            label="设计流程"
          >
            <ProjectDesignWorkflowPanel
              :record="workflowDisplayRecord"
              @updated="handleWorkflowUpdated"
            />
          </el-form-item>
          <el-form-item
            v-if="dialogMode === 'edit' && workflowDisplayRecord && usesDetailWorkflow"
            label="细化流程"
          >
            <ProjectDetailWorkflowPanel
              :record="workflowDisplayRecord"
              @updated="handleWorkflowUpdated"
            />
          </el-form-item>
          <el-form-item
            v-if="dialogMode === 'edit' && workflowDisplayRecord && usesTileLayoutWorkflow"
            label="排瓦流程"
          >
            <ProjectTileLayoutWorkflowPanel
              :record="workflowDisplayRecord"
              @updated="handleWorkflowUpdated"
            />
          </el-form-item>
          <el-form-item
            v-if="dialogMode === 'edit' && workflowDisplayRecord && usesFloorDeckLayoutWorkflow"
            label="排楼承板流程"
          >
            <ProjectFloorDeckLayoutWorkflowPanel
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
        <div v-if="dialogMode === 'edit' && record" class="project-dialog-footer__left">
          <el-button @click="openCopyMode">复制为新项目</el-button>
          <el-button :loading="splitting" @click="handleSplit">拆分项目</el-button>
        </div>
        <div class="project-dialog-footer__right">
          <el-button @click="visible = false">取消</el-button>
          <el-button
            type="primary"
            :loading="submitting || uploadingRemarkImages"
            @click="handleSubmit"
          >
            {{ dialogMode === 'edit' ? '保存' : '复制' }}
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
