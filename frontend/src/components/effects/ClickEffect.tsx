// ===========================================================================
// 点击涟漪 + 粒子爆发特效 — 全局鼠标点击反馈
// ===========================================================================
import { useEffect, useRef, useCallback } from 'react'

interface Particle {
  id: number
  x: number
  y: number
  angle: number
  speed: number
  size: number
  color: string
  life: number
}

interface Ripple {
  id: number
  x: number
  y: number
  radius: number
  maxRadius: number
  opacity: number
  color: string
}

const COLORS = ['#ec4889', '#f472a8', '#f9a8c8', '#38bdf8', '#a78bfa', '#fbbf24']

let nextId = 0

export default function ClickEffect() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const particlesRef = useRef<Particle[]>([])
  const ripplesRef = useRef<Ripple[]>([])
  const animFrameRef = useRef<number>(0)

  const handleClick = useCallback((e: MouseEvent) => {
    const x = e.clientX
    const y = e.clientY

    // 涟漪
    const rippleId = nextId++
    ripplesRef.current.push({
      id: rippleId,
      x, y,
      radius: 0,
      maxRadius: 60 + Math.random() * 40,
      opacity: 0.7,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
    })

    // 粒子爆发 (8-16 个)
    const count = 8 + Math.floor(Math.random() * 8)
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5
      const speed = 2 + Math.random() * 4
      particlesRef.current.push({
        id: nextId++,
        x, y,
        angle,
        speed,
        size: 3 + Math.random() * 4,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        life: 1,
      })
    }
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const resize = () => {
      canvas.width = window.innerWidth
      canvas.height = window.innerHeight
    }
    resize()
    window.addEventListener('resize', resize)
    window.addEventListener('click', handleClick)

    const animate = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height)

      // 更新涟漪
      const ripples = ripplesRef.current
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i]
        r.radius += 2.5
        r.opacity -= 0.018
        if (r.opacity <= 0) {
          ripples.splice(i, 1)
          continue
        }
        ctx.beginPath()
        ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2)
        ctx.strokeStyle = r.color + Math.floor(r.opacity * 255).toString(16).padStart(2, '0')
        ctx.lineWidth = 2
        ctx.stroke()
      }

      // 更新粒子
      const particles = particlesRef.current
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]
        p.x += Math.cos(p.angle) * p.speed
        p.y += Math.sin(p.angle) * p.speed
        p.life -= 0.015
        p.speed *= 0.96
        if (p.life <= 0) {
          particles.splice(i, 1)
          continue
        }
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2)
        ctx.fillStyle = p.color + Math.floor(p.life * 255).toString(16).padStart(2, '0')
        ctx.fill()
      }

      animFrameRef.current = requestAnimationFrame(animate)
    }

    animFrameRef.current = requestAnimationFrame(animate)

    return () => {
      window.removeEventListener('resize', resize)
      window.removeEventListener('click', handleClick)
      cancelAnimationFrame(animFrameRef.current)
    }
  }, [handleClick])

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
        zIndex: 99999,
      }}
    />
  )
}