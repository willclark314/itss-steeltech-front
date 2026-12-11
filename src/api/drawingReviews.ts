import { request } from './request'
import type {
  DrawingReviewComment,
  DrawingReviewRecord,
  DrawingReviewType,
} from '@/models/biz/drawingReview'

export interface DrawingReviewListQuery {
  reviewType?: DrawingReviewType
  projectNo?: string
  keyword?: string
  status?: string
  page?: number
  pageSize?: number
}

export interface DrawingReviewListResult {
  list: DrawingReviewRecord[]
  total: number
  page: number
  pageSize: number
}

export interface ImageUploadItem {
  fileName: string
  content: string
  mimeType: string
}

function buildQuery(params: DrawingReviewListQuery) {
  const query = new URLSearchParams()
  if (params.reviewType) query.set('reviewType', params.reviewType)
  if (params.projectNo) query.set('projectNo', params.projectNo)
  if (params.keyword) query.set('keyword', params.keyword)
  if (params.status) query.set('status', params.status)
  if (params.page) query.set('page', String(params.page))
  if (params.pageSize) query.set('pageSize', String(params.pageSize))
  const text = query.toString()
  return text ? `?${text}` : ''
}

export function fetchDrawingReviewList(params: DrawingReviewListQuery) {
  return request<DrawingReviewListResult>(`/drawing-reviews${buildQuery(params)}`)
}

export function fetchDrawingReview(id: number) {
  return request<DrawingReviewRecord>(`/drawing-reviews/${id}`)
}

export function previewDrawingReviewNo(payload: {
  reviewType: DrawingReviewType
  projectNo: string
  drawingSetName: string
  drawingVersion?: string
}) {
  return request<{ reviewNo: string; reviewSeq: number }>('/drawing-reviews/preview-no', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function createDrawingReview(payload: Record<string, unknown>) {
  return request<DrawingReviewRecord>('/drawing-reviews', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateDrawingReview(id: number, payload: Record<string, unknown>) {
  return request<DrawingReviewRecord>(`/drawing-reviews/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
}

export function deleteDrawingReview(id: number) {
  return request<{ ok: boolean }>(`/drawing-reviews/${id}`, { method: 'DELETE' })
}

export function updateDrawingReviewProcess(
  id: number,
  payload: { proofStatus?: string; auditStatus?: string },
) {
  return request<DrawingReviewRecord>(`/drawing-reviews/${id}/process`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
}

export function addDrawingReviewComment(
  id: number,
  payload: Record<string, unknown> & { files?: ImageUploadItem[] },
) {
  return request<DrawingReviewComment>(`/drawing-reviews/${id}/comments`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateDrawingReviewComment(
  id: number,
  commentId: string,
  payload: Record<string, unknown> & { files?: ImageUploadItem[] },
) {
  return request<DrawingReviewComment>(
    `/drawing-reviews/${id}/comments/${encodeURIComponent(commentId)}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
  )
}

export function deleteDrawingReviewComment(id: number, commentId: string) {
  return request<{ ok: boolean }>(`/drawing-reviews/${id}/comments/${encodeURIComponent(commentId)}`, {
    method: 'DELETE',
  })
}

export function readFileAsBase64(file: File): Promise<{ content: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = reader.result as string
      const commaIndex = dataUrl.indexOf(',')
      const mimeType = dataUrl.substring(5, commaIndex).replace(';base64', '')
      const content = dataUrl.substring(commaIndex + 1)
      resolve({ content, mimeType })
    }
    reader.onerror = () => reject(new Error('文件读取失败'))
    reader.readAsDataURL(file)
  })
}
