import { parseMarkdownDocument } from '@/utils/markdown'
import type { AnnouncementItem } from '@/api/announcements'

export interface AnnouncementMeta {
  id: string
  title: string
  publishedAt: string
  summary: string
  source: string
  tabId?: string
  createdAt?: string
}

/** 将发布时间解析为可比较的时间戳；无法解析时返回 NaN */
export function publishedAtSortValue(raw: string | undefined | null): number {
  const text = (raw || '').trim()
  if (!text) return Number.NaN

  // 支持 YYYY-M-D / YYYY-MM-DD，以及可选时分秒
  const match = text.match(
    /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/,
  )
  if (match) {
    const [, y, m, d, hh = '0', mm = '0', ss = '0'] = match
    return Date.UTC(
      Number(y),
      Number(m) - 1,
      Number(d),
      Number(hh),
      Number(mm),
      Number(ss),
    )
  }

  const parsed = Date.parse(text)
  return Number.isNaN(parsed) ? Number.NaN : parsed
}

/** 发布时间倒序；同日优先较新创建；其余按 id */
export function compareAnnouncementsByPublishedAtDesc(
  a: Pick<AnnouncementMeta, 'id' | 'publishedAt' | 'createdAt'>,
  b: Pick<AnnouncementMeta, 'id' | 'publishedAt' | 'createdAt'>,
): number {
  const aTime = publishedAtSortValue(a.publishedAt)
  const bTime = publishedAtSortValue(b.publishedAt)
  const aValid = !Number.isNaN(aTime)
  const bValid = !Number.isNaN(bTime)

  if (aValid && bValid && aTime !== bTime) return bTime - aTime
  if (aValid !== bValid) return aValid ? -1 : 1

  const byCreated = (b.createdAt || '').localeCompare(a.createdAt || '')
  if (byCreated !== 0) return byCreated
  return a.id.localeCompare(b.id)
}

const announcementModules = import.meta.glob('../../content/announcements/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

function asString(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return fallback
}

function idFromPath(path: string): string {
  const fileName = path.split(/[/\\]/).pop() || ''
  return fileName.replace(/\.md$/i, '')
}

function buildMeta(path: string, source: string): AnnouncementMeta {
  const { frontmatter, body } = parseMarkdownDocument(source)
  const id = asString(frontmatter.id) || idFromPath(path)
  const title = asString(frontmatter.title) || id
  const publishedAt = asString(frontmatter.publishedAt)
  const summary =
    asString(frontmatter.summary) ||
    body
      .replace(/^#+\s+/gm, '')
      .replace(/:::component[\s\S]*?:::/g, '')
      .replace(/\{\{[^}]+\}\}/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80)

  return {
    id,
    title,
    publishedAt,
    summary,
    source,
    tabId: asString(frontmatter.tabId) || 'notice',
  }
}

export function listStaticAnnouncementDocuments(): AnnouncementMeta[] {
  return Object.entries(announcementModules)
    .map(([path, source]) => buildMeta(path, source || ''))
    .sort(compareAnnouncementsByPublishedAtDesc)
}

/** @deprecated 请使用 listStaticAnnouncementDocuments + API 合并 */
export function listAnnouncementDocuments(): AnnouncementMeta[] {
  return listStaticAnnouncementDocuments()
}

export function announcementItemToMeta(item: AnnouncementItem): AnnouncementMeta {
  return {
    id: item.id,
    title: item.title || item.id,
    publishedAt: item.publishedAt || '',
    summary: item.summary || '',
    source: item.source || '',
    tabId: item.tabId || 'notice',
    createdAt: item.createdAt || '',
  }
}

/** API 通知优先，静态 Markdown 作为内置补充（同 id 以 API 为准） */
export function mergeAnnouncementDocuments(
  apiItems: AnnouncementItem[],
  staticItems: AnnouncementMeta[] = listStaticAnnouncementDocuments(),
): AnnouncementMeta[] {
  const map = new Map<string, AnnouncementMeta>()
  for (const item of staticItems) {
    map.set(item.id, item)
  }
  for (const item of apiItems) {
    map.set(item.id, announcementItemToMeta(item))
  }
  return Array.from(map.values()).sort(compareAnnouncementsByPublishedAtDesc)
}

export function getAnnouncementDocument(id: string): AnnouncementMeta | null {
  return listStaticAnnouncementDocuments().find((item) => item.id === id) ?? null
}
