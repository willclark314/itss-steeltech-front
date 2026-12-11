<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  saveDesignWorkflow,
  saveDetailWorkflow,
  saveFloorDeckLayoutWorkflow,
  saveTileLayoutWorkflow,
  updateProject,
} from '@/api/projects'
import {
  DesignWorkflowForm,
  DetailWorkflowForm,
  FloorDeckLayoutWorkflowForm,
  ProjectForm,
  TileLayoutWorkflowForm,
} from '@/models/biz/project'
import { MyProjectForm } from '@/models/portal/MyProjectForm'
import type {
  DesignPhaseStatus,
  DesignWorkflowEditForm,
  DetailWorkflowEditForm,
  FloorDeckLayoutPhaseStatus,
  FloorDeckLayoutWorkflowEditForm,
  ProjectRecord,
  ProjectStatus,
  TileLayoutPhaseStatus,
  TileLayoutWorkflowEditForm,
} from '@/models/biz/project'
import type { MyProjectFlowSegment, MyProjectFlowSegmentKind } from '@/models/portal/MyProjectForm'
import type { NatureProgressPhase } from '@/models/biz/project/ProjectForm'

const props = defineProps<{
  project: ProjectRecord
  personnelTeam?: string
  loadingKey?: string
  fullEditAccess?: boolean
}>()

const emit = defineEmits<{
  updated: [project: ProjectRecord]
  saving: [key: string]
  saved: [key: string]
}>()

const processPopoverVisible = ref(false)
const processSaving = ref(false)
const processForm = reactive({
  status: 'not_started' as ProjectStatus,
  plannedStartDate: '',
  plannedEndDate: '',
})

const designPopoverVisible = ref(false)
const designSaving = ref(false)
const designForm = reactive<DesignWorkflowEditForm>({
  designStatus: 'not_started',
  designStartedAt: '',
  designCompletedAt: '',
})

const detailPopoverVisible = ref(false)
const detailSaving = ref(false)
const detailForm = reactive<DetailWorkflowEditForm>({
  plateLayoutEnabled: true,
  modelingStatus: 'not_started',
  modelingStartedAt: '',
  modelingCompletedAt: '',
  drawingStatus: 'not_started',
  drawingStartedAt: '',
  drawingCompletedAt: '',
  plateLayoutStatus: 'not_applicable',
  plateLayoutStartedAt: '',
  plateLayoutCompletedAt: '',
})

const tilePopoverVisible = ref(false)
const tileSaving = ref(false)
const tileForm = reactive<TileLayoutWorkflowEditForm>({
  tileLayoutStatus: 'not_started',
  tileLayoutStartedAt: '',
  tileLayoutCompletedAt: '',
})

const floorDeckPopoverVisible = ref(false)
const floorDeckSaving = ref(false)
const floorDeckForm = reactive<FloorDeckLayoutWorkflowEditForm>({
  floorDeckLayoutStatus: 'not_started',
  floorDeckLayoutStartedAt: '',
  floorDeckLayoutCompletedAt: '',
})

const internalLoadingKey = ref('')

const effectiveLoadingKey = computed(() => props.loadingKey ?? internalLoadingKey.value)

const segments = computed(() =>
  props.fullEditAccess
    ? MyProjectForm.getAdminFlowSegments(props.project)
    : MyProjectForm.getFlowSegments(props.project, props.personnelTeam || ''),
)

const detailPhaseRows = computed(() =>
  DetailWorkflowForm.getEditablePhaseRows(detailForm),
)

function segmentKey(segment: MyProjectFlowSegment, index: number) {
  return `${segment.kind}:${segment.label}:${index}`
}

function isSegmentLoading(kind: MyProjectFlowSegmentKind) {
  return effectiveLoadingKey.value === `${props.project.projectNo}:${kind}`
}

function resetProcessForm() {
  processForm.status = props.project.status
  processForm.plannedStartDate = props.project.plannedStartDate || ''
  processForm.plannedEndDate = props.project.plannedEndDate || ''
}

function resetDesignForm() {
  if (!props.project.designWorkflow) return
  Object.assign(designForm, DesignWorkflowForm.createEditForm(props.project.designWorkflow))
}

function resetDetailForm() {
  if (!props.project.detailWorkflow) return
  Object.assign(detailForm, DetailWorkflowForm.createEditForm(props.project.detailWorkflow))
}

