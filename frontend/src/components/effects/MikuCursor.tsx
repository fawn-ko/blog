// ===========================================================================
// 鼠标光标 + 看板娘(随鼠标) — 后台可配置驱动版
//
//   1) 启动时拉取 /api/admin/public/cursor-mascot 配置
//   2) 鼠标光标:可选用自定义图片(或系统默认); 可隐藏/显示系统光标
//   3) 看板娘:随鼠标移动,支持静态/动态图(GIF/WebP),白底透明可选去除
//   4) 零延迟 1:1 跟随,跟随延迟(惯性)可选
//   5) 点击时弹出对话气泡(可关闭)
//   6) 一切均可在后台 /admin/cursor-mascot 实时调整
//
//   默认使用项目自带的初音未来立绘(/miku-cursor.jpg)作为光标与看板娘,
//   用户可在后台 /admin/cursor-mascot 上传自己的图片替换(支持动态图)
// ===========================================================================
import { useEffect, useRef, useState } from 'react'
import { getPublicCursorMascotConfig, type CursorMascotConfig } from '@/api/admin'

// 边缘泛洪去白底:仅对静态 PNG/JPG 起效(GIF/动态 WebP 保留动画纹理)
// 异步处理,完成后通过 onResult 回调返回 dataURL
function removeWhiteBackground(
  img: HTMLImageElement,
  size: number,
  onResult: (dataUrl: string) => void,
): void {
  const N = size
  const canvas = document.createElement('canvas')
  canvas.width = N
  canvas.height = N
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) { onResult(img.src); return }
  ctx.drawImage(img, 0, 0, N, N)
  const data = ctx.getImageData(0, 0, N, N)
  const px = data.data

  const isWhite = (i: number) => px[i] > 225 && px[i + 1] > 225 && px[i + 2] > 225
  const removed = new Uint8Array(N * N)
  const stack: number[] = []
  for (let x = 0; x < N; x++) stack.push(x, (N - 1) * N + x)
  for (let y = 0; y < N; y++) stack.push(y * N, y * N + N - 1)

  while (stack.length) {
    const p = stack.pop() as number
    if (removed[p]) continue
    const i = p * 4
    if (!isWhite(i)) continue
    removed[p] = 1
    px[i + 3] = 0
    const x = p % N
    const y = (p / N) | 0
    if (x > 0) stack.push(p - 1)
    if (x < N - 1) stack.push(p + 1)
    if (y > 0) stack.push(p - N)
    if (y < N - 1) stack.push(p + N)
  }

  // 边缘柔化:消除白边锯齿
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const p = y * N + x
      if (removed[p]) continue
      const i = p * 4
      if (Math.min(px[i], px[i + 1], px[i + 2]) > 200) {
        const near =
          (x > 0 && removed[p - 1] === 1) ||
          (x < N - 1 && removed[p + 1] === 1) ||
          (y > 0 && removed[p - N] === 1) ||
          (y < N - 1 && removed[p + N] === 1)
        if (near) px[i + 3] = Math.min(px[i + 3], 140)
      }
    }
  }

  ctx.putImageData(data, 0, 0)
  onResult(canvas.toDataURL('image/png'))
}

// 安全 URL 校验:仅允许 http(s) 与 /uploads/、本地资源,防 javascript: / data: 注入
function safeImgUrl(url: string): string {
  if (!url) return ''
  const t = url.trim()
  if (
    t.startsWith('/uploads/') ||
    t.startsWith('http://') ||
    t.startsWith('https://')
  ) {
    return t
  }
  return ''
}

// 是否动态图(GIF / 动态 WebP):直接使用原图,不去白底(避免破坏动画)
function isAnimatedUrl(url: string): boolean {
  return /\.(gif|webp)(\?|$)/i.test(url)
}

