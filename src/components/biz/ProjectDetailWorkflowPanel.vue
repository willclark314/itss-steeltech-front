<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { saveDetailWorkflow } from '@/api/projects'
import { DetailWorkflowForm } from '@/models/biz/project'
import type { DetailWorkflowEditForm, ProjectRecord } from '@/models/biz/project'

const props = defineProps<{
  record: ProjectRecord
}>()

const emit = defineEmits<{
  updated: [record: ProjectRecord]
}>()

const saving = ref(false)
const editForm = reactive<DetailWorkflowEditForm>({
  plateLayoutEnabled: true,
  modelingStatus: 'not_started',
  modelingStartedAt: '',
  modelingCompletedAt: '',
  drawingStatus: 'not_started',
  drawingStartedAt: '',
  drawingCompletedAt: '',
  plateLayoutStatus: 'not_started',
  plateLayoutStartedAt: '',
  plateLayoutCompletedAt: '',
})

const workflow = computed(() => props.record.detailWorkflow ?? null)
const hasWorkflow = computed(() =>
  DetailWorkflowForm.needsDetailWorkflow(props.record.natures),
)
const phaseRows = computed(() => DetailWorkflowForm.getEditablePhaseRows(editForm))

function resetFormFromRecord() {
  if (!workflow.value) return
  Object.assign(editForm, DetailWorkflowForm.createEditForm(workflow.value))
}

watch(
  () => props.record,
  () => resetFormFromRecord(),
  { immediate: true, deep: true },
)

function handleStatusChange(
  row: (typeof phaseRows.value)[number],
  status: string | number | boolean | undefined,
) {
  if (typeof status !== 'string') return
  const nextStatus = status as DetailWorkflowEditForm[typeof row.statusKey]
  editForm[row.statusKey] = nextStatus
  // 调图起止按日独立填写，不随状态切换自动清空
  if (row.key === 'drawing') return
  if (nextStatus === 'not_started' || nextStatus === 'not_applicable') {
    editForm[row.startedAtKey] = ''
    editForm[row.completedAtKey] = ''
  } else if (nextStatus === 'in_progress') {
    editForm[row.completedAtKey] = ''
  }
}

function handlePlateLayoutEnabledChange(value: string | number | boolean) {
  DetailWorkflowForm.applyPlateLayoutEnabledChange(editForm, Boolean(value))
}

async function handleSave() {
  if (!workflow.value) return

  saving.value = true
  try {
    const updated = await saveDetailWorkflow(
      props.record.projectNo,
      DetailWorkflowForm.toSavePayload(editForm),
    )
    emit('updated', updated)
    ElMessage.success('细化流程已保存')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保存细化流程失败')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div v-if="hasWorkflow" class="detail-workflow-panel">
    <div v-if="workflow" class="detail-workflow-panel__phases">
      <div
        v-for="phase in phaseRows"
        :key="phase.key"
        class="detail-workflow-phase"
      >
        <div class="detail-workflow-phase__row">
          <span class="detail-workflow-phase__label">
            {{ phase.label }}
            <span v-if="phase.key === 'plate_layout'" class="detail-workflow-phase__sublabel">
              （钢板）
            </span>
          </span>
          <el-switch
            v-if="phase.key === 'plate_layout'"
            :model-value="editForm.plateLayoutEnabled"
            inline-prompt
            size="small"
            active-text="启用"
            inactive-text="关闭"
            :disabled="saving"
            @update:model-value="handlePlateLayoutEnabledChange"
          />
          <el-radio-group
            :model-value="editForm[phase.statusKey]"
            size="small"
            :disabled="!phase.editable || saving"
            class="detail-workflow-phase__radios"
            @update:model-value="(value) => handleStatusChange(phase, value)"
          >
            <el-radio
              v-for="option in phase.statusOptions"
              :key="option"
              :value="option"
            >
              {{ DetailWorkflowForm.STATUS_LABELS[option] }}
            </el-radio>
          </el-radio-group>
        </div>

        <div class="detail-workflow-phase__times">
          <el-date-picker
            v-model="editForm[phase.startedAtKey]"
            type="date"
            size="small"
            placeholder="开始日期"
            :value-format="DetailWorkflowForm.DATE_FORMAT"
            :format="DetailWorkflowForm.DATE_FORMAT"
            :disabled="
              !phase.editable ||
              saving ||
              (phase.key !== 'drawing' &&
                !DetailWorkflowForm.isTimeFieldEnabled(editForm[phase.statusKey], 'started'))
            "
            class="detail-workflow-phase__picker"
          />
          <el-date-picker
            v-model="editForm[phase.completedAtKey]"
            type="date"
            size="small"
            placeholder="完成日期"
            :value-format="DetailWorkflowForm.DATE_FORMAT"
            :format="DetailWorkflowForm.DATE_FORMAT"
            :disabled="
              !phase.editable ||
              saving ||
              (phase.key !== 'drawing' &&
                !DetailWorkflowForm.isTimeFieldEnabled(editForm[phase.statusKey], 'completed'))
            "
            class="detail-workflow-phase__picker"
          />
        </div>
      </div>
    </div>

    <div v-else class="detail-workflow-panel__empty">
      保存项目性质后将自动创建细化流程记录。
    </div>

    <div v-if="workflow" class="detail-workflow-panel__footer">
      <el-button type="primary" size="small" :loading="saving" @click="handleSave">
        保存细化流程
      </el-button>
    </div>
  </div>
</template>

<style scoped>
.detail-workflow-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  background: var(--el-fill-color-blank);
}

.detail-workflow-panel__phases {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.detail-workflow-phase {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-bottom: 8px;
  border-bottom: 1px dashed var(--el-border-color-lighter);
}

.detail-workflow-phase:last-child {
  padding-bottom: 0;
  border-bottom: none;
}

.detail-workflow-phase__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
}

.detail-workflow-phase__label {
  min-width: 52px;
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
  line-height: 1.2;
}

.detail-workflow-phase__sublabel {
  margin-left: 2px;
  font-size: 12px;
  font-weight: 400;
  color: var(--el-text-color-secondary);
}

.detail-workflow-phase__radios {
  flex: 1;
  min-width: 0;
}

.detail-workflow-phase__radios :deep(.el-radio) {
  margin-right: 12px;
  height: 24px;
}

.detail-workflow-phase__radios :deep(.el-radio:last-child) {
  margin-right: 0;
}

.detail-workflow-phase__times {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  margin-left: 62px;
}

.detail-workflow-phase__picker {
  width: 100%;
}

.detail-workflow-panel__empty {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.detail-workflow-panel__footer {
  display: flex;
  justify-content: flex-end;
}

@media (max-width: 720px) {
  .detail-workflow-phase__times {
    margin-left: 0;
    grid-template-columns: 1fr;
  }
}
</style>
