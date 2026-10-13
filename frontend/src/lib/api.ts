const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')

type RequestOptions = {
  withAuth?: boolean
  keepalive?: boolean
}

export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

export const getAuthToken = () => localStorage.getItem('token')

export const errorMessage = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong')

async function request<T>(method: 'GET' | 'POST', path: string, body: unknown, { withAuth = true, keepalive = false }: RequestOptions): Promise<T> {
  const token = withAuth ? getAuthToken() : null
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    keepalive,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    throw new ApiError(typeof data?.message === 'string' ? data.message : `Request failed with status ${response.status}`, response.status)
  }

  return data as T
}

export const apiGet = <T>(path: string, options: RequestOptions = {}) => request<T>('GET', path, undefined, options)

export const apiPost = <T>(path: string, body?: unknown, options: RequestOptions = {}) => request<T>('POST', path, body, options)
