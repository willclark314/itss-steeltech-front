export type DrawingReviewType = 'design' | 'detail'

/** 校审项目综合状态（由校对/审核进度推导） */
export type DrawingReviewStatus = 'draft' | 'in_progress' | 'need_revision' | 'approved'

/** 校对或审核各自的流程状态（互相独立，可随时改回） */
export type ProcessStatus = 'not_started' | 'in_progress' | 'pass' | 'revise'

export type CommentStage = 'proof' | 'audit'
export type CommentKind =
  | 'design_drawing'
  | 'calc_model'
  | 'detail_drawing'
  | 'detail_model'
  | 'bom_list'

export interface DrawingReviewCommentImage {
  id: string
  commentId: string
  fileName: string
  filePath: string
  fileSize: number
  mimeType: string
  sortOrder: number
  url: string
  createdAt?: string
}

export interface DrawingReviewComment {
  id: string
  reviewId: number
  commentStage: CommentStage
  commentKind: CommentKind
  authorId: string
  authorName: string
  targetName: string
  locationRef: string
  content: string
  images: DrawingReviewCommentImage[]
  createdAt: string
  updatedAt?: string | null
}

export interface DrawingReviewAssignee {
  id: string
  name: string
  team: string
}

export interface DrawingReviewRecord {
  id: number
  reviewType: DrawingReviewType
  projectId: string
  projectNo: string
  projectName: string
  drawingSetName: string
  drawingVersion: string
  reviewSeq: number
  reviewNo: string
  issueNote: string
  issueDate: string
  remark: string
  modelerId: string
  modelerIds?: string[]
  modelerName: string
  issuerId: string
  issuerIds?: string[]
  issuerName: string
  proofreaderId: string
  proofreaderIds?: string[]
  proofreaderName: string
  auditorId: string
  auditorIds?: string[]
  auditorName: string
  status: DrawingReviewStatus | string
  proofStatus: ProcessStatus
  auditStatus: ProcessStatus
  proofConclusion?: ProcessStatus | null
  auditConclusion?: ProcessStatus | null
  proofCommentCount: number
  auditCommentCount: number
  commentCount: number
  workPath: string
  natures: string[]
  assignees: DrawingReviewAssignee[]
  workflow: Record<string, string> | null
  peerReviewType: DrawingReviewType
  peerReviewCount: number
  comments?: DrawingReviewComment[]
  createdAt: string
  updatedAt?: string | null
}

export interface DrawingReviewEditForm {
  projectNo: string
  drawingSetName: string
  drawingVersion: string
  reviewNo: string
  issueNote: string
  issueDate: string
  remark: string
  /** 建模人多选 id */
  modelerIds: string[]
  modelerName: string
  /** 出图人多选 id */
  issuerIds: string[]
  issuerName: string
  /** 校对人多选 id */
  proofreaderIds: string[]
  proofreaderName: string
  /** 审核人多选 id */
  auditorIds: string[]
  auditorName: string
}

export interface DrawingReviewCommentForm {
  commentStage: CommentStage
  commentKind: CommentKind
  targetName: string
  locationRef: string
  content: string
}

export class DrawingReviewForm {
  static readonly TYPE = {
    DESIGN: 'design' as const,
    DETAIL: 'detail' as const,
  }

  /** 新建校审项目时的默认校对人 / 审核人姓名 */
  static readonly DEFAULT_PROOFREADER_NAME = '常东港'
  static readonly DEFAULT_AUDITOR_NAME = '陈魏'

  static readonly STATUS_LABELS: Record<DrawingReviewStatus, string> = {
    draft: '草稿',
    in_progress: '进行中',
    need_revision: '需修改',
    approved: '已通过',
  }

  static readonly STATUS_TYPE: Record<
    DrawingReviewStatus,
    'info' | 'warning' | 'primary' | 'success' | 'danger'
  > = {
    draft: 'info',
    in_progress: 'primary',
    need_revision: 'danger',
    approved: 'success',
  }

