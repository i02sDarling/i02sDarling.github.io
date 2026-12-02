/**
 * 简历核心数据模型与纯逻辑（跨仓唯一真源：darling-blog 与 ip-studio 共用）。
 */

export type ResumeSectionKind = 'education' | 'work' | 'project' | 'skills' | 'custom'

export const RESUME_SECTION_KINDS: ResumeSectionKind[] = ['education', 'work', 'project', 'skills', 'custom']

export const RESUME_SECTION_LABELS: Record<ResumeSectionKind, string> = {
  education: '教育背景',
  work: '工作经历',
  project: '项目经历',
  skills: '专业技能',
  custom: '自定义模块',
}

export interface ResumeBasics {
  name: string
  gender: string
  /** 年龄，如「23 岁」 */
  age: string
  phone: string
  email: string
  /** 最高学历，如「本科」 */
  education: string
  /** 工作年限，如「2 年经验」 */
  experience: string
  /** 求职意向城市，如「全国」 */
  targetCity: string
  /** 意向岗位 */
  targetRole: string
  /** 个人主页，如 i02sdarling.github.io */
  homepage: string
  /** GitHub 账号 */
  github: string
  /** 头像（data URL，可空） */
  photo: string
  /** 一句话简介 / 自我评价 */
  summary: string
}

export interface ResumeEntry {
  id: string
  /** 公司 / 学校 / 项目名 */
  title: string
  /** 岗位 / 专业 / 项目角色 */
  subtitle: string
  /** 起止时间（自由文本，如 2025/01） */
  start: string
  end: string
  /** 标题行右侧的补充文字（如 GPA），有值时优先于日期显示 */
  meta: string
  /** 技术栈 / 关键词 */
  tags: string
  /**
   * 正文条目，支持轻量标记：
   * - `## 小标题`：分段小标题
   * - `1. 内容`：有序列表项
   * - `- 内容`：有序项下的子条目 / 无序条目
   * - `**加粗**`：行内加粗
   * 没有任何标记时，按普通圆点列表渲染（兼容旧数据）。
   */
  bullets: string[]
}

export interface ResumeSection {
  id: string
  kind: ResumeSectionKind
  title: string
  entries: ResumeEntry[]
  /** 「专业技能」这类整段列表，一行一条 */
  lines: string[]
}

export interface ResumeData {
  version: 1
  basics: ResumeBasics
  sections: ResumeSection[]
}

