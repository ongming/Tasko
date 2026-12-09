/**
 * Định nghĩa lỗi chuẩn từ API backend Tasko
 * Response định dạng: { statusCode, message, data }
 */
export class ApiError extends Error {
  readonly statusCode: number
  readonly code?: string
  readonly data?: any

  constructor(message: string, statusCode: number, code?: string, data?: any) {
    super(message)
    this.name = 'ApiError'
    this.statusCode = statusCode
    this.code = code
    this.data = data
  }
}

export interface ApiResponse<T = any> {
  statusCode: number
  message: string
  data: T
}

export interface PaginationParams {
  page?: number
  limit?: number
}

export interface PaginationMeta {
  total: number
  page: number
  limit: number
  totalPages: number
}

export interface PaginatedResponse<T, M extends PaginationMeta = PaginationMeta> {
  data: T[]
  meta: M
}

export function normalizePaginatedPayload<T>(
  res: T[] | PaginatedResponse<T> | null | undefined,
  defaultLimit = 20,
): PaginatedResponse<T> {
  if (Array.isArray(res)) {
    return {
      data: res,
      meta: {
        total: res.length,
        page: 1,
        limit: res.length || defaultLimit,
        totalPages: res.length > 0 ? 1 : 0,
      },
    }
  }
  if (res && Array.isArray(res.data) && res.meta) {
    return res
  }
  return {
    data: [],
    meta: {
      total: 0,
      page: 1,
      limit: defaultLimit,
      totalPages: 0,
    },
  }
}

export function mergeUniqueById<T extends { id: string }>(
  base: T[],
  incoming: T[],
): T[] {
  if (incoming.length === 0) return base
  const seen = new Set(base.map((item) => item.id))
  const next = [...base]
  for (const item of incoming) {
    if (!seen.has(item.id)) {
      seen.add(item.id)
      next.push(item)
    }
  }
  return next
}