  static readonly STATUS_OPTIONS: Array<{ label: string; value: DrawingReviewStatus }> = (
    Object.keys(DrawingReviewForm.STATUS_LABELS) as DrawingReviewStatus[]
  ).map((value) => ({
    value,
    label: DrawingReviewForm.STATUS_LABELS[value],
  }))

  static readonly PROCESS_LABELS: Record<ProcessStatus, string> = {
    not_started: '未开始',
    in_progress: '进行中',
    pass: '通过',
    revise: '需修改',
  }

  static readonly PROCESS_OPTIONS: Array<{ label: string; value: ProcessStatus }> = [
    { value: 'not_started', label: '未开始' },
    { value: 'in_progress', label: '进行中' },
    { value: 'pass', label: '通过' },
    { value: 'revise', label: '需修改' },
  ]

  static readonly STAGE_LABELS: Record<CommentStage, string> = {
    proof: '校对',
    audit: '审核',
  }

  static readonly KIND_LABELS: Record<CommentKind, string> = {
    design_drawing: '设计图纸',
    calc_model: '计算模型',
    detail_drawing: '加工详图',
    detail_model: '细化模型',
    bom_list: '清单',
  }

  /** 仅设计校审有套图；细化无套图概念 */
  static readonly DESIGN_SET_OPTIONS = ['建筑图', '钢结构图', '排瓦图'] as const

  static drawingSetOptions(reviewType: DrawingReviewType): string[] {
    return reviewType === 'design' ? [...DrawingReviewForm.DESIGN_SET_OPTIONS] : []
  }

  /** 设计必须填套图；细化无套图 */
  static drawingSetRequired(reviewType: DrawingReviewType): boolean {
    return reviewType === 'design'
  }

  static kindOptions(reviewType: DrawingReviewType): Array<{ label: string; value: CommentKind }> {
    if (reviewType === 'design') {
      return [
        { value: 'design_drawing', label: '设计图纸' },
        { value: 'calc_model', label: '计算模型' },
      ]
    }
    return [
      { value: 'detail_model', label: '细化模型' },
      { value: 'detail_drawing', label: '加工详图' },
      { value: 'bom_list', label: '清单' },
      { value: 'design_drawing', label: '设计图纸' },
    ]
  }

  static defaultKind(reviewType: DrawingReviewType): CommentKind {
    return reviewType === 'design' ? 'design_drawing' : 'detail_model'
  }

  /** 图纸类意见（设计图纸 / 加工详图）：位置字段按页数展示 */
  static isDrawingPageKind(kind: CommentKind): boolean {
    return kind === 'design_drawing' || kind === 'detail_drawing'
  }

  /** 必须填写图纸页数的意见类型（仅加工详图；设计图纸可空） */
  static requiresDrawingPage(kind: CommentKind): boolean {
    return kind === 'detail_drawing'
  }

  static locationLabel(kind: CommentKind): string {
    if (DrawingReviewForm.isDrawingPageKind(kind)) return '页数'
    if (kind === 'bom_list') return '行号/条目'
    return '位置说明'
  }

  static targetNameLabel(kind: CommentKind): string {
    if (DrawingReviewForm.isDrawingPageKind(kind)) return '图纸名称'
    if (kind === 'bom_list') return '清单名称'
    return '模型名称'
  }

  static normalizeStatus(status: string): DrawingReviewStatus {
    if (status === 'approved' || status === 'need_revision' || status === 'draft' || status === 'in_progress') {
      return status
    }
    if (
      status === 'pending_proof' ||
      status === 'proofing' ||
      status === 'pending_audit' ||
      status === 'auditing'
    ) {
      return 'in_progress'
    }
    return 'draft'
  }

  static statusLabel(status: string) {
    return DrawingReviewForm.STATUS_LABELS[DrawingReviewForm.normalizeStatus(status)]
  }

