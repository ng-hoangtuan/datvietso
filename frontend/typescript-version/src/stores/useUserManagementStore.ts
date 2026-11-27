import { defineStore } from 'pinia'
import { ref } from 'vue'
import { API_BASE, authToken } from '@/utils/api'

export interface UserItem {
  id: string
  fullName: string
  username: string
  email: string
  phone: string
  avatar: string
  role: string
  userType: 'INTERNAL' | 'CUSTOMER'
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'PENDING' | 'PROBATION'
  tags: string[]
  dataScope: string
  employeeCode: string
  department: string
  departmentId?: string | null
  position: string
  positionId?: string | null
  lastLoginAt?: string | null
  createdAt?: string | null
}

export interface UserStats {
  totalUsers: number
  activeUsers: number
  pendingUsers: number
  inactiveUsers: number
  internalUsers: number
  customerUsers: number
}

export interface UserMetadata {
  departments: Array<{ id: string; code: string; name: string }>
  positions: Array<{ id: string; code: string; title: string }>
  tags: Array<{ id: string; code: string; name: string; color: string }>
  roles: Array<{ value: string; label: string; color: string; icon: string }>
}

export const useUserManagementStore = defineStore('userManagement', () => {
  const users = ref<UserItem[]>([])
  const totalUsers = ref(0)
  const currentPage = ref(1)
  const itemsPerPage = ref(10)
  const totalPages = ref(1)
  const loading = ref(false)
  const errorMessage = ref('')
  const successMessage = ref('')

  const stats = ref<UserStats>({
    totalUsers: 0,
    activeUsers: 0,
    pendingUsers: 0,
    inactiveUsers: 0,
    internalUsers: 0,
    customerUsers: 0,
  })

  const metadata = ref<UserMetadata>({
    departments: [],
    positions: [],
    tags: [],
    roles: [],
  })

  const filters = ref({
    search: '',
    role: 'ALL',
    department: 'ALL',
    status: 'ALL',
    tag: 'ALL',
  })

  const API_USERS = `${API_BASE}/api/users`
  const getHeaders = (hasBody = false) => {
    const headers: Record<string, string> = {}
    if (hasBody) headers['Content-Type'] = 'application/json'
    const token = authToken()
    if (token) headers['Authorization'] = `Bearer ${token}`
    return headers
  }

  // Fetch danh sách người dùng
  const fetchUsers = async () => {
    loading.value = true
    errorMessage.value = ''
    try {
      const params = new URLSearchParams({
        page: String(currentPage.value),
        limit: String(itemsPerPage.value),
        search: filters.value.search.trim(),
        role: filters.value.role,
        department: filters.value.department,
        status: filters.value.status,
        tag: filters.value.tag,
      })

      const res = await fetch(`${API_USERS}?${params.toString()}`, {
        headers: getHeaders(false),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Lỗi khi tải danh sách người dùng')

      users.value = data.users || []
      totalUsers.value = data.total || 0
      totalPages.value = data.totalPages || 1
      if (data.stats) {
        stats.value = data.stats
      }
    }
    catch (err: any) {
      errorMessage.value = err.message || 'Không thể kết nối đến máy chủ'
    }
    finally {
      loading.value = false
    }
  }

  // Fetch thống kê
  const fetchStats = async () => {
    try {
      const res = await fetch(`${API_USERS}/stats`, {
        headers: getHeaders(false),
      })
      if (res.ok) {
        const data = await res.json()
        stats.value = data
      }
    }
    catch (err) {
      console.error('Failed to fetch user stats', err)
    }
  }

  // Fetch metadata phòng ban, chức vụ, roles, tags
  const fetchMetadata = async () => {
    try {
      const res = await fetch(`${API_USERS}/metadata`, {
        headers: getHeaders(false),
      })
      if (res.ok) {
        const data = await res.json()
        metadata.value = data
      }
    }
    catch (err) {
      console.error('Failed to fetch user metadata', err)
    }
  }

  // Thêm người dùng mới
  const createUser = async (payload: any) => {
    loading.value = true
    errorMessage.value = ''
    try {
      const res = await fetch(API_USERS, {
        method: 'POST',
        headers: getHeaders(true),
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Lỗi khi thêm người dùng')

      successMessage.value = data.message || 'Thêm người dùng thành công!'
      await fetchUsers()
      await fetchStats()
      return data
    }
    catch (err: any) {
      errorMessage.value = err.message || 'Lỗi khi thêm người dùng'
      throw err
    }
    finally {
      loading.value = false
    }
  }

  // Cập nhật người dùng
  const updateUser = async (id: string, payload: any) => {
    loading.value = true
    errorMessage.value = ''
    try {
      const res = await fetch(`${API_USERS}/${id}`, {
        method: 'PUT',
        headers: getHeaders(true),
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Lỗi khi cập nhật người dùng')

      successMessage.value = data.message || 'Cập nhật thành công!'
      await fetchUsers()
      await fetchStats()
      return data
    }
    catch (err: any) {
      errorMessage.value = err.message || 'Lỗi khi cập nhật'
      throw err
    }
    finally {
      loading.value = false
    }
  }

  // Toggle trạng thái (Khóa / Mở khóa)
  const toggleUserStatus = async (id: string, currentStatus: string) => {
    const nextStatus = currentStatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'
    try {
      const res = await fetch(`${API_USERS}/${id}/status`, {
        method: 'PATCH',
        headers: getHeaders(true),
        body: JSON.stringify({ status: nextStatus }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Lỗi khi đổi trạng thái')

      const u = users.value.find(item => item.id === id)
      if (u) u.status = nextStatus as any
      await fetchStats()
      return data
    }
    catch (err: any) {
      errorMessage.value = err.message || 'Lỗi khi đổi trạng thái'
      throw err
    }
  }

  // Đặt lại mật khẩu
  const resetPassword = async (id: string, newPassword = '123456') => {
    try {
      const res = await fetch(`${API_USERS}/${id}/reset-password`, {
        method: 'POST',
        headers: getHeaders(true),
        body: JSON.stringify({ newPassword }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Lỗi khi đặt lại mật khẩu')

      successMessage.value = `Đặt lại mật khẩu thành công! Mật khẩu mới: ${newPassword}`
      return data
    }
    catch (err: any) {
      errorMessage.value = err.message || 'Lỗi khi đặt lại mật khẩu'
      throw err
    }
  }

  // Xóa 1 người dùng
  const deleteUser = async (id: string) => {
    loading.value = true
    try {
      const res = await fetch(`${API_USERS}/${id}`, {
        method: 'DELETE',
        headers: getHeaders(false),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Lỗi khi xóa người dùng')

      successMessage.value = data.message || 'Xóa người dùng thành công!'
      await fetchUsers()
      await fetchStats()
      return data
    }
    catch (err: any) {
      errorMessage.value = err.message || 'Lỗi khi xóa người dùng'
      throw err
    }
    finally {
      loading.value = false
    }
  }

  // Xóa hàng loạt
  const bulkDeleteUsers = async (userIds: string[]) => {
    if (userIds.length === 0) return
    loading.value = true
    try {
      const res = await fetch(`${API_USERS}/bulk-delete`, {
        method: 'POST',
        headers: getHeaders(true),
        body: JSON.stringify({ userIds }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Lỗi khi xóa hàng loạt')

      successMessage.value = data.message || 'Xóa thành công!'
      await fetchUsers()
      await fetchStats()
      return data
    }
    catch (err: any) {
      errorMessage.value = err.message || 'Lỗi khi xóa'
      throw err
    }
    finally {
      loading.value = false
    }
  }

  return {
    users,
    totalUsers,
    currentPage,
    itemsPerPage,
    totalPages,
    loading,
    errorMessage,
    successMessage,
    stats,
    metadata,
    filters,
    fetchUsers,
    fetchStats,
    fetchMetadata,
    createUser,
    updateUser,
    toggleUserStatus,
    resetPassword,
    deleteUser,
    bulkDeleteUsers,
  }
})
