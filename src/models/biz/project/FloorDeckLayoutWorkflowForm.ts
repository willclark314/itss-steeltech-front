import { ProjectForm } from './ProjectForm'
import type { ProjectNatureCode } from './ProjectForm'

export type FloorDeckLayoutPhaseStatus = 'not_started' | 'in_progress' | 'completed'

export interface FloorDeckLayoutWorkflowRecord {
  floorDeckLayoutStatus: FloorDeckLayoutPhaseStatus
  floorDeckLayoutStartedAt: string
  floorDeckLayoutCompletedAt: string
}

export interface FloorDeckLayoutWorkflowEditForm {
  floorDeckLayoutStatus: FloorDeckLayoutPhaseStatus
  floorDeckLayoutStartedAt: string
  floorDeckLayoutCompletedAt: string
}

export class FloorDeckLayoutWorkflowForm {
  static readonly DATE_FORMAT = 'YYYY-MM-DD'

  static readonly STATUS = {
    NOT_STARTED: 'not_started',
    IN_PROGRESS: 'in_progress',
    COMPLETED: 'completed',
  } as const

  static readonly STATUS_LABELS: Record<FloorDeckLayoutPhaseStatus, string> = {
    not_started: '未开始',
    in_progress: '进行中',
    completed: '已完成',
  }

  static readonly STATUS_TYPE: Record<
    FloorDeckLayoutPhaseStatus,
    'primary' | 'success' | 'warning' | 'info'
  > = {
    not_started: 'info',
    in_progress: 'primary',
    completed: 'success',
  }

  static readonly STATUS_OPTIONS: FloorDeckLayoutPhaseStatus[] = [
    'not_started',
    'in_progress',
    'completed',
  ]

  static needsFloorDeckLayoutWorkflow(natures: readonly ProjectNatureCode[] | readonly string[]) {
    return natures.includes(ProjectForm.NATURE.FLOOR_DECK_LAYOUT)
  }

  static createEditForm(
    workflow: FloorDeckLayoutWorkflowRecord,
  ): FloorDeckLayoutWorkflowEditForm {
    return {
      floorDeckLayoutStatus: workflow.floorDeckLayoutStatus || 'not_started',
      floorDeckLayoutStartedAt: (workflow.floorDeckLayoutStartedAt || '').trim(),
      floorDeckLayoutCompletedAt: (workflow.floorDeckLayoutCompletedAt || '').trim(),
    }
  }

  static applyStatusChange(
    form: FloorDeckLayoutWorkflowEditForm,
    status: FloorDeckLayoutPhaseStatus,
  ) {
    form.floorDeckLayoutStatus = status
    if (status === 'not_started') {
      form.floorDeckLayoutStartedAt = ''
      form.floorDeckLayoutCompletedAt = ''
      return
    }
    if (status === 'in_progress') {
      form.floorDeckLayoutCompletedAt = ''
      return
    }
  }

  static isTimeFieldEnabled(
    status: FloorDeckLayoutPhaseStatus,
    timeKind: 'started' | 'completed',
  ) {
    if (status === 'not_started') return false
    if (timeKind === 'started') return status === 'in_progress' || status === 'completed'
    return status === 'completed'
  }

  static getStatusMeta(status: FloorDeckLayoutPhaseStatus) {
    return {
      label: FloorDeckLayoutWorkflowForm.STATUS_LABELS[status],
      type: FloorDeckLayoutWorkflowForm.STATUS_TYPE[status],
    }
  }

  static toSavePayload(
    form: FloorDeckLayoutWorkflowEditForm,
  ): FloorDeckLayoutWorkflowEditForm {
    return {
      floorDeckLayoutStatus: form.floorDeckLayoutStatus,
      floorDeckLayoutStartedAt: (form.floorDeckLayoutStartedAt || '').trim(),
      floorDeckLayoutCompletedAt: (form.floorDeckLayoutCompletedAt || '').trim(),
    }
  }

  static buildTimeSavePayload(
    workflow: FloorDeckLayoutWorkflowRecord,
    field: 'floorDeckLayoutStartedAt' | 'floorDeckLayoutCompletedAt',
    value: string,
  ): FloorDeckLayoutWorkflowEditForm {
    const form = FloorDeckLayoutWorkflowForm.createEditForm(workflow)
    form[field] = value
    return FloorDeckLayoutWorkflowForm.toSavePayload(form)
  }
}
