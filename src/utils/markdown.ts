import MarkdownIt from 'markdown-it'
import DOMPurify from 'dompurify'

export interface MarkdownRenderOptions {
  /** 公告图片资源根路径，如 /api/announcement-images/<id> */
  assetBase?: string
}

type MarkdownRenderEnv = MarkdownRenderOptions & Record<string, unknown>

const md = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: true,
})

const defaultLinkOpen =
  md.renderer.rules.link_open ||
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const token = tokens[idx]
  const targetIndex = token.attrIndex('target')
  if (targetIndex < 0) {
    token.attrPush(['target', '_blank'])
  } else if (token.attrs) {
    token.attrs[targetIndex][1] = '_blank'
  }

  const relIndex = token.attrIndex('rel')
  if (relIndex < 0) {
    token.attrPush(['rel', 'noopener noreferrer'])
  } else if (token.attrs) {
    token.attrs[relIndex][1] = 'noopener noreferrer'
  }

  return defaultLinkOpen(tokens, idx, options, env, self)
}

const defaultImage =
  md.renderer.rules.image ||
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

md.renderer.rules.image = (tokens, idx, options, env, self) => {
  const token = tokens[idx]
  const rawSrc = String(token.attrGet('src') ?? '')
  const renderEnv = (env || {}) as MarkdownRenderEnv
  const resolved = resolveAnnouncementAssetUrl(rawSrc, String(renderEnv.assetBase ?? ''))
  token.attrSet('src', resolved)
  if (token.attrIndex('loading') < 0) {
    token.attrPush(['loading', 'lazy'])
  }
  if (token.attrIndex('class') < 0) {
    token.attrPush(['class', 'md-image'])
  }
  return defaultImage(tokens, idx, options, env, self)
}

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/
const COMPONENT_RE = /:::component\s+([A-Za-z][A-Za-z0-9_-]*)\s*:::/g
const INTERPOLATE_RE = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g

export type MarkdownFrontmatter = Record<string, unknown>

export interface ParsedMarkdownDocument {
  frontmatter: MarkdownFrontmatter
  body: string
}

export type MarkdownRenderPart =
  | { type: 'html'; html: string }
  | { type: 'component'; name: string }

function parseScalar(raw: string): string | boolean | number {
  const value = raw.trim()
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1)
  }
  if (value === 'true') return true
  if (value === 'false') return false
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value)
  return value
}

function parseSimpleFrontmatter(raw: string): MarkdownFrontmatter {
  const result: MarkdownFrontmatter = {}
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const sep = trimmed.indexOf(':')
    if (sep <= 0) continue
    const key = trimmed.slice(0, sep).trim()
    const value = trimmed.slice(sep + 1).trim()
    if (!key) continue
    result[key] = parseScalar(value)
  }
  return result
}

export function parseMarkdownDocument(source: string): ParsedMarkdownDocument {
  const text = source.replace(/^\uFEFF/, '')
  const match = text.match(FRONTMATTER_RE)
  if (!match) {
    return { frontmatter: {}, body: text.trim() }
  }
  return {
    frontmatter: parseSimpleFrontmatter(match[1] || ''),
    body: text.slice(match[0].length).trim(),
  }
}

function readContextValue(context: Record<string, unknown>, path: string): unknown {
  const segments = path.split('.').filter(Boolean)
  let current: unknown = context
  for (const segment of segments) {
    if (current == null || typeof current !== 'object') return undefined
    current = (current as Record<string, unknown>)[segment]
  }
  return current
}

export function interpolateMarkdown(
  template: string,
  context: Record<string, unknown> = {},
  fallback = '—',
): string {
  return template.replace(INTERPOLATE_RE, (_full, path: string) => {
    const value = readContextValue(context, path)
    if (value === undefined || value === null || value === '') return fallback
    return String(value)
  })
}

function asTrimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/** 公告资源根：后端存储 → /api/announcement-images/<id> */
export function buildAnnouncementAssetBase(announcementId: string): string {
  const id = announcementId.trim().replace(/^\/+|\/+$/g, '')
  if (!id || id.includes('..') || id.includes('/')) return ''
  return `/api/announcement-images/${id}`
}

/**
 * 解析公告图片地址：
 * - http(s)/data/绝对路径：原样（绝对路径需以 / 开头，含旧版 /announcements/...）
 * - 相对路径：拼到 assetBase 下，如 ./a.png → /api/announcement-images/<id>/a.png
 */
export function resolveAnnouncementAssetUrl(src: string, assetBase = ''): string {
  const value = (src || '').trim()
  if (!value) return ''
  if (/^(https?:|data:)/i.test(value)) return value
  if (value.startsWith('/')) return value

  const normalizedBase = assetBase.trim().replace(/\/+$/, '')
  const relative = value.replace(/^\.\//, '').replace(/^\/+/, '')
  if (!relative || relative.includes('..')) return ''
  if (!normalizedBase) return `/${relative}`
  return `${normalizedBase}/${relative}`
}

export function renderMarkdownHtml(source: string, options: MarkdownRenderOptions = {}): string {
  const env = { assetBase: options.assetBase || '' } satisfies MarkdownRenderEnv
  return DOMPurify.sanitize(md.render(source || '', env as Record<string, unknown>), {
    ADD_ATTR: ['loading', 'class'],
  })
}

export function splitMarkdownParts(
  source: string,
  options: MarkdownRenderOptions = {},
): MarkdownRenderPart[] {
  const parts: MarkdownRenderPart[] = []
  let lastIndex = 0
  COMPONENT_RE.lastIndex = 0

  for (const match of source.matchAll(COMPONENT_RE)) {
    const index = match.index ?? 0
    const text = source.slice(lastIndex, index)
    if (text.trim()) {
      parts.push({ type: 'html', html: renderMarkdownHtml(text, options) })
    }
    parts.push({ type: 'component', name: match[1] })
    lastIndex = index + match[0].length
  }

  const rest = source.slice(lastIndex)
  if (rest.trim() || parts.length === 0) {
    parts.push({ type: 'html', html: renderMarkdownHtml(rest, options) })
  }

  return parts
}

export function buildMarkdownParts(
  source: string,
  context: Record<string, unknown> = {},
  options: MarkdownRenderOptions = {},
): { frontmatter: MarkdownFrontmatter; parts: MarkdownRenderPart[]; assetBase: string } {
  const { frontmatter, body } = parseMarkdownDocument(source)
  const interpolated = interpolateMarkdown(body, context)
  const assetBase =
    options.assetBase?.trim() ||
    buildAnnouncementAssetBase(asTrimmedString(frontmatter.id))
  return {
    frontmatter,
    assetBase,
    parts: splitMarkdownParts(interpolated, { ...options, assetBase }),
  }
}