function resetTileForm() {
  if (!props.project.tileLayoutWorkflow) return
  Object.assign(tileForm, TileLayoutWorkflowForm.createEditForm(props.project.tileLayoutWorkflow))
}

function resetFloorDeckForm() {
  if (!props.project.floorDeckLayoutWorkflow) return
  Object.assign(
    floorDeckForm,
    FloorDeckLayoutWorkflowForm.createEditForm(props.project.floorDeckLayoutWorkflow),
  )
}

watch(
  () => [props.project.status, props.project.plannedStartDate, props.project.plannedEndDate],
  () => resetProcessForm(),
  { immediate: true },
)

watch(
  () => props.project.designWorkflow,
  () => resetDesignForm(),
  { immediate: true, deep: true },
)

watch(
  () => props.project.detailWorkflow,
  () => resetDetailForm(),
  { immediate: true, deep: true },
)

watch(
  () => props.project.tileLayoutWorkflow,
  () => resetTileForm(),
  { immediate: true, deep: true },
)

watch(
  () => props.project.floorDeckLayoutWorkflow,
  () => resetFloorDeckForm(),
  { immediate: true, deep: true },
)

async function saveProject(
  kind: MyProjectFlowSegmentKind,
  saver: () => Promise<ProjectRecord>,
  successMessage: string,
) {
  const key = `${props.project.projectNo}:${kind}`
  if (props.loadingKey === undefined) {
    internalLoadingKey.value = key
  } else {
    emit('saving', key)
  }
  try {
    const updated = await saver()
    emit('updated', updated)
    ElMessage.success(successMessage)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保存失败')
  } finally {
    if (props.loadingKey === undefined) {
      internalLoadingKey.value = ''
    } else {
      emit('saved', key)
    }
  }
}

async function handleProcessSave() {
  const payload = MyProjectForm.buildProcessEditPayload({
    status: processForm.status,
    plannedStartDate: processForm.plannedStartDate,
    plannedEndDate: processForm.plannedEndDate,
  })
  const unchanged =
    payload.status === props.project.status &&
    payload.plannedStartDate === (props.project.plannedStartDate || '') &&
    payload.plannedEndDate === (props.project.plannedEndDate || '')
  if (unchanged) {
    processPopoverVisible.value = false
    return
  }

  processSaving.value = true
  const processKey = `${props.project.projectNo}:process`
  if (props.loadingKey === undefined) {
    internalLoadingKey.value = processKey
  } else {
    emit('saving', processKey)
  }
  try {
    const updated = await updateProject(props.project.projectNo, payload)
    emit('updated', updated)
    processPopoverVisible.value = false
    ElMessage.success('流程信息已保存')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保存失败')
  } finally {
    processSaving.value = false
    if (props.loadingKey === undefined) {
      internalLoadingKey.value = ''
    } else {
      emit('saved', processKey)
    }
  }
}

function handleDesignStatusChange(status: DesignPhaseStatus) {
  DesignWorkflowForm.applyStatusChange(designForm, status)
}

async function handleDesignWorkflowSave() {
  if (!props.project.designWorkflow) return
  designSaving.value = true
  const designKey = `${props.project.projectNo}:design`
  if (props.loadingKey === undefined) {
    internalLoadingKey.value = designKey
  } else {
    emit('saving', designKey)
  }
  try {
    const updated = await saveDesignWorkflow(
      props.project.projectNo,
      DesignWorkflowForm.toSavePayload(designForm),
    )
    emit('updated', updated)
    designPopoverVisible.value = false
    ElMessage.success('设计流程已保存')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保存设计流程失败')
  } finally {
    designSaving.value = false
    if (props.loadingKey === undefined) {
      internalLoadingKey.value = ''
    } else {
      emit('saved', designKey)
    }
  }
}

async function handleSimpleDetailProgressChange(phase: NatureProgressPhase) {
  const currentPhase =
    ProjectForm.getNatureProgressPhase(props.project, ProjectForm.NATURE.DETAIL) ?? 'not_started'
  if (phase === currentPhase) return
  await saveProject(
    'detail',
    () =>
      updateProject(
        props.project.projectNo,
        MyProjectForm.buildSimpleDetailProgressPayload(phase),
      ),
    '细化进度已保存',
  )
}

