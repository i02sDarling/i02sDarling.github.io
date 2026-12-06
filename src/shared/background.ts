import { createNoise3D } from 'simplex-noise'

/**
 * 背景装饰层：动画点阵 + 树枝分叉
 * 参考 antfu.me 的 ArtDots / ArtPlum，改为 Canvas 2D + simplex-noise 实现。
 * 规范见 docs/design-system.md 第七节。
 *
 * 两种挂载方式：
 * - 省略 target：整页固定背景（z-index:-1，挂 body），这是站点与 Studio 默认用法。
 * - 传入 target：挂到指定容器内做作用域预览（absolute、跟随容器尺寸）。
 */

type Step = () => void

interface Layer {
  canvas: HTMLCanvasElement
  destroy: () => void
}

export interface MountOptions {
  /** 挂载容器；省略时作为整页固定背景挂到 body。 */
  target?: HTMLElement
  /** 选择要挂载的层，默认两层都挂；用于分别预览点阵与树枝。 */
  layers?: { dots?: boolean; plum?: boolean }
  /**
   * 忽略 `prefers-reduced-motion`。整页背景不能开（规范要求降级），
   * 但用户主动点开的作用域预览应当照常绘制。
   */
  force?: boolean
}

const MAX_DPR = 2
/** 背景是装饰层：1.5 倍像素密度肉眼看不出差别，画布像素却少四成。 */
const BACKGROUND_DPR = 1.5

interface Geometry {
  width: number
  height: number
}

function createLayer(target: HTMLElement, fixed: boolean, mask?: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.className = 'bg-layer'
  Object.assign(canvas.style, {
    position: fixed ? 'fixed' : 'absolute',
    inset: '0',
    zIndex: fixed ? '-1' : '0',
    pointerEvents: 'none',
    display: 'block',
    width: '100%',
    height: '100%',
  } satisfies Partial<CSSStyleDeclaration>)
  if (mask) {
    canvas.style.maskImage = mask
    canvas.style.setProperty('-webkit-mask-image', mask)
  }
  target.appendChild(canvas)
  return canvas
}

function measure(target: HTMLElement, fixed: boolean): Geometry {
  if (fixed) return { width: window.innerWidth, height: window.innerHeight }
  return { width: target.clientWidth || 1, height: target.clientHeight || 1 }
}

function setupCanvas(
  canvas: HTMLCanvasElement,
  geometry: Geometry,
  maxDpr = MAX_DPR,
): CanvasRenderingContext2D | null {
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr)
  canvas.width = Math.floor(geometry.width * dpr)
  canvas.height = Math.floor(geometry.height * dpr)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  return ctx
}

function readToken(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return value || fallback
}

