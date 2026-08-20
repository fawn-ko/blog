// ===========================================================================
// 认证状态管理 — Zustand
// 管理: 当前用户信息、登录状态、登出
// ===========================================================================
import { create } from 'zustand'                                 // 状态管理库
import { getMe, logout as logoutApi, type UserInfo } from '@/api/auth' // 认证 API
import { tokenStorage } from '@/api/client'                     // 令牌存储

// ---------- 状态接口 ----------
interface AuthState {
  user: UserInfo | null                                         // 当前用户信息
  isLoading: boolean                                            // 是否加载中
  isAuthenticated: boolean                                       // 是否已认证
  init: () => Promise<void>                                     // 初始化: 检查本地令牌并获取用户信息
  setUser: (user: UserInfo | null) => void                      // 设置用户
  logout: () => Promise<void>                                   // 登出
}

// ---------- 创建 store ----------
export const useAuthStore = create<AuthState>((set) => ({
  user: null,                                                   // 初始无用户
  isLoading: true,                                              // 初始加载中
  isAuthenticated: false,                                       // 初始未认证

  // 初始化: 应用启动时检查本地令牌
  init: async () => {
    const token = tokenStorage.getAccess()                      // 读取访问令牌
    if (!token) {
      // 无令牌,未登录
      set({ user: null, isAuthenticated: false, isLoading: false })
      return
    }
    try {
      // 有令牌,获取用户信息验证有效性
      const user = await getMe()
      set({ user, isAuthenticated: true, isLoading: false })
    } catch {
      // 令牌无效(过期或被吊销)
      tokenStorage.clear()                                      // 清除无效令牌
      set({ user: null, isAuthenticated: false, isLoading: false })
    }
  },

  // 设置用户信息
  setUser: (user) => {
    set({ user, isAuthenticated: !!user })
  },

  // 登出: 调用后端注销并清除本地状态
  logout: async () => {
    try {
      await logoutApi()                                         // 调用后端注销 API
    } finally {
      set({ user: null, isAuthenticated: false })              // 无论成功与否都清除状态
    }
  },
}))