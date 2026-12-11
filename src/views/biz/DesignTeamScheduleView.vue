<script setup lang="ts">
import '@/styles/biz-page-card.css'
import '@/styles/project-no-info-message.css'
import { computed, defineAsyncComponent, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { fetchProjectList, updateProject } from '@/api/projects'
import {
  fetchDesignTeamMemberOrder,
  saveDesignTeamMemberOrder,
} from '@/api/designTeamSchedule'
import { fetchPersonnelList } from '@/api/personnel'
import OverflowTooltip from '@/components/biz/OverflowTooltip.vue'
import ProjectEditDialog from '@/components/biz/ProjectEditDialog.vue'
import {
  DesignTeamScheduleForm,
  ProjectForm,
} from '@/models/biz/project'
import type { ProjectRecord } from '@/models/biz/project'
import { canEditPage } from '@/utils/permission'
import { copyProjectNoAndShowInfo } from '@/utils/projectNoMessage'

/** 成员排班弹窗、日期/流程编辑控件按需加载，减轻排班页首屏体积 */
const DesignMemberScheduleDialog = defineAsyncComponent(
  () => import('@/components/biz/DesignMemberScheduleDialog.vue'),
)
const ProjectDateEditCell = defineAsyncComponent(
  () => import('@/components/biz/ProjectDateEditCell.vue'),
)
const ProjectFlowStatusEditCell = defineAsyncComponent(
  () => import('@/components/biz/ProjectFlowStatusEditCell.vue'),
)

type ProjectPlanDateField = 'plannedStartDate' | 'plannedEndDate' | 'actualEndDate'

const router = useRouter()
const canEditSchedule = computed(() => canEditPage('design-team-schedule'))
const canEditProject = computed(() => canEditPage('project'))

const DRAG_MIME = 'application/x-steeltech-project'
const MEMBER_DRAG_MIME = 'application/x-steeltech-design-member'
const MEMBER_REORDER_BODY_CLASS = 'is-design-member-reordering'
const MEMBER_REORDER_SOURCE_CLASS = 'is-source-member-drag'

let memberReorderSourceId: string | null = null

interface DragProjectPayload {
  projectNo: string
  sourcePersonnelId?: string
}

const loading = ref(false)
const saving = ref(false)
const keyword = ref('')
const includePaused = ref(false)
const includeCancelled = ref(false)
const includeAssigned = ref(false)
const dragOverMemberId = ref<string | null>(null)
const dragOverMemberReorderId = ref<string | null>(null)
const draggingProjectNo = ref<string | null>(null)
const draggingMemberId = ref<string | null>(null)

const editDialogVisible = ref(false)
const editingProject = ref<ProjectRecord | null>(null)
const savingDateKey = ref('')

const memberScheduleVisible = ref(false)
const memberSchedulePersonnelId = ref('')
const memberSchedulePersonnelName = ref('')
const memberScheduleDialogRef = ref<{
  replaceProject: (record: ProjectRecord, previousProjectNo?: string) => void
} | null>(null)

const allProjects = ref<ProjectRecord[]>([])
const designTeamMembers = ref(
  DesignTeamScheduleForm.filterDesignTeamMembers([]),
)

const unfinishedProjects = computed(() =>
  DesignTeamScheduleForm.filterUnfinishedDesignProjects(allProjects.value, {
    keyword: keyword.value,
    includePaused: includePaused.value,
    includeCancelled: includeCancelled.value,
    includeAssigned: includeAssigned.value,
  }),
)

const memberWorkloads = computed(() =>
  DesignTeamScheduleForm.buildMemberWorkloads(
    designTeamMembers.value,
    allProjects.value,
  ),
)

function getStatusMeta(status: ProjectRecord['status']) {
  return ProjectForm.STATUS_MAP[status]
}

function getProject(projectNo: string) {
  return allProjects.value.find((item) => item.projectNo === projectNo) ?? null
}

async function handleProjectNoClick(project: ProjectRecord) {
  await copyProjectNoAndShowInfo(router, {
    projectNo: project.projectNo,
    projectName: project.name,
    linkedProject: project,
  })
}

function handleFlowStatusUpdated(record: ProjectRecord) {
  replaceProject(record)
  memberScheduleDialogRef.value?.replaceProject(record)
}

function openEditDialog(project: ProjectRecord) {
  editingProject.value = project
  editDialogVisible.value = true
}

function openMemberSchedule(member: { personnelId: string; name: string }) {
  memberSchedulePersonnelId.value = member.personnelId
  memberSchedulePersonnelName.value = member.name
  memberScheduleVisible.value = true
}

function isPlanDateSaving(projectNo: string, field: ProjectPlanDateField) {
  return savingDateKey.value === `${projectNo}:${field}`
}

async function handlePlanDateChange(
  project: ProjectRecord,
  field: ProjectPlanDateField,
  value: string,
) {
  const savingKey = `${project.projectNo}:${field}`
  savingDateKey.value = savingKey
  try {
    const updated = await updateProject(project.projectNo, { [field]: value })
    replaceProject(updated)
    memberScheduleDialogRef.value?.replaceProject(updated)
    ElMessage.success('日期已保存')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保存日期失败')
  } finally {
    if (savingDateKey.value === savingKey) {
      savingDateKey.value = ''
    }
  }
}

function encodeDragPayload(payload: DragProjectPayload) {
  return JSON.stringify(payload)
}

function decodeDragPayload(event: DragEvent): DragProjectPayload | null {
  const raw =
    event.dataTransfer?.getData(DRAG_MIME) ||
    event.dataTransfer?.getData('application/json') ||
    event.dataTransfer?.getData('text/plain')
  if (!raw) return null

  try {
    const parsed = JSON.parse(raw) as DragProjectPayload
    if (!parsed?.projectNo) return null
    return parsed
  } catch {
    return null
  }
}

function handleProjectDragStart(
  event: DragEvent,
  projectNo: string,
  sourcePersonnelId?: string,
) {
  if (!canEditProject.value) return
  const payload: DragProjectPayload = { projectNo, sourcePersonnelId }
  event.dataTransfer?.setData(DRAG_MIME, encodeDragPayload(payload))
  event.dataTransfer?.setData('text/plain', projectNo)
  // copy：Ctrl 追加分配；move：转派
  event.dataTransfer!.effectAllowed = 'copyMove'
  draggingProjectNo.value = projectNo
}

function handleProjectDragEnd() {
  draggingProjectNo.value = null
  dragOverMemberId.value = null
}

function isMemberReorderDrag(event?: DragEvent) {
  if (memberReorderSourceId || draggingMemberId.value) return true
  return event?.dataTransfer?.types.includes(MEMBER_DRAG_MIME) ?? false
}

function clearMemberReorderDragState() {
  document.body.classList.remove(MEMBER_REORDER_BODY_CLASS)
  document.querySelectorAll(`.${MEMBER_REORDER_SOURCE_CLASS}`).forEach((element) => {
    element.classList.remove(MEMBER_REORDER_SOURCE_CLASS)
  })
}

function handleMemberCardDragStart(event: DragEvent, personnelId: string) {
  if (!canEditSchedule.value) return
  event.stopPropagation()
  memberReorderSourceId = personnelId
  event.dataTransfer?.setData(MEMBER_DRAG_MIME, personnelId)
  event.dataTransfer?.setData('text/plain', personnelId)
  event.dataTransfer!.effectAllowed = 'move'
  draggingMemberId.value = personnelId
  ;(event.currentTarget as HTMLElement)
    .closest('.member-card')
    ?.classList.add(MEMBER_REORDER_SOURCE_CLASS)
  document.body.classList.add(MEMBER_REORDER_BODY_CLASS)
}

function handleMemberCardDragEnd() {
  draggingMemberId.value = null
  dragOverMemberReorderId.value = null
  clearMemberReorderDragState()

  const sourceId = memberReorderSourceId
  if (!sourceId) return

  window.setTimeout(() => {
    if (memberReorderSourceId === sourceId) {
      memberReorderSourceId = null
    }
  }, 0)
}

function handleMemberDragOver(event: DragEvent, personnelId: string) {
  if (isMemberReorderDrag(event)) {
    if (draggingMemberId.value === personnelId) return
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer!.dropEffect = 'move'
    dragOverMemberReorderId.value = personnelId
    dragOverMemberId.value = null
    return
  }

  event.preventDefault()
  // Ctrl：追加到分配人员；否则转派
  event.dataTransfer!.dropEffect = event.ctrlKey ? 'copy' : 'move'
  dragOverMemberId.value = personnelId
  dragOverMemberReorderId.value = null
}

function handleMemberDragLeave(personnelId: string) {
  if (dragOverMemberId.value === personnelId) {
    dragOverMemberId.value = null
  }
  if (dragOverMemberReorderId.value === personnelId) {
    dragOverMemberReorderId.value = null
  }
}

async function reorderMemberCards(sourceId: string, targetId: string) {
  const nextMembers = DesignTeamScheduleForm.reorderMembers(
    designTeamMembers.value,
    sourceId,
    targetId,
  )
  if (nextMembers === designTeamMembers.value) return

  const previousMembers = designTeamMembers.value
  designTeamMembers.value = nextMembers

  try {
    await saveDesignTeamMemberOrder(nextMembers.map((item) => item.id))
  } catch {
    designTeamMembers.value = previousMembers
    ElMessage.error('保存人员顺序失败')
  }
}

async function loadData() {
  loading.value = true
  try {
    const [projectResult, personnel, memberOrderResult] = await Promise.all([
      fetchProjectList({ all: true }),
      fetchPersonnelList({ status: 'active' }),
      fetchDesignTeamMemberOrder().catch(() => ({ personnelIds: [] as string[] })),
    ])
    allProjects.value = projectResult.list
    const filteredMembers =
      DesignTeamScheduleForm.filterDesignTeamMembers(personnel)
    designTeamMembers.value = DesignTeamScheduleForm.applyMemberOrder(
      filteredMembers,
      memberOrderResult.personnelIds,
    )
  } catch {
    ElMessage.error('加载数据失败')
  } finally {
    loading.value = false
  }
}

function replaceProject(record: ProjectRecord, previousProjectNo?: string) {
  const lookupNo = previousProjectNo ?? record.projectNo
  const index = allProjects.value.findIndex(
    (item) => item.projectNo === lookupNo,
  )
  if (index >= 0) {
    allProjects.value[index] = record
    allProjects.value = [...allProjects.value]
  }
}

async function assignProjectToMember(
  payload: DragProjectPayload,
  targetPersonnelId: string,
  targetPersonnelName: string,
  append = false,
) {
  const project = getProject(payload.projectNo)
  if (!project) return

  const nextIds = DesignTeamScheduleForm.buildAssignmentAfterDrop(
    project,
    targetPersonnelId,
    payload.sourcePersonnelId,
    append,
  )
  if (!nextIds) return

  saving.value = true
  try {
    const updated = await updateProject(project.projectNo, {
      assignedPersonnelIds: nextIds,
    })
    replaceProject(updated)

    if (append) {
      ElMessage.success(
        `已将 ${targetPersonnelName} 添加到「${project.projectNo}」的分配人员`,
      )
      return
    }

    if (payload.sourcePersonnelId) {
      const sourceName =
        designTeamMembers.value.find((item) => item.id === payload.sourcePersonnelId)
          ?.name ?? '原负责人'
      ElMessage.success(
        `已将「${project.projectNo}」从 ${sourceName} 转分配给 ${targetPersonnelName}`,
      )
      return
    }

    ElMessage.success(`已将「${project.projectNo}」分配给 ${targetPersonnelName}`)
  } catch {
    ElMessage.error('分配失败')
  } finally {
    saving.value = false
  }
}

async function handleMemberDrop(
  event: DragEvent,
  targetPersonnelId: string,
  targetPersonnelName: string,
) {
  event.preventDefault()
  event.stopPropagation()

  const reorderSourceId =
    memberReorderSourceId ||
    (isMemberReorderDrag(event)
      ? event.dataTransfer?.getData(MEMBER_DRAG_MIME)
      : '') ||
    ''

  if (reorderSourceId) {
    if (!canEditSchedule.value) return
    dragOverMemberReorderId.value = null
    memberReorderSourceId = null
    draggingMemberId.value = null
    clearMemberReorderDragState()
    await reorderMemberCards(reorderSourceId, targetPersonnelId)
    return
  }

  dragOverMemberId.value = null

  const payload = decodeDragPayload(event)
  if (!payload || !canEditProject.value) return

  const append = event.ctrlKey
  await assignProjectToMember(
    payload,
    targetPersonnelId,
    targetPersonnelName,
    append,
  )
}

function handleProjectSaved(record: ProjectRecord, previousProjectNo?: string) {
  replaceProject(record, previousProjectNo)
  memberScheduleDialogRef.value?.replaceProject(record, previousProjectNo)
}

function handleProjectSplit({ original, clone }: { original: ProjectRecord; clone: ProjectRecord }) {
  replaceProject(original, editingProject.value?.projectNo)
  if (!allProjects.value.some((item) => item.projectNo === clone.projectNo)) {
    allProjects.value.push(clone)
  }
}

onMounted(() => {
  void loadData()
})
</script>

<template>
  <el-card v-loading="loading" shadow="never" class="biz-page-card design-schedule-card">
    <template #header>
      <div class="card-header">
        <div class="card-header__title">
          <span class="card-title">设计组排班</span>
          <span class="card-subtitle">
            拖拽项目到目标人员以分配/转派，按住 Ctrl 拖放则追加到分配人员；拖拽人员卡片标题栏可调整排列顺序；点击编辑按钮可修改属性
          </span>
        </div>
        <el-button :loading="loading" @click="loadData">刷新</el-button>
      </div>
    </template>

    <div class="design-schedule-layout">
      <section class="design-schedule-panel design-schedule-panel--left">
        <header class="panel-header">
          <div class="panel-header__main">
            <span class="panel-title">待排班设计项目</span>
            <el-tag size="small" type="info">{{ unfinishedProjects.length }} 项</el-tag>
          </div>
          <div class="panel-filters">
            <el-checkbox v-model="includePaused">含已暂停</el-checkbox>
            <el-checkbox v-model="includeCancelled">含已取消</el-checkbox>
            <el-checkbox v-model="includeAssigned">含已分配</el-checkbox>
          </div>
          <el-input
            v-model="keyword"
            clearable
            placeholder="搜索项目号、名称或负责人"
            class="panel-search"
          />
        </header>

        <div class="panel-body">
          <div v-if="unfinishedProjects.length" class="project-list">
            <div
              v-for="project in unfinishedProjects"
              :key="project.projectNo"
              class="project-item"
              :class="{
                'is-dragging': draggingProjectNo === project.projectNo,
              }"
              :draggable="canEditProject"
              @dragstart="handleProjectDragStart($event, project.projectNo)"
              @dragend="handleProjectDragEnd"
            >
              <div class="project-item__head">
                <span class="project-item__no">{{ ProjectForm.getDisplayProjectNo(project) }}</span>
                <div class="project-item__actions">
                  <el-tag size="small" :type="getStatusMeta(project.status).type">
                    {{ getStatusMeta(project.status).label }}
                  </el-tag>
                  <el-button
                    v-if="canEditProject"
                    type="primary"
                    link
                    size="small"
                    class="project-item__edit-btn"
                    title="编辑"
                    @click.stop="openEditDialog(project)"
                  >
                    <el-icon><EditPen /></el-icon>
                  </el-button>
                </div>
              </div>
              <div class="project-item__name">{{ project.name }}</div>
              <div class="project-item__meta">
                <span>负责人：{{ DesignTeamScheduleForm.formatAssignees(project) }}</span>
                <span
                  v-if="DesignTeamScheduleForm.isUnassigned(project) && project.receivedDate"
                >
                  收联系单时间：{{ project.receivedDate }}
                </span>
                <span v-if="project.plannedEndDate">计划完成：{{ project.plannedEndDate }}</span>
              </div>
            </div>
          </div>
          <el-empty v-else description="暂无符合条件的设计项目" :image-size="72" />
        </div>
      </section>

      <section class="design-schedule-panel design-schedule-panel--right">
        <header class="panel-header">
          <div class="panel-header__main">
            <span class="panel-title">设计组人员</span>
            <el-tag size="small" type="success">{{ memberWorkloads.length }} 人</el-tag>
          </div>
          <p class="panel-hint">
            拖入项目可分配或转派；按住 Ctrl 拖入则将该人员追加到分配人员；拖拽人员卡片标题栏可调整排列顺序
          </p>
        </header>

        <div class="panel-body">
          <div v-if="memberWorkloads.length" class="member-grid">
            <article
              v-for="member in memberWorkloads"
              :key="member.personnelId"
              class="member-card"
              :class="{
                'is-drop-target': dragOverMemberId === member.personnelId,
                'is-reorder-target': dragOverMemberReorderId === member.personnelId,
                'is-dragging-member': draggingMemberId === member.personnelId,
              }"
              @dragover.prevent="handleMemberDragOver($event, member.personnelId)"
              @dragleave="handleMemberDragLeave(member.personnelId)"
              @drop.prevent="handleMemberDrop($event, member.personnelId, member.name)"
            >
              <header
                class="member-card__header"
                :draggable="canEditSchedule"
                title="拖拽调整人员顺序"
                @dragstart.stop="handleMemberCardDragStart($event, member.personnelId)"
                @dragend.stop="handleMemberCardDragEnd"
              >
                <div class="member-card__identity">
                  <button
                    type="button"
                    class="member-card__name"
                    title="查看详细排班"
                    @mousedown.stop
                    @click.stop="openMemberSchedule(member)"
                  >
                    {{ member.name }}
                  </button>
                  <span v-if="member.position" class="member-card__position">
                    {{ member.position }}
                  </span>
                </div>
                <div class="member-card__header-actions">
                  <el-tag size="small" type="primary">{{ member.projects.length }} 项进行中</el-tag>
                  <el-icon class="member-card__drag-icon"><Rank /></el-icon>
                </div>
              </header>

              <ul v-if="member.projects.length" class="member-project-list">
                <li
                  v-for="project in member.projects"
                  :key="project.projectNo"
                  class="member-project-item"
                  :class="{
                    'is-dragging': draggingProjectNo === project.projectNo,
                  }"
                  :draggable="canEditProject"
                  @dragstart="
                    handleProjectDragStart($event, project.projectNo, member.personnelId)
                  "
                  @dragend="handleProjectDragEnd"
                >
                  <div class="member-project-item__main">
                    <button
                      type="button"
                      class="member-project-item__no"
                      title="点击复制项目号"
                      @mousedown.stop
                      @dragstart.stop.prevent
                      @click.stop="handleProjectNoClick(project)"
                    >
                      {{ ProjectForm.getDisplayProjectNo(project) }}
                    </button>
                    <OverflowTooltip
                      v-if="project.name"
                      :content="project.name"
                      placement="top"
                    >
                      <span class="member-project-item__name ellipsis-cell">{{ project.name }}</span>
                    </OverflowTooltip>
                    <span v-else class="member-project-item__name">-</span>
                    <div
                      class="member-project-item__flow"
                      @mousedown.stop
                      @dragstart.stop.prevent
                      @click.stop
                    >
                      <ProjectFlowStatusEditCell
                        v-if="canEditProject"
                        :project="project"
                        :personnel-team="DesignTeamScheduleForm.DESIGN_TEAM"
                        @updated="handleFlowStatusUpdated"
                      />
                      <div v-else class="member-project-item__flow-readonly">
                        <el-tag
                          v-for="item in ProjectForm.getFlowStatusItems(project)"
                          :key="item.label"
                          :type="item.type"
                          size="small"
                        >
                          {{ item.label }}
                        </el-tag>
                      </div>
                    </div>
                    <div
                      class="member-project-item__meta"
                      @mousedown.stop
                      @dragstart.stop.prevent
                    >
                      <div class="member-project-item__date">
                        <span class="member-project-item__date-label">计划开始</span>
                        <ProjectDateEditCell
                          :model-value="project.plannedStartDate"
                          :loading="isPlanDateSaving(project.projectNo, 'plannedStartDate')"
                          :disabled="!canEditProject"
                          @change="handlePlanDateChange(project, 'plannedStartDate', $event)"
                        />
                      </div>
                      <div class="member-project-item__date">
                        <span class="member-project-item__date-label">计划结束</span>
                        <ProjectDateEditCell
                          :model-value="project.plannedEndDate"
                          :loading="isPlanDateSaving(project.projectNo, 'plannedEndDate')"
                          :disabled="!canEditProject"
                          @change="handlePlanDateChange(project, 'plannedEndDate', $event)"
                        />
                      </div>
                      <div class="member-project-item__date">
                        <span class="member-project-item__date-label">实际结束</span>
                        <ProjectDateEditCell
                          :model-value="project.actualEndDate"
                          :loading="isPlanDateSaving(project.projectNo, 'actualEndDate')"
                          :disabled="!canEditProject"
                          @change="handlePlanDateChange(project, 'actualEndDate', $event)"
                        />
                      </div>
                    </div>
                  </div>
                  <div class="member-project-item__actions">
                    <el-button
                      v-if="canEditProject"
                      type="primary"
                      link
                      size="small"
                      class="member-project-item__edit-btn"
                      title="编辑"
                      @click.stop="openEditDialog(project)"
                    >
                      <el-icon><EditPen /></el-icon>
                    </el-button>
                    <el-icon class="member-project-item__drag-icon"><Rank /></el-icon>
                  </div>
                </li>
              </ul>
              <p v-else class="member-card__empty">拖入项目到此分配</p>
            </article>
          </div>
          <el-empty v-else description="暂无设计组在职人员" :image-size="72" />
        </div>
      </section>
    </div>
  </el-card>

  <DesignMemberScheduleDialog
    ref="memberScheduleDialogRef"
    v-model:visible="memberScheduleVisible"
    :personnel-id="memberSchedulePersonnelId"
    :personnel-name="memberSchedulePersonnelName"
    @edit="openEditDialog"
  />

  <ProjectEditDialog
    v-model:visible="editDialogVisible"
    :record="editingProject"
    @saved="handleProjectSaved"
    @split="handleProjectSplit"
  />
