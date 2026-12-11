import { request } from './request'
import type {
  PerformanceScoreMonthSummary,
  PerformanceScoreRecord,
} from '@/models/biz/performanceScore'

const BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api'

export interface PerformanceScoreQuery {
  year?: number
  month?: number
}

export function fetchPerformanceScoreList(params: PerformanceScoreQuery = {}) {
  const query = new URLSearchParams()
  if (params.year != null) query.set('year', String(params.year))
  if (params.month != null) query.set('month', String(params.month))
  const suffix = query.toString() ? `?${query.toString()}` : ''
  return request<PerformanceScoreRecord[]>(`/performance-scores${suffix}`)
}

export function fetchPerformanceScoreMonths(year?: number) {
  const suffix = year != null ? `?year=${year}` : ''
  return request<PerformanceScoreMonthSummary[]>(`/performance-scores/months${suffix}`)
}

export interface PerformanceScoreDraftFromPrevious {
  records: PerformanceScoreRecord[]
  source: { sourceYear: number; sourceMonth: number } | null
}

/** 按最近一期名单生成本月空白草稿（不落库） */
export function fetchPerformanceScoreDraftFromPrevious(year: number, month: number) {
  return request<PerformanceScoreDraftFromPrevious>(
    `/performance-scores/draft-from-previous?year=${year}&month=${month}`,
  )
}

export function deletePerformanceScoreMonth(year: number, month: number) {
  return request<{ ok: boolean }>(
    `/performance-scores/months?year=${year}&month=${month}`,
    { method: 'DELETE' },
  )
}

export function batchSavePerformanceScores(
  records: PerformanceScoreRecord[],
  year?: number,
  month?: number,
) {
  return request<PerformanceScoreRecord[]>('/performance-scores/batch', {
    method: 'POST',
    body: JSON.stringify({
      year,
      month,
      records,
    }),
  })
}

export async function downloadPerformanceScoresExcel(year: number, month: number): Promise<void> {
  const token = localStorage.getItem('itss_token')
  const response = await fetch(
    `${BASE_URL}/performance-scores/export?year=${year}&month=${month}`,
    {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    },
  )

  if (!response.ok) {
    let message = `导出失败: ${response.status}`
    try {
      const payload = (await response.json()) as { message?: string }
      if (payload.message) message = payload.message
    } catch {
      // ignore
    }
    throw new Error(message)
  }

  const disposition = response.headers.get('Content-Disposition')
  let filename = `钢结构技术科${year}年${month}月绩效评分.xlsx`
  if (disposition) {
    const match = disposition.match(/filename\*?=(?:UTF-8'')?(.+)/i)
    if (match?.[1]) filename = decodeURIComponent(match[1])
  }

  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  URL.revokeObjectURL(url)
}

export async function importPerformanceScoresExcel(
  file: File,
  year?: number,
  month?: number,
): Promise<PerformanceScoreRecord[]> {
  const token = localStorage.getItem('itss_token')
  const formData = new FormData()
  formData.append('file', file)
  if (year != null) formData.append('year', String(year))
  if (month != null) formData.append('month', String(month))

  const response = await fetch(`${BASE_URL}/performance-scores/import`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
  })

  if (!response.ok) {
    let message = `导入失败: ${response.status}`
    try {
      const payload = (await response.json()) as { message?: string }
      if (payload.message) message = payload.message
    } catch {
      // ignore
    }
    throw new Error(message)
  }

  return response.json() as Promise<PerformanceScoreRecord[]>
}
