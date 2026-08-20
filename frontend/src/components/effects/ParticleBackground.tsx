// ===========================================================================
// 星空背景 — 高保真多层次夜景
//   1) 4 层视差星辰 (远/中/近/特近) + 多色温 (白/蓝/粉/金/青)
//   2) 亮星衍射 (十字光 + 八角星芒 + 径向光晕)
//   3) 银河带 (横跨对角线的星云雾带)
//   4) 彩色星云 (紫/粉/青/金, 慢速漂移, screen 混合)
//   5) 随机星座连线 (亮星之间的细线)
//   6) 彗星/流星 (长尾迹 + 头部光晕, 周期性)
//   7) 多频段闪烁 (1~3 频叠加, 更自然)
//   8) 鼠标视差 + 鼠标附近星辰排斥
// 性能: 光晕预渲染为 sprite, 单一 rAF 循环, 视口内裁剪
// ===========================================================================
import { useEffect, useRef } from 'react'

// ---------- 数据类型 ----------
interface Star {
  x: number; y: number       // 0..1 相对坐标
  depth: number              // 视差深度
  size: number
  baseAlpha: number
  twinkle1: number           // 闪烁主频
  twinkle2: number           // 闪烁副频
  phase1: number; phase2: number
  tint: string               // rgb 字符串
  bright: boolean            // 亮星带衍射
  colorName: string          // 调试/分类
}

interface Meteor {
  x: number; y: number
  vx: number; vy: number
  life: number
  maxLife: number
  size: number
  hue: 'white' | 'pink' | 'blue' | 'gold'
}

interface Constellation {
  starIndices: number[]      // 参与连线的亮星索引
}

// ---------- 常量 ----------
const STAR_TINTS: Array<{ rgb: string; name: string; weight: number }> = [
  { rgb: '255,255,255', name: 'white', weight: 50 },  // 白色 (主)
  { rgb: '210,232,255', name: 'cool',  weight: 18 },  // 冷白
  { rgb: '255,210,236', name: 'pink',  weight: 12 },  // 淡粉 (主星)
  { rgb: '199,246,238', name: 'cyan',  weight: 10 },  // 淡青
  { rgb: '255,232,160', name: 'gold',  weight: 7  },  // 淡金
  { rgb: '255,180,140', name: 'amber', weight: 3  },  // 橙
]

function pickTint(): { rgb: string; name: string } {
  const total = STAR_TINTS.reduce((s, t) => s + t.weight, 0)
  let r = Math.random() * total
  for (const t of STAR_TINTS) {
    r -= t.weight
    if (r <= 0) return { rgb: t.rgb, name: t.name }
  }
  return STAR_TINTS[0]
}

// ---------- 光晕 sprite 预渲染 ----------
function makeGlowSprite(px: number, rgb: string, inner: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = px
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px / 2)
  g.addColorStop(0,    `rgba(${rgb},${inner})`)
  g.addColorStop(0.35, `rgba(${rgb},${inner * 0.35})`)
  g.addColorStop(1,    `rgba(${rgb},0)`)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, px, px)
  return c
}

// 星芒 sprite (4 角长光, 中心亮) — 用于亮星衍射
function makeStarSpike(px: number, rgb: string): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = px
  const ctx = c.getContext('2d')!
  const cx = px / 2, cy = px / 2
  const half = px / 2

  // 水平/垂直主光
  const horizGrad = ctx.createLinearGradient(0, cy, px, cy)
  horizGrad.addColorStop(0,   `rgba(${rgb},0)`)
  horizGrad.addColorStop(0.4, `rgba(${rgb},0.15)`)
  horizGrad.addColorStop(0.5, `rgba(${rgb},0.95)`)
  horizGrad.addColorStop(0.6, `rgba(${rgb},0.15)`)
  horizGrad.addColorStop(1,   `rgba(${rgb},0)`)
  ctx.fillStyle = horizGrad
  ctx.fillRect(0, cy - 0.5, px, 1)

  const vertGrad = ctx.createLinearGradient(cx, 0, cx, px)
  vertGrad.addColorStop(0,   `rgba(${rgb},0)`)
  vertGrad.addColorStop(0.4, `rgba(${rgb},0.15)`)
  vertGrad.addColorStop(0.5, `rgba(${rgb},0.95)`)
  vertGrad.addColorStop(0.6, `rgba(${rgb},0.15)`)
  vertGrad.addColorStop(1,   `rgba(${rgb},0)`)
  ctx.fillStyle = vertGrad
  ctx.fillRect(cx - 0.5, 0, 1, px)

  // 对角次光 (更细更淡)
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(Math.PI / 4)
  const diagGrad = ctx.createLinearGradient(-half, 0, half, 0)
  diagGrad.addColorStop(0,   `rgba(${rgb},0)`)
  diagGrad.addColorStop(0.5, `rgba(${rgb},0.35)`)
  diagGrad.addColorStop(1,   `rgba(${rgb},0)`)
  ctx.fillStyle = diagGrad
  ctx.fillRect(-half, -0.3, px, 0.6)
  ctx.rotate(Math.PI / 2)
  ctx.fillStyle = diagGrad
  ctx.fillRect(-half, -0.3, px, 0.6)
  ctx.restore()

  return c
}

