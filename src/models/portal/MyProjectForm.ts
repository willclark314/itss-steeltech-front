import { DetailWorkflowForm } from '@/models/biz/project/DetailWorkflowForm'
import type { DetailMainPhase } from '@/models/biz/project/DetailWorkflowForm'
import { ProjectForm } from '@/models/biz/project/ProjectForm'
import type {
  NatureProgressPhase,
  ProjectRecord,
  ProjectStatus,
} from '@/models/biz/project/ProjectForm'

export const MY_PROJECT_DESIGN_TEAM = '设计组'
export const MY_PROJECT_DETAIL_TEAM = '细化组'
export const MY_PROJECT_DRAWING_OPERATOR_ROLE = 'drawing-operator'
export const MY_PROJECT_PLATE_LAYOUT_OPERATOR_ROLE = 'plate-layout-operator'

export type MyProjectDrawingTimeField = 'drawingStartedAt' | 'drawingCompletedAt'
export type MyProjectPlateLayoutTimeField = 'plateLayoutStartedAt' | 'plateLayoutCompletedAt'
export type MyProjectDesignTimeField = 'designStartedAt' | 'designCompletedAt'
export type MyProjectDateColumnMode = 'actual' | 'design' | 'drawing' | 'plate_layout'

export type MyProjectFlowSegmentKind = 'process' | 'design' | 'detail' | 'tile' | 'floorDeck'

export type MyProjectFlowFilterKind = 'process' | 'design' | 'detail' | 'detailMain' | 'tile' | 'floorDeck'

export interface MyProjectFlowFilterGroup {
  key: string
  label: string
  options: Array<{ value: string; label: string }>
}

export interface MyProjectFlowSegment {
  kind: MyProjectFlowSegmentKind
  label: string
  type: 'primary' | 'success' | 'warning' | 'danger' | 'info'
  editable: boolean
  usesDetailWorkflow: boolean
}

export class MyProjectForm {
  static isDrawingOperator(roleCodes: readonly string[]) {
    return roleCodes.includes(MY_PROJECT_DRAWING_OPERATOR_ROLE)
  }

  static isPlateLayoutOperator(roleCodes: readonly string[]) {
    return roleCodes.includes(MY_PROJECT_PLATE_LAYOUT_OPERATOR_ROLE)
  }

  /** 调图员 / 排板员应看到全部细化性质项目，而非仅本人被分配的项目 */
  static shouldSeeAllDetailProjects(roleCodes: readonly string[]) {
    return (
      MyProjectForm.isDrawingOperator(roleCodes) ||
      MyProjectForm.isPlateLayoutOperator(roleCodes)
    )
  }

  /**
   * 管理员代看某人时，按角色表还原其角色码（人员直绑 + 科室绑）。
   * 与后端 get_personnel_role_ids 规则对齐。
   */
  static resolveRoleCodesFromCatalog(
    personnelId: string,
    options: {
      roles: ReadonlyArray<{
        code: string
        status?: string
        assignedPersonnelIds?: readonly string[]
        assignedWorkshops?: readonly string[]
      }>
      workshop?: string
    },
  ) {
    if (!personnelId) return [] as string[]
    const workshop = (options.workshop || '').trim()
    const codes = new Set<string>()
    for (const role of options.roles) {
      if (role.status && role.status !== 'active') continue
      const code = (role.code || '').trim()
      if (!code) continue
      if (role.assignedPersonnelIds?.includes(personnelId)) {
        codes.add(code)
        continue
      }
      if (
        workshop &&
        role.assignedWorkshops?.some((item) => (item || '').trim() === workshop)
      ) {
        codes.add(code)
      }
    }
    return [...codes]
  }

  static isDesignTeam(personnelTeam = '') {
    return personnelTeam === MY_PROJECT_DESIGN_TEAM
  }

