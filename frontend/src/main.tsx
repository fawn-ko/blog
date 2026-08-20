// ===========================================================================
// 应用入口 — Anime Blog
// 挂载 React 根组件,注册全局 Provider
// ===========================================================================
import React from 'react'                                        // React 核心库
import ReactDOM from 'react-dom/client'                         // React DOM 渲染
import { BrowserRouter } from 'react-router-dom'               // 浏览器路由
import { QueryClient, QueryClientProvider } from '@tanstack/react-query' // 数据请求/缓存库
import { Toaster } from 'react-hot-toast'                      // Toast 通知组件
import App from './App'                                         // 根组件
import './styles/global.css'                                    // 全局样式

// React Query 客户端(数据获取/缓存)
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,   // 窗口聚焦不自动重新请求
      retry: 1,                       // 失败重试1次
      staleTime: 5 * 60 * 1000,       // 数据新鲜期5分钟
    },
  },
})

// 将应用挂载到 #root 节点
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
        {/* Toast 通知 */}
        <Toaster
          position="top-center"                                     // 通知位置:顶部居中
          toastOptions={{
            style: {
              borderRadius: '12px',                                // 圆角
              background: '#fff',                                  // 背景色
              color: '#333',                                       // 文字颜色
              border: '1px solid #fbcfe0',                         // 边框(粉色)
            },
          }}
        />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
)