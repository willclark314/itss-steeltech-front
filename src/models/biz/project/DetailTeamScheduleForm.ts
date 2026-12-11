import { ProjectForm } from './ProjectForm'
import type { ProjectRecord } from './ProjectForm'
import type { PersonnelRecord } from '@/models/personnel'

export interface DetailTeamMemberWorkload {
  personnelId: string
  name: string
  position: string
  projects: ProjectRecord[]
}

export interface UnfinishedDetailProjectFilters {
  keyword?: string
  /** 含已暂停 */
  includePaused?: boolean
  /** 含已取消 */
  includeCancelled?: boolean
  /** 含已分配人员 */
  includeAssigned?: boolean
}

export class DetailTeamScheduleForm {
  static readonly DETAIL_TEAM = '细化组' as const

  static isDetailProject(record: ProjectRecord) {
    return ProjectForm.hasDetailGroupNature(record)
  }

  /** 可排班：进行中或未开始 */
  static isSchedulableProject(record: ProjectRecord) {
    return (
      record.status === ProjectForm.STATUS.ACTIVE ||
      record.status === ProjectForm.STATUS.NOT_STARTED
    )
  }

  static isPausedProject(record: ProjectRecord) {
    return record.status === ProjectForm.STATUS.PAUSED
  }

  static isCancelledProject(record: ProjectRecord) {
    return record.status === ProjectForm.STATUS.CANCELLED
  }

  static isDetailCompleted(record: ProjectRecord) {
    return record.detailCompleted
  }

  /** 成员排班「已完成」：细化进度完成，或项目流程状态已是已完成 */
  static isCompletedForMemberSchedule(record: ProjectRecord) {
    return (
      DetailTeamScheduleForm.isDetailCompleted(record) ||
      record.status === ProjectForm.STATUS.DONE
    )
  }

  static isUnassigned(record: ProjectRecord) {
    return record.assignedPersonnel.length === 0
  }

  static isAssignedTo(record: ProjectRecord, personnelId: string) {
    return record.assignedPersonnelIds.includes(personnelId)
  }

  static filterDetailTeamMembers(personnel: PersonnelRecord[]) {
    return personnel
      .filter((item) => item.team === DetailTeamScheduleForm.DETAIL_TEAM)
      .filter((item) => item.status === 'active')
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
  }

  static applyMemberOrder(members: PersonnelRecord[], orderedIds: string[]) {
    if (!orderedIds.length) return members

    const orderMap = new Map(orderedIds.map((id, index) => [id, index]))
    return [...members].sort((a, b) => {
      const indexA = orderMap.get(a.id)
      const indexB = orderMap.get(b.id)
      if (indexA !== undefined && indexB !== undefined) return indexA - indexB
      if (indexA !== undefined) return -1
      if (indexB !== undefined) return 1
      return a.name.localeCompare(b.name, 'zh-CN')
    })
  }

  static reorderMembers(
    members: PersonnelRecord[],
    sourceId: string,
    targetId: string,
  ) {
    if (sourceId === targetId) return members

    const next = [...members]
    const fromIndex = next.findIndex((item) => item.id === sourceId)
    const toIndex = next.findIndex((item) => item.id === targetId)
    if (fromIndex < 0 || toIndex < 0) return members

    const [moved] = next.splice(fromIndex, 1)
    next.splice(toIndex, 0, moved)
    return next
  }

  static matchesLeftPanelProject(
    record: ProjectRecord,
    {
      includePaused = false,
      includeCancelled = false,
      includeAssigned = false,
    }: Pick<
      UnfinishedDetailProjectFilters,
      'includePaused' | 'includeCancelled' | 'includeAssigned'
    > = {},
  ) {
    if (!DetailTeamScheduleForm.isDetailProject(record)) return false

    const unassigned = DetailTeamScheduleForm.isUnassigned(record)
    const isSchedulable = DetailTeamScheduleForm.isSchedulableProject(record)
    const isPaused = DetailTeamScheduleForm.isPausedProject(record)
    const isCancelled = DetailTeamScheduleForm.isCancelledProject(record)
    const isDetailCompleted = DetailTeamScheduleForm.isDetailCompleted(record)

    if (isSchedulable && !isDetailCompleted && unassigned) return true
    if (includePaused && isPaused) return true
    if (includeCancelled && isCancelled) return true
    if (includeAssigned && isSchedulable && !isDetailCompleted && !unassigned)
      return true

    return false
  }

