/**
 * 简历浏览器端通用工具：下载文本、压缩头像、A4 分页导出 PDF（snapdom + jspdf）。
 * 跨仓唯一真源：darling-blog 与 ip-studio 共用。
 */

export const PAGE_W_MM = 210
export const PAGE_H_MM = 297
export const PAGE_MARGIN_MM = 12
export const CONTENT_W_MM = PAGE_W_MM - PAGE_MARGIN_MM * 2
export const CONTENT_H_MM = PAGE_H_MM - PAGE_MARGIN_MM * 2

const PHOTO_MAX = 260

/** 下载一份文本文件（导出的 md 直接落到浏览器的下载目录）。 */
export function downloadText(fileName: string, text: string): void {
  const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** 压缩头像到最长边 260px 的 JPEG data URL。 */
export async function shrinkPhoto(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, PHOTO_MAX / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close?.()
  return canvas.toDataURL('image/jpeg', 0.86)
}

/**
 * 将 `.resume-sheet` 节点按内容边界切分并导出 A4 PDF。
 * 返回生成的 PDF base64 字符串（供 ip-studio 同步落盘给扩展自动填表用）。
 */
export async function exportResumePdf(sheet: HTMLElement, fileName: string): Promise<string> {
  try {
    await document.fonts?.ready
  } catch {
    // 字体没就绪也能截
  }

  const { snapdom } = await import('@zumer/snapdom')
  const canvas = await snapdom.toCanvas(sheet, { scale: 3, backgroundColor: '#ffffff' })

  const rect = sheet.getBoundingClientRect()
  const widthPx = rect.width || 678
  const heightPx = rect.height || canvas.height / 3
  const scale = canvas.width / widthPx
  const mmPerPx = CONTENT_W_MM / widthPx
  const pagePx = CONTENT_H_MM / mmPerPx

  // 在模块 / 条目边界处翻页，避免把一段话或技术栈拦腰截断
  const boundaries = new Set<number>([0, heightPx])
  for (const el of sheet.querySelectorAll('.rs-section, .rs-entry, .rs-kicker, .rs-para, .rs-tags, .rs-bullets li, .rs-ol > li, .rs-subs li')) {
    const box = el.getBoundingClientRect()
    const top = box.top - rect.top
    if (top > 1 && top < heightPx - 1) boundaries.add(top)
  }
  const cuts = [...boundaries].sort((a, b) => a - b)

  // 别让小标题或项目标题孤零零挂在页底：切点前安全窗口内有标题就退到标题之前
  const orphanGuards: { top: number; windowPx: number }[] = []
  for (const el of sheet.querySelectorAll('.rs-kicker, .rs-section h3, .rs-entry-head')) {
    const top = el.getBoundingClientRect().top - rect.top
    if (top > 60 && top < heightPx - 1) {
      orphanGuards.push({ top, windowPx: el.classList.contains('rs-entry-head') ? 56 : 42 })
    }
  }
  const avoidOrphan = (end: number): number => {
    const orphan = orphanGuards.filter(({ top, windowPx }) => top < end && end - top < windowPx).map(({ top }) => top)
    return orphan.length ? Math.min(...orphan) : end
  }

  const slices: { start: number; end: number }[] = []
  let start = 0
  while (start < heightPx - 1) {
    const limit = start + pagePx
    if (heightPx - start <= pagePx) {
      slices.push({ start, end: heightPx })
      break
    }
    const candidates = cuts.filter((value) => value > start + 60 && value <= limit + 0.5)
    const chosen = candidates.length ? candidates[candidates.length - 1] : limit
    const end = Math.max(start + 60, avoidOrphan(chosen))
    slices.push({ start, end })
    start = end
  }

  const { jsPDF } = await import('jspdf')
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true })

  slices.forEach((slice, index) => {
    const sourceY = Math.max(0, Math.round(slice.start * scale))
    const sourceH = Math.max(1, Math.min(canvas.height - sourceY, Math.round((slice.end - slice.start) * scale)))
    const page = document.createElement('canvas')
    page.width = canvas.width
    page.height = sourceH
    const ctx = page.getContext('2d')
    if (!ctx) throw new Error('画布不可用')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, page.width, page.height)
    ctx.drawImage(canvas, 0, sourceY, canvas.width, sourceH, 0, 0, canvas.width, sourceH)

    if (index) pdf.addPage()
    const heightMm = (slice.end - slice.start) * mmPerPx
    pdf.addImage(
      page.toDataURL('image/jpeg', 0.92),
      'JPEG',
      PAGE_MARGIN_MM,
      PAGE_MARGIN_MM,
      CONTENT_W_MM,
      heightMm,
      undefined,
      'FAST',
    )
  })

  pdf.save(fileName)
  const rawUri = pdf.output('datauristring')
  return rawUri.includes('base64,') ? rawUri.slice(rawUri.indexOf('base64,') + 7) : ''
}