  static getDateColumnMode(
    roleCodes: readonly string[],
    personnelTeam = '',
  ): MyProjectDateColumnMode {
    if (MyProjectForm.isDrawingOperator(roleCodes)) return 'drawing'
    if (MyProjectForm.isPlateLayoutOperator(roleCodes)) return 'plate_layout'
    if (personnelTeam === MY_PROJECT_DESIGN_TEAM) return 'design'
    return 'actual'
  }

  /** 「我的项目」列表查询条件：特殊角色看全部细化项目，其余按分配人过滤 */
  static buildListFilters(options: {
    keyword?: string
    personnelId: string
    personnelTeam?: string
    roleCodes?: readonly string[]
    flowFilters?: readonly string[]
  }) {
    const roleCodes = options.roleCodes ?? []
    const seeAllDetail = MyProjectForm.shouldSeeAllDetailProjects(roleCodes)
    const flowFilters = options.flowFilters?.length ? [...options.flowFilters] : undefined

    return {
      keyword: options.keyword || undefined,
      ...(seeAllDetail
        ? { natures: [ProjectForm.NATURE.DETAIL] }
        : { assignedPersonnelId: options.personnelId }),
      ...(flowFilters
        ? {
            flowFilters,
            personnelTeam: options.personnelTeam || '',
          }
        : {}),
    }
  }

  static canEditDesignProgress(
    personnelTeam: string,
    record: Pick<ProjectRecord, 'natures' | 'status' | 'designWorkflow'>,
  ) {
    return (
      ProjectForm.canEditNatureProgressByStatus(record.status) &&
      personnelTeam === MY_PROJECT_DESIGN_TEAM &&
      ProjectForm.isNatureApplicable(record, ProjectForm.NATURE.DESIGN) &&
      Boolean(record.designWorkflow)
    )
  }

  static canEditDetailProgress(
    personnelTeam: string,
    record: Pick<ProjectRecord, 'natures' | 'status'>,
  ) {
    return (
      ProjectForm.canEditNatureProgressByStatus(record.status) &&
      personnelTeam === MY_PROJECT_DETAIL_TEAM &&
      ProjectForm.hasDetailGroupNature(record)
    )
  }

  static getFlowSegments(
    record: Pick<
      ProjectRecord,
      | 'status'
      | 'natures'
      | 'designCompleted'
      | 'detailCompleted'
      | 'tileLayoutCompleted'
      | 'floorDeckLayoutCompleted'
      | 'assignedPersonnel'
      | 'designWorkPath'
      | 'detailWorkPath'
      | 'detailWorkflow'
      | 'designWorkflow'
      | 'tileLayoutWorkflow'
      | 'floorDeckLayoutWorkflow'
    >,
    personnelTeam: string,
  ): MyProjectFlowSegment[] {
    const processMeta = ProjectForm.STATUS_MAP[record.status]
    const segments: MyProjectFlowSegment[] = [
      {
        kind: 'process',
        label: processMeta.label,
        type: processMeta.type,
        editable: true,
        usesDetailWorkflow: false,
      },
    ]

    if (ProjectForm.hasDualNatureTasks(record)) {
      segments.push({
        kind: 'design',
        ...ProjectForm.getNatureProgressMeta(record, ProjectForm.NATURE.DESIGN),
        editable: MyProjectForm.canEditDesignProgress(personnelTeam, record),
        usesDetailWorkflow: false,
      })
      segments.push({
        kind: 'detail',
        ...DetailWorkflowForm.getMainPhaseMeta(record),
        editable: MyProjectForm.canEditDetailProgress(personnelTeam, record),
        usesDetailWorkflow: DetailWorkflowForm.needsDetailWorkflow(record.natures),
      })
      MyProjectForm._appendTileFloorDeckSegments(record, segments)
      return segments
    }

    if (
      DetailWorkflowForm.needsDetailWorkflow(record.natures) &&
      record.detailWorkflow
    ) {
      segments.push({
        kind: 'detail',
        ...DetailWorkflowForm.getMainPhaseMeta(record),
        editable: MyProjectForm.canEditDetailProgress(personnelTeam, record),
        usesDetailWorkflow: true,
      })
      MyProjectForm._appendTileFloorDeckSegments(record, segments)
      return segments
    }

    if (ProjectForm.isNatureApplicable(record, ProjectForm.NATURE.DESIGN)) {
      segments.push({
        kind: 'design',
        ...ProjectForm.getNatureProgressMeta(record, ProjectForm.NATURE.DESIGN),
        editable: MyProjectForm.canEditDesignProgress(personnelTeam, record),
        usesDetailWorkflow: false,
      })
    } else if (ProjectForm.hasDetailGroupNature(record)) {
      segments.push({
        kind: 'detail',
        ...ProjectForm.getNatureProgressMeta(record, ProjectForm.NATURE.DETAIL),
        editable: MyProjectForm.canEditDetailProgress(personnelTeam, record),
        usesDetailWorkflow: false,
      })
    }

    MyProjectForm._appendTileFloorDeckSegments(record, segments)
    return segments
  }

