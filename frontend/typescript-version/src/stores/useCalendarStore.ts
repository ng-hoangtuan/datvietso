import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { API_BASE } from '@/utils/api'
import { useAuthStore } from './useAuthStore'
import { io as socketIo, Socket } from 'socket.io-client'

export interface CalendarAttendee {
  userId?: string
  name: string
  email?: string
  status?: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'TENTATIVE'
}

export interface CalendarCategory {
  _id?: string
  name: string
  color: string
  description?: string
}

export interface CalendarEvent {
  _id?: string
  title: string
  description?: string
  categoryId?: string | null
  category: {
    name: string
    color: string
  }
  startTime: string
  endTime: string
  isAllDay: boolean
  location?: string
  meetingUrl?: string
  recurrenceRule?: 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY'
  relatedType?: 'NONE' | 'KANBAN_CARD' | 'CRM_DEAL' | 'CRM_CUSTOMER' | 'ASSET_MAINTENANCE' | 'LICENSE'
  relatedId?: string | null
  attendees?: CalendarAttendee[]
  createdBy?: string
  createdAt?: string
  updatedAt?: string
}

export const useCalendarStore = defineStore('calendar', () => {
  const authStore = useAuthStore()

  const events = ref<CalendarEvent[]>([])
  const categories = ref<CalendarCategory[]>([])
  const selectedCategories = ref<string[]>([])
  const attendeesList = ref<any[]>([])
  const relatedOptions = ref<{ _id: string; title: string }[]>([])

  const currentDate = ref<Date>(new Date())
  const currentView = ref<'month' | 'week' | 'day' | 'list'>('month')
  const searchQuery = ref<string>('')
  const isLoading = ref<boolean>(false)
  const isSaving = ref<boolean>(false)
  const lastError = ref<string>('')

  let socket: Socket | null = null

  function tokenHeader() {
    const t = authStore.token || localStorage.getItem('dvs_token')
    return t ? { Authorization: `Bearer ${t}` } : {}
  }

  // Lọc sự kiện theo danh mục và tìm kiếm
  const filteredEvents = computed(() => {
    return events.value.filter(evt => {
      // 1. Lọc theo danh mục đã chọn
      if (selectedCategories.value.length > 0) {
        const catName = evt.category?.name
        const catId = evt.categoryId
        const isMatched = selectedCategories.value.some(
          c => c === catName || (catId && c === catId)
        )
        if (!isMatched) return false
      }

      // 2. Lọc theo từ khóa tìm kiếm
      if (searchQuery.value.trim()) {
        const q = searchQuery.value.trim().toLowerCase()
        const titleMatch = evt.title?.toLowerCase().includes(q)
        const descMatch = evt.description?.toLowerCase().includes(q)
        const locMatch = evt.location?.toLowerCase().includes(q)
        if (!titleMatch && !descMatch && !locMatch) return false
      }

      return true
    })
  })

  // Lấy danh sách danh mục
  async function fetchCategories() {
    try {
      const res = await fetch(`${API_BASE}/api/calendar/categories`, {
        headers: {
          'Content-Type': 'application/json',
          ...tokenHeader(),
        },
      })
      if (res.ok) {
        const data = await res.json()
        categories.value = data
        // Mặc định chọn tất cả
        if (selectedCategories.value.length === 0) {
          selectedCategories.value = data.map((c: CalendarCategory) => c.name)
        }
      }
    } catch (err: any) {
      console.error('[Calendar] fetchCategories error:', err)
      lastError.value = err.message
    }
  }

  // Lấy danh sách người dùng để mời
  async function fetchAttendees() {
    try {
      const res = await fetch(`${API_BASE}/api/calendar/attendees`, {
        headers: {
          'Content-Type': 'application/json',
          ...tokenHeader(),
        },
      })
      if (res.ok) {
        attendeesList.value = await res.json()
      }
    } catch (err: any) {
      console.error('[Calendar] fetchAttendees error:', err)
    }
  }

  // Lấy danh sách đối tượng liên kết (License, CRM, Kanban)
  async function fetchRelatedOptions(type: string) {
    if (!type || type === 'NONE') {
      relatedOptions.value = []
      return
    }
    try {
      const res = await fetch(`${API_BASE}/api/calendar/related-options?type=${type}`, {
        headers: {
          'Content-Type': 'application/json',
          ...tokenHeader(),
        },
      })
      if (res.ok) {
        relatedOptions.value = await res.json()
      }
    } catch (err: any) {
      console.error('[Calendar] fetchRelatedOptions error:', err)
    }
  }

  // Lấy danh sách sự kiện
  async function fetchEvents(startDate?: string, endDate?: string) {
    isLoading.value = true
    try {
      const params = new URLSearchParams()
      if (startDate) params.append('start', startDate)
      if (endDate) params.append('end', endDate)

      const res = await fetch(`${API_BASE}/api/calendar/events?${params.toString()}`, {
        headers: {
          'Content-Type': 'application/json',
          ...tokenHeader(),
        },
      })

      if (res.ok) {
        events.value = await res.json()
      } else {
        const err = await res.json()
        lastError.value = err.error || 'Lỗi lấy sự kiện lịch'
      }
    } catch (err: any) {
      console.error('[Calendar] fetchEvents error:', err)
      lastError.value = err.message
    } finally {
      isLoading.value = false
    }
  }

  // Tạo sự kiện mới
  async function createEvent(payload: Partial<CalendarEvent>) {
    isSaving.value = true
    lastError.value = ''
    try {
      const res = await fetch(`${API_BASE}/api/calendar/events`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...tokenHeader(),
        },
        body: JSON.stringify(payload),
      })

      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error || 'Không thể tạo sự kiện')
      }

      const created = await res.json()
      // Cập nhật local nếu socket chưa đẩy tới
      const idx = events.value.findIndex(e => e._id === created._id)
      if (idx === -1) {
        events.value.push(created)
      }
      return created
    } catch (err: any) {
      lastError.value = err.message
      throw err
    } finally {
      isSaving.value = false
    }
  }

  // Cập nhật sự kiện
  async function updateEvent(id: string, payload: Partial<CalendarEvent>) {
    isSaving.value = true
    lastError.value = ''
    try {
      const res = await fetch(`${API_BASE}/api/calendar/events/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...tokenHeader(),
        },
        body: JSON.stringify(payload),
      })

      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error || 'Không thể cập nhật sự kiện')
      }

      const updated = await res.json()
      const idx = events.value.findIndex(e => e._id === id)
      if (idx !== -1) {
        events.value[idx] = updated
      }
      return updated
    } catch (err: any) {
      lastError.value = err.message
      throw err
    } finally {
      isSaving.value = false
    }
  }

  // Xóa sự kiện
  async function deleteEvent(id: string) {
    isSaving.value = true
    lastError.value = ''
    try {
      const res = await fetch(`${API_BASE}/api/calendar/events/${id}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          ...tokenHeader(),
        },
      })

      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error || 'Không thể xóa sự kiện')
      }

      events.value = events.value.filter(e => e._id !== id)
      return true
    } catch (err: any) {
      lastError.value = err.message
      throw err
    } finally {
      isSaving.value = false
    }
  }

  // Khởi tạo Socket.io realtime
  function initSocket() {
    if (socket) return
    try {
      const socketUrl = API_BASE || window.location.origin
      socket = socketIo(socketUrl)

      socket.on('calendar:event_created', (evt: CalendarEvent) => {
        const exists = events.value.some(e => e._id === evt._id)
        if (!exists) {
          events.value.push(evt)
        }
      })

      socket.on('calendar:event_updated', (evt: CalendarEvent) => {
        const idx = events.value.findIndex(e => e._id === evt._id)
        if (idx !== -1) {
          events.value[idx] = evt
        } else {
          events.value.push(evt)
        }
      })

      socket.on('calendar:event_deleted', ({ _id }: { _id: string }) => {
        events.value = events.value.filter(e => e._id !== _id)
      })
    } catch (e) {
      console.warn('[Calendar] Socket init failed:', e)
    }
  }

  return {
    events,
    categories,
    selectedCategories,
    attendeesList,
    relatedOptions,
    currentDate,
    currentView,
    searchQuery,
    isLoading,
    isSaving,
    lastError,
    filteredEvents,
    fetchCategories,
    fetchAttendees,
    fetchRelatedOptions,
    fetchEvents,
    createEvent,
    updateEvent,
    deleteEvent,
    initSocket,
  }
})
