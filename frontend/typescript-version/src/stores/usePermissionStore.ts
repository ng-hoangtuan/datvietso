import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { API_BASE } from '@/utils/api'
import { useAuthStore } from './useAuthStore'
import { useChatStore } from './useChatStore'

export interface PermissionItem {
  _id?: string
  code: string
  name: string
  module: 'QLTS' | 'LICENSE' | 'CRM' | 'CHAT' | 'IAM'
  description?: string
  order?: number
}

export interface RoleTemplateItem {
  _id?: string
  code: string
  name: string
  description?: string
  defaultDataScope: 'ALL' | 'DEPARTMENT' | 'ASSIGNED'
  permissionCodes: string[]
}

export interface PermissionUserItem {
  id: string
  employeeCode: string
  fullName: string
  email: string
  role: string
  department: string
  position: string
  avatar: string
  tags: string[]
  dataScope: 'ALL' | 'DEPARTMENT' | 'ASSIGNED'
  permissions: string[]
  roleTemplate: string | null
  isSuperAdmin: boolean
}

export const MODULE_NAMES: Record<string, { label: string; icon: string; color: string }> = {
  QLTS: { label: 'Quản lý Tài sản (QLTS)', icon: 'ri-computer-line', color: 'primary' },
  LICENSE: { label: 'Kho Key & Điều phối License', icon: 'ri-key-2-line', color: 'deep-purple' },
  CRM: { label: 'CRM & Bảng Kanban Khách Hàng', icon: 'ri-building-line', color: 'info' },
  CHAT: { label: 'Chat & Tag Phân Luồng Phòng Ban', icon: 'ri-wechat-line', color: 'success' },
  IAM: { label: 'Hệ thống Phân quyền (IAM)', icon: 'ri-shield-key-line', color: 'error' },
}

export const DATA_SCOPE_INFO: Record<string, { label: string; desc: string; color: string; icon: string }> = {
  ALL: {
    label: 'Toàn hệ thống (ALL)',
    desc: 'Dành cho Admin — xem và thao tác trên toàn bộ khách hàng, tài sản và phòng chat.',
    color: 'error',
    icon: 'ri-global-line',
  },
  DEPARTMENT: {
    label: 'Theo phòng ban / Tag (DEPARTMENT)',
    desc: 'Dành cho IT Lead hoặc trưởng nhóm — xem toàn bộ khách hàng, công việc thuộc phòng ban.',
    color: 'warning',
    icon: 'ri-team-line',
  },
  ASSIGNED: {
    label: 'Chỉ việc được giao (ASSIGNED)',
    desc: 'Dành cho IT Member — API tự động lọc dữ liệu đúng khách hàng và key thuộc trách nhiệm.',
    color: 'info',
    icon: 'ri-user-follow-line',
  },
}