  static getAdminFlowSegments(
    record: Pick<
      ProjectRecord,
      | 'status'
      | 'natures'
      | 'designCompleted'
      | 'detailCompleted'
      | 'tileLayoutCompleted'
      | 'floorDeckLayoutCompleted'
      | 'assignedPersonnel'
      | 'designWorkPath'
      | 'detailWorkPath'
      | 'detailWorkflow'
      | 'designWorkflow'
      | 'tileLayoutWorkflow'
      | 'floorDeckLayoutWorkflow'
    >,
  ): MyProjectFlowSegment[] {
    const processMeta = ProjectForm.STATUS_MAP[record.status]
    const segments: MyProjectFlowSegment[] = [
      {
        kind: 'process',
        label: processMeta.label,
        type: processMeta.type,
        editable: true,
        usesDetailWorkflow: false,
      },
    ]

    if (ProjectForm.hasDualNatureTasks(record)) {
      segments.push({
        kind: 'design',
        ...ProjectForm.getNatureProgressMeta(record, ProjectForm.NATURE.DESIGN),
        editable:
          ProjectForm.canEditNatureProgressByStatus(record.status) &&
          ProjectForm.isNatureApplicable(record, ProjectForm.NATURE.DESIGN) &&
          Boolean(record.designWorkflow),
        usesDetailWorkflow: false,
      })
      segments.push({
        kind: 'detail',
        ...DetailWorkflowForm.getMainPhaseMeta(record),
        editable:
          ProjectForm.canEditNatureProgressByStatus(record.status) &&
          ProjectForm.hasDetailGroupNature(record),
        usesDetailWorkflow: DetailWorkflowForm.needsDetailWorkflow(record.natures),
      })
      MyProjectForm._appendTileFloorDeckSegments(record, segments)
      return segments
    }

    if (
      DetailWorkflowForm.needsDetailWorkflow(record.natures) &&
      record.detailWorkflow
    ) {
      segments.push({
        kind: 'detail',
        ...DetailWorkflowForm.getMainPhaseMeta(record),
        editable:
          ProjectForm.canEditNatureProgressByStatus(record.status) &&
          ProjectForm.hasDetailGroupNature(record),
        usesDetailWorkflow: true,
      })
      MyProjectForm._appendTileFloorDeckSegments(record, segments)
      return segments
    }

    if (ProjectForm.isNatureApplicable(record, ProjectForm.NATURE.DESIGN)) {
      segments.push({
        kind: 'design',
        ...ProjectForm.getNatureProgressMeta(record, ProjectForm.NATURE.DESIGN),
        editable:
          ProjectForm.canEditNatureProgressByStatus(record.status) &&
          Boolean(record.designWorkflow),
        usesDetailWorkflow: false,
      })
    } else if (ProjectForm.hasDetailGroupNature(record)) {
      segments.push({
        kind: 'detail',
        ...ProjectForm.getNatureProgressMeta(record, ProjectForm.NATURE.DETAIL),
        editable: ProjectForm.canEditNatureProgressByStatus(record.status),
        usesDetailWorkflow: false,
      })
    }

    MyProjectForm._appendTileFloorDeckSegments(record, segments)
    return segments
  }

