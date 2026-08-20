// ===========================================================================
// TailwindCSS 配置 — 二次元风格主题
// 自定义配色、字体、动画
// ===========================================================================
/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      // ---------- 二次元配色方案 ----------
      colors: {
        sakura: {              // 樱花粉
          50: '#fef2f7',
          100: '#fde6ef',
          200: '#fbcfe0',
          300: '#f9a8c8',
          400: '#f472a8',
          500: '#ec4889',     // 主色
          600: '#db2777',
          700: '#b8296b',
          800: '#9d2656',
          900: '#882449',
        },
        sky: {                 // 天空蓝
          400: '#38bdf8',
          500: '#0ea5e9',
          600: '#0284c7',
        },
        cream: '#fff8f0',      // 米白背景
        mocha: {               // 摩卡棕
          400: '#a8866f',
          500: '#8b6f5a',
        },
      },
      // ---------- 圆角 ----------
      borderRadius: {
        'xl': '1rem',
        '2xl': '1.5rem',
        '3xl': '2rem',
      },
      // ---------- 阴影(柔和) ----------
      boxShadow: {
        'soft': '0 4px 20px rgba(236, 72, 137, 0.1)',
        'card': '0 8px 30px rgba(0, 0, 0, 0.06)',
        'glow': '0 0 20px rgba(236, 72, 137, 0.3)',
      },
      // ---------- 动画 ----------
      keyframes: {
        'float': {             // 浮动
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        'fade-in': {           // 淡入
          '0%': { opacity: '0', transform: 'translateY(20px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'bounce-soft': {       // 柔和弹跳
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-5px)' },
        },
      },
      animation: {
        'float': 'float 3s ease-in-out infinite',
        'fade-in': 'fade-in 0.6s ease-out',
        'bounce-soft': 'bounce-soft 2s ease-in-out infinite',
      },
      // ---------- 字体 ----------
      fontFamily: {
        'sans': ['"Noto Sans SC"', '"PingFang SC"', 'system-ui', 'sans-serif'],
        'cute': ['"ZCOOL KuaiLe"', 'cursive'],   // 可爱字体
      },
    },
  },
  plugins: [
    require('@tailwindcss/typography'),   // 排版插件(Markdown 渲染)
  ],
}
