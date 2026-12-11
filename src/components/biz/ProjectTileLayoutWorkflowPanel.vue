<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { saveTileLayoutWorkflow } from '@/api/projects'
import { TileLayoutWorkflowForm } from '@/models/biz/project'
import type {
  ProjectRecord,
  TileLayoutPhaseStatus,
  TileLayoutWorkflowEditForm,
} from '@/models/biz/project'

const props = defineProps<{
  record: ProjectRecord
}>()

const emit = defineEmits<{
  updated: [record: ProjectRecord]
}>()

const saving = ref(false)
const editForm = reactive<TileLayoutWorkflowEditForm>({
  tileLayoutStatus: 'not_started',
  tileLayoutStartedAt: '',
  tileLayoutCompletedAt: '',
})

const workflow = computed(() => props.record.tileLayoutWorkflow ?? null)
const hasWorkflow = computed(() =>
  TileLayoutWorkflowForm.needsTileLayoutWorkflow(props.record.natures),
)
const statusMeta = computed(() =>
  TileLayoutWorkflowForm.getStatusMeta(editForm.tileLayoutStatus),
)

function resetFormFromRecord() {
  if (!workflow.value) return
  Object.assign(editForm, TileLayoutWorkflowForm.createEditForm(workflow.value))
}

watch(
  () => props.record,
  () => resetFormFromRecord(),
  { immediate: true, deep: true },
)

function handleStatusChange(status: TileLayoutPhaseStatus) {
  TileLayoutWorkflowForm.applyStatusChange(editForm, status)
}

async function handleSave() {
  if (!workflow.value) return

  saving.value = true
  try {
    const updated = await saveTileLayoutWorkflow(
      props.record.projectNo,
      TileLayoutWorkflowForm.toSavePayload(editForm),
    )
    emit('updated', updated)
    ElMessage.success('排瓦流程已保存')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保存排瓦流程失败')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div v-if="hasWorkflow" class="tile-layout-workflow-panel">
    <div class="tile-layout-workflow-panel__summary">
      <span class="tile-layout-workflow-panel__title">排瓦流程</span>
      <el-tag size="small" :type="statusMeta.type">{{ statusMeta.label }}</el-tag>
      <el-tag v-if="record.tileLayoutCompleted" size="small" type="success">
        已汇总完成
      </el-tag>
    </div>

    <div v-if="workflow" class="tile-layout-workflow-panel__body">
      <el-select
        :model-value="editForm.tileLayoutStatus"
        size="small"
        :disabled="saving"
        style="width: 100%"
        @update:model-value="handleStatusChange"
      >
        <el-option
          v-for="option in TileLayoutWorkflowForm.STATUS_OPTIONS"
          :key="option"
          :label="TileLayoutWorkflowForm.STATUS_LABELS[option]"
          :value="option"
        />
      </el-select>

      <div class="tile-layout-workflow-panel__times">
        <div class="tile-layout-workflow-panel__time-field">
          <span>开始日期</span>
          <el-date-picker
            v-model="editForm.tileLayoutStartedAt"
            type="date"
            size="small"
            placeholder="选择开始日期"
            :value-format="TileLayoutWorkflowForm.DATE_FORMAT"
            :format="TileLayoutWorkflowForm.DATE_FORMAT"
            :disabled="
              saving ||
              !TileLayoutWorkflowForm.isTimeFieldEnabled(editForm.tileLayoutStatus, 'started')
            "
            style="width: 100%"
          />
        </div>
        <div class="tile-layout-workflow-panel__time-field">
          <span>完成日期</span>
          <el-date-picker
            v-model="editForm.tileLayoutCompletedAt"
            type="date"
            size="small"
            placeholder="选择完成日期"
            :value-format="TileLayoutWorkflowForm.DATE_FORMAT"
            :format="TileLayoutWorkflowForm.DATE_FORMAT"
            :disabled="
              saving ||
              !TileLayoutWorkflowForm.isTimeFieldEnabled(editForm.tileLayoutStatus, 'completed')
            "
            style="width: 100%"
          />
        </div>
      </div>

      <div class="tile-layout-workflow-panel__footer">
        <el-button type="primary" size="small" :loading="saving" @click="handleSave">
          保存排瓦流程
        </el-button>
      </div>
    </div>

    <p v-else class="tile-layout-workflow-panel__empty">
      保存项目性质后将自动创建排瓦流程记录。
    </p>
  </div>
</template>

<style scoped>
.tile-layout-workflow-panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 100%;
}

.tile-layout-workflow-panel__summary {
  display: flex;
  align-items: center;
  gap: 8px;
}

.tile-layout-workflow-panel__title {
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.tile-layout-workflow-panel__body {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.tile-layout-workflow-panel__times {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.tile-layout-workflow-panel__time-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.tile-layout-workflow-panel__footer {
  display: flex;
  justify-content: flex-end;
}

.tile-layout-workflow-panel__empty {
  margin: 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
</style>