function handlePlateLayoutEnabledChange(value: string | number | boolean) {
  DetailWorkflowForm.applyPlateLayoutEnabledChange(detailForm, Boolean(value))
}

function handleDetailStatusChange(
  row: (typeof detailPhaseRows.value)[number],
  status: DetailWorkflowEditForm[typeof row.statusKey],
) {
  detailForm[row.statusKey] = status
  // 调图起止按日独立填写，不随状态切换自动清空
  if (row.key === 'drawing') return
  if (status === 'not_started' || status === 'not_applicable') {
    detailForm[row.startedAtKey] = ''
    detailForm[row.completedAtKey] = ''
  } else if (status === 'in_progress') {
    detailForm[row.completedAtKey] = ''
  }
}

async function handleDetailWorkflowSave() {
  if (!props.project.detailWorkflow) return
  detailSaving.value = true
  const detailKey = `${props.project.projectNo}:detail`
  if (props.loadingKey === undefined) {
    internalLoadingKey.value = detailKey
  } else {
    emit('saving', detailKey)
  }
  try {
    const updated = await saveDetailWorkflow(
      props.project.projectNo,
      DetailWorkflowForm.toSavePayload(detailForm),
    )
    emit('updated', updated)
    detailPopoverVisible.value = false
    ElMessage.success('细化流程已保存')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保存细化流程失败')
  } finally {
    detailSaving.value = false
    if (props.loadingKey === undefined) {
      internalLoadingKey.value = ''
    } else {
      emit('saved', detailKey)
    }
  }
}

function handleTileStatusChange(status: TileLayoutPhaseStatus) {
  TileLayoutWorkflowForm.applyStatusChange(tileForm, status)
}

async function handleTileWorkflowSave() {
  if (!props.project.tileLayoutWorkflow) return
  tileSaving.value = true
  const tileKey = `${props.project.projectNo}:tile`
  if (props.loadingKey === undefined) {
    internalLoadingKey.value = tileKey
  } else {
    emit('saving', tileKey)
  }
  try {
    const updated = await saveTileLayoutWorkflow(
      props.project.projectNo,
      TileLayoutWorkflowForm.toSavePayload(tileForm),
    )
    emit('updated', updated)
    tilePopoverVisible.value = false
    ElMessage.success('排瓦流程已保存')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保存排瓦流程失败')
  } finally {
    tileSaving.value = false
    if (props.loadingKey === undefined) {
      internalLoadingKey.value = ''
    } else {
      emit('saved', tileKey)
    }
  }
}

function handleFloorDeckStatusChange(status: FloorDeckLayoutPhaseStatus) {
  FloorDeckLayoutWorkflowForm.applyStatusChange(floorDeckForm, status)
}

async function handleFloorDeckWorkflowSave() {
  if (!props.project.floorDeckLayoutWorkflow) return
  floorDeckSaving.value = true
  const floorDeckKey = `${props.project.projectNo}:floorDeck`
  if (props.loadingKey === undefined) {
    internalLoadingKey.value = floorDeckKey
  } else {
    emit('saving', floorDeckKey)
  }
  try {
    const updated = await saveFloorDeckLayoutWorkflow(
      props.project.projectNo,
      FloorDeckLayoutWorkflowForm.toSavePayload(floorDeckForm),
    )
    emit('updated', updated)
    floorDeckPopoverVisible.value = false
    ElMessage.success('排楼承板流程已保存')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保存排楼承板流程失败')
  } finally {
    floorDeckSaving.value = false
    if (props.loadingKey === undefined) {
      internalLoadingKey.value = ''
    } else {
      emit('saved', floorDeckKey)
    }
  }
}
</script>

