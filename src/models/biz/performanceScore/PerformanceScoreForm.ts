/** 钢结构技术科班长级及以下科员月度绩效考核 */

export type PerformanceGrade = 'A' | 'B' | 'C' | ''

export interface PerformanceScoreRecord {
  id: string
  year: number
  month: number
  seq: number
  personnelId: string
  assesseeName: string
  assesseeTitle: string
  department: string
  assessorName: string
  assessorTitle: string
  scoreWorkTask: number | null
  scoreAttitude: number | null
  scoreStaffMgmt: number | null
  scoreSafety: number | null
  scoreAttendance: number | null
  bonusScore: number | null
  bonusNote: string
  totalScore: number | null
  grade: PerformanceGrade | string
  actualWage: number | null
  remark: string
}

export interface PerformanceScoreRow extends PerformanceScoreRecord {}

/** 月度评分单汇总（列表一行） */
export interface PerformanceScoreMonthSummary {
  year: number
  month: number
  title: string
  personCount: number
  gradeA: number
  gradeB: number
  gradeC: number
  ungradedCount: number
  assessorName: string
  department: string
  updatedAt: string
}

export class PerformanceScoreForm {
  static readonly DEFAULT_DEPARTMENT = '设备技术部'
  static readonly DEFAULT_ASSESSOR_NAME = '陈魏'
  static readonly DEFAULT_ASSESSOR_TITLE = '钢结构技术副科长'

  /**
   * 钢结构技术科班长级默认被考核人名单
   * 来源：【打印空白页】绩效评分单2026-8（批量打印）.xls
   */
  static readonly DEFAULT_ROSTER: Array<{
    assesseeName: string
    assesseeTitle: string
    department: string
    assessorName: string
    assessorTitle: string
  }> = [
    {
      assesseeName: '杨茂林',
      assesseeTitle: '钢构细化技术员',
      department: '设备技术部',
      assessorName: '陈魏',
      assessorTitle: '钢结构技术副科长',
    },
    {
      assesseeName: '薛长宏',
      assesseeTitle: '钢构细化技术员',
      department: '设备技术部',
      assessorName: '陈魏',
      assessorTitle: '钢结构技术副科长',
    },
    {
      assesseeName: '高毅',
      assesseeTitle: '钢构细化技术员',
      department: '设备技术部',
      assessorName: '陈魏',
      assessorTitle: '钢结构技术副科长',
    },
    {
      assesseeName: '向彬涛',
      assesseeTitle: '钢结构制图员',
      department: '设备技术部',
      assessorName: '陈魏',
      assessorTitle: '钢结构技术副科长',
    },
    {
      assesseeName: '李琰鑫',
      assesseeTitle: '钢构细化技术员',
      department: '设备技术部',
      assessorName: '陈魏',
      assessorTitle: '钢结构技术副科长',
    },
    {
      assesseeName: '常东港',
      assesseeTitle: '钢构细化技术员',
      department: '设备技术部',
      assessorName: '陈魏',
      assessorTitle: '钢结构技术副科长',
    },
    {
      assesseeName: '庞凌凯',
      assesseeTitle: '钢构细化技术员',
      department: '设备技术部',
      assessorName: '陈魏',
      assessorTitle: '钢结构技术副科长',
    },
    {
      assesseeName: '王邦耀',
      assesseeTitle: '钢构细化技术员',
      department: '设备技术部',
      assessorName: '陈魏',
      assessorTitle: '钢结构技术副科长',
    },
    {
      assesseeName: '林良峰',
      assesseeTitle: '材料排版技术员',
      department: '设备技术部',
      assessorName: '陈魏',
      assessorTitle: '钢结构技术副科长',
    },
    {
      assesseeName: '陈姜宏',
      assesseeTitle: '钢构细化技术员',
      department: '设备技术部',
      assessorName: '陈魏',
      assessorTitle: '钢结构技术副科长',
    },
    {
      assesseeName: '紫有龙',
      assesseeTitle: '钢结构制图员',
      department: '设备技术部',
      assessorName: '陈魏',
      assessorTitle: '钢结构技术副科长',
    },
    {
      assesseeName: '杜剑龙',
      assesseeTitle: '建筑施工图技术员',
      department: '设备技术部',
      assessorName: '陈魏',
      assessorTitle: '钢结构技术副科长',
    },
  ]