  static statusType(status: string) {
    return DrawingReviewForm.STATUS_TYPE[DrawingReviewForm.normalizeStatus(status)]
  }

  static normalizeProcess(value?: string | null): ProcessStatus {
    if (value === 'in_progress' || value === 'pass' || value === 'revise' || value === 'not_started') {
      return value
    }
    return 'not_started'
  }

  static formatDate(date: Date = new Date()) {
    const yyyy = date.getFullYear()
    const mm = String(date.getMonth() + 1).padStart(2, '0')
    const dd = String(date.getDate()).padStart(2, '0')
    return `${yyyy}-${mm}-${dd}`
  }

  /** 将逗号/顿号等分隔的人员 id 拆成数组（兼容旧单人数据） */
  static splitPersonIds(raw?: string | string[] | null): string[] {
    if (Array.isArray(raw)) {
      return [...new Set(raw.map((item) => String(item).trim()).filter(Boolean))]
    }
    const text = (raw || '').trim()
    if (!text) return []
    return [...new Set(text.split(/[,，;；\s]+/).map((item) => item.trim()).filter(Boolean))]
  }

  static createEmptyForm(): DrawingReviewEditForm {
    return {
      projectNo: '',
      drawingSetName: '',
      drawingVersion: 'v1',
      reviewNo: '',
      issueNote: '',
      issueDate: DrawingReviewForm.formatDate(),
      remark: '',
      modelerIds: [],
      modelerName: '',
      issuerIds: [],
      issuerName: '',
      proofreaderIds: [],
      proofreaderName: '',
      auditorIds: [],
      auditorName: '',
    }
  }

  static fromRecord(record: DrawingReviewRecord): DrawingReviewEditForm {
    return {
      projectNo: record.projectNo,
      drawingSetName: record.drawingSetName,
      drawingVersion: record.drawingVersion || 'v1',
      reviewNo: record.reviewNo,
      issueNote: record.issueNote || '',
      issueDate: record.issueDate || '',
      remark: record.remark || '',
      modelerIds: DrawingReviewForm.splitPersonIds(record.modelerIds ?? record.modelerId),
      modelerName: record.modelerName || '',
      issuerIds: DrawingReviewForm.splitPersonIds(record.issuerIds ?? record.issuerId),
      issuerName: record.issuerName || '',
      proofreaderIds: DrawingReviewForm.splitPersonIds(
        record.proofreaderIds ?? record.proofreaderId,
      ),
      proofreaderName: record.proofreaderName || '',
      auditorIds: DrawingReviewForm.splitPersonIds(record.auditorIds ?? record.auditorId),
      auditorName: record.auditorName || '',
    }
  }

  static createEmptyCommentForm(
    reviewType: DrawingReviewType,
    stage: CommentStage = 'proof',
  ): DrawingReviewCommentForm {
    return {
      commentStage: stage,
      commentKind: DrawingReviewForm.defaultKind(reviewType),
      targetName: '',
      locationRef: '',
      content: '',
    }
  }

  /** 从表底空行点选时：复制上一行阶段/类型/目标/页数；意见文字与截图保持为空 */
  static createCommentFormFromPrevious(
    reviewType: DrawingReviewType,
    previous: Pick<
      DrawingReviewCommentForm,
      'commentStage' | 'commentKind' | 'targetName' | 'locationRef'
    > | null | undefined,
    filterStage: CommentStage | 'all' = 'all',
  ): DrawingReviewCommentForm {
    if (previous) {
      return {
        commentStage: previous.commentStage,
        commentKind: previous.commentKind,
        targetName: previous.targetName || '',
        locationRef: previous.locationRef || '',
        content: '',
      }
    }
    const stage: CommentStage = filterStage === 'audit' ? 'audit' : 'proof'
    return DrawingReviewForm.createEmptyCommentForm(reviewType, stage)
  }

  static pageTitle(reviewType: DrawingReviewType): string {
    return reviewType === 'design' ? '设计校审' : '细化校审'
  }
}