  static filterUnfinishedDetailProjects(
    projects: ProjectRecord[],
    filters: UnfinishedDetailProjectFilters = {},
  ) {
    const {
      keyword = '',
      includePaused = false,
      includeCancelled = false,
      includeAssigned = false,
    } = filters
    const normalizedKeyword = keyword.trim().toLowerCase()

    return projects
      .filter((item) =>
        DetailTeamScheduleForm.matchesLeftPanelProject(item, {
          includePaused,
          includeCancelled,
          includeAssigned,
        }),
      )
      .filter((item) => {
        if (!normalizedKeyword) return true
        return (
          item.projectNo.toLowerCase().includes(normalizedKeyword) ||
          item.name.toLowerCase().includes(normalizedKeyword) ||
          item.customer.toLowerCase().includes(normalizedKeyword) ||
          item.assignedPersonnel.some((person) =>
            person.name.toLowerCase().includes(normalizedKeyword),
          )
        )
      })
      .sort((a, b) => {
        const unassignedA = DetailTeamScheduleForm.isUnassigned(a) ? 0 : 1
        const unassignedB = DetailTeamScheduleForm.isUnassigned(b) ? 0 : 1
        if (unassignedA !== unassignedB) return unassignedA - unassignedB
        const dateA = a.receivedDate || ''
        const dateB = b.receivedDate || ''
        if (dateA !== dateB) return dateB.localeCompare(dateA)
        return a.projectNo.localeCompare(b.projectNo, 'zh-CN')
      })
  }

  static getMemberActiveDetailProjects(
    projects: ProjectRecord[],
    personnelId: string,
  ) {
    return projects
      .filter(
        (item) =>
          DetailTeamScheduleForm.isDetailProject(item) &&
          DetailTeamScheduleForm.isSchedulableProject(item) &&
          !DetailTeamScheduleForm.isDetailCompleted(item) &&
          DetailTeamScheduleForm.isAssignedTo(item, personnelId),
      )
      .sort((a, b) => a.projectNo.localeCompare(b.projectNo, 'zh-CN'))
  }

  /** 成员详情：未完成细化任务，按计划开始倒序 */
  static getMemberDetailActiveProjects(
    projects: ProjectRecord[],
    personnelId: string,
  ) {
    return DetailTeamScheduleForm.sortByPlannedStartDesc(
      DetailTeamScheduleForm.getMemberActiveDetailProjects(projects, personnelId),
    )
  }

  static normalizeCompletionDate(value: string | null | undefined) {
    const text = (value || '').trim()
    if (!text) return ''
    if (/^\d{4}-\d{2}$/.test(text)) return `${text}-01`
    return text.slice(0, 10)
  }

  /**
   * 完成日取建模/调图/排板完成日中的最晚值；
   * 缺失时回退 actualEndDate，再回退 plannedStartDate。
   */
  static getDetailCompletionDate(record: ProjectRecord) {
    const workflow = record.detailWorkflow
    const candidates = [
      DetailTeamScheduleForm.normalizeCompletionDate(workflow?.modelingCompletedAt),
      DetailTeamScheduleForm.normalizeCompletionDate(workflow?.drawingCompletedAt),
      DetailTeamScheduleForm.normalizeCompletionDate(workflow?.plateLayoutCompletedAt),
    ].filter(Boolean)
    if (candidates.length) {
      return candidates.reduce((latest, current) =>
        current > latest ? current : latest,
      )
    }
    return (
      DetailTeamScheduleForm.normalizeCompletionDate(record.actualEndDate) ||
      DetailTeamScheduleForm.normalizeCompletionDate(record.plannedStartDate)
    )
  }

