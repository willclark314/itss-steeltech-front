<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { fetchProjectList } from '@/api/projects'
import { DetailTeamScheduleForm, ProjectForm } from '@/models/biz/project'
import type { ProjectRecord } from '@/models/biz/project'
import { canEditPage } from '@/utils/permission'

const visible = defineModel<boolean>('visible', { default: false })

const props = defineProps<{
  personnelId: string
  personnelName: string
}>()

const emit = defineEmits<{
  edit: [project: ProjectRecord]
}>()

const canEditProject = computed(() => canEditPage('project'))

const loading = ref(false)
const loadingCompleted = ref(false)
const showCompleted = ref(false)
const activeProjects = ref<ProjectRecord[]>([])
const completedProjects = ref<ProjectRecord[]>([])
const completedLoaded = ref(false)
const projectsFetched = ref(false)
const rawProjects = ref<ProjectRecord[]>([])

const dialogTitle = computed(() =>
  props.personnelName ? `${props.personnelName} 的排班` : '成员排班',
)

const displayProjects = computed(() =>
  DetailTeamScheduleForm.mergeMemberDetailProjects(
    activeProjects.value,
    completedProjects.value,
    showCompleted.value,
  ),
)

function getStatusMeta(status: ProjectRecord['status']) {
  return ProjectForm.STATUS_MAP[status]
}

function resetState() {
  showCompleted.value = false
  activeProjects.value = []
  completedProjects.value = []
  completedLoaded.value = false
  projectsFetched.value = false
  rawProjects.value = []
}

function applyActiveFromRaw(projects: ProjectRecord[]) {
  activeProjects.value = DetailTeamScheduleForm.getMemberDetailActiveProjects(
    projects,
    props.personnelId,
  )
}

function applyCompletedFromRaw(projects: ProjectRecord[]) {
  completedProjects.value = DetailTeamScheduleForm.getMemberDetailRecentCompletedProjects(
    projects,
    props.personnelId,
    6,
  )
  completedLoaded.value = true
}

async function loadMemberProjects() {
  if (!props.personnelId) return

  loading.value = true
  try {
    const result = await fetchProjectList({
      assignedPersonnelId: props.personnelId,
      natures: [...ProjectForm.DETAIL_GROUP_NATURES],
      all: true,
    })
    rawProjects.value = result.list
    projectsFetched.value = true
    applyActiveFromRaw(result.list)
    if (showCompleted.value) {
      applyCompletedFromRaw(result.list)
    }
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '加载排班失败')
    resetState()
  } finally {
    loading.value = false
  }
}

async function ensureCompletedLoaded() {
  if (completedLoaded.value) return
  if (projectsFetched.value) {
    applyCompletedFromRaw(rawProjects.value)
    return
  }

  loadingCompleted.value = true
  try {
    const result = await fetchProjectList({
      assignedPersonnelId: props.personnelId,
      natures: [...ProjectForm.DETAIL_GROUP_NATURES],
      all: true,
    })
    rawProjects.value = result.list
    projectsFetched.value = true
    applyActiveFromRaw(result.list)
    applyCompletedFromRaw(result.list)
  } catch (error) {
    showCompleted.value = false
    ElMessage.error(error instanceof Error ? error.message : '加载已完成任务失败')
  } finally {
    loadingCompleted.value = false
  }
}

async function handleShowCompletedChange(value: boolean | string | number) {
  const enabled = Boolean(value)
  if (!enabled) return
  await ensureCompletedLoaded()
}

function replaceProject(record: ProjectRecord, previousProjectNo?: string) {
  const lookupNo = previousProjectNo ?? record.projectNo
  const indexInRaw = rawProjects.value.findIndex(
    (item) => item.projectNo === lookupNo || item.projectNo === record.projectNo,
  )
  if (indexInRaw >= 0) {
    const next = [...rawProjects.value]
    next[indexInRaw] = record
    rawProjects.value = next
  } else if (DetailTeamScheduleForm.isAssignedTo(record, props.personnelId)) {
    rawProjects.value = [...rawProjects.value, record]
  } else {
    return
  }

  applyActiveFromRaw(rawProjects.value)
  if (completedLoaded.value || showCompleted.value) {
    applyCompletedFromRaw(rawProjects.value)
  }
}

function handleEdit(project: ProjectRecord) {
  emit('edit', project)
}

