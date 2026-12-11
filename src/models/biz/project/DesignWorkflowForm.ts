import { ProjectForm } from './ProjectForm'
import type { ProjectNatureCode } from './ProjectForm'

export type DesignPhaseStatus = 'not_started' | 'in_progress' | 'completed'

export interface DesignWorkflowRecord {
  designStatus: DesignPhaseStatus
  designStartedAt: string
  designCompletedAt: string
  designAreaSqm: number | null
  designAreaUpdatedAt: string
  designAreaUpdatedBy: string
  designAreaUpdatedByName: string
}

export interface DesignWorkflowEditForm {
  designStatus: DesignPhaseStatus
  designStartedAt: string
  designCompletedAt: string
}

export class DesignWorkflowForm {
  static readonly DATE_FORMAT = 'YYYY-MM-DD'

  static readonly STATUS = {
    NOT_STARTED: 'not_started',
    IN_PROGRESS: 'in_progress',
    COMPLETED: 'completed',
  } as const

  static readonly STATUS_LABELS: Record<DesignPhaseStatus, string> = {
    not_started: '未设计',
    in_progress: '设计中',
    completed: '设计完',
  }

  static readonly STATUS_TYPE: Record<
    DesignPhaseStatus,
    'primary' | 'success' | 'warning' | 'info'
  > = {
    not_started: 'info',
    in_progress: 'primary',
    completed: 'success',
  }

  static readonly STATUS_OPTIONS: DesignPhaseStatus[] = [
    'not_started',
    'in_progress',
    'completed',
  ]

  static needsDesignWorkflow(natures: readonly ProjectNatureCode[] | readonly string[]) {
    return natures.includes(ProjectForm.NATURE.DESIGN)
  }

  static createEditForm(workflow: DesignWorkflowRecord): DesignWorkflowEditForm {
    return {
      designStatus: workflow.designStatus || 'not_started',
      designStartedAt: (workflow.designStartedAt || '').trim(),
      designCompletedAt: (workflow.designCompletedAt || '').trim(),
    }
  }

  static applyStatusChange(form: DesignWorkflowEditForm, status: DesignPhaseStatus) {
    form.designStatus = status
    if (status === 'not_started') {
      form.designStartedAt = ''
      form.designCompletedAt = ''
      return
    }
    if (status === 'in_progress') {
      form.designCompletedAt = ''
      return
    }
  }

  static isTimeFieldEnabled(status: DesignPhaseStatus, timeKind: 'started' | 'completed') {
    if (status === 'not_started') return false
    if (timeKind === 'started') return status === 'in_progress' || status === 'completed'
    return status === 'completed'
  }

  static getStatusMeta(status: DesignPhaseStatus) {
    return {
      label: DesignWorkflowForm.STATUS_LABELS[status],
      type: DesignWorkflowForm.STATUS_TYPE[status],
    }
  }

  static toSavePayload(form: DesignWorkflowEditForm): DesignWorkflowEditForm {
    return {
      designStatus: form.designStatus,
      designStartedAt: (form.designStartedAt || '').trim(),
      designCompletedAt: (form.designCompletedAt || '').trim(),
    }
  }

  static buildTimeSavePayload(
    workflow: DesignWorkflowRecord,
    field: 'designStartedAt' | 'designCompletedAt',
    value: string,
  ): DesignWorkflowEditForm {
    const form = DesignWorkflowForm.createEditForm(workflow)
    form[field] = value
    return DesignWorkflowForm.toSavePayload(form)
  }

  static formatDesignArea(value: number | null | undefined) {
    if (value === null || value === undefined) return ''
    return String(value)
  }

  static formatDesignAreaDisplay(value: number | null | undefined) {
    const text = DesignWorkflowForm.formatDesignArea(value)
    return text || '-'
  }

  static getDesignAreaAuditTooltip(workflow: DesignWorkflowRecord | null | undefined) {
    if (!workflow?.designAreaUpdatedAt) return ''
    const updater = workflow.designAreaUpdatedByName || workflow.designAreaUpdatedBy
    if (updater) {
      return `${updater} · ${workflow.designAreaUpdatedAt}`
    }
    return workflow.designAreaUpdatedAt
  }
}