</template>

<style scoped>
.design-schedule-card {
  --layout-top-height: 48px;
  --layout-tabs-height: 40px;
  --layout-main-padding: 30px;
  height: calc(100vh - var(--layout-top-height) - var(--layout-tabs-height) - var(--layout-main-padding));
  min-height: 400px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.design-schedule-card :deep(.el-card__header) {
  flex-shrink: 0;
}

.design-schedule-card :deep(.el-card__body) {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 6px 16px 16px;
}

.card-subtitle {
  font-size: 13px;
  font-weight: normal;
  color: var(--el-text-color-secondary);
}

.design-schedule-layout {
  flex: 1;
  min-height: 0;
  display: flex;
  gap: 16px;
  overflow: hidden;
}

.design-schedule-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 4px;
  background: var(--el-bg-color);
}

.design-schedule-panel--left {
  flex: 0 0 30%;
  min-width: 280px;
}

.design-schedule-panel--right {
  flex: 1;
  min-width: 0;
}

.panel-header {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
}

.panel-header__main {
  display: flex;
  align-items: center;
  gap: 8px;
}

.panel-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 16px;
}

.panel-filters :deep(.el-checkbox) {
  height: auto;
  margin-right: 0;
}

.panel-filters :deep(.el-checkbox__label) {
  font-size: 13px;
  color: var(--el-text-color-regular);
}

