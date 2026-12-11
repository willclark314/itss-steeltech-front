<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { updateProject } from '@/api/projects'
import { usePersonnelCache } from '@/composables/usePersonnelCache'
import { PersonnelForm } from '@/models/personnel'
import type { PersonnelRecord } from '@/models/personnel'
import type { ProjectRecord } from '@/models/biz/project'

const props = defineProps<{
  project: ProjectRecord
  /** 可选：父级已加载的人员列表；未传时点击单元格再按需加载 */
  personnelOptions?: PersonnelRecord[]
}>()

const emit = defineEmits<{
  updated: [record: ProjectRecord]
}>()

const { personnelOptions: cachedPersonnelOptions, loadActivePersonnel } = usePersonnelCache()

const popoverVisible = ref(false)
const saving = ref(false)
const loadingOptions = ref(false)
const draftIds = ref<string[]>([])
const keyword = ref('')
const teamFilter = ref('')
/** 首次打开后再挂载人员选择器，避免首屏每行预渲染 */
const pickerReady = ref(false)

const resolvedOptions = computed(() =>
  props.personnelOptions?.length ? props.personnelOptions : cachedPersonnelOptions.value,
)

const allOptions = computed(() =>
  PersonnelForm.buildAssignSelectOptions(resolvedOptions.value, props.project.assignedPersonnel),
)

const teamFilterOptions = computed(() => PersonnelForm.collectTeamFilterOptions(allOptions.value))

const filteredOptions = computed(() => {
  const byTeam = PersonnelForm.filterAssignSelectOptions(allOptions.value, teamFilter.value)
  const normalizedKeyword = keyword.value.trim().toLowerCase()
  if (!normalizedKeyword) return byTeam
  return byTeam.filter((person) =>
    `${person.name} ${person.team}`.toLowerCase().includes(normalizedKeyword),
  )
})

watch(
  () => props.project.projectNo,
  () => {
    pickerReady.value = false
    popoverVisible.value = false
  },
)

function syncDraft() {
  draftIds.value = [...props.project.assignedPersonnelIds]
}

function isSameIds(left: string[], right: string[]) {
  if (left.length !== right.length) return false
  const sortedLeft = [...left].sort()
  const sortedRight = [...right].sort()
  return sortedLeft.every((id, index) => id === sortedRight[index])
}

function clearAssignment() {
  draftIds.value = []
}

async function ensurePersonnelOptions() {
  if (props.personnelOptions?.length) return
  if (cachedPersonnelOptions.value.length) return

  loadingOptions.value = true
  try {
    await loadActivePersonnel()
  } finally {
    loadingOptions.value = false
  }
}

async function handlePopoverShow() {
  pickerReady.value = true
  keyword.value = ''
  teamFilter.value = ''
  syncDraft()
  await ensurePersonnelOptions()
}

async function handlePopoverHide() {
  if (saving.value) return

  const nextIds = [...draftIds.value]
  if (isSameIds(nextIds, props.project.assignedPersonnelIds)) return

  saving.value = true
  try {
    const updated = await updateProject(props.project.projectNo, {
      assignedPersonnelIds: nextIds,
    })
    emit('updated', updated)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '更新分配人员失败')
    syncDraft()
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <el-popover
    v-model:visible="popoverVisible"
    class="personnel-popover"
    placement="bottom-start"
    :width="280"
    trigger="click"
    :disabled="saving"
    @show="handlePopoverShow"
    @hide="handlePopoverHide"
  >
    <template #reference>
      <button
        type="button"
        class="personnel-cell"
        :class="{ 'is-loading': saving, 'is-empty': !project.assignedPersonnel.length }"
        :disabled="saving"
        @click.stop
      >
        <el-tooltip v-if="project.assignedPersonnel.length" placement="top" :show-after="200">
          <template #content>
            <div class="personnel-tooltip">
              <div v-for="person in project.assignedPersonnel" :key="person.id">
                {{ person.name }} · {{ person.team }}
              </div>
            </div>
          </template>
          <div class="personnel-tag-list">
            <el-tag
              v-for="person in project.assignedPersonnel"
              :key="person.id"
              type="info"
              size="small"
              class="personnel-tag"
            >
              {{ person.name }}
            </el-tag>
          </div>
        </el-tooltip>
        <el-tag v-else type="info" size="small" class="personnel-tag personnel-tag--empty">
          未分配
        </el-tag>
      </button>
    </template>

    <div v-if="pickerReady" class="personnel-picker" @click.stop>
      <el-input
        v-model="keyword"
        placeholder="搜索姓名 / 班组"
        clearable
        size="small"
      />
      <el-select
        v-model="teamFilter"
        placeholder="班组"
        clearable
        size="small"
        :teleported="false"
        class="personnel-picker__team"
      >
        <el-option
          v-for="item in teamFilterOptions"
          :key="item.value || 'all'"
          :label="item.label"
          :value="item.value"
        />
      </el-select>

      <div v-loading="loadingOptions" class="personnel-picker__list">
        <button
          type="button"
          class="personnel-picker__item"
          :class="{ 'is-selected': !draftIds.length }"
          @click="clearAssignment"
        >
          未分配
        </button>
        <el-checkbox-group v-model="draftIds" class="personnel-picker__checks">
          <el-checkbox
            v-for="person in filteredOptions"
            :key="person.id"
            :value="person.id"
            class="personnel-picker__check"
          >
            {{ PersonnelForm.formatSelectLabel(person) }}
          </el-checkbox>
        </el-checkbox-group>
        <div
          v-if="!loadingOptions && !filteredOptions.length"
          class="personnel-picker__empty"
        >
          无匹配人员
        </div>
      </div>
    </div>
  </el-popover>
</template>

<style scoped>
.personnel-popover {
  display: flex;
  width: 100%;
  justify-content: flex-start;
}

.personnel-cell {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  width: 100%;
  height: var(--biz-table-row-height, 35px);
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.personnel-cell:hover:not(:disabled) {
  background: var(--el-fill-color-light);
}

.personnel-cell.is-loading {
  cursor: wait;
  opacity: 0.6;
}

.personnel-cell.is-empty {
  justify-content: flex-start;
  padding-left: 2px;
}

.personnel-tag-list {
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
  max-width: 100%;
  overflow: hidden;
}

.personnel-tag {
  flex-shrink: 0;
  max-width: 72px;
  overflow: hidden;
  cursor: pointer;
}

.personnel-tag :deep(.el-tag__content) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.personnel-tag--empty {
  cursor: pointer;
}

.personnel-picker {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.personnel-picker__team {
  width: 100%;
}

.personnel-picker__list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-height: 80px;
  max-height: 280px;
  overflow-y: auto;
}

.personnel-picker__item {
  display: block;
  width: 100%;
  padding: 6px 8px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--el-text-color-primary);
  font-size: 13px;
  line-height: 1.4;
  text-align: left;
  cursor: pointer;
}

.personnel-picker__item:hover {
  background: var(--el-fill-color-light);
}

.personnel-picker__item.is-selected {
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}

.personnel-picker__checks {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.personnel-picker__check {
  margin-right: 0;
  height: auto;
  padding: 4px 8px;
  border-radius: 4px;
}

.personnel-picker__check:hover {
  background: var(--el-fill-color-light);
}

.personnel-picker__empty {
  padding: 12px 8px;
  font-size: 13px;
  color: var(--el-text-color-secondary);
  text-align: center;
}
</style>