  private static _appendTileFloorDeckSegments(
    record: Pick<
      ProjectRecord,
      | 'status'
      | 'natures'
      | 'designCompleted'
      | 'detailCompleted'
      | 'tileLayoutCompleted'
      | 'floorDeckLayoutCompleted'
      | 'assignedPersonnel'
      | 'designWorkPath'
      | 'detailWorkPath'
      | 'designWorkflow'
      | 'tileLayoutWorkflow'
      | 'floorDeckLayoutWorkflow'
    >,
    segments: MyProjectFlowSegment[],
  ) {
    const canEdit = ProjectForm.canEditNatureProgressByStatus(record.status)
    if (ProjectForm.isNatureApplicable(record, ProjectForm.NATURE.TILE_LAYOUT)) {
      segments.push({
        kind: 'tile',
        ...ProjectForm.getNatureProgressMeta(record, ProjectForm.NATURE.TILE_LAYOUT),
        editable: canEdit && Boolean(record.tileLayoutWorkflow),
        usesDetailWorkflow: false,
      })
    }
    if (ProjectForm.isNatureApplicable(record, ProjectForm.NATURE.FLOOR_DECK_LAYOUT)) {
      segments.push({
        kind: 'floorDeck',
        ...ProjectForm.getNatureProgressMeta(record, ProjectForm.NATURE.FLOOR_DECK_LAYOUT),
        editable: canEdit && Boolean(record.floorDeckLayoutWorkflow),
        usesDetailWorkflow: false,
      })
    }
  }

  static getTileProgressOptions(record: ProjectRecord) {
    const currentPhase =
      ProjectForm.getNatureProgressPhase(record, ProjectForm.NATURE.TILE_LAYOUT) ?? 'not_started'
    const phases: NatureProgressPhase[] = ['not_started', 'in_progress', 'completed']
    return phases.map((phase) => ({
      value: phase,
      label: ProjectForm.NATURE_PROGRESS_LABELS.tile_layout[phase],
      selected: phase === currentPhase,
    }))
  }

  static getProcessStatusOptions() {
    return ProjectForm.STATUS_FORM_OPTIONS
  }

  static getDesignProgressOptions(record: ProjectRecord) {
    const currentPhase =
      ProjectForm.getNatureProgressPhase(record, ProjectForm.NATURE.DESIGN) ?? 'not_started'
    const phases: NatureProgressPhase[] = ['not_started', 'in_progress', 'completed']
    return phases.map((phase) => ({
      value: phase,
      label: ProjectForm.NATURE_PROGRESS_LABELS.design[phase],
      selected: phase === currentPhase,
    }))
  }

  static getSimpleDetailProgressOptions(record: ProjectRecord) {
    const currentPhase =
      ProjectForm.getNatureProgressPhase(record, ProjectForm.NATURE.DETAIL) ?? 'not_started'
    const phases: NatureProgressPhase[] = ['not_started', 'in_progress', 'completed']
    return phases.map((phase) => ({
      value: phase,
      label: ProjectForm.NATURE_PROGRESS_LABELS.detail[phase],
      selected: phase === currentPhase,
    }))
  }

  static progressPhaseToDesignCompleted(phase: NatureProgressPhase) {
    return phase === 'completed'
  }

  static progressPhaseToDetailCompleted(phase: NatureProgressPhase) {
    return phase === 'completed'
  }

  static buildProcessStatusPayload(status: ProjectStatus) {
    return { status }
  }

  static buildProcessEditPayload(input: {
    status: ProjectStatus
    plannedStartDate: string
    plannedEndDate: string
  }) {
    return {
      status: input.status,
      plannedStartDate: input.plannedStartDate,
      plannedEndDate: input.plannedEndDate,
    }
  }

  static buildDesignProgressPayload(phase: NatureProgressPhase) {
    return { designCompleted: MyProjectForm.progressPhaseToDesignCompleted(phase) }
  }