export default function ParticleBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let w = 0, h = 0, dpr = 1
    let stars: Star[] = []
    let brightStarIdx: number[] = []  // 用于星座连线
    let meteors: Meteor[] = []
    let constellations: Constellation[] = []
    let nextMeteorAt = 0

    // 鼠标视差 + 排斥中心
    let mouseX = 0, mouseY = 0
    let targetPX = 0, targetPY = 0
    let px = 0, py = 0

    // sprite 缓存
    const glowCache = new Map<string, HTMLCanvasElement>()
    const spikeCache = new Map<string, HTMLCanvasElement>()
    const getGlow = (rgb: string) => {
      let s = glowCache.get(rgb)
      if (!s) { s = makeGlowSprite(64, rgb, 0.9); glowCache.set(rgb, s) }
      return s
    }
    const getSpike = (rgb: string) => {
      let s = spikeCache.get(rgb)
      if (!s) { s = makeStarSpike(128, rgb); spikeCache.set(rgb, s) }
      return s
    }

    // ---------- 银河带: 跨对角线的大星云, 含尘埃带遮罩 ----------
    // 银河带用一条带状的渐变, 加几条暗带模拟尘埃
    const galaxy = (() => {
      const W = 1024, H = 1024
      const c = document.createElement('canvas')
      c.width = W; c.height = H
      const g = c.getContext('2d')!
      g.translate(W / 2, H / 2)
      g.rotate(-Math.PI / 5.5)  // 倾斜角
      // 主光带
      const grad = g.createLinearGradient(-W / 2, 0, W / 2, 0)
      grad.addColorStop(0,    'rgba(0,0,0,0)')
      grad.addColorStop(0.15, 'rgba(140,180,255,0.0)')
      grad.addColorStop(0.32, 'rgba(180,160,255,0.10)')
      grad.addColorStop(0.5,  'rgba(255,210,255,0.18)')
      grad.addColorStop(0.7,  'rgba(180,200,255,0.10)')
      grad.addColorStop(0.88, 'rgba(140,180,255,0.0)')
      grad.addColorStop(1,    'rgba(0,0,0,0)')
      g.fillStyle = grad
      g.fillRect(-W / 2, -H * 0.18, W, H * 0.36)

      // 中轴亮线 (微亮)
      const coreGrad = g.createLinearGradient(-W / 2, 0, W / 2, 0)
      coreGrad.addColorStop(0,   'rgba(0,0,0,0)')
      coreGrad.addColorStop(0.4, 'rgba(255,255,255,0.0)')
      coreGrad.addColorStop(0.5, 'rgba(255,240,255,0.10)')
      coreGrad.addColorStop(0.6, 'rgba(255,255,255,0.0)')
      coreGrad.addColorStop(1,   'rgba(0,0,0,0)')
      g.fillStyle = coreGrad
      g.fillRect(-W / 2, -4, W, 8)

      // 尘埃暗带 (多层)
      for (let i = 0; i < 5; i++) {
        const y = (Math.random() - 0.5) * H * 0.18
        const w = W * (0.4 + Math.random() * 0.5)
        const dg = g.createLinearGradient(-w / 2, 0, w / 2, 0)
        dg.addColorStop(0,   'rgba(0,0,0,0)')
        dg.addColorStop(0.5, `rgba(0,0,0,${0.10 + Math.random() * 0.10})`)
        dg.addColorStop(1,   'rgba(0,0,0,0)')
        g.fillStyle = dg
        g.beginPath()
        g.ellipse(0, y, w / 2, 4 + Math.random() * 5, 0, 0, Math.PI * 2)
        g.fill()
      }
      return c
    })()

    // ---------- 多色星云 ----------
    interface Nebula {
      sprite: HTMLCanvasElement
      x: number; y: number
      r: number                 // 相对画布短边的倍数
      driftX: number; driftY: number
      phase: number
    }
    const nebulae: Nebula[] = [
      { sprite: makeGlowSprite(640, '124,77,255',  0.5), x: 0.20, y: 0.30, r: 0.55, driftX: 0.000011, driftY: 0.000007, phase: 0 },
      { sprite: makeGlowSprite(640, '236,72,153',  0.45),x: 0.82, y: 0.68, r: 0.50, driftX: -0.000009,driftY: 0.000013,phase: 1.2 },
      { sprite: makeGlowSprite(640, '34,150,190',  0.42),x: 0.55, y: 0.18, r: 0.42, driftX: 0.000013, driftY: -0.000005,phase: 2.7 },
      { sprite: makeGlowSprite(640, '255,180,90',  0.32),x: 0.15, y: 0.85, r: 0.38, driftX: 0.000017, driftY: 0.000011,phase: 4.1 },
      { sprite: makeGlowSprite(640, '180,140,255', 0.36),x: 0.88, y: 0.20, r: 0.35, driftX: -0.000014,driftY: -0.000009,phase: 5.3 },
    ]

    // ---------- 尺寸变化 ----------
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = window.innerWidth
      h = window.innerHeight
      canvas.width = w * dpr
      canvas.height = h * dpr
      canvas.style.width = w + 'px'
      canvas.style.height = h + 'px'
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    // ---------- 初始化星辰 ----------
    const initStars = () => {
      stars = []
      brightStarIdx = []
      // 屏幕面积系数 (1920x1080 为基准)
      const area = (w * h) / (1920 * 1080)
      const layers = [
        { depth: 0.20, count: 260, sizeMin: 0.3, sizeMax: 0.9, brightRate: 0     },
        { depth: 0.45, count: 130, sizeMin: 0.4, sizeMax: 1.4, brightRate: 0.04  },
        { depth: 0.80, count: 60,  sizeMin: 0.5, sizeMax: 1.9, brightRate: 0.16  },
        { depth: 1.00, count: 22,  sizeMin: 0.7, sizeMax: 2.4, brightRate: 0.40  },
      ]
      for (const layer of layers) {
        for (let i = 0; i < Math.floor(layer.count * area); i++) {
          const tint = pickTint()
          const isBright = Math.random() < layer.brightRate
          const s: Star = {
            x: Math.random(),
            y: Math.random(),
            depth: layer.depth,
            size: layer.sizeMin + Math.random() * (layer.sizeMax - layer.sizeMin),
            baseAlpha: 0.30 + Math.random() * 0.65,
            twinkle1: 0.006 + Math.random() * 0.025,
            twinkle2: 0.020 + Math.random() * 0.040,
            phase1: Math.random() * Math.PI * 2,
            phase2: Math.random() * Math.PI * 2,
            tint: tint.rgb,
            bright: isBright,
            colorName: tint.name,
          }
          if (isBright) {
            brightStarIdx.push(stars.length)
          }
          stars.push(s)
        }
      }
      buildConstellations()
    }

    // ---------- 星座连线: 随机选择 5~8 个亮星, 按距离相近的连线 ----------
    const buildConstellations = () => {
      constellations = []
      // 复制亮星索引, 随机打乱, 取若干组
      const pool = [...brightStarIdx]
      // 洗牌
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[pool[i], pool[j]] = [pool[j], pool[i]]
      }
      const numConstellations = 2 + Math.floor(Math.random() * 3)  // 2~4 个星座
      let used = 0
      for (let c = 0; c < numConstellations && used < pool.length; c++) {
        const size = 4 + Math.floor(Math.random() * 4)  // 每星座 4~7 颗星
        const idxs: number[] = []
        for (let i = 0; i < size && used < pool.length; i++, used++) {
          idxs.push(pool[used])
        }
        if (idxs.length >= 3) constellations.push({ starIndices: idxs })
      }
    }

    // ---------- 流星生成 ----------
    const spawnMeteor = (time: number) => {
      // 多方向: 30% 概率反向 (左上→右下)
      const reverse = Math.random() < 0.3
      const angle = reverse
        ? Math.PI * (0.68 + Math.random() * 0.14)  // 左下方向
        : Math.PI * (0.18 + Math.random() * 0.14)  // 右下方向
      const speed = 7 + Math.random() * 6
      const hues: Meteor['hue'][] = ['white', 'white', 'pink', 'blue', 'gold']
      meteors.push({
        x: Math.random() * w * 0.8 - w * 0.1,
        y: -30 - Math.random() * h * 0.2,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0,
        maxLife: 80 + Math.random() * 60,
        size: 1.2 + Math.random() * 1.4,
        hue: hues[Math.floor(Math.random() * hues.length)],
      })
      nextMeteorAt = time + 200 + Math.random() * 380  // 3.3~9.6 秒
    }

    // ---------- 鼠标事件 ----------
    const handleMouse = (e: MouseEvent) => {
      mouseX = e.clientX
      mouseY = e.clientY
      targetPX = (e.clientX / w - 0.5) * 2
      targetPY = (e.clientY / h - 0.5) * 2
    }
    const handleTouch = (e: TouchEvent) => {
      if (e.touches[0]) {
        mouseX = e.touches[0].clientX
        mouseY = e.touches[0].clientY
        targetPX = (e.touches[0].clientX / w - 0.5) * 2
        targetPY = (e.touches[0].clientY / h - 0.5) * 2
      }
    }
    const handleResize = () => { resize(); initStars() }

    resize()
    initStars()
    window.addEventListener('resize', handleResize)
    window.addEventListener('mousemove', handleMouse, { passive: true })
    window.addEventListener('touchmove', handleTouch, { passive: true })

    // ---------- 动画主循环 ----------
    let frame = 0
    let rafId = 0

    const animate = () => {
      frame++
      ctx.clearRect(0, 0, w, h)

      // 视差平滑
      px += (targetPX - px) * 0.035
      py += (targetPY - py) * 0.035

      // ----- 1. 银河带 (screen 混合, 在最底层) -----
      ctx.globalCompositeOperation = 'screen'
      ctx.globalAlpha = 0.85
      const gw = w * 1.6
      const gh = gw
      ctx.drawImage(galaxy, w * 0.5 - gw / 2 - px * 22, h * 0.55 - gh / 2 - py * 16, gw, gh)
      ctx.globalAlpha = 1

      // ----- 2. 彩色星云 (screen 混合, 慢速漂移) -----
      for (const n of nebulae) {
        const nx = (n.x + Math.sin(frame * n.driftX * 60 + n.phase) * 0.04) * w
        const ny = (n.y + Math.cos(frame * n.driftY * 60 + n.phase) * 0.04) * h
        const size = n.r * Math.max(w, h)
        ctx.globalAlpha = 0.18
        ctx.drawImage(n.sprite, nx - size / 2 - px * 18, ny - size / 2 - py * 14, size, size)
      }
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'

      // ----- 3. 星辰 -----
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i]
        // 多频段闪烁
        const tw = 0.55
                + 0.30 * Math.sin(frame * s.twinkle1 + s.phase1)
                + 0.15 * Math.sin(frame * s.twinkle2 + s.phase2)
        const alpha = s.baseAlpha * Math.max(0.15, Math.min(1, tw))
        const ox = px * 22 * s.depth
        const oy = py * 16 * s.depth
        let sx = s.x * w + ox
        let sy = s.y * h + oy

        // 鼠标排斥 (近层受影响)
        if (s.depth > 0.7) {
          const dx = sx - mouseX
          const dy = sy - mouseY
          const dist = Math.hypot(dx, dy)
          const repelRadius = 140
          if (dist < repelRadius && dist > 0) {
            const force = (1 - dist / repelRadius) * 18
            sx += (dx / dist) * force
            sy += (dy / dist) * force
          }
        }

        if (s.bright) {
          // 光晕
          const glow = getGlow(s.tint)
          const gs = s.size * 16 * (0.8 + tw * 0.5)
          ctx.globalAlpha = alpha * 0.7
          ctx.drawImage(glow, sx - gs / 2, sy - gs / 2, gs, gs)

          // 八角星芒
          const spike = getSpike(s.tint)
          const ss = s.size * 30 * (0.85 + tw * 0.35)
          ctx.globalAlpha = alpha * 0.85
          ctx.drawImage(spike, sx - ss / 2, sy - ss / 2, ss, ss)

          // 中心亮核
          ctx.globalAlpha = Math.min(1, alpha + 0.2)
          ctx.beginPath()
          ctx.arc(sx, sy, s.size * 1.1, 0, Math.PI * 2)
          ctx.fillStyle = `rgba(${s.tint},${Math.min(1, alpha + 0.3)})`
          ctx.fill()
        } else {
          // 普通星点
          ctx.beginPath()
          ctx.arc(sx, sy, s.size, 0, Math.PI * 2)
          ctx.fillStyle = `rgba(${s.tint},${alpha})`
          ctx.fill()
        }
      }
      ctx.globalAlpha = 1

      // ----- 4. 星座连线 (在亮星之间) -----
      ctx.lineWidth = 0.5
      for (const c of constellations) {
        const pts = c.starIndices
          .map((idx) => stars[idx])
          .filter(Boolean)
        if (pts.length < 3) continue
        // 按顺序连线 (简单按 x 排序以形成可识别的多边形)
        pts.sort((a, b) => a.x - b.x)
        ctx.strokeStyle = 'rgba(180,200,255,0.18)'
        ctx.beginPath()
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i]
          const x = p.x * w + px * 22 * p.depth
          const y = p.y * h + py * 16 * p.depth
          if (i === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }
        // 闭合
        ctx.lineTo(pts[0].x * w + px * 22 * pts[0].depth,
                   pts[0].y * h + py * 16 * pts[0].depth)
        ctx.stroke()
        // 端点小圆点
        ctx.fillStyle = 'rgba(255,255,255,0.25)'
        for (const p of pts) {
          const x = p.x * w + px * 22 * p.depth
          const y = p.y * h + py * 16 * p.depth
          ctx.beginPath()
          ctx.arc(x, y, 1.5, 0, Math.PI * 2)
          ctx.fill()
        }
      }

      // ----- 5. 流星 -----
      if (frame >= nextMeteorAt && meteors.length < 3) spawnMeteor(frame)

      for (let i = meteors.length - 1; i >= 0; i--) {
        const m = meteors[i]
        m.x += m.vx
        m.y += m.vy
        m.life++

        const fadeIn  = m.life < 14 ? m.life / 14 : 1
        const fadeOut = m.life > m.maxLife - 28 ? Math.max(0, (m.maxLife - m.life) / 28) : 1
        const fade = Math.min(fadeIn, fadeOut)

        const tailX = m.x - m.vx * 12
        const tailY = m.y - m.vy * 12

        // 尾迹颜色按 hue
        const hueColor = m.hue === 'white' ? '255,255,255'
                       : m.hue === 'pink'  ? '255,210,236'
                       : m.hue === 'blue'  ? '191,227,255'
                       : '255,232,160'  // gold

        const grad = ctx.createLinearGradient(m.x, m.y, tailX, tailY)
        grad.addColorStop(0,    `rgba(${hueColor},${0.95 * fade})`)
        grad.addColorStop(0.25, `rgba(${hueColor},${0.5 * fade})`)
        grad.addColorStop(0.7,  `rgba(${hueColor},${0.15 * fade})`)
        grad.addColorStop(1,    `rgba(${hueColor},0)`)

        ctx.strokeStyle = grad
        ctx.lineWidth = m.size * 1.2
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(m.x, m.y)
        ctx.lineTo(tailX, tailY)
        ctx.stroke()

        // 头部光晕
        const glow = getGlow(hueColor)
        const gs = m.size * 12
        ctx.globalAlpha = fade
        ctx.drawImage(glow, m.x - gs / 2, m.y - gs / 2, gs, gs)
        ctx.globalAlpha = 1

        if (m.life > m.maxLife || m.x > w + 150 || m.x < -150 || m.y > h + 150) {
          meteors.splice(i, 1)
        }
      }

      rafId = requestAnimationFrame(animate)
    }
    rafId = requestAnimationFrame(animate)

    return () => {
      cancelAnimationFrame(rafId)
      window.removeEventListener('resize', handleResize)
      window.removeEventListener('mousemove', handleMouse)
      window.removeEventListener('touchmove', handleTouch)
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        pointerEvents: 'none',
        zIndex: 0,
      }}
    />
  )
}
