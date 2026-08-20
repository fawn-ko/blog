// Vite 客户端类型声明(自动生成)
/// <reference types="vite/client" />

// 扩展环境变量类型
interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string  // API 基础地址(可选,默认 /api)
}

// 扩展 ImportMeta 接口
interface ImportMeta {
  readonly env: ImportMetaEnv  // 环境变量
}