// ===========================================================================
// 认证 API — 登录/注册/刷新/获取用户信息
// ===========================================================================
import api, { tokenStorage } from './client'                   // HTTP 客户端 + 令牌存储

// ---------- 类型定义 ----------
export interface LoginParams {
  username: string                                              // 用户名
  password: string                                              // 密码
}

export interface RegisterParams {
  username: string                                              // 用户名
  email: string                                                  // 邮箱
  password: string                                              // 密码
}

export interface UserInfo {
  id: number                                                    // 用户 ID
  username: string                                              // 用户名
  email: string                                                  // 邮箱
  nickname: string | null                                       // 昵称
  avatar: string | null                                         // 头像 URL
  bio: string | null                                            // 个人简介
  role: string                                                  // 角色(admin/user)
  is_active: boolean                                            // 是否启用
  created_at: string                                            // 注册时间
  last_login: string | null                                     // 最近登录时间
  last_login_ip: string | null                                  // 最近登录 IP
}

// ---------- API 方法 ----------

/** 用户登录 — POST /api/auth/login,响应包含 access_token 和 refresh_token */
export async function login(params: LoginParams) {
  const data = await api.post('/auth/login', params)
  // 存储令牌到 localStorage
  tokenStorage.set(data.access_token, data.refresh_token)
  return data
}

/** 用户注册 — POST /api/auth/register */
export async function register(params: RegisterParams) {
  return api.post('/auth/register', params)
}

/** 退出登录 — POST /api/auth/logout,无论成功与否都清除本地令牌 */
export async function logout() {
  try {
    await api.post('/auth/logout')                              // 通知后端注销
  } finally {
    tokenStorage.clear()                                        // 清除本地令牌
  }
}

/** 获取当前用户信息 — GET /api/auth/me */
export async function getMe(): Promise<UserInfo> {
  return api.get('/auth/me')
}