  /** 设计进度弹层保存：按独立 designStatus 写入设计流程 */
  static buildDesignWorkflowProgressPayload(
    phase: NatureProgressPhase,
    dates?: { designStartedAt?: string; designCompletedAt?: string },
  ) {
    return {
      designStatus: phase,
      designStartedAt: (dates?.designStartedAt || '').trim(),
      designCompletedAt: (dates?.designCompletedAt || '').trim(),
    }
  }

  static buildSimpleDetailProgressPayload(phase: NatureProgressPhase) {
    return { detailCompleted: MyProjectForm.progressPhaseToDetailCompleted(phase) }
  }

  static encodeFlowFilter(kind: MyProjectFlowFilterKind, value: string) {
    return `${kind}:${value}`
  }

  static parseFlowFilter(filterValue: string): { kind: MyProjectFlowFilterKind; value: string } | null {
    const separatorIndex = filterValue.indexOf(':')
    if (separatorIndex <= 0) return null
    const kind = filterValue.slice(0, separatorIndex) as MyProjectFlowFilterKind
    const value = filterValue.slice(separatorIndex + 1)
    if (!value) return null
    if (kind !== 'process' && kind !== 'design' && kind !== 'detail' && kind !== 'detailMain' && kind !== 'tile' && kind !== 'floorDeck') {
      return null
    }
    return { kind, value }
  }

  static getFlowFilterGroups(personnelTeam: string): MyProjectFlowFilterGroup[] {
    const groups: MyProjectFlowFilterGroup[] = [
      {
        key: 'process',
        label: '项目流程',
        options: ProjectForm.STATUS_FORM_OPTIONS.map((item) => ({
          value: MyProjectForm.encodeFlowFilter('process', item.value),
          label: item.label,
        })),
      },
    ]

    if (personnelTeam === MY_PROJECT_DESIGN_TEAM) {
      const phases: NatureProgressPhase[] = ['not_started', 'in_progress', 'completed']
      groups.push({
        key: 'design',
        label: '设计进度',
        options: phases.map((phase) => ({
          value: MyProjectForm.encodeFlowFilter('design', phase),
          label: ProjectForm.NATURE_PROGRESS_LABELS.design[phase],
        })),
      })
      return groups
    }

    if (personnelTeam === MY_PROJECT_DETAIL_TEAM) {
      const simplePhases: NatureProgressPhase[] = ['not_started', 'in_progress', 'completed']
      const detailMainOrder: DetailMainPhase[] = [
        'pending_modeling',
        'modeling',
        'drawing',
        'drawing_plate_layout',
        'drawing_finishing',
        'plate_layout_finishing',
        'detail_completed',
      ]

      groups.push({
        key: 'detail',
        label: '细化进度',
        options: [
          ...simplePhases.map((phase) => ({
            value: MyProjectForm.encodeFlowFilter('detail', phase),
            label: ProjectForm.NATURE_PROGRESS_LABELS.detail[phase],
          })),
          ...detailMainOrder.map((phase) => ({
            value: MyProjectForm.encodeFlowFilter('detailMain', phase),
            label: DetailWorkflowForm.MAIN_PHASE_LABELS[phase],
          })),
        ],
      })
    }

    // Tile & floor deck progress groups always shown (no team dependency)
    const phases: NatureProgressPhase[] = ['not_started', 'in_progress', 'completed']
    groups.push({
      key: 'tile',
      label: '排瓦进度',
      options: phases.map((phase) => ({
        value: MyProjectForm.encodeFlowFilter('tile', phase),
        label: ProjectForm.NATURE_PROGRESS_LABELS.tile_layout[phase],
      })),
    })
    groups.push({
      key: 'floorDeck',
      label: '排楼板进度',
      options: phases.map((phase) => ({
        value: MyProjectForm.encodeFlowFilter('floorDeck', phase),
        label: ProjectForm.NATURE_PROGRESS_LABELS.floor_deck_layout[phase],
      })),
    })

    return groups
  }

