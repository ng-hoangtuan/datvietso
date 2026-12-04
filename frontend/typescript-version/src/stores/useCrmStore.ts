import { defineStore } from 'pinia'
import { ref } from 'vue'
import { API_BASE, authHeader } from '@/utils/api'
import { useAuthStore } from './useAuthStore'

export const useCrmStore = defineStore('crm', () => {
  const authStore = useAuthStore()
  const isLoading = ref(false)
  const lastError = ref('')

  function buildHeaders(json = false): Record<string, string> {
    const u = authStore.user as any
    const h: Record<string, string> = {
      ...authHeader(),
      ...(u?.id ? { 'x-user-id': String(u.id) } : {}),
      ...(u?.email ? { 'x-user-email': String(u.email) } : {}),
    }
    if (json) h['Content-Type'] = 'application/json'
    return h
  }

  async function apiGet<T = any>(path: string): Promise<T> {
    const res = await fetch(`${API_BASE}/api/crm${path}`, { headers: buildHeaders() })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || `Lỗi ${res.status}`)
    return data as T
  }

  async function apiSend<T = any>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: any): Promise<T> {
    const res = await fetch(`${API_BASE}/api/crm${path}`, {
      method,
      headers: buildHeaders(body !== undefined),
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || `Lỗi ${res.status}`)
    return data as T
  }

  async function uploadFile(file: File): Promise<{ url: string; filename: string; size: number }> {
    const fd = new FormData()
    fd.append('file', file)
    const res = await fetch(`${API_BASE}/api/upload`, {
      method: 'POST',
      headers: buildHeaders(false),
      body: fd,
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || 'Tải tệp thất bại')
    return data
  }

  return {
    isLoading,
    lastError,
    apiGet,
    apiSend,
    uploadFile,
  }
})