  /**
   * 考核项目与打分依据
   * 来源：【打印空白页】绩效评分单2026-8（批量打印）.xls
   */
  static readonly SCORE_ITEMS = [
    {
      key: 'scoreWorkTask' as const,
      label: '工作任务',
      weight: 40,
      criteria: [
        '1、不能够及时跟进、追踪工作，规定时间内未完成上级领导布置的工作，扣1-5分',
        '2、在规定周期内未出合理设计图，且无正当理由，扣1-5分',
        '3、不能保证工作质量，扣1-5分',
        '4、未能及时跟业主沟通导致产品报废、返工等影响部门财产损失的，扣5-10分',
      ],
    },
    {
      key: 'scoreAttitude' as const,
      label: '工作态度与责任感',
      weight: 20,
      criteria: [
        '1、遵守公司、部门各项规章制度，无违章、违纪现象，不符扣1-5分',
        '2、工作中表现为积极、主动，不符扣1-5分',
        '3、忠于职守、严守岗位，不符扣1-5分',
        '4、业主投诉服务不周到扣1-5分',
      ],
    },
    {
      key: 'scoreStaffMgmt' as const,
      label: '员工管理',
      weight: 10,
      criteria: [
        '1、员工和岗位能力不匹配，未能发挥个人所长，扣1-5分',
        '2、定期与上级领导有效沟通，团队氛围良好，不符扣1-5分',
      ],
    },
    {
      key: 'scoreSafety' as const,
      label: '安全管理',
      weight: 20,
      criteria: [
        '1、不遵守公司管理制度，对安全不重视，不正确穿戴劳保扣1-5分',
        '2、室外测绘，现场技术指导，遵守外部车间现场安全规定、准则，不符扣1-5分',
        '3、发生工伤事故，5000元以下扣2分，5000-20000扣3分，20000元以上扣5分',
      ],
    },
    {
      key: 'scoreAttendance' as const,
      label: '考勤管理',
      weight: 10,
      criteria: [
        '1、严格执行公司的考勤管理制度，不迟到、早退、旷工不符扣1-5分',
        '2、请假、病假及时上报上级领导并补写假条，不符扣1-5分',
      ],
    },
  ]

  static readonly GRADE_OPTIONS: Array<{ label: string; value: PerformanceGrade }> = [
    { label: 'A（93分以上）', value: 'A' },
    { label: 'B（60-92分）', value: 'B' },
    { label: 'C（＜60分）', value: 'C' },
  ]

  static getCurrentYear(): number {
    return new Date().getFullYear()
  }

  static getCurrentMonth(): number {
    return new Date().getMonth() + 1
  }

  static formatMonthLabel(year: number, month: number): string {
    return `${year}年${month}月`
  }

  static buildTitle(year: number, month: number): string {
    return `${PerformanceScoreForm.formatMonthLabel(year, month)}绩效评分`
  }

  static shiftMonth(year: number, month: number, delta: number) {
    let nextYear = year
    let nextMonth = month + delta
    while (nextMonth < 1) {
      nextMonth += 12
      nextYear -= 1
    }
    while (nextMonth > 12) {
      nextMonth -= 12
      nextYear += 1
    }
    return { year: nextYear, month: nextMonth }
  }

  static normalizeScore(value: number | null | undefined): number | null {
    if (value === null || value === undefined || value === ('' as unknown as number)) return null
    const num = Number(value)
    return Number.isFinite(num) ? Math.round(num) : null
  }

  static normalizeAmount(value: number | null | undefined): number | null {
    if (value === null || value === undefined || value === ('' as unknown as number)) return null
    const num = Number(value)
    return Number.isFinite(num) ? Math.round(num * 100) / 100 : null
  }

  static calcTotalScore(row: Pick<
    PerformanceScoreRecord,
    | 'scoreWorkTask'
    | 'scoreAttitude'
    | 'scoreStaffMgmt'
    | 'scoreSafety'
    | 'scoreAttendance'
    | 'bonusScore'
  >): number | null {
    const parts = [
      row.scoreWorkTask,
      row.scoreAttitude,
      row.scoreStaffMgmt,
      row.scoreSafety,
      row.scoreAttendance,
      row.bonusScore,
    ].map((v) => PerformanceScoreForm.normalizeScore(v))

    if (parts.every((v) => v === null)) return null
    return parts.reduce<number>((acc, v) => acc + (v ?? 0), 0)
  }

  /** 按评分表规则：A≥93，B 60-92，C＜60 */
  static deriveGrade(total: number | null | undefined): PerformanceGrade {
    const score = PerformanceScoreForm.normalizeScore(total)
    if (score === null) return ''
    if (score >= 93) return 'A'
    if (score >= 60) return 'B'
    return 'C'
  }

  static gradeTagType(grade: string): 'success' | 'warning' | 'danger' | 'info' {
    const normalized = String(grade || '').trim().toUpperCase()
    if (normalized === 'A') return 'success'
    if (normalized === 'B') return 'warning'
    if (normalized === 'C') return 'danger'
    return 'info'
  }

