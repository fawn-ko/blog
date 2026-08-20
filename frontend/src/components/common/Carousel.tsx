// ===========================================================================
// 通用轮播图组件 — 自动轮播 + 左右箭头 + 小圆点
// ===========================================================================
import { useEffect, useRef, useState } from 'react'             // React hooks
import { ChevronLeft, ChevronRight } from 'lucide-react'        // 图标组件

// ---------- 单个幻灯片接口 ----------
export interface CarouselSlide {
  image: string                                                 // 图片 URL
  title: string                                                 // 标题
  description?: string                                          // 描述(可选)
  link?: string                                                 // 点击跳转链接
  cta?: string                                                  // 按钮文字(可选)
}

// ---------- 组件 Props ----------
interface CarouselProps {
  slides: CarouselSlide[]                                       // 幻灯片数组
  interval?: number                                             // 自动轮播间隔(毫秒,默认 4000)
  height?: string                                               // 高度样式类
  showDots?: boolean                                            // 是否显示小圆点
  showArrows?: boolean                                          // 是否显示左右箭头
  className?: string                                            // 额外 CSS 类
}

// 轮播图主组件
export default function Carousel({
  slides,
  interval = 4000,
  height = 'h-64 md:h-96',
  showDots = true,
  showArrows = true,
  className = '',
}: CarouselProps) {
  const [current, setCurrent] = useState(0)                     // 当前幻灯片索引
  const [isPaused, setIsPaused] = useState(false)               // 是否暂停(鼠标悬停时)
  const timerRef = useRef<number | null>(null)                  // 定时器引用

  // 自动轮播: 定时切换到下一张
  useEffect(() => {
    if (isPaused || slides.length <= 1) return                   // 暂停或只有1张时不自动切换
    timerRef.current = window.setInterval(() => {
      setCurrent((prev) => (prev + 1) % slides.length)          // 循环切换
    }, interval)
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current) // 清理定时器
    }
  }, [isPaused, slides.length, interval])

  // 导航方法
  const next = () => setCurrent((p) => (p + 1) % slides.length)  // 下一张
  const prev = () => setCurrent((p) => (p - 1 + slides.length) % slides.length) // 上一张
  const go = (i: number) => setCurrent(i)                       // 跳转到指定索引

  if (slides.length === 0) return null                           // 无数据不渲染

  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl shadow-glow group ${height} ${className}`}
      onMouseEnter={() => setIsPaused(true)}                    // 鼠标悬停暂停
      onMouseLeave={() => setIsPaused(false)}                   // 鼠标离开恢复
    >
      {/* 幻灯片容器: 使用 translateX 实现横向滑动 */}
      <div
        className="flex transition-transform duration-700 ease-in-out h-full"
        style={{ transform: `translateX(-${current * 100}%)` }}  // 根据当前索引位移
      >
        {slides.map((slide, i) => (
          <div key={i} className="min-w-full h-full relative shrink-0">
            <img
              src={slide.image}
              alt={slide.title}
              className="w-full h-full object-cover"
              loading={i === 0 ? 'eager' : 'lazy'}               // 第一张立即加载,其余懒加载
            />
            {/* 渐变遮罩: 从底部黑色渐变到透明 */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
            {/* 文字内容区 */}
            <div className="absolute bottom-0 left-0 right-0 p-5 md:p-8 text-white">
              <h2 className="text-xl md:text-3xl font-bold font-cute mb-2 drop-shadow-lg line-clamp-2">
                {slide.title}
              </h2>
              {slide.description && (
                <p className="text-sm md:text-base text-white/90 mb-3 max-w-xl line-clamp-2">
                  {slide.description}
                </p>
              )}
              {slide.link && (
                <a
                  href={slide.link}
                  className="inline-block px-4 py-2 bg-sakura-500 hover:bg-sakura-600 rounded-full text-sm font-medium transition shadow-lg"
                >
                  {slide.cta || '查看详情'} →
                </a>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* 左右箭头: 鼠标悬停时显示 */}
      {showArrows && slides.length > 1 && (
        <>
          <button
            onClick={prev}
            aria-label="上一张"
            className="absolute left-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/30 hover:bg-white/60 backdrop-blur text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            onClick={next}
            aria-label="下一张"
            className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/30 hover:bg-white/60 backdrop-blur text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </>
      )}

      {/* 小圆点指示器 */}
      {showDots && slides.length > 1 && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-2">
          {slides.map((_, i) => (
            <button
              key={i}
              onClick={() => go(i)}
              aria-label={`跳转到第 ${i + 1} 张`}
              className={`w-2 h-2 rounded-full transition-all ${
                i === current ? 'w-6 bg-white' : 'bg-white/50 hover:bg-white/80'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  )
}