  static matchesFlowFilter(
    record: ProjectRecord,
    personnelTeam: string,
    filterValue: string,
  ): boolean {
    const parsed = MyProjectForm.parseFlowFilter(filterValue)
    if (!parsed) return false

    if (parsed.kind === 'process') {
      return record.status === (parsed.value as ProjectStatus)
    }

    if (parsed.kind === 'design') {
      if (personnelTeam !== MY_PROJECT_DESIGN_TEAM) return false
      const phase = ProjectForm.getNatureProgressPhase(record, ProjectForm.NATURE.DESIGN)
      return phase === parsed.value
    }

    if (parsed.kind === 'detail') {
      if (personnelTeam !== MY_PROJECT_DETAIL_TEAM) return false
      const usesWorkflow =
        DetailWorkflowForm.needsDetailWorkflow(record.natures) && Boolean(record.detailWorkflow)
      if (usesWorkflow) return false
      const phase = ProjectForm.getNatureProgressPhase(record, ProjectForm.NATURE.DETAIL)
      return phase === parsed.value
    }

    if (parsed.kind === 'detailMain') {
      if (personnelTeam !== MY_PROJECT_DETAIL_TEAM) return false
      if (
        !DetailWorkflowForm.needsDetailWorkflow(record.natures) ||
        !record.detailWorkflow
      ) {
        return false
      }
      const hasPlateLayout = DetailWorkflowForm.hasPlateLayoutPhase(record.detailWorkflow)
      const phase = DetailWorkflowForm.deriveMainPhase(record.detailWorkflow, hasPlateLayout)
      return phase === parsed.value
    }

    if (parsed.kind === 'tile') {
      if (!ProjectForm.isNatureApplicable(record, ProjectForm.NATURE.TILE_LAYOUT)) return false
      const phase = ProjectForm.getNatureProgressPhase(record, ProjectForm.NATURE.TILE_LAYOUT)
      return phase === parsed.value
    }

    if (parsed.kind === 'floorDeck') {
      if (!ProjectForm.isNatureApplicable(record, ProjectForm.NATURE.FLOOR_DECK_LAYOUT)) return false
      const phase = ProjectForm.getNatureProgressPhase(record, ProjectForm.NATURE.FLOOR_DECK_LAYOUT)
      return phase === parsed.value
    }

    return false
  }

  static matchesFlowFilters(
    record: ProjectRecord,
    personnelTeam: string,
    filterValues: readonly string[],
  ): boolean {
    if (!filterValues.length) return true
    return filterValues.some((filterValue) =>
      MyProjectForm.matchesFlowFilter(record, personnelTeam, filterValue),
    )
  }

  static getFlowFilterLabel(filterGroups: MyProjectFlowFilterGroup[], filterValue: string) {
    for (const group of filterGroups) {
      const matched = group.options.find((option) => option.value === filterValue)
      if (matched) return matched.label
    }
    return filterValue
  }

  /** 当前员工是否为该项目在本组的唯一负责人 */
  static isOwnProject(
    record: Pick<ProjectRecord, 'assignedPersonnel' | 'assignedPersonnelIds'>,
    personnelId: string,
    personnelTeam: string,
  ) {
    if (!personnelId || !record.assignedPersonnelIds.includes(personnelId)) return false
    const teamAssignees = record.assignedPersonnel.filter((person) => person.team === personnelTeam)
    return teamAssignees.length === 1 && teamAssignees[0]?.id === personnelId
  }

  /** 非本人负责的项目（同组另有负责人）可退出 */
  static canLeaveProject(
    record: Pick<ProjectRecord, 'assignedPersonnel' | 'assignedPersonnelIds'>,
    personnelId: string,
    personnelTeam: string,
  ) {
    if (!personnelId || !record.assignedPersonnelIds.includes(personnelId)) return false
    return !MyProjectForm.isOwnProject(record, personnelId, personnelTeam)
  }
}