.panel-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.panel-search {
  max-width: 100%;
}

.panel-hint {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-text-color-secondary);
}

.panel-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
}

.panel-body:has(.el-empty) {
  display: flex;
  align-items: center;
  justify-content: center;
}

.project-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
}

.member-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 10px;
  align-content: start;
  padding: 10px;
}

.project-item {
  display: block;
  width: 100%;
  padding: 10px 12px;
  text-align: left;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 4px;
  cursor: grab;
  transition:
    border-color 0.2s,
    background-color 0.2s,
    box-shadow 0.2s,
    opacity 0.2s;
}

.project-item:hover {
  border-color: rgba(24, 144, 255, 0.35);
  background: rgba(24, 144, 255, 0.04);
}

.project-item.is-dragging,
.member-project-item.is-dragging {
  opacity: 0.45;
  border-style: dashed;
}

.project-item__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 4px;
}

.project-item__actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.project-item__edit-btn {
  padding: 0 4px;
  min-height: auto;
  height: auto;
}

.project-item__no {
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.project-item__name {
  margin-bottom: 6px;
  font-size: 13px;
  line-height: 1.45;
  color: var(--el-text-color-regular);
}

.project-item__meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-bottom: 6px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.member-card {
  display: flex;
  flex-direction: column;
  min-height: 120px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 4px;
  background: var(--el-bg-color);
  transition:
    border-color 0.2s,
    box-shadow 0.2s,
    background-color 0.2s;
}

.member-card.is-drop-target {
  border-color: var(--el-color-primary);
  background: rgba(24, 144, 255, 0.06);
  box-shadow: inset 0 0 0 1px var(--el-color-primary);
}

.member-card.is-reorder-target {
  border-color: var(--el-color-success);
  background: rgba(103, 194, 58, 0.06);
  box-shadow: inset 0 0 0 1px var(--el-color-success);
}

.member-card.is-dragging-member {
  opacity: 0.45;
}

.member-card__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  cursor: grab;
}