  /** 各考核项默认满分（取 weight），增分默认 0 */
  static createEmptyRow(year: number, month: number, seq = 1): PerformanceScoreRow {
    const fullScores = Object.fromEntries(
      PerformanceScoreForm.SCORE_ITEMS.map((item) => [item.key, item.weight]),
    ) as Pick<
      PerformanceScoreRow,
      | 'scoreWorkTask'
      | 'scoreAttitude'
      | 'scoreStaffMgmt'
      | 'scoreSafety'
      | 'scoreAttendance'
    >

    return PerformanceScoreForm.refreshComputed({
      id: '',
      year,
      month,
      seq,
      personnelId: '',
      assesseeName: '',
      assesseeTitle: '',
      department: PerformanceScoreForm.DEFAULT_DEPARTMENT,
      assessorName: PerformanceScoreForm.DEFAULT_ASSESSOR_NAME,
      assessorTitle: PerformanceScoreForm.DEFAULT_ASSESSOR_TITLE,
      ...fullScores,
      bonusScore: 0,
      bonusNote: '',
      totalScore: null,
      grade: '',
      actualWage: null,
      remark: '',
    })
  }

  /** 从上期名单复制人员信息，分数默认满分、增分 0，供本月调整 */
  static createRowsFromRoster(
    roster: Array<
      Partial<Pick<PerformanceScoreRecord, 'personnelId'>> &
        Pick<
          PerformanceScoreRecord,
          | 'assesseeName'
          | 'assesseeTitle'
          | 'department'
          | 'assessorName'
          | 'assessorTitle'
        >
    >,
    year: number,
    month: number,
  ): PerformanceScoreRow[] {
    return roster.map((item, index) => ({
      ...PerformanceScoreForm.createEmptyRow(year, month, index + 1),
      personnelId: item.personnelId || '',
      assesseeName: String(item.assesseeName || '').trim(),
      assesseeTitle: String(item.assesseeTitle || '').trim(),
      department:
        String(item.department || '').trim() || PerformanceScoreForm.DEFAULT_DEPARTMENT,
      assessorName:
        String(item.assessorName || '').trim() || PerformanceScoreForm.DEFAULT_ASSESSOR_NAME,
      assessorTitle:
        String(item.assessorTitle || '').trim() || PerformanceScoreForm.DEFAULT_ASSESSOR_TITLE,
    }))
  }

  /** 按标准默认名单生成本月空白评分行 */
  static createRowsFromDefaultRoster(year: number, month: number): PerformanceScoreRow[] {
    return PerformanceScoreForm.createRowsFromRoster(
      PerformanceScoreForm.DEFAULT_ROSTER,
      year,
      month,
    )
  }

  static normalizeRows(
    rows: PerformanceScoreRow[],
    year: number,
    month: number,
  ): PerformanceScoreRow[] {
    return rows.map((row, index) => {
      const totalScore = PerformanceScoreForm.calcTotalScore(row)
      const grade =
        String(row.grade || '').trim().toUpperCase() ||
        PerformanceScoreForm.deriveGrade(totalScore)
      return {
        ...row,
        year,
        month,
        seq: index + 1,
        totalScore,
        grade,
      }
    })
  }

  static refreshComputed(row: PerformanceScoreRow): PerformanceScoreRow {
    const totalScore = PerformanceScoreForm.calcTotalScore(row)
    return {
      ...row,
      totalScore,
      grade: PerformanceScoreForm.deriveGrade(totalScore) || row.grade || '',
    }
  }

  static buildSavePayload(
    rows: PerformanceScoreRow[],
    year: number,
    month: number,
  ): PerformanceScoreRecord[] {
    return PerformanceScoreForm.normalizeRows(rows, year, month).map((row) => ({
      id: row.id || '',
      year,
      month,
      seq: row.seq,
      personnelId: row.personnelId || '',
      assesseeName: String(row.assesseeName || '').trim(),
      assesseeTitle: String(row.assesseeTitle || '').trim(),
      department: String(row.department || '').trim() || PerformanceScoreForm.DEFAULT_DEPARTMENT,
      assessorName: String(row.assessorName || '').trim(),
      assessorTitle: String(row.assessorTitle || '').trim(),
      scoreWorkTask: PerformanceScoreForm.normalizeScore(row.scoreWorkTask),
      scoreAttitude: PerformanceScoreForm.normalizeScore(row.scoreAttitude),
      scoreStaffMgmt: PerformanceScoreForm.normalizeScore(row.scoreStaffMgmt),
      scoreSafety: PerformanceScoreForm.normalizeScore(row.scoreSafety),
      scoreAttendance: PerformanceScoreForm.normalizeScore(row.scoreAttendance),
      bonusScore: PerformanceScoreForm.normalizeScore(row.bonusScore),
      bonusNote: String(row.bonusNote || '').trim(),
      totalScore: PerformanceScoreForm.normalizeScore(row.totalScore),
      grade: String(row.grade || '').trim().toUpperCase(),
      actualWage: PerformanceScoreForm.normalizeAmount(row.actualWage),
      remark: String(row.remark || '').trim(),
    }))
  }

  static formatScore(value: number | null | undefined): string {
    if (value === null || value === undefined || Number.isNaN(Number(value))) return '-'
    const num = Number(value)
    return Number.isInteger(num) ? String(num) : String(Math.round(num * 100) / 100)
  }
}