export function newResumeId(prefix: string): string {
  const uuid = globalThis.crypto?.randomUUID?.()
  if (uuid) return `${prefix}_${uuid.slice(0, 8)}`
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`
}

export function emptyBasics(): ResumeBasics {
  return {
    name: '',
    gender: '',
    age: '',
    phone: '',
    email: '',
    education: '',
    experience: '',
    targetCity: '',
    targetRole: '',
    homepage: '',
    github: '',
    photo: '',
    summary: '',
  }
}

export function emptyEntry(): ResumeEntry {
  return { id: newResumeId('e'), title: '', subtitle: '', start: '', end: '', meta: '', tags: '', bullets: [''] }
}

export function emptySection(kind: ResumeSectionKind): ResumeSection {
  return { id: newResumeId('s'), kind, title: RESUME_SECTION_LABELS[kind], entries: [], lines: [] }
}

/** 空白简历：带教育 / 工作 / 项目 / 技能四个骨架模块。 */
export function emptyResume(): ResumeData {
  return {
    version: 1,
    basics: emptyBasics(),
    sections: [
      emptySection('education'),
      emptySection('work'),
      emptySection('project'),
      emptySection('skills'),
    ],
  }
}

export function createSection(kind: ResumeSectionKind): ResumeSection {
  return emptySection(kind)
}

export function createEntry(): ResumeEntry {
  return emptyEntry()
}

function asStr(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function strList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.map((item) => (typeof item === 'string' ? item : ''))
}

function normalizeEntry(input: unknown): ResumeEntry | null {
  if (!input || typeof input !== 'object') return null
  const raw = input as Record<string, unknown>
  const title = asStr(raw.title).trim()
  const subtitle = asStr(raw.subtitle).trim()
  const bullets = strList(raw.bullets)
  if (!title && !subtitle && !bullets.some((line) => line.trim())) return null
  return {
    id: asStr(raw.id) || newResumeId('e'),
    title,
    subtitle,
    start: asStr(raw.start).trim(),
    end: asStr(raw.end).trim(),
    meta: asStr(raw.meta).trim(),
    tags: asStr(raw.tags).trim(),
    bullets: bullets.length ? bullets : [''],
  }
}

function normalizeSection(input: unknown): ResumeSection | null {
  if (!input || typeof input !== 'object') return null
  const raw = input as Record<string, unknown>
  const kind = RESUME_SECTION_KINDS.includes(raw.kind as ResumeSectionKind)
    ? (raw.kind as ResumeSectionKind)
    : 'custom'
  const entries = Array.isArray(raw.entries)
    ? raw.entries.map(normalizeEntry).filter((entry): entry is ResumeEntry => Boolean(entry))
    : []
  const lines = strList(raw.lines).filter((line) => line.trim())
  const title = asStr(raw.title).trim() || RESUME_SECTION_LABELS[kind]
  if (!entries.length && !lines.length && !title) return null
  return { id: asStr(raw.id) || newResumeId('s'), kind, title, entries, lines }
}

/** 容错：坏字段一律丢掉，保证界面不会因为一份脏数据白屏。 */
export function normalizeResume(input: unknown): ResumeData {
  if (!input || typeof input !== 'object') return emptyResume()
  const raw = input as Record<string, unknown>
  const basicsRaw = (raw.basics ?? {}) as Record<string, unknown>

  const photo = asStr(basicsRaw.photo)
  const basics: ResumeBasics = {
    name: asStr(basicsRaw.name).trim(),
    gender: asStr(basicsRaw.gender).trim(),
    age: asStr(basicsRaw.age).trim(),
    phone: asStr(basicsRaw.phone).trim(),
    email: asStr(basicsRaw.email).trim(),
    education: asStr(basicsRaw.education).trim(),
    experience: asStr(basicsRaw.experience).trim(),
    targetCity: asStr(basicsRaw.targetCity).trim(),
    targetRole: asStr(basicsRaw.targetRole).trim(),
    homepage: asStr(basicsRaw.homepage).trim(),
    github: asStr(basicsRaw.github).trim(),
    photo: photo.startsWith('data:image/') && photo.length < 3_000_000 ? photo : '',
    summary: asStr(basicsRaw.summary),
  }

  const sections = Array.isArray(raw.sections)
    ? raw.sections.map(normalizeSection).filter((section): section is ResumeSection => Boolean(section))
    : []

  return { version: 1, basics, sections }
}

/** 列表里显示用：姓名 + 意向岗位；都没有就给占位。 */
export function resumeTitle(data: ResumeData): string {
  const name = data.basics.name.trim()
  const role = data.basics.targetRole.trim()
  if (name && role) return `${name} · ${role}`
  return name || role || '未命名简历'
}

/** 统计非空条目数，用于「已填 N 项」提示。 */
export function filledCount(data: ResumeData): number {
  let count = 0
  for (const value of Object.values(data.basics)) if (value.trim()) count += 1
  for (const section of data.sections) {
    if (section.entries.length) {
      for (const entry of section.entries) {
        if (entry.title.trim()) count += 1
        if (entry.subtitle.trim()) count += 1
        count += entry.bullets.filter((line) => line.trim()).length
      }
    }
    count += section.lines.filter((line) => line.trim()).length
  }
  return count
}

export function safeFileName(text: string): string {
  return text.replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim()
}

export function dateRange(entry: Pick<ResumeEntry, 'start' | 'end'>): string {
  const start = entry.start.trim()
  const end = entry.end.trim()
  if (start && end) return `${start} - ${end}`
  return start || end
}

/* ── bullets 解析 ──────────────────────────────────────────────── */

export type BulletBlock =
  | { type: 'heading'; text: string }
  | { type: 'text'; text: string }
  | { type: 'ol'; items: { text: string; subs: string[] }[] }
  | { type: 'ul'; items: string[] }

const BULLET_MARK = /^(##\s|\d+[.、)]\s|[-]\s)/

/**
 * 把 bullets 解析成小块：`## 小标题`、`1. 有序项`、`- 子条目`。
 * 整段没有任何标记时返回 null，交给旧版圆点列表渲染（兼容历史数据）。
 */
export function parseBullets(lines: string[]): BulletBlock[] | null {
  const trimmed = lines.map((line) => line.trim()).filter(Boolean)
  if (!trimmed.some((line) => BULLET_MARK.test(line))) return null

  const blocks: BulletBlock[] = []
  let current: BulletBlock | null = null

  for (const line of trimmed) {
    if (line.startsWith('## ')) {
      current = { type: 'heading', text: line.slice(3).trim() }
      blocks.push(current)
      continue
    }
    const ordered = /^\d+[.、)]\s+(.*)$/.exec(line)
    if (ordered) {
      const item = { text: ordered[1], subs: [] as string[] }
      if (current?.type === 'ol') current.items.push(item)
      else {
        current = { type: 'ol', items: [item] }
        blocks.push(current)
      }
      continue
    }
    const sub = /^[-·•]\s+(.*)$/.exec(line)
    if (sub) {
      if (current?.type === 'ol' && current.items.length) current.items[current.items.length - 1].subs.push(sub[1])
      else if (current?.type === 'ul') current.items.push(sub[1])
      else {
        current = { type: 'ul', items: [sub[1]] }
        blocks.push(current)
      }
      continue
    }
    current = { type: 'text', text: line }
    blocks.push(current)
  }

  return blocks
}