<template>
  <div class="flow-status-tag-list my-flow-status-cell">
    <template v-for="(segment, index) in segments" :key="segmentKey(segment, index)">
      <el-popover
        v-if="segment.kind === 'process' && segment.editable"
        v-model:visible="processPopoverVisible"
        placement="bottom-start"
        :width="320"
        trigger="click"
        popper-class="my-process-workflow-popover"
        @show="resetProcessForm"
      >
        <template #reference>
          <el-tag
            size="small"
            :type="segment.type"
            class="cell-tag cell-tag--clickable"
            :class="{ 'is-loading': isSegmentLoading('process') }"
            @click.stop
          >
            {{ segment.label }}
          </el-tag>
        </template>

        <div v-if="processPopoverVisible" class="my-process-workflow-editor" @click.stop>
          <div class="my-process-workflow-editor__title">项目流程</div>
          <el-select
            v-model="processForm.status"
            size="small"
            :disabled="processSaving"
            :teleported="false"
            style="width: 100%"
          >
            <el-option
              v-for="option in MyProjectForm.getProcessStatusOptions()"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
          <div class="my-process-workflow-editor__times">
            <div class="my-process-workflow-editor__time-field">
              <span>计划开始</span>
              <el-date-picker
                v-model="processForm.plannedStartDate"
                type="date"
                size="small"
                placeholder="选择计划开始日期"
                value-format="YYYY-MM-DD"
                format="YYYY-MM-DD"
                :disabled="processSaving"
                :teleported="false"
                style="width: 100%"
              />
            </div>
            <div class="my-process-workflow-editor__time-field">
              <span>计划完成</span>
              <el-date-picker
                v-model="processForm.plannedEndDate"
                type="date"
                size="small"
                placeholder="选择计划完成日期"
                value-format="YYYY-MM-DD"
                format="YYYY-MM-DD"
                :disabled="processSaving"
                :teleported="false"
                style="width: 100%"
              />
            </div>
          </div>
          <div class="my-process-workflow-editor__footer">
            <el-button size="small" @click="processPopoverVisible = false">取消</el-button>
            <el-button
              type="primary"
              size="small"
              :loading="processSaving"
              @click="handleProcessSave"
            >
              保存
            </el-button>
          </div>
        </div>
      </el-popover>

      <el-tag
        v-else-if="segment.kind === 'process'"
        size="small"
        :type="segment.type"
        class="cell-tag"
      >
        {{ segment.label }}
      </el-tag>

      <el-popover
        v-else-if="segment.kind === 'design' && segment.editable"
        v-model:visible="designPopoverVisible"
        placement="bottom-start"
        :width="320"
        trigger="click"
        popper-class="my-design-workflow-popover"
        @show="resetDesignForm"
      >
        <template #reference>
          <el-tag
            size="small"
            :type="segment.type"
            class="cell-tag cell-tag--clickable"
            :class="{ 'is-loading': isSegmentLoading('design') }"
            @click.stop
          >
            {{ segment.label }}
          </el-tag>
        </template>

        <div v-if="designPopoverVisible" class="my-design-workflow-editor" @click.stop>
          <div class="my-design-workflow-editor__title">设计流程</div>
          <el-select
            :model-value="designForm.designStatus"
            size="small"
            :disabled="designSaving"
            :teleported="false"
            style="width: 100%"
            @update:model-value="handleDesignStatusChange"
          >
            <el-option
              v-for="option in DesignWorkflowForm.STATUS_OPTIONS"
              :key="option"
              :label="DesignWorkflowForm.STATUS_LABELS[option]"
              :value="option"
            />
          </el-select>
          <div class="my-design-workflow-editor__times">
            <div class="my-design-workflow-editor__time-field">
              <span>开始日期</span>
              <el-date-picker
                v-model="designForm.designStartedAt"
                type="date"
                size="small"
                placeholder="选择开始日期"
                :value-format="DesignWorkflowForm.DATE_FORMAT"
                :format="DesignWorkflowForm.DATE_FORMAT"
                :disabled="
                  designSaving ||
                  !DesignWorkflowForm.isTimeFieldEnabled(designForm.designStatus, 'started')
                "
                :teleported="false"
                style="width: 100%"
              />
            </div>
            <div class="my-design-workflow-editor__time-field">
              <span>完成日期</span>
              <el-date-picker
                v-model="designForm.designCompletedAt"
                type="date"
                size="small"
                placeholder="选择完成日期"
                :value-format="DesignWorkflowForm.DATE_FORMAT"
                :format="DesignWorkflowForm.DATE_FORMAT"
                :disabled="
                  designSaving ||
                  !DesignWorkflowForm.isTimeFieldEnabled(designForm.designStatus, 'completed')
                "
                :teleported="false"
                style="width: 100%"
              />
            </div>
          </div>
          <div class="my-design-workflow-editor__footer">
            <el-button size="small" @click="designPopoverVisible = false">取消</el-button>
            <el-button
              type="primary"
              size="small"
              :loading="designSaving"
              @click="handleDesignWorkflowSave"
            >
              保存
            </el-button>
          </div>
        </div>
      </el-popover>

      <el-popover
        v-else-if="segment.kind === 'detail' && segment.editable && segment.usesDetailWorkflow"
        v-model:visible="detailPopoverVisible"
        placement="bottom-start"
        :width="400"
        trigger="click"
        popper-class="my-detail-workflow-popover"
        @show="resetDetailForm"
      >
        <template #reference>
          <el-tag
            size="small"
            :type="segment.type"
            class="cell-tag cell-tag--clickable"
            :class="{ 'is-loading': isSegmentLoading('detail') }"
            @click.stop
          >
            {{ segment.label }}
          </el-tag>
        </template>

        <div v-if="detailPopoverVisible" class="my-detail-workflow-editor" @click.stop>
          <div class="my-detail-workflow-editor__title">细化主流程</div>
          <div
            v-for="phase in detailPhaseRows"
            :key="phase.key"
            class="my-detail-workflow-editor__phase"
          >
            <div class="my-detail-workflow-editor__phase-head">
              <span>
                {{ phase.label }}
                <span v-if="phase.key === 'plate_layout'" class="my-detail-workflow-editor__sublabel">（钢板）</span>
              </span>
              <div class="my-detail-workflow-editor__phase-actions">
                <el-switch
                  v-if="phase.key === 'plate_layout'"
                  :model-value="detailForm.plateLayoutEnabled"
                  inline-prompt
                  active-text="启用"
                  inactive-text="关闭"
                  :disabled="detailSaving"
                  :teleported="false"
                  @update:model-value="handlePlateLayoutEnabledChange"
                />
                <el-tag
                  size="small"
                  :type="DetailWorkflowForm.getPhaseStatusMeta(detailForm[phase.statusKey]).type"
                >
                  {{ DetailWorkflowForm.getPhaseStatusMeta(detailForm[phase.statusKey]).label }}
                </el-tag>
              </div>
            </div>
            <el-select
              :model-value="detailForm[phase.statusKey]"
              size="small"
              :disabled="!phase.editable || detailSaving"
              :teleported="false"
              style="width: 100%"
              @update:model-value="(value) => handleDetailStatusChange(phase, value)"
            >
              <el-option
                v-for="option in phase.statusOptions"
                :key="option"
                :label="DetailWorkflowForm.STATUS_LABELS[option]"
                :value="option"
              />
            </el-select>
            <div class="my-detail-workflow-editor__times">
              <div class="my-detail-workflow-editor__time-field">
                <span>开始日期</span>
                <el-date-picker
                  v-model="detailForm[phase.startedAtKey]"
                  type="date"
                  size="small"
                  placeholder="选择开始日期"
                  :value-format="DetailWorkflowForm.DATE_FORMAT"
                  :format="DetailWorkflowForm.DATE_FORMAT"
                  :disabled="
                    !phase.editable ||
                    detailSaving ||
                    (phase.key !== 'drawing' &&
                      !DetailWorkflowForm.isTimeFieldEnabled(detailForm[phase.statusKey], 'started'))
                  "
                  :teleported="false"
                  style="width: 100%"
                />
              </div>
              <div class="my-detail-workflow-editor__time-field">
                <span>完成日期</span>
                <el-date-picker
                  v-model="detailForm[phase.completedAtKey]"
                  type="date"
                  size="small"
                  placeholder="选择完成日期"
                  :value-format="DetailWorkflowForm.DATE_FORMAT"
                  :format="DetailWorkflowForm.DATE_FORMAT"
                  :disabled="
                    !phase.editable ||
                    detailSaving ||
                    (phase.key !== 'drawing' &&
                      !DetailWorkflowForm.isTimeFieldEnabled(detailForm[phase.statusKey], 'completed'))
                  "
                  :teleported="false"
                  style="width: 100%"
                />
              </div>
            </div>
          </div>

          <div class="my-detail-workflow-editor__footer">
            <el-button size="small" @click="detailPopoverVisible = false">取消</el-button>
            <el-button
              type="primary"
              size="small"
              :loading="detailSaving"
              @click="handleDetailWorkflowSave"
            >
              保存
            </el-button>
          </div>
        </div>
      </el-popover>

      <el-dropdown
        v-else-if="segment.kind === 'detail' && segment.editable && !segment.usesDetailWorkflow"
        trigger="click"
        @command="handleSimpleDetailProgressChange"
      >
        <el-tag
          size="small"
          :type="segment.type"
          class="cell-tag cell-tag--clickable"
          :class="{ 'is-loading': isSegmentLoading('detail') }"
          @click.stop
        >
          {{ segment.label }}
        </el-tag>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item
              v-for="option in MyProjectForm.getSimpleDetailProgressOptions(project)"
              :key="option.value"
              :command="option.value"
              :disabled="option.selected"
            >
              {{ option.label }}
            </el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>

      <el-popover
        v-else-if="segment.kind === 'tile' && segment.editable"
        v-model:visible="tilePopoverVisible"
        placement="bottom-start"
        :width="320"
        trigger="click"
        popper-class="my-tile-workflow-popover"
        @show="resetTileForm"
      >
        <template #reference>
          <el-tag
            size="small"
            :type="segment.type"
            class="cell-tag cell-tag--clickable"
            :class="{ 'is-loading': isSegmentLoading('tile') }"
            @click.stop
          >
            {{ segment.label }}
          </el-tag>
        </template>

        <div v-if="tilePopoverVisible" class="my-tile-workflow-editor" @click.stop>
          <div class="my-tile-workflow-editor__title">排瓦流程</div>
          <el-select
            :model-value="tileForm.tileLayoutStatus"
            size="small"
            :disabled="tileSaving"
            :teleported="false"
            style="width: 100%"
            @update:model-value="handleTileStatusChange"
          >
            <el-option
              v-for="option in TileLayoutWorkflowForm.STATUS_OPTIONS"
              :key="option"
              :label="TileLayoutWorkflowForm.STATUS_LABELS[option]"
              :value="option"
            />
          </el-select>
          <div class="my-tile-workflow-editor__times">
            <div class="my-tile-workflow-editor__time-field">
              <span>开始日期</span>
              <el-date-picker
                v-model="tileForm.tileLayoutStartedAt"
                type="date"
                size="small"
                placeholder="选择开始日期"
                :value-format="TileLayoutWorkflowForm.DATE_FORMAT"
                :format="TileLayoutWorkflowForm.DATE_FORMAT"
                :disabled="
                  tileSaving ||
                  !TileLayoutWorkflowForm.isTimeFieldEnabled(tileForm.tileLayoutStatus, 'started')
                "
                :teleported="false"
                style="width: 100%"
              />
            </div>
            <div class="my-tile-workflow-editor__time-field">
              <span>完成日期</span>
              <el-date-picker
                v-model="tileForm.tileLayoutCompletedAt"
                type="date"
                size="small"
                placeholder="选择完成日期"
                :value-format="TileLayoutWorkflowForm.DATE_FORMAT"
                :format="TileLayoutWorkflowForm.DATE_FORMAT"
                :disabled="
                  tileSaving ||
                  !TileLayoutWorkflowForm.isTimeFieldEnabled(tileForm.tileLayoutStatus, 'completed')
                "
                :teleported="false"
                style="width: 100%"
              />
            </div>
          </div>
          <div class="my-tile-workflow-editor__footer">
            <el-button size="small" @click="tilePopoverVisible = false">取消</el-button>
            <el-button
              type="primary"
              size="small"
              :loading="tileSaving"
              @click="handleTileWorkflowSave"
            >
              保存
            </el-button>
          </div>
        </div>
      </el-popover>

      <el-popover
        v-else-if="segment.kind === 'floorDeck' && segment.editable"
        v-model:visible="floorDeckPopoverVisible"
        placement="bottom-start"
        :width="320"
        trigger="click"
        popper-class="my-floor-deck-workflow-popover"
        @show="resetFloorDeckForm"
      >
        <template #reference>
          <el-tag
            size="small"
            :type="segment.type"
            class="cell-tag cell-tag--clickable"
            :class="{ 'is-loading': isSegmentLoading('floorDeck') }"
            @click.stop
          >
            {{ segment.label }}
          </el-tag>
        </template>

        <div v-if="floorDeckPopoverVisible" class="my-tile-workflow-editor" @click.stop>
          <div class="my-tile-workflow-editor__title">排楼承板流程</div>
          <el-select
            :model-value="floorDeckForm.floorDeckLayoutStatus"
            size="small"
            :disabled="floorDeckSaving"
            :teleported="false"
            style="width: 100%"
            @update:model-value="handleFloorDeckStatusChange"
          >
            <el-option
              v-for="option in FloorDeckLayoutWorkflowForm.STATUS_OPTIONS"
              :key="option"
              :label="FloorDeckLayoutWorkflowForm.STATUS_LABELS[option]"
              :value="option"
            />
          </el-select>
          <div class="my-tile-workflow-editor__times">
            <div class="my-tile-workflow-editor__time-field">
              <span>开始日期</span>
              <el-date-picker
                v-model="floorDeckForm.floorDeckLayoutStartedAt"
                type="date"
                size="small"
                placeholder="选择开始日期"
                :value-format="FloorDeckLayoutWorkflowForm.DATE_FORMAT"
                :format="FloorDeckLayoutWorkflowForm.DATE_FORMAT"
                :disabled="
                  floorDeckSaving ||
                  !FloorDeckLayoutWorkflowForm.isTimeFieldEnabled(
                    floorDeckForm.floorDeckLayoutStatus,
                    'started',
                  )
                "
                :teleported="false"
                style="width: 100%"
              />
            </div>
            <div class="my-tile-workflow-editor__time-field">
              <span>完成日期</span>
              <el-date-picker
                v-model="floorDeckForm.floorDeckLayoutCompletedAt"
                type="date"
                size="small"
                placeholder="选择完成日期"
                :value-format="FloorDeckLayoutWorkflowForm.DATE_FORMAT"
                :format="FloorDeckLayoutWorkflowForm.DATE_FORMAT"
                :disabled="
                  floorDeckSaving ||
                  !FloorDeckLayoutWorkflowForm.isTimeFieldEnabled(
                    floorDeckForm.floorDeckLayoutStatus,
                    'completed',
                  )
                "
                :teleported="false"
                style="width: 100%"
              />
            </div>
          </div>
          <div class="my-tile-workflow-editor__footer">
            <el-button size="small" @click="floorDeckPopoverVisible = false">取消</el-button>
            <el-button
              type="primary"
              size="small"
              :loading="floorDeckSaving"
              @click="handleFloorDeckWorkflowSave"
            >
              保存
            </el-button>
          </div>
        </div>
      </el-popover>

      <el-tag
        v-else
        size="small"
        :type="segment.type"
        class="cell-tag"
      >
        {{ segment.label }}
      </el-tag>
    </template>
  </div>
