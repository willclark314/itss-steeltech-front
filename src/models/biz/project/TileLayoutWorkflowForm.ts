import { ProjectForm } from './ProjectForm'
import type { ProjectNatureCode } from './ProjectForm'

export type TileLayoutPhaseStatus = 'not_started' | 'in_progress' | 'completed'

export interface TileLayoutWorkflowRecord {
  tileLayoutStatus: TileLayoutPhaseStatus
  tileLayoutStartedAt: string
  tileLayoutCompletedAt: string
}

export interface TileLayoutWorkflowEditForm {
  tileLayoutStatus: TileLayoutPhaseStatus
  tileLayoutStartedAt: string
  tileLayoutCompletedAt: string
}

export class TileLayoutWorkflowForm {
  static readonly DATE_FORMAT = 'YYYY-MM-DD'

  static readonly STATUS = {
    NOT_STARTED: 'not_started',
    IN_PROGRESS: 'in_progress',
    COMPLETED: 'completed',
  } as const

  static readonly STATUS_LABELS: Record<TileLayoutPhaseStatus, string> = {
    not_started: '未开始',
    in_progress: '进行中',
    completed: '已完成',
  }

  static readonly STATUS_TYPE: Record<
    TileLayoutPhaseStatus,
    'primary' | 'success' | 'warning' | 'info'
  > = {
    not_started: 'info',
    in_progress: 'primary',
    completed: 'success',
  }

  static readonly STATUS_OPTIONS: TileLayoutPhaseStatus[] = [
    'not_started',
    'in_progress',
    'completed',
  ]

  static needsTileLayoutWorkflow(natures: readonly ProjectNatureCode[] | readonly string[]) {
    return natures.includes(ProjectForm.NATURE.TILE_LAYOUT)
  }

  static createEditForm(workflow: TileLayoutWorkflowRecord): TileLayoutWorkflowEditForm {
    return {
      tileLayoutStatus: workflow.tileLayoutStatus || 'not_started',
      tileLayoutStartedAt: (workflow.tileLayoutStartedAt || '').trim(),
      tileLayoutCompletedAt: (workflow.tileLayoutCompletedAt || '').trim(),
    }
  }

  static applyStatusChange(form: TileLayoutWorkflowEditForm, status: TileLayoutPhaseStatus) {
    form.tileLayoutStatus = status
    if (status === 'not_started') {
      form.tileLayoutStartedAt = ''
      form.tileLayoutCompletedAt = ''
      return
    }
    if (status === 'in_progress') {
      form.tileLayoutCompletedAt = ''
      return
    }
  }

  static isTimeFieldEnabled(
    status: TileLayoutPhaseStatus,
    timeKind: 'started' | 'completed',
  ) {
    if (status === 'not_started') return false
    if (timeKind === 'started') return status === 'in_progress' || status === 'completed'
    return status === 'completed'
  }

  static getStatusMeta(status: TileLayoutPhaseStatus) {
    return {
      label: TileLayoutWorkflowForm.STATUS_LABELS[status],
      type: TileLayoutWorkflowForm.STATUS_TYPE[status],
    }
  }

  static toSavePayload(form: TileLayoutWorkflowEditForm): TileLayoutWorkflowEditForm {
    return {
      tileLayoutStatus: form.tileLayoutStatus,
      tileLayoutStartedAt: (form.tileLayoutStartedAt || '').trim(),
      tileLayoutCompletedAt: (form.tileLayoutCompletedAt || '').trim(),
    }
  }

  static buildTimeSavePayload(
    workflow: TileLayoutWorkflowRecord,
    field: 'tileLayoutStartedAt' | 'tileLayoutCompletedAt',
    value: string,
  ): TileLayoutWorkflowEditForm {
    const form = TileLayoutWorkflowForm.createEditForm(workflow)
    form[field] = value
    return TileLayoutWorkflowForm.toSavePayload(form)
  }
}