.member-card__header:active {
  cursor: grabbing;
}

.member-card__identity {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.member-card__name {
  appearance: none;
  border: 0;
  background: transparent;
  padding: 0;
  margin: 0;
  cursor: pointer;
  text-align: left;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.member-card__name:hover {
  color: var(--el-color-primary);
  text-decoration: underline;
}

.member-card__position {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.member-card__header-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.member-card__drag-icon {
  font-size: 14px;
  color: var(--el-text-color-placeholder);
}

.member-project-list {
  margin: 0;
  padding: 8px 10px;
  list-style: none;
  flex: 1;
}

.member-project-item {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  padding: 8px;
  margin-bottom: 6px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 4px;
  background: var(--el-bg-color);
  cursor: grab;
  transition:
    border-color 0.2s,
    background-color 0.2s,
    opacity 0.2s;
}

.member-project-item:last-child {
  margin-bottom: 0;
}

.member-project-item:hover {
  border-color: rgba(24, 144, 255, 0.35);
  background: rgba(24, 144, 255, 0.04);
}

.member-project-item__main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.member-project-item__no {
  appearance: none;
  border: 0;
  background: transparent;
  padding: 0;
  margin: 0;
  cursor: pointer;
  text-align: left;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  color: var(--el-color-primary);
}

.member-project-item__no:hover {
  text-decoration: underline;
}

.member-project-item__name {
  display: block;
  width: 100%;
  font-size: 12px;
  line-height: 1.4;
  color: var(--el-text-color-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.member-project-item__main :deep(.overflow-tooltip-trigger) {
  display: block;
  width: 100%;
  max-width: 100%;
  min-width: 0;
}

.member-project-item__flow {
  margin-top: 4px;
  min-width: 0;
  cursor: default;
}

.member-project-item__flow :deep(.flow-status-preview) {
  min-height: auto;
  width: auto;
  padding: 0;
}

.member-project-item__flow :deep(.flow-status-preview:hover) {
  background: transparent;
}

.member-project-item__flow :deep(.flow-status-tag-list),
.member-project-item__flow-readonly {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  align-items: center;
}

.member-project-item__flow :deep(.cell-tag) {
  margin: 0;
}

.member-project-item__meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 4px;
}

.member-project-item__date {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  margin: 0;
  cursor: default;
}

.member-project-item__date-label {
  flex-shrink: 0;
  font-size: 11px;
  line-height: 1.4;
  color: var(--el-text-color-placeholder);
}

.member-project-item__date :deep(.date-display) {
  width: auto;
  min-width: 88px;
  height: 20px;
  padding: 0 4px;
  font-size: 11px;
  line-height: 20px;
  text-align: left;
}

.member-project-item__date :deep(.project-date-picker) {
  width: 132px;
}

.member-project-item__date :deep(.project-date-picker .el-input__wrapper) {
  min-height: 22px;
  height: 22px;
}

.member-project-item__date :deep(.project-date-picker .el-input__inner) {
  height: 22px;
  font-size: 11px;
  line-height: 22px;
  text-align: left;
}

.member-project-item__actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
  padding-top: 2px;
}

.member-project-item__edit-btn {
  padding: 0 4px;
  min-height: auto;
  height: auto;
}

.member-project-item__drag-icon {
  flex-shrink: 0;
  font-size: 14px;
  color: var(--el-text-color-placeholder);
}

.member-card__empty {
  margin: 0;
  padding: 16px 12px;
  font-size: 12px;
  color: var(--el-text-color-placeholder);
  text-align: center;
}
</style>

<style>
body.is-design-member-reordering .design-schedule-card .member-card:not(.is-source-member-drag) .member-card__header {
  pointer-events: none;
}
</style>