watch(
  () => [visible.value, props.personnelId] as const,
  ([isVisible, personnelId]) => {
    if (!isVisible || !personnelId) {
      if (!isVisible) resetState()
      return
    }
    resetState()
    void loadMemberProjects()
  },
)

defineExpose({ replaceProject })
</script>

<template>
  <el-dialog
    v-model="visible"
    :title="dialogTitle"
    width="90%"
    top="5vh"
    destroy-on-close
    append-to-body
    class="detail-member-schedule-dialog"
  >
    <div class="dialog-layout">
      <div class="dialog-toolbar">
        <el-switch
          v-model="showCompleted"
          :loading="loadingCompleted"
          inline-prompt
          active-text="开"
          inactive-text="关"
          @change="handleShowCompletedChange"
        />
        <span class="dialog-toolbar__label">显示近6个月已完成</span>
        <el-tag size="small" type="info">{{ displayProjects.length }} 项</el-tag>
      </div>

      <div v-loading="loading || loadingCompleted" class="dialog-body">
        <ul v-if="displayProjects.length" class="schedule-list">
          <li
            v-for="project in displayProjects"
            :key="project.projectNo"
            class="schedule-item"
            :class="{
              'is-completed': DetailTeamScheduleForm.isCompletedForMemberSchedule(project),
            }"
          >
            <div class="schedule-item__main">
              <div class="schedule-item__title-row">
                <span class="schedule-item__no">{{
                  ProjectForm.getDisplayProjectNo(project)
                }}</span>
                <span class="schedule-item__name">{{ project.name }}</span>
                <el-tag
                  v-if="DetailTeamScheduleForm.isDetailCompleted(project)"
                  size="small"
                  type="success"
                >
                  细化已完成
                </el-tag>
                <el-tag
                  v-else-if="project.status === ProjectForm.STATUS.DONE"
                  size="small"
                  type="success"
                >
                  已完成
                </el-tag>
                <el-tag
                  v-else
                  size="small"
                  :type="getStatusMeta(project.status).type"
                >
                  {{ getStatusMeta(project.status).label }}
                </el-tag>
              </div>
              <div class="schedule-item__meta">
                <span>计划开始 {{ project.plannedStartDate || '—' }}</span>
                <span>计划结束 {{ project.plannedEndDate || '—' }}</span>
                <span>实际结束 {{ project.actualEndDate || '—' }}</span>
                <span
                  v-if="
                    DetailTeamScheduleForm.isCompletedForMemberSchedule(project) &&
                    DetailTeamScheduleForm.getDetailCompletionDate(project)
                  "
                >
                  完成
                  {{ DetailTeamScheduleForm.getDetailCompletionDate(project) }}
                </span>
              </div>
            </div>
            <el-button
              v-if="canEditProject"
              type="primary"
              link
              size="small"
              title="编辑"
              @click="handleEdit(project)"
            >
              <el-icon><EditPen /></el-icon>
            </el-button>
          </li>
        </ul>
        <el-empty
          v-else-if="!loading && !loadingCompleted"
          :description="
            showCompleted ? '近6个月暂无相关排班' : '暂无进行中的排班'
          "
          :image-size="72"
        />
      </div>
    </div>
  </el-dialog>
</template>

<style scoped>
.dialog-layout {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.dialog-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  margin-bottom: 12px;
}

.dialog-toolbar__label {
  font-size: 13px;
  color: var(--el-text-color-regular);
}

.dialog-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
}

.schedule-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.schedule-item {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  background: var(--el-fill-color-blank);
}

.schedule-item.is-completed {
  opacity: 0.88;
  background: var(--el-fill-color-light);
}

.schedule-item__main {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.schedule-item__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.schedule-item__no {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--el-color-primary);
}

.schedule-item__name {
  flex: 1;
  min-width: 0;
  color: var(--el-text-color-primary);
  word-break: break-all;
}

.schedule-item__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
</style>

<!-- append-to-body 弹窗外壳需非 scoped -->
<style>
.detail-member-schedule-dialog.el-dialog {
  width: 90vw !important;
  height: 90vh;
  max-width: 90vw;
  margin-top: 5vh !important;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.detail-member-schedule-dialog .el-dialog__header {
  flex-shrink: 0;
}

.detail-member-schedule-dialog .el-dialog__body {
  flex: 1;
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  padding-top: 8px;
}
</style>