export default function MikuCursor() {
  // ----- 状态 -----
  const [cfg, setCfg] = useState<CursorMascotConfig | null>(null)  // 后台拉取的配置

  // ----- 展示用派生状态(图处理完成后才显示,避免空白闪烁) -----
  const [cursorSrc, setCursorSrc] = useState<string>('')            // 光标最终显示的 src
  const [mascotSrc, setMascotSrc] = useState<string>('')            // 看板娘最终显示的 src

  // ----- Refs -----
  const cursorElRef = useRef<HTMLDivElement | null>(null)        // 自定义光标 DOM
  const mascotElRef = useRef<HTMLDivElement | null>(null)        // 看板娘 DOM
  const dialogElRef = useRef<HTMLDivElement | null>(null)        // 气泡 DOM
  const dialogTimerRef = useRef<number | null>(null)             // 气泡关闭定时器
  const cfgRef = useRef<CursorMascotConfig | null>(null)         // 配置 ref(供闭包访问最新值)
  const cursorSrcRef = useRef<string>('')                        // 当前显示的光标 src
  const mascotSrcRef = useRef<string>('')                        // 当前显示的看板娘 src
  const mascotTxRef = useRef<number>(-100)                       // 看板娘目标 X
  const mascotTyRef = useRef<number>(-100)                       // 看板娘目标 Y

  // ----- 状态 -----
  const [dialogVisible, setDialogVisible] = useState(false)      // 气泡是否显示

  // ----- 1. 拉取配置(挂载时一次性) -----
  useEffect(() => {
    let cancelled = false
    getPublicCursorMascotConfig()
      .then((data) => {
        if (cancelled) return
        cfgRef.current = data
        setCfg(data)
      })
      .catch(() => {
        // 拉取失败时静默退化为关闭所有附加效果,不影响网站
        if (cancelled) return
        cfgRef.current = null
      })
    return () => { cancelled = true }
  }, [])

  // ----- 2. 处理光标图片:URL 变化或 enabled 变化时重新处理 -----
  useEffect(() => {
    if (!cfg) return
    const url = safeImgUrl(cfg.cursor_image_url)
    if (cfg.cursor_enabled !== 'true' || !url) {
      setCursorSrc('')
      cursorSrcRef.current = ''
      return
    }
    if (isAnimatedUrl(url)) {
      // 动态图直接用原图
      setCursorSrc(url)
      cursorSrcRef.current = url
      return
    }
    // 【内存安全】静态图: 异步加载 + 组件卸载时取消,避免 setState on unmounted
    let cancelled = false
    cursorSrcRef.current = 'processing'
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      // 双重校验: 卸载或 cfg 已变则丢弃结果
      if (cancelled || cfgRef.current?.cursor_image_url !== url) return
      removeWhiteBackground(img, 128, (dataUrl) => {
        if (cancelled) return
        setCursorSrc(dataUrl)
        cursorSrcRef.current = dataUrl
      })
    }
    img.onerror = () => {
      if (cancelled) return
      // 加载失败时退化为原图
      setCursorSrc(url)
      cursorSrcRef.current = url
    }
    img.src = url
    return () => { cancelled = true }
  }, [cfg?.cursor_enabled, cfg?.cursor_image_url])

  // ----- 3. 处理看板娘图片 -----
  useEffect(() => {
    if (!cfg) return
    const url = safeImgUrl(cfg.mascot_image_url)
    if (cfg.mascot_enabled !== 'true' || !url) {
      setMascotSrc('')
      mascotSrcRef.current = ''
      return
    }
    if (isAnimatedUrl(url)) {
      setMascotSrc(url)
      mascotSrcRef.current = url
      return
    }
    // 【内存安全】异步加载 + 卸载时取消
    let cancelled = false
    mascotSrcRef.current = 'processing'
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      // 双重校验: 卸载或 cfg 已变则丢弃结果
      if (cancelled || cfgRef.current?.mascot_image_url !== url) return
      if (cfg.mascot_remove_white_bg === 'true') {
        removeWhiteBackground(img, 128, (dataUrl) => {
          if (cancelled) return
          setMascotSrc(dataUrl)
          mascotSrcRef.current = dataUrl
        })
      } else {
        setMascotSrc(url)
        mascotSrcRef.current = url
      }
    }
    img.onerror = () => {
      if (cancelled) return
      setMascotSrc(url)
      mascotSrcRef.current = url
    }
    img.src = url
    return () => { cancelled = true }
  }, [cfg?.mascot_enabled, cfg?.mascot_image_url, cfg?.mascot_remove_white_bg])

  // ----- 4. 鼠标事件:零延迟跟随 + 点击气泡 + 系统光标切换 -----
  useEffect(() => {
    let cursorX = -100, cursorY = -100
    let mascotX = -100, mascotY = -100
    let rafId = 0
    let lastMoveTime = 0
    let lastClientX = 0, lastClientY = 0

    const tick = () => {
      const c = cfgRef.current
      // ----- 自定义光标 -----
      if (c && c.cursor_enabled === 'true' && cursorSrcRef.current && cursorElRef.current) {
        cursorElRef.current.style.transform = `translate3d(${cursorX}px, ${cursorY}px, 0)`
      }
      // ----- 看板娘 -----
      if (c && c.mascot_enabled === 'true' && mascotSrcRef.current && mascotElRef.current) {
        const lag = Math.max(0, Math.min(20, Number(c.mascot_follow_lag) || 0))
        // lag 越大越接近鼠标的步进越小(惯性效果)
        const step = lag === 0 ? 1 : 0.6 - Math.min(0.55, lag * 0.04)
        mascotX += (mascotTxRef.current - mascotX) * step
        mascotY += (mascotTyRef.current - mascotY) * step
        mascotElRef.current.style.transform = `translate3d(${mascotX}px, ${mascotY}px, 0)`
      }
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)

    const handleMove = (e: MouseEvent) => {
      const c = cfgRef.current
      lastClientX = e.clientX
      lastClientY = e.clientY
      lastMoveTime = Date.now()
      // ----- 自定义光标定位 -----
      if (c && c.cursor_enabled === 'true') {
        const offX = Number(c.cursor_offset_x) || 0
        const offY = Number(c.cursor_offset_y) || 0
        cursorX = e.clientX - offX
        cursorY = e.clientY - offY
        if (cursorElRef.current) cursorElRef.current.style.opacity = '1'
      }
      // ----- 看板娘定位 -----
      if (c && c.mascot_enabled === 'true') {
        const offX = Number(c.mascot_offset_x) || 0
        const offY = Number(c.mascot_offset_y) || 0
        mascotTxRef.current = e.clientX + offX
        mascotTyRef.current = e.clientY + offY
        if (mascotX < -50) { mascotX = mascotTxRef.current; mascotY = mascotTyRef.current }  // 首次定位
        if (mascotElRef.current) mascotElRef.current.style.opacity = '1'
      }
    }

    const handleLeave = () => {
      if (cursorElRef.current) cursorElRef.current.style.opacity = '0'
      if (mascotElRef.current) mascotElRef.current.style.opacity = '0'
    }

    const handleEnter = () => {
      const c = cfgRef.current
      if (c?.cursor_enabled === 'true' && cursorElRef.current) cursorElRef.current.style.opacity = '1'
      if (c?.mascot_enabled === 'true' && mascotElRef.current) mascotElRef.current.style.opacity = '1'
    }

    const handleClick = (e: MouseEvent) => {
      const c = cfgRef.current
      if (!c || c.mascot_enabled !== 'true' || c.mascot_dialog_enabled !== 'true') return
      if (Date.now() - lastMoveTime > 300) return  // 长时间未移动的点击忽略
      // 弹出气泡(以点击位置为锚)
      if (dialogElRef.current) {
        const size = Number(c.mascot_size) || 64
        const offX = Number(c.mascot_offset_x) || 0
        const offY = Number(c.mascot_offset_y) || 0
        const ax = e.clientX + offX + size / 2
        const ay = e.clientY + offY
        dialogElRef.current.style.left = `${ax}px`
        dialogElRef.current.style.top = `${ay - 8}px`
        dialogElRef.current.style.transform = 'translate(-50%, -100%)'
        dialogElRef.current.textContent = c.mascot_dialog_text || '主人要点什么呢?'
        setDialogVisible(true)
        if (dialogTimerRef.current) window.clearTimeout(dialogTimerRef.current)
        const dur = Math.max(400, Number(c.mascot_dialog_duration) || 2200)
        dialogTimerRef.current = window.setTimeout(() => setDialogVisible(false), dur)
      }
    }

    window.addEventListener('mousemove', handleMove, { passive: true })
    document.addEventListener('mouseleave', handleLeave)
    document.addEventListener('mouseenter', handleEnter)
    window.addEventListener('click', handleClick)

    return () => {
      cancelAnimationFrame(rafId)
      window.removeEventListener('mousemove', handleMove)
      document.removeEventListener('mouseleave', handleLeave)
      document.removeEventListener('mouseenter', handleEnter)
      window.removeEventListener('click', handleClick)
      if (dialogTimerRef.current) window.clearTimeout(dialogTimerRef.current)
    }
  }, [])

  // ----- 5. 切换系统光标显隐 -----
  useEffect(() => {
    if (!cfg) return
    const hide = cfg.cursor_enabled === 'true'
      && cfg.cursor_image_url
      && cfg.cursor_hide_native === 'true'
    if (hide) {
      document.documentElement.classList.add('hide-native-cursor')
    } else {
      document.documentElement.classList.remove('hide-native-cursor')
    }
    return () => {
      document.documentElement.classList.remove('hide-native-cursor')
    }
  }, [cfg?.cursor_enabled, cfg?.cursor_hide_native, cfg?.cursor_image_url])

  // ----- 渲染 -----
  const cursorSize = Number(cfg?.cursor_size) || 32
  const mascotSize = Number(cfg?.mascot_size) || 64
  const showCursor = cfg && cfg.cursor_enabled === 'true' && !!cursorSrc
  const showMascot = cfg && cfg.mascot_enabled === 'true' && !!mascotSrc

  return (
    <>
      {/* 自定义光标 */}
      {showCursor && (
        <div
          ref={cursorElRef}
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            width: 0,
            height: 0,
            pointerEvents: 'none',
            zIndex: 2147483646,
            opacity: 0,
            willChange: 'transform, opacity',
            transform: 'translate3d(-100px,-100px,0)',
            transition: 'none',
          }}
        >
          <img
            alt=""
            src={cursorSrc}
            draggable={false}
            width={cursorSize}
            height={cursorSize}
            style={{
              display: 'block',
              width: cursorSize,
              height: cursorSize,
              maxWidth: 'none',
              userSelect: 'none',
              filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.25))',
            }}
          />
        </div>
      )}

      {/* 看板娘 */}
      {showMascot && (
        <div
          ref={mascotElRef}
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            width: 0,
            height: 0,
            pointerEvents: 'none',
            zIndex: 2147483645,
            opacity: 0,
            willChange: 'transform, opacity',
            transform: 'translate3d(-100px,-100px,0)',
            transition: 'none',
          }}
        >
          <img
            alt=""
            src={mascotSrc}
            draggable={false}
            width={mascotSize}
            height={mascotSize}
            style={{
              display: 'block',
              width: mascotSize,
              height: mascotSize,
              maxWidth: 'none',
              userSelect: 'none',
              filter: 'drop-shadow(1px 2px 4px rgba(20,30,40,0.4))',
            }}
          />
        </div>
      )}

      {/* 点击对话气泡 */}
      <div
        ref={dialogElRef}
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          padding: '6px 12px',
          background: 'rgba(255,255,255,0.95)',
          color: '#1f2937',
          fontSize: 13,
          fontWeight: 500,
          borderRadius: 10,
          boxShadow: '0 4px 16px rgba(0,0,0,0.18)',
          border: '1px solid rgba(244,114,182,0.4)',
          whiteSpace: 'nowrap',
          pointerEvents: 'none',
          zIndex: 2147483647,
          opacity: dialogVisible ? 1 : 0,
          transition: 'opacity 180ms ease, transform 180ms ease',
          transform: 'translate(-50%, -100%)',
        }}
      />

      {/* 隐藏系统光标的全局样式(仅在自定义光标启用时插入) */}
      <style>{`
        html.hide-native-cursor,
        html.hide-native-cursor * { cursor: none !important; }
      `}</style>
    </>
  )
}