export const usePermissionStore = defineStore('permission', () => {
  const authStore = useAuthStore()
  const chatStore = useChatStore()

  // Quyền và phạm vi dữ liệu của tài khoản đang đăng nhập
  const myPermissions = ref<string[]>([])
  const myDataScope = ref<'ALL' | 'DEPARTMENT' | 'ASSIGNED'>('ASSIGNED')
  const isSuperAdmin = ref(false)
  const myRoleTemplate = ref<string | null>(null)

  // Danh mục quyền và cấu hình hệ thống
  const modules = ref<string[]>(['QLTS', 'LICENSE', 'CRM', 'CHAT', 'IAM'])
  const byModule = ref<Record<string, PermissionItem[]>>({})
  const permissions = ref<PermissionItem[]>([])
  const roles = ref<RoleTemplateItem[]>([])
  const users = ref<PermissionUserItem[]>([])

  const isLoading = ref(false)
  const lastError = ref('')
  const lastSuccess = ref('')

  // Kiểm tra quyền nhanh
  function hasPermission(code: string): boolean {
    if (isSuperAdmin.value) return true
    if (authStore.user?.role === 'SUPER_ADMIN') return true
    return myPermissions.value.includes(code)
  }

  function can(module: string, action: string): boolean {
    return hasPermission(`${module.toLowerCase()}.${action.toLowerCase()}`)
  }

  function tokenHeader() {
    const t = authStore.token || localStorage.getItem('dvs_token')
    return t ? { Authorization: `Bearer ${t}` } : {}
  }

  /**
   * Lấy quyền của tài khoản đang đăng nhập
   */
  async function fetchMyPermissions() {
    try {
      const res = await fetch(`${API_BASE}/api/permissions/my-permissions`, {
        headers: {
          'Content-Type': 'application/json',
          ...tokenHeader(),
        },
      })
      if (res.ok) {
        const data = await res.json()
        myPermissions.value = data.permissions || []
        myDataScope.value = data.dataScope || 'ASSIGNED'
        isSuperAdmin.value = !!data.isSuperAdmin
        myRoleTemplate.value = data.roleTemplate || null
      }
    } catch (err: any) {
      console.warn('Không thể tải quyền của tôi:', err.message)
    }
  }

  /**
   * Lấy ma trận quyền, vai trò mẫu và danh sách nhân sự (Dành cho Admin)
   */
  async function fetchMatrix() {
    isLoading.value = true
    lastError.value = ''
    try {
      const res = await fetch(`${API_BASE}/api/permissions/matrix`, {
        headers: {
          'Content-Type': 'application/json',
          ...tokenHeader(),
        },
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || `Lỗi tải ma trận quyền (${res.status})`)
      }
      const data = await res.json()
      modules.value = data.modules || []
      byModule.value = data.byModule || {}
      permissions.value = data.permissions || []
      roles.value = data.roles || []
      users.value = data.users || []
    } catch (err: any) {
      lastError.value = err.message
    } finally {
      isLoading.value = false
    }
  }

  /**
   * Lấy chi tiết quyền và lịch sử của một user
   */
  async function fetchUserDetail(userId: string) {
    try {
      const res = await fetch(`${API_BASE}/api/permissions/user/${userId}`, {
        headers: {
          'Content-Type': 'application/json',
          ...tokenHeader(),
        },
      })
      if (res.ok) {
        return await res.json()
      }
      return null
    } catch (e) {
      return null
    }
  }

  /**
   * Cập nhật quyền và Data Scope cho một user
   */
  async function saveUserPermissions(userId: string, payload: {
    permissions: string[]
    dataScope: 'ALL' | 'DEPARTMENT' | 'ASSIGNED'
    roleTemplate?: string | null
    note?: string
  }) {
    isLoading.value = true
    lastError.value = ''
    lastSuccess.value = ''
    try {
      const res = await fetch(`${API_BASE}/api/permissions/user/${userId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...tokenHeader(),
        },
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Cập nhật phân quyền thất bại')
      }

      lastSuccess.value = 'Đã lưu phân quyền nhân sự thành công!'

      // Cập nhật local state trong danh sách users
      const idx = users.value.findIndex(u => u.id === userId)
      if (idx !== -1) {
        users.value[idx].permissions = data.permissions
        users.value[idx].dataScope = data.dataScope
        users.value[idx].roleTemplate = data.roleTemplate
      }

      // Nếu đang chỉnh chính mình, cập nhật luôn quyền của bản thân
      if (authStore.user && authStore.user.id === userId) {
        myPermissions.value = data.permissions
        myDataScope.value = data.dataScope
        myRoleTemplate.value = data.roleTemplate
      }

      return data
    } catch (err: any) {
      lastError.value = err.message
      return null
    } finally {
      isLoading.value = false
    }
  }

  /**
   * Áp dụng role template cho danh sách user
   */
  async function applyRoleTemplate(userIds: string[], roleCode: string) {
    isLoading.value = true
    lastError.value = ''
    lastSuccess.value = ''
    try {
      const res = await fetch(`${API_BASE}/api/permissions/apply-role`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...tokenHeader(),
        },
        body: JSON.stringify({ userIds, roleCode }),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Áp dụng mẫu vai trò thất bại')
      }

      lastSuccess.value = data.message || 'Đã áp dụng mẫu vai trò thành công!'
      await fetchMatrix()
      return data
    } catch (err: any) {
      lastError.value = err.message
      return null
    } finally {
      isLoading.value = false
    }
  }

  // Khởi tạo và lắng nghe realtime socket khi quyền thay đổi
  function initSocketListeners() {
    if (!chatStore.socket) return

    const s = chatStore.socket
    const myId = authStore.user?.id

    if (myId) {
      s.off(`permission:updated:${myId}`)
      s.on(`permission:updated:${myId}`, (data: any) => {
        myPermissions.value = data.permissions || []
        myDataScope.value = data.dataScope || 'ASSIGNED'
        myRoleTemplate.value = data.roleTemplate || null
        lastSuccess.value = 'Quyền hạn tài khoản của bạn vừa được cập nhật bởi Quản trị viên!'
      })
    }

    s.off('permission:changed')
    s.on('permission:changed', () => {
      // Nếu đang mở trang quản lý phân quyền, reload danh sách
      if (users.value.length > 0) {
        fetchMatrix()
      }
    })
  }

  return {
    myPermissions,
    myDataScope,
    isSuperAdmin,
    myRoleTemplate,
    modules,
    byModule,
    permissions,
    roles,
    users,
    isLoading,
    lastError,
    lastSuccess,
    hasPermission,
    can,
    fetchMyPermissions,
    fetchMatrix,
    fetchUserDetail,
    saveUserPermissions,
    applyRoleTemplate,
    initSocketListeners,
  }
})