  static getRecentCompletedSinceDate(months = 6, now = new Date()) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    date.setMonth(date.getMonth() - months)
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }

  static isRecentDetailCompleted(
    record: ProjectRecord,
    sinceDate = DetailTeamScheduleForm.getRecentCompletedSinceDate(),
  ) {
    if (!DetailTeamScheduleForm.isCompletedForMemberSchedule(record)) return false
    const completionDate = DetailTeamScheduleForm.getDetailCompletionDate(record)
    if (!completionDate) return false
    return completionDate >= sinceDate
  }

  /** 成员详情：近 N 个月已完成细化任务 */
  static getMemberDetailRecentCompletedProjects(
    projects: ProjectRecord[],
    personnelId: string,
    months = 6,
  ) {
    const sinceDate = DetailTeamScheduleForm.getRecentCompletedSinceDate(months)
    return DetailTeamScheduleForm.sortByPlannedStartDesc(
      projects.filter(
        (item) =>
          DetailTeamScheduleForm.isDetailProject(item) &&
          DetailTeamScheduleForm.isAssignedTo(item, personnelId) &&
          DetailTeamScheduleForm.isRecentDetailCompleted(item, sinceDate),
      ),
    )
  }

  static sortByPlannedStartDesc(projects: ProjectRecord[]) {
    return [...projects].sort((a, b) => {
      const dateA = (a.plannedStartDate || '').trim()
      const dateB = (b.plannedStartDate || '').trim()
      if (dateA && dateB && dateA !== dateB) return dateB.localeCompare(dateA)
      if (dateA && !dateB) return -1
      if (!dateA && dateB) return 1
      return a.projectNo.localeCompare(b.projectNo, 'zh-CN')
    })
  }

  static mergeMemberDetailProjects(
    activeProjects: ProjectRecord[],
    completedProjects: ProjectRecord[],
    includeCompleted: boolean,
  ) {
    if (!includeCompleted) {
      return DetailTeamScheduleForm.sortByPlannedStartDesc(activeProjects)
    }
    const byNo = new Map<string, ProjectRecord>()
    for (const item of activeProjects) byNo.set(item.projectNo, item)
    for (const item of completedProjects) {
      if (!byNo.has(item.projectNo)) byNo.set(item.projectNo, item)
    }
    return DetailTeamScheduleForm.sortByPlannedStartDesc([...byNo.values()])
  }

  static buildMemberWorkloads(
    members: PersonnelRecord[],
    projects: ProjectRecord[],
  ): DetailTeamMemberWorkload[] {
    return members.map((member) => ({
      personnelId: member.id,
      name: member.name,
      position: member.position,
      projects: DetailTeamScheduleForm.getMemberActiveDetailProjects(
        projects,
        member.id,
      ),
    }))
  }

  static formatAssignees(record: ProjectRecord) {
    if (!record.assignedPersonnel.length) return '未分配'
    return record.assignedPersonnel.map((person) => person.name).join('、')
  }

  /**
   * 拖放到目标人员后的分配结果。
   * - 默认：转派（从 source 移除并加入 target）
   * - append=true（按住 Ctrl）：将 target 追加到分配人员，不移除 source
   */
  static buildAssignmentAfterDrop(
    project: ProjectRecord,
    targetPersonnelId: string,
    sourcePersonnelId?: string,
    append = false,
  ) {
    if (sourcePersonnelId === targetPersonnelId) return null

    let nextIds = [...project.assignedPersonnelIds]

    if (sourcePersonnelId && !append) {
      nextIds = nextIds.filter((id) => id !== sourcePersonnelId)
    }

    if (nextIds.includes(targetPersonnelId)) return null

    return [...nextIds, targetPersonnelId]
  }
}
