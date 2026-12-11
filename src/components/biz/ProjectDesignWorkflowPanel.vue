<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { saveDesignWorkflow } from '@/api/projects'
import { DesignWorkflowForm } from '@/models/biz/project'
import type {
  DesignPhaseStatus,
  DesignWorkflowEditForm,
  ProjectRecord,
} from '@/models/biz/project'

const props = defineProps<{
  record: ProjectRecord
}>()

const emit = defineEmits<{
  updated: [record: ProjectRecord]
}>()

const saving = ref(false)
const editForm = reactive<DesignWorkflowEditForm>({
  designStatus: 'not_started',
  designStartedAt: '',
  designCompletedAt: '',
})

const workflow = computed(() => props.record.designWorkflow ?? null)
const hasWorkflow = computed(() =>
  DesignWorkflowForm.needsDesignWorkflow(props.record.natures),
)

function resetFormFromRecord() {
  if (!workflow.value) return
  Object.assign(editForm, DesignWorkflowForm.createEditForm(workflow.value))
}

watch(
  () => props.record,
  () => resetFormFromRecord(),
  { immediate: true, deep: true },
)

function handleStatusChange(status: string | number | boolean | undefined) {
  if (typeof status !== 'string') return
  DesignWorkflowForm.applyStatusChange(editForm, status as DesignPhaseStatus)
}

async function handleSave() {
  if (!workflow.value) return

  saving.value = true
  try {
    const updated = await saveDesignWorkflow(
      props.record.projectNo,
      DesignWorkflowForm.toSavePayload(editForm),
    )
    emit('updated', updated)
    ElMessage.success('设计流程已保存')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保存设计流程失败')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div v-if="hasWorkflow" class="design-workflow-panel">
    <div v-if="workflow" class="design-workflow-panel__body">
      <el-radio-group
        :model-value="editForm.designStatus"
        size="small"
        :disabled="saving"
        class="design-workflow-panel__radios"
        @update:model-value="handleStatusChange"
      >
        <el-radio
          v-for="option in DesignWorkflowForm.STATUS_OPTIONS"
          :key="option"
          :value="option"
        >
          {{ DesignWorkflowForm.STATUS_LABELS[option] }}
        </el-radio>
      </el-radio-group>

      <div class="design-workflow-panel__times">
        <el-date-picker
          v-model="editForm.designStartedAt"
          type="date"
          size="small"
          placeholder="开始日期"
          :value-format="DesignWorkflowForm.DATE_FORMAT"
          :format="DesignWorkflowForm.DATE_FORMAT"
          :disabled="
            saving ||
            !DesignWorkflowForm.isTimeFieldEnabled(editForm.designStatus, 'started')
          "
          class="design-workflow-panel__picker"
        />
        <el-date-picker
          v-model="editForm.designCompletedAt"
          type="date"
          size="small"
          placeholder="完成日期"
          :value-format="DesignWorkflowForm.DATE_FORMAT"
          :format="DesignWorkflowForm.DATE_FORMAT"
          :disabled="
            saving ||
            !DesignWorkflowForm.isTimeFieldEnabled(editForm.designStatus, 'completed')
          "
          class="design-workflow-panel__picker"
        />
      </div>

      <div class="design-workflow-panel__footer">
        <el-button type="primary" size="small" :loading="saving" @click="handleSave">
          保存设计流程
        </el-button>
      </div>
    </div>

    <p v-else class="design-workflow-panel__empty">
      保存项目性质后将自动创建设计流程记录。
    </p>
  </div>
</template>

<style scoped>
.design-workflow-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  background: var(--el-fill-color-blank);
}

.design-workflow-panel__body {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.design-workflow-panel__radios :deep(.el-radio) {
  margin-right: 12px;
  height: 24px;
}

.design-workflow-panel__radios :deep(.el-radio:last-child) {
  margin-right: 0;
}

.design-workflow-panel__times {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}

.design-workflow-panel__picker {
  width: 100%;
}

.design-workflow-panel__footer {
  display: flex;
  justify-content: flex-end;
}

.design-workflow-panel__empty {
  margin: 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
</style>
