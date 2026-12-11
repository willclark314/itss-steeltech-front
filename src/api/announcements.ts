import { request } from './request'

export interface AnnouncementVisibilityResponse {
  hiddenIds: string[]
}

export type AnnouncementTabType = 'tech-docs' | 'notices'

export interface AnnouncementTabConfig {
  id: string
  label: string
  type: AnnouncementTabType
}

export interface AnnouncementTabsResponse {
  tabs: AnnouncementTabConfig[]
  /** 打开公告页时默认选中的标签 id，未配置时前端回退为系统通知 */
  defaultTabId?: string
}

export interface AnnouncementItem {
  id: string
  title: string
  publishedAt: string
  summary: string
  source: string
  tabId?: string
  createdBy?: string
  createdAt?: string
  updatedAt?: string
}

export interface AnnouncementListResponse {
  items: AnnouncementItem[]
}

export interface CreateAnnouncementPayload {
  source: string
  id?: string
  title?: string
  publishedAt?: string
  summary?: string
  tabId?: string
}

export function fetchAnnouncementVisibility() {
  return request<AnnouncementVisibilityResponse>('/announcements/visibility')
}

export function updateAnnouncementVisibility(payload: AnnouncementVisibilityResponse) {
  return request<AnnouncementVisibilityResponse>('/announcements/visibility', {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
}

export function fetchAnnouncementTabs() {
  return request<AnnouncementTabsResponse>('/announcements/tabs')
}

export function updateAnnouncementTabs(payload: AnnouncementTabsResponse) {
  return request<AnnouncementTabsResponse>('/announcements/tabs', {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
}

export function fetchAnnouncements() {
  return request<AnnouncementListResponse>('/announcements/')
}

export function createAnnouncement(payload: CreateAnnouncementPayload) {
  return request<AnnouncementItem>('/announcements/', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateAnnouncement(id: string, payload: CreateAnnouncementPayload) {
  return request<AnnouncementItem>(`/announcements/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
}

export function deleteAnnouncement(id: string) {
  return request<{ message: string }>(`/announcements/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export interface AnnouncementImageItem {
  fileName: string
  fileSize?: number
  mimeType?: string
  originalName?: string
  url: string
  markdownSrc: string
}

export interface AnnouncementImageUploadItem {
  fileName: string
  content: string
  mimeType: string
}

export function fetchAnnouncementImages(id: string) {
  return request<{ images: AnnouncementImageItem[]; assetBase: string }>(
    `/announcements/${encodeURIComponent(id)}/images`,
  )
}

export function uploadAnnouncementImages(id: string, files: AnnouncementImageUploadItem[]) {
  return request<{ images: AnnouncementImageItem[] }>(
    `/announcements/${encodeURIComponent(id)}/images`,
    {
      method: 'POST',
      body: JSON.stringify({ files }),
    },
  )
}

export function deleteAnnouncementImage(id: string, fileName: string) {
  return request<{ ok: boolean }>(
    `/announcements/${encodeURIComponent(id)}/images/${encodeURIComponent(fileName)}`,
    {
      method: 'DELETE',
    },
  )
}

export function readAnnouncementImageAsBase64(
  file: File,
): Promise<{ content: string; mimeType: string }> {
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
