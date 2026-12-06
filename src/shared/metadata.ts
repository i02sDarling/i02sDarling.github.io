/**
 * 正文开头的 `> metadata:` 块解析（跨仓唯一真源：darling-blog 与 ip-studio 共用）。
 *
 * 格式（键名固定，值都是单行）：
 *
 *   > metadata:
 *   > title: 标题
 *   > slug: my-slug
 *   > date: 2026-11-08
 *   > updated: 2026-11-08
 *   > tags: AI, MCP
 *   > group: 分组
 *   > description: 一句话摘要
 *   > cover: /images/slug/cover.webp
 *   > public: false
 */

export interface PostMetadata {
  title?: string
  slug?: string
  date?: string
  updated?: string
  tags?: string[]
  group?: string
  description?: string
  /** 文章封面（站点 public 下的 /images/...）；空 = 不显示 */
  cover?: string
  public?: boolean
  /** 软删除：ip-studio 删除文章时写 true，站点据此隐藏（文件还在，可恢复） */
  deleted?: boolean
  /** 长文自动分段分隔：true = 连续纯正文每 2 段加一条轻分隔线，默认关闭 */
  breaks?: boolean
}

const KEYS = new Set([
  'title',
  'slug',
  'date',
  'updated',
  'tags',
  'group',
  'description',
  'cover',
  'public',
  'deleted',
  'breaks',
])

export const METADATA_HEADER_RE = /^\s*>\s*metadata\s*:?\s*$/i
const QUOTE_RE = /^\s*>/
const FIELD_RE = /^\s*(?:[-*]\s+)?([A-Za-z][\w-]*)\s*:\s?(.*)$/

export function unquote(value: string): string {
  const trimmed = value.trim()
  if (trimmed.length >= 2) {
    const first = trimmed[0]
    const last = trimmed[trimmed.length - 1]
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return trimmed.slice(1, -1)
    }
  }
  return trimmed
}

/** 元信息值必须单行：换行会破坏块结构 */
export function oneLine(value: string): string {
  return unquote(value).replace(/\s+/g, ' ').trim()
}

export function normalizeDate(value: string): string {
  const match = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(value.trim())
  if (!match) return ''
  const [, year, month, day] = match
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
}

export function toBoolean(raw: string): boolean | null {
  if (/^(true|yes|on|1)$/i.test(raw.trim())) return true
  if (/^(false|no|off|0)$/i.test(raw.trim())) return false
  return null
}

export interface ParsedMetadataBlock {
  metadata: PostMetadata
  /** 去掉 metadata 块之后的正文 */
  body: string
  found: boolean
}

/**
 * 解析正文开头的 metadata 块。
 * 只认文档最前面（允许前面有空行）的那一个；块在别处出现按普通引用处理。
 */
export function parseMetadataBlock(source = ''): ParsedMetadataBlock {
  const text = (source ?? '').replace(/\r\n?/g, '\n')
  const lines = text.split('\n')

  let start = 0
  while (start < lines.length && lines[start].trim() === '') start += 1
  if (start >= lines.length || !METADATA_HEADER_RE.test(lines[start])) {
    return { metadata: {}, body: text, found: false }
  }

  const metadata: PostMetadata = {}
  let cursor = start + 1

  for (; cursor < lines.length; cursor += 1) {
    const line = lines[cursor]
    if (!QUOTE_RE.test(line)) break

    const inner = line.replace(/^\s*>\s?/, '')
    if (inner.trim() === '') {
      if (!QUOTE_RE.test(lines[cursor + 1] ?? '')) break
      continue
    }

    const match = FIELD_RE.exec(inner)
    if (!match) break
    const key = match[1].toLowerCase()
    if (!KEYS.has(key)) break

    const raw = match[2] ?? ''
    switch (key) {
      case 'title': {
        const value = oneLine(raw)
        if (value) metadata.title = value
        break
      }
      case 'slug': {
        const value = oneLine(raw)
        if (value) metadata.slug = value
        break
      }
      case 'date': {
        const value = normalizeDate(raw)
        if (value) metadata.date = value
        break
      }
      case 'updated': {
        metadata.updated = normalizeDate(raw)
        break
      }
      case 'tags': {
        metadata.tags = raw
          .split(/[,，;；]/)
          .map((tag) => oneLine(tag))
          .filter(Boolean)
        break
      }
      case 'group': {
        metadata.group = oneLine(raw)
        break
      }
      case 'description': {
        metadata.description = oneLine(raw)
        break
      }
      case 'cover': {
        metadata.cover = oneLine(raw)
        break
      }
      case 'public': {
        const value = toBoolean(raw)
        if (value !== null) metadata.public = value
        break
      }
      case 'deleted': {
        const value = toBoolean(raw)
        if (value !== null) metadata.deleted = value
        break
      }
      case 'breaks': {
        const value = toBoolean(raw)
        if (value !== null) metadata.breaks = value
        break
      }
    }
  }

  let restStart = cursor
  if (restStart < lines.length && lines[restStart].trim() === '') restStart += 1

  return {
    metadata,
    body: lines.slice(restStart).join('\n'),
    found: true,
  }
}

export function stripMetadataBlock(body = ''): string {
  return parseMetadataBlock(body).body
}
