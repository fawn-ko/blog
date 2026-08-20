// ===========================================================================
// Axios HTTP 客户端 — 全局请求/响应拦截
// 功能: 自动携带 JWT、401 自动刷新令牌、错误统一处理
//
// 重要: 响应拦截器直接返回 response.data(而非完整 AxiosResponse),
//       因此导出的 api 实例的 get/post/put/delete 方法返回 Promise<T> 而非 Promise<AxiosResponse<T>>。
//       下方 HttpClient 接口对返回类型做了精确声明,所有调用方可直接使用泛型获取数据。
// ===========================================================================
import axios, { AxiosError, AxiosRequestConfig, InternalAxiosRequestConfig } from 'axios'
import toast from 'react-hot-toast'                              // Toast 通知

// 创建 Axios 实例
const instance = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',  // API 基础路径(优先环境变量)
  timeout: 60000,                                          // 请求超时 60 秒(安全扫描/AI 修复耗时较长)
  headers: { 'Content-Type': 'application/json' },        // 默认 JSON 请求头
})

// ---------- 令牌存储键 ----------
const ACCESS_TOKEN_KEY = 'access_token'                   // 访问令牌 localStorage 键
const REFRESH_TOKEN_KEY = 'refresh_token'                 // 刷新令牌 localStorage 键

// ---------- 令牌读写工具 ----------
export const tokenStorage = {
  getAccess: () => localStorage.getItem(ACCESS_TOKEN_KEY),   // 获取访问令牌
  getRefresh: () => localStorage.getItem(REFRESH_TOKEN_KEY), // 获取刷新令牌
  set: (access: string, refresh: string) => {                // 存储令牌对
    localStorage.setItem(ACCESS_TOKEN_KEY, access)
    localStorage.setItem(REFRESH_TOKEN_KEY, refresh)
  },
  clear: () => {                                             // 清除所有令牌
    localStorage.removeItem(ACCESS_TOKEN_KEY)
    localStorage.removeItem(REFRESH_TOKEN_KEY)
  },
}

// ---------- 请求拦截: 自动携带 JWT ----------
instance.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const token = tokenStorage.getAccess()                   // 读取本地存储的访问令牌
    if (token) {
      config.headers.Authorization = `Bearer ${token}`       // 添加 Authorization 请求头
    }
    return config
  },
  (error) => Promise.reject(error),
)

// ---------- 标记: 是否正在刷新令牌 ----------
let isRefreshing = false                                   // 刷新令牌进行中标记
let failedQueue: Array<(token: string | null) => void> = [] // 等待令牌刷新完成的请求队列

// ---------- 响应拦截: 401 自动刷新令牌 ----------
instance.interceptors.response.use(
  (response) => response.data,                             // 直接返回 data(而非完整 AxiosResponse)
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean }

    // 401 且未重试过 → 尝试刷新令牌
    if (error.response?.status === 401 && !originalRequest._retry) {
      // 若已在刷新,排队等待
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push((token) => {
            if (token) {
              originalRequest.headers.Authorization = `Bearer ${token}`
              resolve(instance(originalRequest))             // 使用新令牌重试原请求
            } else {
              reject(error)                                  // 刷新失败,拒绝原请求
            }
          })
        })
      }

      originalRequest._retry = true                         // 标记已重试,防止无限循环
      isRefreshing = true

      try {
        const refreshToken = tokenStorage.getRefresh()       // 获取刷新令牌
        if (!refreshToken) throw new Error('无刷新令牌')

        // 调用刷新接口(使用原始 axios,不走拦截器)
        const res = await axios.post('/api/auth/refresh', { refresh_token: refreshToken })
        const { access_token, refresh_token } = res.data    // 从响应中解构新令牌对
        tokenStorage.set(access_token, refresh_token)       // 持久化新令牌

        // 执行排队请求(全部使用新令牌)
        failedQueue.forEach((cb) => cb(access_token))
        failedQueue = []

        // 重试原请求
        originalRequest.headers.Authorization = `Bearer ${access_token}`
        return instance(originalRequest)
      } catch (refreshError) {
        // 刷新失败: 清除令牌,提示重新登录
        tokenStorage.clear()
        failedQueue = []
        toast.error('登录已过期,请重新登录')
        window.location.href = '/login'
        return Promise.reject(refreshError)
      } finally {
        isRefreshing = false
      }
    }

    // 其他错误: 统一提示
    const message = (error.response?.data as { detail?: string })?.detail || '请求失败'
    if (error.response?.status !== 404) {                    // 404 不弹提示(页面可能正常)
      toast.error(message)
    }

    return Promise.reject(error)
  },
)

// ---------- 类型声明: 由于拦截器返回 response.data,这里重新定义返回类型 ----------
// 使 api.get<T>() / api.post<T>() 返回 Promise<T> 而非 Promise<AxiosResponse<T>>
export interface HttpClient {
  get<T = any>(url: string, config?: AxiosRequestConfig): Promise<T>
  post<T = any>(url: string, data?: any, config?: AxiosRequestConfig): Promise<T>
  put<T = any>(url: string, data?: any, config?: AxiosRequestConfig): Promise<T>
  patch<T = any>(url: string, data?: any, config?: AxiosRequestConfig): Promise<T>
  delete<T = any>(url: string, config?: AxiosRequestConfig): Promise<T>
  (config: InternalAxiosRequestConfig): Promise<any>
}

const api = instance as unknown as HttpClient
export default api