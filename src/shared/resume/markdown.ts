/**
 * 简历 ⇄ Markdown 双向转换（跨仓唯一真源：darling-blog 与 ip-studio 共用）。
 */
import {
  RESUME_SECTION_KINDS,
  RESUME_SECTION_LABELS,
  createEntry,
  createSection,
  emptyBasics,
  normalizeResume,
  resumeTitle,
  type ResumeBasics,
  type ResumeData,
  type ResumeEntry,
  type ResumeSection,
  type ResumeSectionKind,
} from './model.ts'

const META_KEYS: (keyof ResumeBasics)[] = [
  'name',
  'gender',
  'age',
  'phone',
  'email',
  'education',
  'experience',
  'targetRole',
  'targetCity',
  'homepage',
  'github',
  'summary',
]

const UNTITLED = '（未命名）'

function yamlScalar(text: string): string {
  if (!text) return "''"
  const safe = /^[A-Za-z0-9\u4e00-\u9fa5][^"'#\n\r\t]*$/.test(text) && !/:\s/.test(text) && !/:\s*$/.test(text)
  return safe ? text : JSON.stringify(text)
}

function parseScalar(raw: string): string {
  const value = raw.trim()
  if (!value) return ''
  if (value.startsWith('"') && value.endsWith('"') && value.length > 1) {
    try {
      return String(JSON.parse(value))
    } catch {
      return value.slice(1, -1)
    }
  }
  if (value.startsWith("'") && value.endsWith("'") && value.length > 1) return value.slice(1, -1)
  return value
}

function kindFromTitle(title: string): ResumeSectionKind {
  for (const kind of RESUME_SECTION_KINDS) {
    if (title === RESUME_SECTION_LABELS[kind]) return kind
  }
  if (/教育|学历|学校/.test(title)) return 'education'
  if (/工作|实习|经历/.test(title)) return 'work'
  if (/项目/.test(title)) return 'project'
  if (/技能|能力|擅长/.test(title)) return 'skills'
  return 'custom'
}

function listLine(line: string): string {
  return /^([-*+]|\d+[.、)])\s/.test(line) ? line : `- ${line}`
}

