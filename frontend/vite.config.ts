// ===========================================================================
// Vite 配置 — Anime Blog 前端
// 功能: 路径别名、代理API、构建优化
// ===========================================================================
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { fileURLToPath } from 'url'

// ESM 环境下 __dirname 不可用,通过 import.meta.url 推导
const __dirname = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [react()],

  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),   // @ 指向 src 目录
      // 让 plugins 目录下的前端代码也能解析 react 等依赖
      react: path.resolve(__dirname, 'node_modules/react'),
      'react-dom': path.resolve(__dirname, 'node_modules/react-dom'),
    },
  },

  server: {
    port: 5173,                                 // 开发服务器端口
    // 允许 Vite 访问项目根目录外的文件(用于扫描 /plugins/<name>/frontend/index.tsx)
    fs: {
      allow: ['..'],
    },
    proxy: {
      // 开发环境代理 API 请求到后端
      '/api': {
        target: 'http://localhost:8000',        // FastAPI 后端地址
        changeOrigin: true,
      },
      '/uploads': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },

  build: {
    // 构建优化
    rollupOptions: {
      output: {
        // Vite 8 (rolldown) 要求 manualChunks 为函数形式
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('react') || id.includes('react-dom') || id.includes('react-router')) {
              return 'react-vendor'
            }
            if (id.includes('react-markdown') || id.includes('remark-gfm') || id.includes('react-syntax-highlighter') || id.includes('refractor') || id.includes('unified') || id.includes('micromark') || id.includes('mdast') || id.includes('hast')) {
              return 'markdown-vendor'
            }
            if (id.includes('lucide-react') || id.includes('react-hot-toast')) {
              return 'ui-vendor'
            }
          }
        },
      },
    },
    chunkSizeWarningLimit: 1000,                // 警告阈值 1MB
  },
})
