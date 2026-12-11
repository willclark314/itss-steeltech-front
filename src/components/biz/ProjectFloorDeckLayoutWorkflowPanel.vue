<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { saveFloorDeckLayoutWorkflow } from '@/api/projects'
import { FloorDeckLayoutWorkflowForm } from '@/models/biz/project'
import type {
  FloorDeckLayoutPhaseStatus,
  FloorDeckLayoutWorkflowEditForm,
  ProjectRecord,
} from '@/models/biz/project'

const props = defineProps<{
  record: ProjectRecord
}>()

const emit = defineEmits<{
  updated: [record: ProjectRecord]
}>()

const saving = ref(false)
const editForm = reactive<FloorDeckLayoutWorkflowEditForm>({
  floorDeckLayoutStatus: 'not_started',
  floorDeckLayoutStartedAt: '',
  floorDeckLayoutCompletedAt: '',
})

const workflow = computed(() => props.record.floorDeckLayoutWorkflow ?? null)
const hasWorkflow = computed(() =>
  FloorDeckLayoutWorkflowForm.needsFloorDeckLayoutWorkflow(props.record.natures),
)
const statusMeta = computed(() =>
  FloorDeckLayoutWorkflowForm.getStatusMeta(editForm.floorDeckLayoutStatus),
)

function resetFormFromRecord() {
  if (!workflow.value) return
  Object.assign(editForm, FloorDeckLayoutWorkflowForm.createEditForm(workflow.value))
}

watch(
  () => props.record,
  () => resetFormFromRecord(),
  { immediate: true, deep: true },
)

function handleStatusChange(status: FloorDeckLayoutPhaseStatus) {
  FloorDeckLayoutWorkflowForm.applyStatusChange(editForm, status)
}

async function handleSave() {
  if (!workflow.value) return

  saving.value = true
  try {
    const updated = await saveFloorDeckLayoutWorkflow(
      props.record.projectNo,
      FloorDeckLayoutWorkflowForm.toSavePayload(editForm),
    )
    emit('updated', updated)
    ElMessage.success('排楼承板流程已保存')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保存排楼承板流程失败')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div v-if="hasWorkflow" class="floor-deck-layout-workflow-panel">
    <div class="floor-deck-layout-workflow-panel__summary">
      <span class="floor-deck-layout-workflow-panel__title">排楼承板流程</span>
      <el-tag size="small" :type="statusMeta.type">{{ statusMeta.label }}</el-tag>
      <el-tag v-if="record.floorDeckLayoutCompleted" size="small" type="success">
        已汇总完成
      </el-tag>
    </div>

    <div v-if="workflow" class="floor-deck-layout-workflow-panel__body">
      <el-select
        :model-value="editForm.floorDeckLayoutStatus"
        size="small"
        :disabled="saving"
        style="width: 100%"
        @update:model-value="handleStatusChange"
      >
        <el-option
          v-for="option in FloorDeckLayoutWorkflowForm.STATUS_OPTIONS"
          :key="option"
          :label="FloorDeckLayoutWorkflowForm.STATUS_LABELS[option]"
          :value="option"
        />
      </el-select>

      <div class="floor-deck-layout-workflow-panel__times">
        <div class="floor-deck-layout-workflow-panel__time-field">
          <span>开始日期</span>
          <el-date-picker
            v-model="editForm.floorDeckLayoutStartedAt"
            type="date"
            size="small"
            placeholder="选择开始日期"
            :value-format="FloorDeckLayoutWorkflowForm.DATE_FORMAT"
            :format="FloorDeckLayoutWorkflowForm.DATE_FORMAT"
            :disabled="
              saving ||
              !FloorDeckLayoutWorkflowForm.isTimeFieldEnabled(
                editForm.floorDeckLayoutStatus,
                'started',
              )
            "
            style="width: 100%"
          />
        </div>
        <div class="floor-deck-layout-workflow-panel__time-field">
          <span>完成日期</span>
          <el-date-picker
            v-model="editForm.floorDeckLayoutCompletedAt"
            type="date"
            size="small"
            placeholder="选择完成日期"
            :value-format="FloorDeckLayoutWorkflowForm.DATE_FORMAT"
            :format="FloorDeckLayoutWorkflowForm.DATE_FORMAT"
            :disabled="
              saving ||
              !FloorDeckLayoutWorkflowForm.isTimeFieldEnabled(
                editForm.floorDeckLayoutStatus,
                'completed',
              )
            "
            style="width: 100%"
          />
        </div>
      </div>

      <div class="floor-deck-layout-workflow-panel__footer">
        <el-button type="primary" size="small" :loading="saving" @click="handleSave">
          保存排楼承板流程
        </el-button>
      </div>
    </div>

    <p v-else class="floor-deck-layout-workflow-panel__empty">
      保存项目性质后将自动创建排楼承板流程记录。
    </p>
  </div>
</template>

<style scoped>
.floor-deck-layout-workflow-panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 100%;
}

.floor-deck-layout-workflow-panel__summary {
  display: flex;
  align-items: center;
  gap: 8px;
}

.floor-deck-layout-workflow-panel__title {
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.floor-deck-layout-workflow-panel__body {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.floor-deck-layout-workflow-panel__times {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.floor-deck-layout-workflow-panel__time-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.floor-deck-layout-workflow-panel__footer {
  display: flex;
  justify-content: flex-end;
}

.floor-deck-layout-workflow-panel__empty {
  margin: 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
</style>