/** 简历 → Markdown（头像不写进 md：base64 会变成一屏乱码）。 */
export function resumeToMarkdown(data: ResumeData): string {
  const out: string[] = ['---']
  for (const key of META_KEYS) {
    const value = (data.basics[key] ?? '').trim()
    if (value) out.push(`${key}: ${yamlScalar(value)}`)
  }
  out.push('---', '')

  out.push(`# ${resumeTitle(data)}`)
  const summary = data.basics.summary.trim()
  if (summary) out.push('', `> ${summary}`)

  for (const section of data.sections) {
    const title = section.title.trim() || RESUME_SECTION_LABELS[section.kind]
    const lines = section.lines.map((line) => line.trim()).filter(Boolean)
    const entries = section.entries.filter(
      (entry) =>
        entry.title.trim() || entry.subtitle.trim() || entry.bullets.some((line) => line.trim()),
    )
    if (!lines.length && !entries.length) continue

    out.push('', `## ${title}`)
    if (kindFromTitle(title) !== section.kind) out.push('', `<!-- kind: ${section.kind} -->`)

    if (lines.length) {
      out.push('')
      for (const line of lines) out.push(listLine(line))
    }

    for (const entry of entries) {
      out.push('', `### ${entry.title.trim() || UNTITLED}`)
      const fields: string[] = []
      if (entry.subtitle.trim()) fields.push(`- 副标题：${entry.subtitle.trim()}`)
      const start = entry.start.trim()
      const end = entry.end.trim()
      if (start || end) fields.push(`- 时间：${start}${start && end ? ' - ' : ''}${end}`)
      if (entry.meta.trim()) fields.push(`- 备注：${entry.meta.trim()}`)
      if (entry.tags.trim()) fields.push(`- 标签：${entry.tags.trim()}`)
      if (fields.length) out.push('', ...fields)

      const bullets = entry.bullets.map((line) => line.trim()).filter(Boolean)
      if (bullets.length) {
        out.push('')
        for (const bullet of bullets) out.push(/^##\s/.test(bullet) ? `#### ${bullet.slice(2).trim()}` : bullet)
      }
    }
  }

  return `${out.join('\n').trimEnd()}\n`
}

function splitFrontmatter(markdown: string): { meta: Record<string, string>; body: string } {
  const text = markdown.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const lines = text.split('\n')
  if (lines[0]?.trim() !== '---') return { meta: {}, body: text }
  let end = -1
  for (let index = 1; index < lines.length; index += 1) {
    if (lines[index].trim() === '---') {
      end = index
      break
    }
  }
  if (end < 0) return { meta: {}, body: text }

  const meta: Record<string, string> = {}
  for (const line of lines.slice(1, end)) {
    const match = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(line)
    if (!match) continue
    meta[match[1]] = parseScalar(match[2])
  }
  return { meta, body: lines.slice(end + 1).join('\n') }
}

const FIELD_LINE = /^[-*]\s*(副标题|时间|备注|标签|subtitle|time|meta|tags)\s*[：:]\s*(.*)$/

function applyField(entry: ResumeEntry, key: string, value: string): void {
  const text = value.trim()
  switch (key) {
    case '副标题':
    case 'subtitle':
      entry.subtitle = text
      break
    case '备注':
    case 'meta':
      entry.meta = text
      break
    case '标签':
    case 'tags':
      entry.tags = text
      break
    case '时间':
    case 'time': {
      const match = /^(.*?)\s[-–—~]\s(.*)$/.exec(text)
      if (match) {
        entry.start = match[1].trim()
        entry.end = match[2].trim()
      } else {
        entry.start = text
      }
      break
    }
  }
}

/** Markdown → 简历数据；容错到「能读多少读多少」，绝不抛错。 */
export function markdownToResume(markdown: string): ResumeData {
  const { meta, body } = splitFrontmatter(markdown)

  const basics: ResumeBasics = { ...emptyBasics() }
  for (const key of META_KEYS) {
    const value = (meta[key] ?? '').trim()
    if (value) basics[key] = value
  }

  const sections: ResumeSection[] = []
  let section: ResumeSection | null = null
  let entry: ResumeEntry | null = null
  let fieldsDone = false
  let inFence = false

  for (const rawLine of body.split('\n')) {
    const trimmed = rawLine.trim()
    if (/^```/.test(trimmed)) {
      inFence = !inFence
      continue
    }
    if (inFence || !trimmed) continue

    const kindNote = /^<!--\s*kind\s*:\s*([a-z]+)\s*-->$/i.exec(trimmed)
    if (kindNote) {
      const kind = kindNote[1] as ResumeSectionKind
      if (section && !section.entries.length && RESUME_SECTION_KINDS.includes(kind)) section.kind = kind
      continue
    }
    if (trimmed.startsWith('<!--') || trimmed.startsWith('>') || trimmed === '---') continue
    if (/^#\s/.test(trimmed)) continue

    const h4 = /^####\s+(.*)$/.exec(trimmed)
    if (h4) {
      const text = `## ${h4[1].trim()}`
      if (entry) entry.bullets.push(text)
      else if (section) section.lines.push(text)
      continue
    }

    const h3 = /^###\s+(.*)$/.exec(trimmed)
    if (h3) {
      if (!section) continue
      const title = h3[1].trim()
      entry = { ...createEntry(), title: title === UNTITLED ? '' : title, bullets: [] }
      section.entries.push(entry)
      fieldsDone = false
      continue
    }

    const h2 = /^##\s+(.*)$/.exec(trimmed)
    if (h2) {
      const title = h2[1].trim()
      section = { ...createSection(kindFromTitle(title)), title, entries: [], lines: [] }
      sections.push(section)
      entry = null
      fieldsDone = false
      continue
    }

    if (!section) continue

    if (entry && !fieldsDone) {
      const field = FIELD_LINE.exec(trimmed)
      if (field) {
        applyField(entry, field[1], field[2])
        continue
      }
      fieldsDone = true
    }

    if (entry) entry.bullets.push(trimmed)
    else section.lines.push(trimmed.replace(/^[-*+]\s+/, ''))
  }

  return normalizeResume({ version: 1, basics, sections })
}