</template>

<style scoped>
.my-flow-status-cell {
  flex-wrap: wrap;
}

.my-flow-status-cell .cell-tag.is-loading {
  opacity: 0.6;
  cursor: wait;
}

.my-detail-workflow-editor {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.my-detail-workflow-editor__title {
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.my-detail-workflow-editor__phase {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.my-detail-workflow-editor__phase-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  color: var(--el-text-color-regular);
}

.my-detail-workflow-editor__phase-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.my-detail-workflow-editor__sublabel {
  margin-left: 2px;
  color: var(--el-text-color-secondary);
}

.my-detail-workflow-editor__hint {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-text-color-secondary);
}

.my-detail-workflow-editor__times {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.my-detail-workflow-editor__time-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.my-detail-workflow-editor__footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.my-process-workflow-editor,
.my-design-workflow-editor,
.my-tile-workflow-editor {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.my-process-workflow-editor__title,
.my-design-workflow-editor__title,
.my-tile-workflow-editor__title {
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.my-process-workflow-editor__times,
.my-design-workflow-editor__times,
.my-tile-workflow-editor__times {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.my-process-workflow-editor__time-field,
.my-design-workflow-editor__time-field,
.my-tile-workflow-editor__time-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.my-process-workflow-editor__footer,
.my-design-workflow-editor__footer,
.my-tile-workflow-editor__footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>

<style>
.my-detail-workflow-popover,
.my-tile-workflow-popover,
.my-floor-deck-workflow-popover,
.my-process-workflow-popover,
.my-design-workflow-popover {
  overflow: visible;
}
</style>