function readRgb(name: string, fallback: string): [number, number, number] {
  const raw = readToken(name, fallback).replace('#', '')
  const hex = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw
  const value = Number.parseInt(hex, 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

/* ── 动画点阵 ─────────────────────────────────────────────────── */

interface Dot {
  x: number
  y: number
  opacity: number
}

const BUCKETS = 8

interface DotsLayer extends Layer {
  refresh: () => void
  setEnabled: (enabled: boolean) => void
  stop: () => void
  start: () => void
}

function mountDots(target: HTMLElement, fixed: boolean): DotsLayer {
  const canvas = createLayer(target, fixed)
  canvas.classList.add('bg-dots')
  let ctx: CanvasRenderingContext2D | null = null
  let width = 0
  let height = 0
  let dots: Dot[] = []
  let raf = 0
  let last = 0
  let styles: string[] = []

  const noise3d = createNoise3D()
  const SPACING = 15
  const SCALE = 200
  const LENGTH = 5
  const FPS = 24
  const MAX_POINTS = 4000

  function buildStyles() {
    const [r, g, b] = readRgb('--c-dot', '#d4d4d4')
    styles = Array.from({ length: BUCKETS }, (_, i) => {
      const alpha = ((i + 0.5) / BUCKETS).toFixed(3)
      return `rgba(${r}, ${g}, ${b}, ${alpha})`
    })
  }

  function resize() {
    const geometry = measure(target, fixed)
    const ready = setupCanvas(canvas, geometry, BACKGROUND_DPR)
    if (!ready) return
    ctx = ready
    width = geometry.width
    height = geometry.height

    let spacing = SPACING
    while (((width / spacing) + 2) * ((height / spacing) + 2) > MAX_POINTS) {
      spacing += 2
    }

    dots = []
    for (let x = -spacing / 2; x < width + spacing; x += spacing) {
      for (let y = -spacing / 2; y < height + spacing; y += spacing) {
        dots.push({ x, y, opacity: Math.random() * 0.5 + 0.5 })
      }
    }
  }

  function frame(now: number) {
    raf = window.requestAnimationFrame(frame)
    if (!ctx || document.hidden) return
    if (now - last < 1000 / FPS) return
    last = now

    const t = now / 10000
    ctx.clearRect(0, 0, width, height)

    const buckets: { x: number; y: number }[][] = Array.from(
      { length: BUCKETS },
      () => [],
    )

    for (const dot of dots) {
      const force = (noise3d(dot.x / SCALE, dot.y / SCALE, t) + 1) / 2
      const rad = (force - 0.5) * 2 * Math.PI
      const drift = (noise3d(dot.x / SCALE, dot.y / SCALE, t * 2) + 1) / 2
      const len = (drift + 0.5) * LENGTH

      const nx = dot.x + Math.cos(rad) * len
      const ny = dot.y + Math.sin(rad) * len
      const alpha = (Math.abs(Math.cos(rad)) * 0.8 + 0.2) * dot.opacity

      const index = Math.min(BUCKETS - 1, Math.max(0, Math.floor(alpha * BUCKETS)))
      buckets[index].push({ x: nx, y: ny })
    }

    for (let i = 0; i < BUCKETS; i++) {
      const list = buckets[i]
      if (!list.length) continue
      ctx.fillStyle = styles[i]
      ctx.beginPath()
      for (const point of list) {
        ctx.rect(point.x - 1, point.y - 1, 2, 2)
      }
      ctx.fill()
    }
  }

  function refresh() {
    buildStyles()
    resize()
  }

  buildStyles()
  resize()
  raf = window.requestAnimationFrame(frame)

  let resizeTimer = 0
  const onResize = () => {
    window.clearTimeout(resizeTimer)
    resizeTimer = window.setTimeout(resize, 200)
  }

  let observer: ResizeObserver | null = null
  if (fixed) {
    window.addEventListener('resize', onResize)
  } else {
    observer = new ResizeObserver(onResize)
    observer.observe(target)
  }

  let enabled = true
  let paused = false

  function startLoop() {
    if (raf || !enabled || paused) return
    last = 0
    raf = window.requestAnimationFrame(frame)
  }

  function stopLoop() {
    window.cancelAnimationFrame(raf)
    raf = 0
  }

  return {
    canvas,
    refresh,
    setEnabled(next: boolean) {
      enabled = next
      canvas.style.display = next ? 'block' : 'none'
      if (next) startLoop()
      else stopLoop()
    },
    stop() {
      paused = true
      stopLoop()
    },
    start() {
      paused = false
      startLoop()
    },
    destroy() {
      window.cancelAnimationFrame(raf)
      window.clearTimeout(resizeTimer)
      window.removeEventListener('resize', onResize)
      observer?.disconnect()
      canvas.remove()
    },
  }
}

/* ── 树枝分叉 ─────────────────────────────────────────────────── */

const R90 = Math.PI / 2
const R180 = Math.PI
const R15 = Math.PI / 12
const MIN_BRANCH = 30

interface PlumLayer extends Layer {
  restart: () => void
  stop: () => void
  start: () => void
}

function mountPlum(target: HTMLElement, fixed: boolean): PlumLayer {
  const mask = 'radial-gradient(circle, transparent, black)'
  const canvas = createLayer(target, fixed, mask)

  let ctx: CanvasRenderingContext2D | null = null
  let width = 0
  let height = 0
  let steps: Step[] = []
  let raf = 0
  let last = 0
  let len = 6

  const FPS = 28

  if (fixed) {
    // 固定为初始视口的像素尺寸并锚定左上角（对齐 antfu.me）：
    // 窗口拉大时右下露出空白，而不是拉伸画布导致树枝变形、位置偏移。
    canvas.style.inset = 'auto'
    canvas.style.top = '0'
    canvas.style.left = '0'
    canvas.style.width = `${window.innerWidth}px`
    canvas.style.height = `${window.innerHeight}px`
  }

  function step(
    x: number,
    y: number,
    rad: number,
    counter: { value: number },
  ): void {
    if (!ctx) return

    const length = Math.random() * len
    counter.value += 1

    const nx = x + Math.cos(rad) * length
    const ny = y + Math.sin(rad) * length

    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(nx, ny)
    ctx.stroke()

    const rad1 = rad + Math.random() * R15
    const rad2 = rad - Math.random() * R15

    if (nx < -100 || nx > width + 100 || ny < -100 || ny > height + 100) return

    const rate = counter.value <= MIN_BRANCH ? 0.8 : 0.5
    if (Math.random() < rate) steps.push(() => step(nx, ny, rad1, counter))
    if (Math.random() < rate) steps.push(() => step(nx, ny, rad2, counter))
  }

  function frame(now: number) {
    raf = window.requestAnimationFrame(frame)
    if (!ctx || document.hidden) return
    if (now - last < 1000 / FPS) return
    last = now

    const previous = steps
    steps = []

    if (!previous.length) return

    for (const next of previous) {
      if (Math.random() < 0.5) steps.push(next)
      else next()
    }
  }

  function restart() {
    if (!ctx) return
    ctx.clearRect(0, 0, width, height)
    ctx.lineWidth = 1
    ctx.lineCap = 'round'
    ctx.strokeStyle = readToken('--c-plum', 'rgba(136,136,136,0.16)')

    const middle = () => Math.random() * 0.6 + 0.2

    steps = [
      () => step(middle() * width, -5, R90, { value: 0 }),
      () => step(middle() * width, height + 5, -R90, { value: 0 }),
      () => step(-5, middle() * height, 0, { value: 0 }),
      () => step(width + 5, middle() * height, R180, { value: 0 }),
    ]
    if (width < 500) steps = steps.slice(0, 2)
  }

  const geometry = measure(target, fixed)
  const ready = setupCanvas(canvas, geometry, BACKGROUND_DPR)
  if (ready) {
    ctx = ready
    width = geometry.width
    height = geometry.height
    len = width < 640 ? 4.5 : 6
    restart()
    raf = window.requestAnimationFrame(frame)
  }

  return {
    canvas,
    restart,
    stop() {
      window.cancelAnimationFrame(raf)
      raf = 0
    },
    start() {
      if (raf) return
      restart()
      raf = window.requestAnimationFrame(frame)
    },
    destroy() {
      window.cancelAnimationFrame(raf)
      canvas.remove()
    },
  }
}

/* ── 挂载 ─────────────────────────────────────────────────────── */

/** 当前挂着的整页背景（暂停 / 恢复 / 显隐点阵用） */
let activeControl: { pause: () => void; resume: () => void } | null = null
let activeDots: { setEnabled: (enabled: boolean) => void } | null = null

/**
 * 按当前页面决定点阵要不要出现：
 * 文章页（`.post-page`）是阅读场景，背景只留树枝，点阵会让密集的正文更吵。
 */
export function syncBackground(): void {
  if (typeof document === 'undefined') return
  const reading = Boolean(document.querySelector('.post-page'))
  document.documentElement.classList.toggle('bg-dots-off', reading)
  activeDots?.setEnabled(!reading)
}

export function mountBackground(options: MountOptions = {}): () => void {
  if (typeof window === 'undefined') return () => {}
  if (!options.force && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return () => {}
  }
  // 整页固定背景挂在 <html> 而不是 <body>：
  // Astro ClientRouter 换页会整块替换 <body>，挂在 body 里会导致点阵与树枝被销毁且不再重挂。
  const target = options.target ?? document.documentElement
  const fixed = !options.target

  const dots = (options.layers?.dots ?? true) ? mountDots(target, fixed) : null
  const plum = (options.layers?.plum ?? true) ? mountPlum(target, fixed) : null

  // 只有整页背景才需要隐藏静态 CSS 点阵；作用域预览不能动全局类
  if (fixed) {
    activeDots = dots
    document.documentElement.classList.add('has-canvas-bg')
    syncBackground()
  }

  // 只对「明/暗主题」真正变化做出反应，避免无关的 <html> class 改动触发树枝重画
  let wasDark = document.documentElement.classList.contains('dark')
  const observer = new MutationObserver(() => {
    const isDark = document.documentElement.classList.contains('dark')
    if (isDark === wasDark) return
    wasDark = isDark
    dots?.refresh()
    plum?.restart()
  })
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class'],
  })

  let paused = false
  const control = {
    pause() {
      paused = true
      dots?.stop()
      plum?.stop()
      if (fixed) document.documentElement.classList.add('bg-off')
    },
    resume() {
      paused = false
      document.documentElement.classList.remove('bg-off')
      dots?.start()
      plum?.start()
    },
  }
  activeControl = control

  // 切到别的标签页 / 最小化时彻底停掉 RAF：
  // 以前只是「每帧里 return」，浏览器仍按节流后的频率反复唤醒回调；停掉才真的不耗电。
  const onVisibility = () => {
    if (paused) return
    if (document.hidden) {
      dots?.stop()
      plum?.stop()
    } else {
      dots?.start()
      plum?.start()
    }
  }
  document.addEventListener('visibilitychange', onVisibility)

  return () => {
    document.removeEventListener('visibilitychange', onVisibility)
    observer.disconnect()
    dots?.destroy()
    plum?.destroy()
    document.documentElement.classList.remove('bg-off')
    if (fixed) {
      if (activeDots === dots) activeDots = null
      document.documentElement.classList.remove('has-canvas-bg')
    }
    if (activeControl === control) activeControl = null
  }
}

/* ── 暂停 / 恢复整页背景 ───────────────────────────────────────── */

/**
 * 播放页这类「别在背后一直画」的地方用：停掉 RAF 并把画布藏起来，
 * 页面上连静态点阵也不显示，回来时再原样恢复。
 */
export function pauseBackground(): void {
  activeControl?.pause()
}

export function resumeBackground(): void {
  activeControl?.resume()
}
