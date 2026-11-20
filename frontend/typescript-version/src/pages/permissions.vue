<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  usePermissionStore,
  DATA_SCOPE_INFO,
  type PermissionUserItem,
  type RoleTemplateItem,
} from '@/stores/usePermissionStore'

/**
 * Phân hệ Phân quyền & Vai trò theo phong cách Materio (Apps / Roles)
 * Dựa trên thiết kế: https://demos.themeselection.com/materio-vuetify-vuejs-admin-template/demo-1/apps/roles
 * Tuân thủ chuẩn PBAC & Data Scope theo Docs/permission.md
 */
const store = usePermissionStore()

// State bộ lọc bảng nhân sự
const searchQuery = ref('')
const selectedRoleFilter = ref('ALL')
const selectedScopeFilter = ref('ALL')
const selectedDeptFilter = ref('ALL')

// State Modal phân quyền (Role / User Permission Dialog)
const editDialogOpen = ref(false)
const dialogMode = ref<'USER' | 'ROLE'>('USER')
const targetUser = ref<PermissionUserItem | null>(null)
const targetRole = ref<RoleTemplateItem | null>(null)

// Form trong Dialog
const formRoleName = ref('')
const formDataScope = ref<'ALL' | 'DEPARTMENT' | 'ASSIGNED'>('ASSIGNED')
const formRoleTemplate = ref<string | null>(null)
const formPermCodes = ref<string[]>([])
const formNote = ref('')
const isSubmitting = ref(false)

// State Modal Lịch sử
const historyDialogOpen = ref(false)
const historyUser = ref<PermissionUserItem | null>(null)
const userHistory = ref<any[]>([])

onMounted(async () => {
  await store.fetchMatrix()
  store.initSocketListeners()
})

// Danh sách phòng ban duy nhất để lọc
const departments = computed(() => {
  const depts = new Set<string>()
  for (const u of store.users) {
    if (u.department && u.department !== '—') depts.add(u.department)
  }
  return ['ALL', ...Array.from(depts)]
})

// Tùy chọn lọc vai trò
const roleFilterOptions = computed(() => [
  { title: 'Tất cả vai trò', value: 'ALL' },
  ...store.roles.map(r => ({ title: r.name, value: r.code })),
])

// Tùy chọn lọc Data Scope
const scopeFilterOptions = [
  { title: 'Tất cả phạm vi', value: 'ALL' },
  { title: 'Toàn hệ thống (ALL)', value: 'ALL_SCOPE' },
  { title: 'Theo phòng ban (DEPARTMENT)', value: 'DEPARTMENT' },
  { title: 'Chỉ việc được giao (ASSIGNED)', value: 'ASSIGNED' },
]

// Lọc người dùng theo các điều kiện
const filteredUsers = computed(() => {
  let list = [...store.users]

  if (selectedRoleFilter.value !== 'ALL') {
    list = list.filter(
      u => u.role === selectedRoleFilter.value || u.roleTemplate === selectedRoleFilter.value,
    )
  }

  if (selectedScopeFilter.value !== 'ALL') {
    const scopeVal = selectedScopeFilter.value === 'ALL_SCOPE' ? 'ALL' : selectedScopeFilter.value
    list = list.filter(u => u.dataScope === scopeVal)
  }

  if (selectedDeptFilter.value !== 'ALL') {
    list = list.filter(u => u.department === selectedDeptFilter.value)
  }

  if (searchQuery.value.trim()) {
    const q = searchQuery.value.toLowerCase().trim()
    list = list.filter(
      u =>
        u.fullName.toLowerCase().includes(q) ||
        u.employeeCode.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.position && u.position.toLowerCase().includes(q)),
    )
  }

  return list
})

// Helper lấy danh sách user thuộc 1 Role
const getRoleUsers = (roleCode: string) => {
  return store.users.filter(u => {
    if (roleCode === 'ADMIN') return ['SUPER_ADMIN', 'ADMIN'].includes(u.role)
    return u.role === roleCode || u.roleTemplate === roleCode
  })
}

// Icon & Màu vai trò chuẩn Materio
const resolveRoleIcon = (role: string) => {
  const r = (role || '').toUpperCase()
  if (r.includes('ADMIN')) return 'ri-vip-crown-line'
  if (r.includes('LEAD')) return 'ri-user-star-line'
  if (r.includes('IT')) return 'ri-computer-line'
  if (r.includes('WAREHOUSE')) return 'ri-archive-line'
  if (r.includes('SALES')) return 'ri-briefcase-line'
  return 'ri-user-line'
}

const resolveRoleColor = (role: string) => {
  const r = (role || '').toUpperCase()
  if (r.includes('ADMIN')) return 'error'
  if (r.includes('LEAD')) return 'warning'
  if (r.includes('IT')) return 'primary'
  if (r.includes('WAREHOUSE')) return 'deep-purple'
  if (r.includes('SALES')) return 'success'
  return 'secondary'
}

const resolveRoleName = (role: string, roleTemplate?: string | null) => {
  const code = roleTemplate || role
  const match = store.roles.find(r => r.code === code)
  if (match) return match.name
  if (role === 'SUPER_ADMIN') return 'Quản trị viên tối cao (Super Admin)'
  if (role === 'ADMIN') return 'Quản trị viên (Admin)'
  if (role === 'IT_LEAD') return 'Trưởng nhóm IT'
  if (role === 'IT_MEMBER') return 'Kỹ thuật viên IT'
  return role || 'Nhân viên'
}

// =========================================================================
// QUẢN LÝ MA TRẬN QUYỀN TRONG DIALOG
// =========================================================================

// Kiểm tra xem tất cả quyền đã được chọn chưa
const isAllSelected = computed(() => {
  return store.permissions.length > 0 && formPermCodes.value.length === store.permissions.length
})

// Chọn tất cả quyền (Administrator Access)
const toggleSelectAll = () => {
  if (isAllSelected.value) {
    if (targetUser.value?.isSuperAdmin) {
      formPermCodes.value = ['iam.edit', 'iam.view']
    } else {
      formPermCodes.value = []
    }
  } else {
    formPermCodes.value = store.permissions.map(p => p.code)
  }
}

// Tick / Bỏ tick từng quyền nhỏ nhất kèm Dependency check (Docs/permission.md 2.5)
const togglePerm = (code: string) => {
  const exists = formPermCodes.value.includes(code)
  let updated = [...formPermCodes.value]

  if (exists) {
    updated = updated.filter(c => c !== code)
    // Nếu bỏ tick quyền View -> tự động gỡ các quyền hành động phụ thuộc
    if (code === 'qlts.view') {
      updated = updated.filter(c => !['qlts.create', 'qlts.update', 'qlts.delete'].includes(c))
    } else if (code === 'pool.view') {
      updated = updated.filter(
        c =>
          ![
            'pool.manage',
            'license.assign_staff',
            'license.allocate_key',
            'license.execute',
            'license.renew_revoke',
          ].includes(c),
      )
    } else if (code === 'crm.view') {
      updated = updated.filter(c => c !== 'crm.manage')
    } else if (code === 'iam.view') {
      updated = updated.filter(c => c !== 'iam.edit')
    }
  } else {
    updated.push(code)
    // Nếu tick quyền hành động -> tự động tick quyền View tương ứng
    if (['qlts.create', 'qlts.update', 'qlts.delete'].includes(code)) {
      if (!updated.includes('qlts.view')) updated.push('qlts.view')
    } else if (
      [
        'pool.manage',
        'license.assign_staff',
        'license.allocate_key',
        'license.execute',
        'license.renew_revoke',
      ].includes(code)
    ) {
      if (!updated.includes('pool.view')) updated.push('pool.view')
    } else if (code === 'crm.manage') {
      if (!updated.includes('crm.view')) updated.push('crm.view')
    } else if (code === 'iam.edit') {
      if (!updated.includes('iam.view')) updated.push('iam.view')
    }
  }

  // Bảo vệ Super Admin
  if (targetUser.value?.isSuperAdmin) {
    if (!updated.includes('iam.edit')) updated.push('iam.edit')
    if (!updated.includes('iam.view')) updated.push('iam.view')
  }

  formPermCodes.value = updated
}

// Mở Dialog khi click "Chỉnh sửa vai trò" ở Thẻ Role trên cùng
const openEditRoleDialog = (role: RoleTemplateItem) => {
  dialogMode.value = 'ROLE'
  targetRole.value = role
  targetUser.value = null
  formRoleName.value = role.name
  formDataScope.value = role.defaultDataScope
  formRoleTemplate.value = role.code
  formPermCodes.value = [...role.permissionCodes]
  formNote.value = `Áp dụng mẫu vai trò ${role.name}`
  editDialogOpen.value = true
}

// Mở Dialog khi click "Phân quyền" ở bảng nhân sự
const openUserPermissionsDialog = (user: PermissionUserItem) => {
  dialogMode.value = 'USER'
  targetUser.value = user
  targetRole.value = null
  formRoleName.value = user.fullName
  formDataScope.value = user.dataScope || (user.isSuperAdmin ? 'ALL' : 'ASSIGNED')
  formRoleTemplate.value = user.roleTemplate || null
  formPermCodes.value = [...(user.permissions || [])]
  formNote.value = ''
  editDialogOpen.value = true
}

// Mở Dialog thêm vai trò mới
const openAddRoleDialog = () => {
  dialogMode.value = 'ROLE'
  targetRole.value = null
  targetUser.value = null
  formRoleName.value = 'Vai trò tùy chỉnh mới'
  formDataScope.value = 'DEPARTMENT'
  formRoleTemplate.value = null
  formPermCodes.value = ['qlts.view', 'pool.view', 'crm.view']
  formNote.value = 'Tạo nhóm quyền mới'
  editDialogOpen.value = true
}

// Áp dụng mẫu Role khi đang mở Dialog
const applyTemplateInDialog = (roleCode: string) => {
  const r = store.roles.find(item => item.code === roleCode)
  if (!r) return
  formRoleTemplate.value = r.code
  formDataScope.value = r.defaultDataScope
  formPermCodes.value = [...r.permissionCodes]
}

// Lưu thay đổi từ Dialog
const handleSaveDialog = async () => {
  isSubmitting.value = true
  try {
    if (dialogMode.value === 'USER' && targetUser.value) {
      await store.saveUserPermissions(targetUser.value.id, {
        permissions: formPermCodes.value,
        dataScope: formDataScope.value,
        roleTemplate: formRoleTemplate.value,
        note: formNote.value || 'Cập nhật phân quyền nhân sự',
      })
      editDialogOpen.value = false
    } else if (dialogMode.value === 'ROLE' && targetRole.value) {
      // Áp dụng mẫu này cho tất cả nhân sự đang gán role đó
      const matching = getRoleUsers(targetRole.value.code)
      if (matching.length > 0) {
        await store.applyRoleTemplate(
          matching.map(u => u.id),
          targetRole.value.code,
        )
      } else {
        store.lastSuccess = `Đã cập nhật cấu hình mẫu vai trò ${targetRole.value.name}`
      }
      editDialogOpen.value = false
    }
  } finally {
    isSubmitting.value = false
  }
}

// Sao chép mẫu vai trò
const copyRoleTemplate = (role: RoleTemplateItem) => {
  navigator.clipboard.writeText(JSON.stringify(role, null, 2))
  store.lastSuccess = `Đã sao chép cấu hình quyền mẫu của "${role.name}" vào bộ nhớ tạm!`
}

// Mở Modal Lịch sử
const openHistoryDialog = async (user: PermissionUserItem) => {
  historyUser.value = user
  const detail = await store.fetchUserDetail(user.id)
  if (detail) {
    userHistory.value = detail.history || []
    historyDialogOpen.value = true
  }
}

const formatDate = (d: any) => {
  if (!d) return '—'
  return new Date(d).toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}
</script>

<template>
  <div class="roles-permissions-page">
    <!-- Tiêu đề trang chuẩn Materio (Thu gọn vừa màn hình) -->
    <div class="mb-3">
      <h4 class="text-subtitle-1 font-weight-bold mb-0">
        Danh sách Vai trò &amp; Phân quyền (Roles &amp; Permissions)
      </h4>
      <div class="text-caption text-medium-emphasis">
        Phân quyền truy cập tính năng &amp; phạm vi dữ liệu (PBAC &amp; Data Scope) cho nhân sự công ty
      </div>
    </div>

    <!-- Thông báo kết quả -->
    <v-snackbar
      :model-value="!!store.lastSuccess"
      color="success"
      location="top"
      :timeout="4000"
      @update:model-value="store.lastSuccess = ''"
    >
      {{ store.lastSuccess }}
    </v-snackbar>

    <v-snackbar
      :model-value="!!store.lastError"
      color="error"
      location="top"
      :timeout="6000"
      @update:model-value="store.lastError = ''"
    >
      {{ store.lastError }}
    </v-snackbar>

    <!-- =================================================================== -->
    <!-- PHẦN 1: HÀNG THẺ VAI TRÒ (ROLE CARDS GRID - COMPACT)                -->
    <!-- =================================================================== -->
    <v-row class="mb-3" dense>
      <!-- Các thẻ vai trò mẫu -->
      <v-col
        v-for="role in store.roles"
        :key="role.code"
        cols="12"
        sm="6"
        lg="4"
      >
        <v-card class="rounded-lg fill-height d-flex flex-column justify-space-between role-card">
          <v-card-text class="pa-3 pb-1">
            <!-- Dòng trên: Tổng số users & Nhóm Avatar xếp đè -->
            <div class="d-flex justify-space-between align-center mb-2">
              <span class="text-caption text-medium-emphasis font-weight-medium">
                Tổng số {{ getRoleUsers(role.code).length }} nhân sự
              </span>

              <div class="avatar-group d-flex align-center">
                <v-avatar
                  v-for="(u, idx) in getRoleUsers(role.code).slice(0, 4)"
                  :key="u.id"
                  size="26"
                  class="avatar-item border"
                  :style="{ zIndex: 10 - idx }"
                >
                  <v-img :src="u.avatar" />
                </v-avatar>

                <v-avatar
                  v-if="getRoleUsers(role.code).length > 4"
                  size="26"
                  color="primary"
                  variant="tonal"
                  class="avatar-item border text-caption font-weight-bold"
                  style="z-index: 5; font-size: 10px;"
                >
                  +{{ getRoleUsers(role.code).length - 4 }}
                </v-avatar>
              </div>
            </div>

            <!-- Tên vai trò & Badge Data Scope -->
            <div class="d-flex align-center justify-space-between mb-1">
              <h5 class="text-subtitle-2 font-weight-bold d-flex align-center gap-1 mb-0">
                <v-icon :icon="resolveRoleIcon(role.code)" :color="resolveRoleColor(role.code)" size="16" />
                {{ role.name }}
              </h5>
              <v-chip
                size="x-small"
                :color="DATA_SCOPE_INFO[role.defaultDataScope]?.color || 'primary'"
                variant="tonal"
                class="font-weight-bold"
                style="height: 18px; font-size: 10px;"
              >
                {{ role.defaultDataScope }}
              </v-chip>
            </div>

            <p class="text-caption text-medium-emphasis mb-2 line-clamp-1" style="font-size: 11px; line-height: 1.3;">
              {{ role.description }}
            </p>
          </v-card-text>

          <v-card-text class="pa-3 pt-0">
            <!-- Nút hành động đáy thẻ -->
            <div class="d-flex justify-space-between align-center pt-1 border-t">
              <a
                href="javascript:void(0)"
                class="text-primary font-weight-bold text-caption text-decoration-none"
                @click="openEditRoleDialog(role)"
              >
                Chỉnh sửa vai trò
              </a>

              <v-btn
                icon="ri-file-copy-line"
                variant="text"
                size="x-small"
                color="medium-emphasis"
                title="Sao chép cấu hình mẫu"
                @click="copyRoleTemplate(role)"
              />
            </div>
          </v-card-text>
        </v-card>
      </v-col>

      <!-- Thẻ thứ 6: Thêm vai trò mới (Add New Role Card - Compact) -->
      <v-col cols="12" sm="6" lg="4">
        <v-card
          variant="outlined"
          class="rounded-lg fill-height d-flex flex-column justify-center align-center pa-3 text-center border-dashed add-role-card cursor-pointer"
          @click="openAddRoleDialog"
        >
          <v-avatar size="34" color="primary" variant="tonal" class="mb-1">
            <v-icon icon="ri-user-add-line" size="18" />
          </v-avatar>

          <h5 class="text-subtitle-2 font-weight-bold mb-0">Thêm vai trò mới</h5>
          <div class="text-caption text-medium-emphasis mb-2" style="font-size: 10.5px;">
            Tạo nhóm quyền tùy chỉnh mới phù hợp cho vị trí chuyên biệt
          </div>

          <v-btn size="x-small" color="primary" prepend-icon="ri-add-line">
            Thêm vai trò
          </v-btn>
        </v-card>
      </v-col>
    </v-row>

    <!-- =================================================================== -->
    <!-- PHẦN 2: BẢNG TỔNG SỐ NHÂN SỰ VÀ PHÂN QUYỀN (USERS & ROLES TABLE)   -->
    <!-- =================================================================== -->
    <v-card class="rounded-lg">
      <v-card-item class="py-2 px-3 pb-1">
        <div class="d-flex flex-wrap align-center justify-space-between gap-2">
          <div>
            <v-card-title class="font-weight-bold text-subtitle-2">
              Tổng số nhân sự &amp; Phân quyền thực tế
            </v-card-title>
            <v-card-subtitle class="text-caption text-medium-emphasis">
              Tìm kiếm, lọc theo vai trò, phạm vi dữ liệu và cấu hình trực tiếp từng quyền cho nhân viên.
            </v-card-subtitle>
          </div>

          <div class="d-flex gap-1">
            <v-btn
              variant="outlined"
              color="primary"
              size="small"
              prepend-icon="ri-refresh-line"
              :loading="store.isLoading"
              @click="store.fetchMatrix()"
            >
              Làm mới
            </v-btn>
          </div>
        </div>
      </v-card-item>

      <v-divider />

      <!-- Thanh bộ lọc toolbar phong cách Materio (Compact) -->
      <div class="d-flex flex-wrap align-center gap-2 py-2 px-3 bg-surface">
        <v-text-field
          v-model="searchQuery"
          placeholder="Tìm tên, email, mã NV..."
          density="compact"
          variant="outlined"
          prepend-inner-icon="ri-search-line"
          hide-details
          clearable
          style="max-width: 200px; min-width: 140px;"
        />

        <v-select
          v-model="selectedRoleFilter"
          :items="roleFilterOptions"
          label="Chọn vai trò"
          density="compact"
          variant="outlined"
          hide-details
          style="max-width: 170px; min-width: 130px;"
        />

        <v-select
          v-model="selectedScopeFilter"
          :items="scopeFilterOptions"
          label="Phạm vi dữ liệu"
          density="compact"
          variant="outlined"
          hide-details
          style="max-width: 170px; min-width: 130px;"
        />

        <v-select
          v-model="selectedDeptFilter"
          :items="departments"
          label="Phòng ban"
          density="compact"
          variant="outlined"
          hide-details
          style="max-width: 170px; min-width: 130px;"
        />
      </div>

      <v-divider />

      <!-- Bảng Data Table (Tối giản & Đầy đủ thông tin chung) -->
      <v-table hover density="compact" class="text-no-wrap compact-perm-table">
        <thead>
          <tr>
            <th class="font-weight-bold">NHÂN VIÊN</th>
            <th class="font-weight-bold" style="width: 120px;">MÃ NV</th>
            <th class="font-weight-bold">VAI TRÒ</th>
            <th class="font-weight-bold">PHÒNG BAN</th>
            <th class="font-weight-bold text-center" style="width: 150px;">PHẠM VI DỮ LIỆU</th>
            <th class="font-weight-bold text-center" style="width: 110px;">TRẠNG THÁI</th>
            <th class="font-weight-bold text-right" style="width: 160px;">HÀNH ĐỘNG</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="u in filteredUsers" :key="u.id">
            <!-- Nhân viên -->
            <td>
              <div class="d-flex align-center gap-2 py-1">
                <v-avatar size="30" class="border">
                  <v-img :src="u.avatar" />
                </v-avatar>
                <div>
                  <div class="font-weight-bold text-body-2 d-flex align-center">
                    {{ u.fullName }}
                    <v-icon
                      v-if="u.isSuperAdmin"
                      icon="ri-shield-star-fill"
                      color="warning"
                      size="14"
                      class="ml-1"
                      title="Super Admin"
                    />
                  </div>
                  <div class="text-caption text-medium-emphasis" style="font-size: 11px;">{{ u.email }}</div>
                </div>
              </div>
            </td>

            <!-- Mã NV -->
            <td>
              <span class="font-mono text-caption text-primary font-weight-bold">{{ u.employeeCode }}</span>
            </td>

            <!-- Vai trò -->
            <td>
              <div class="d-flex align-center gap-1">
                <v-avatar size="22" :color="resolveRoleColor(u.role)" variant="tonal">
                  <v-icon :icon="resolveRoleIcon(u.role)" size="13" />
                </v-avatar>
                <span class="text-body-2 font-weight-medium">
                  {{ resolveRoleName(u.role, u.roleTemplate) }}
                </span>
              </div>
            </td>

            <!-- Phòng ban -->
            <td>
              <span class="text-body-2">{{ u.department }}</span>
            </td>

            <!-- Phạm vi dữ liệu (Data Scope) -->
            <td class="text-center">
              <v-chip
                size="small"
                :color="u.dataScope === 'ALL' ? 'error' : u.dataScope === 'DEPARTMENT' ? 'warning' : 'info'"
                variant="tonal"
                class="font-weight-bold"
                style="height: 20px; font-size: 10.5px;"
              >
                {{ u.dataScope || 'ASSIGNED' }}
              </v-chip>
            </td>

            <!-- Trạng thái -->
            <td class="text-center">
              <v-chip
                size="small"
                :color="u.status === 'ACTIVE' ? 'success' : 'secondary'"
                variant="tonal"
                class="font-weight-medium"
                style="height: 20px; font-size: 10.5px;"
              >
                {{ u.status === 'ACTIVE' ? 'Hoạt động' : 'Tạm dừng' }}
              </v-chip>
            </td>

            <!-- Hành động -->
            <td class="text-right">
              <div class="d-flex align-center justify-end gap-1">
                <v-btn
                  size="small"
                  color="primary"
                  variant="tonal"
                  prepend-icon="ri-file-user-line"
                  @click="openUserPermissionsDialog(u)"
                >
                  Chi tiết
                </v-btn>

                <v-btn
                  size="small"
                  variant="text"
                  icon="ri-history-line"
                  title="Xem lịch sử phân quyền"
                  @click="openHistoryDialog(u)"
                />
              </div>
            </td>
          </tr>

          <tr v-if="filteredUsers.length === 0">
            <td colspan="7" class="text-center py-8 text-medium-emphasis">
              <v-icon icon="ri-user-search-line" size="36" class="mb-2 text-disabled" />
              <div>Không tìm thấy tài khoản nhân sự phù hợp với điều kiện tìm kiếm.</div>
            </td>
          </tr>
        </tbody>
      </v-table>
    </v-card>

    <!-- =================================================================== -->
    <!-- PHẦN 3: MODAL PHÂN QUYỀN VAI TRÒ CHUẨN MATERIO (ROLE PERMISSIONS)   -->
    <!-- =================================================================== -->
    <v-dialog v-model="editDialogOpen" max-width="880" scrollable>
      <v-card class="rounded-lg">
        <v-card-title class="font-weight-bold d-flex align-center justify-space-between pa-4 border-b">
          <div>
            <div class="text-h6 font-weight-bold">
              {{ dialogMode === 'USER' ? `Phân quyền nhân sự: ${formRoleName}` : `Chỉnh sửa cấu hình: ${formRoleName}` }}
            </div>
            <div class="text-caption text-medium-emphasis">
              Cấu hình phạm vi dữ liệu (Data Scope) và ma trận quyền hành động chi tiết
            </div>
          </div>
          <v-btn icon="ri-close-line" variant="text" size="small" @click="editDialogOpen = false" />
        </v-card-title>

        <v-card-text class="pa-4">
          <!-- Hồ sơ tóm tắt nhân sự (Khi xem chi tiết nhân sự) -->
          <v-card v-if="dialogMode === 'USER' && targetUser" variant="outlined" class="pa-3 rounded-lg mb-3 bg-surface">
            <div class="d-flex flex-wrap align-center justify-space-between gap-3">
              <div class="d-flex align-center gap-3">
                <v-avatar size="44" class="border">
                  <v-img :src="targetUser.avatar" />
                </v-avatar>
                <div>
                  <div class="font-weight-bold text-body-1 d-flex align-center">
                    {{ targetUser.fullName }}
                    <span class="font-mono text-caption text-primary ml-2 font-weight-bold">({{ targetUser.employeeCode }})</span>
                  </div>
                  <div class="text-caption text-medium-emphasis">
                    {{ targetUser.email }} · {{ targetUser.department }} · {{ targetUser.position || 'Chức vụ' }}
                  </div>
                </div>
              </div>

              <div class="d-flex align-center gap-2">
                <v-chip size="small" :color="resolveRoleColor(targetUser.role)" variant="tonal" class="font-weight-medium">
                  {{ resolveRoleName(targetUser.role, targetUser.roleTemplate) }}
                </v-chip>
                <v-btn
                  size="small"
                  variant="outlined"
                  color="secondary"
                  prepend-icon="ri-history-line"
                  @click="openHistoryDialog(targetUser)"
                >
                  Nhật ký cấp quyền
                </v-btn>
              </div>
            </div>
          </v-card>

          <!-- Alert bảo vệ Super Admin -->
          <v-alert
            v-if="targetUser?.isSuperAdmin"
            type="warning"
            variant="tonal"
            density="compact"
            class="mb-3 py-1"
            icon="ri-shield-alert-line"
          >
            <strong>Tài khoản Super Admin:</strong> Phạm vi dữ liệu được khóa cố định ở mức <code>ALL</code> và không thể gỡ quyền quản trị <code>iam.edit</code>.
          </v-alert>

          <!-- 1. GÁN NHANH THEO MẪU VAI TRÒ (ROLE TEMPLATE) -->
          <div class="mb-4">
            <div class="text-subtitle-2 font-weight-bold mb-2 d-flex align-center gap-1">
              <v-icon icon="ri-magic-line" color="primary" size="18" />
              Áp dụng nhanh theo Nhóm quyền mẫu (Role Template):
            </div>
            <div class="d-flex flex-wrap gap-2">
              <v-btn
                v-for="r in store.roles"
                :key="r.code"
                size="small"
                variant="outlined"
                :color="formRoleTemplate === r.code ? 'primary' : 'default'"
                :prepend-icon="resolveRoleIcon(r.code)"
                @click="applyTemplateInDialog(r.code)"
              >
                {{ r.name }}
              </v-btn>
            </div>
          </div>

          <!-- 2. PHẠM VI DỮ LIỆU (DATA SCOPE) -->
          <div class="mb-5">
            <div class="text-subtitle-2 font-weight-bold mb-2 d-flex align-center gap-1">
              <v-icon icon="ri-database-2-line" color="primary" size="18" />
              Phân tầng Phạm vi Dữ liệu (Data Scope):
            </div>
            <v-row>
              <v-col
                v-for="(info, scopeKey) in DATA_SCOPE_INFO"
                :key="scopeKey"
                cols="12"
                md="4"
              >
                <v-card
                  variant="outlined"
                  class="pa-3 rounded-lg cursor-pointer fill-height transition-all"
                  :class="{
                    'border-primary bg-primary-lighten-5 ring-1': formDataScope === scopeKey,
                    'opacity-60': targetUser?.isSuperAdmin && scopeKey !== 'ALL',
                  }"
                  @click="!targetUser?.isSuperAdmin && (formDataScope = scopeKey)"
                >
                  <div class="d-flex align-center justify-space-between mb-1">
                    <span class="font-weight-bold text-body-2 d-flex align-center gap-1">
                      <v-icon :icon="info.icon" :color="info.color" size="18" />
                      {{ info.label }}
                    </span>
                    <v-icon
                      :icon="formDataScope === scopeKey ? 'ri-radio-button-fill' : 'ri-checkbox-blank-circle-line'"
                      :color="formDataScope === scopeKey ? 'primary' : 'medium-emphasis'"
                      size="18"
                    />
                  </div>
                  <div class="text-caption text-medium-emphasis">
                    {{ info.desc }}
                  </div>
                </v-card>
              </v-col>
            </v-row>
          </div>

          <!-- 3. MA TRẬN PHÂN QUYỀN CHUẨN MATERIO (ROLE PERMISSIONS TABLE) -->
          <div>
            <div class="d-flex align-center justify-space-between mb-2">
              <div class="text-subtitle-2 font-weight-bold d-flex align-center gap-1">
                <v-icon icon="ri-list-check-2" color="primary" size="18" />
                Quyền hạn vai trò (Role Permissions - {{ formPermCodes.length }}/{{ store.permissions.length }} được cấp):
              </div>
            </div>

            <v-table density="comfortable" class="border rounded-lg overflow-hidden role-permissions-table">
              <thead>
                <tr class="bg-surface">
                  <th class="font-weight-bold text-body-2" style="width: 250px;">
                    PHÂN HỆ / CHỨC NĂNG
                  </th>
                  <th colspan="3" class="text-right">
                    <div class="d-flex align-center justify-end gap-2">
                      <span class="text-caption font-weight-bold text-uppercase">Toàn quyền Quản trị (Select All)</span>
                      <v-checkbox-btn
                        :model-value="isAllSelected"
                        color="primary"
                        density="compact"
                        @click="toggleSelectAll"
                      />
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody>
                <!-- Hàng 1: Quản lý Tài sản (QLTS) -->
                <tr>
                  <td class="font-weight-bold text-body-2">
                    <v-icon icon="ri-computer-line" color="primary" size="18" class="mr-1" />
                    Quản lý Tài sản (QLTS)
                  </td>
                  <td colspan="3">
                    <div class="d-flex flex-wrap gap-4 align-center">
                      <label class="d-flex align-center gap-1 cursor-pointer">
                        <v-checkbox-btn
                          :model-value="formPermCodes.includes('qlts.view')"
                          color="primary"
                          density="compact"
                          @click="togglePerm('qlts.view')"
                        />
                        <span class="text-body-2">Xem tài sản (qlts.view)</span>
                      </label>

                      <label class="d-flex align-center gap-1 cursor-pointer">
                        <v-checkbox-btn
                          :model-value="formPermCodes.includes('qlts.create')"
                          color="primary"
                          density="compact"
                          @click="togglePerm('qlts.create')"
                        />
                        <span class="text-body-2">Thêm mới (qlts.create)</span>
                      </label>

                      <label class="d-flex align-center gap-1 cursor-pointer">
                        <v-checkbox-btn
                          :model-value="formPermCodes.includes('qlts.update')"
                          color="primary"
                          density="compact"
                          @click="togglePerm('qlts.update')"
                        />
                        <span class="text-body-2">Chỉnh sửa (qlts.update)</span>
                      </label>

                      <label class="d-flex align-center gap-1 cursor-pointer">
                        <v-checkbox-btn
                          :model-value="formPermCodes.includes('qlts.delete')"
                          color="primary"
                          density="compact"
                          @click="togglePerm('qlts.delete')"
                        />
                        <span class="text-body-2">Xóa (qlts.delete)</span>
                      </label>
                    </div>
                  </td>
                </tr>

                <!-- Hàng 2: Kho Key trong Pool (Pool Key) -->
                <tr>
                  <td class="font-weight-bold text-body-2">
                    <v-icon icon="ri-key-2-line" color="deep-purple" size="18" class="mr-1" />
                    Kho Key trong Pool
                  </td>
                  <td colspan="3">
                    <div class="d-flex flex-wrap gap-4 align-center">
                      <label class="d-flex align-center gap-1 cursor-pointer">
                        <v-checkbox-btn
                          :model-value="formPermCodes.includes('pool.view')"
                          color="primary"
                          density="compact"
                          @click="togglePerm('pool.view')"
                        />
                        <span class="text-body-2">Xem kho Key (pool.view)</span>
                      </label>

                      <label class="d-flex align-center gap-1 cursor-pointer">
                        <v-checkbox-btn
                          :model-value="formPermCodes.includes('pool.manage')"
                          color="primary"
                          density="compact"
                          @click="togglePerm('pool.manage')"
                        />
                        <span class="text-body-2">Nhập kho Key (pool.manage)</span>
                      </label>

                      <label class="d-flex align-center gap-1 cursor-pointer">
                        <v-checkbox-btn
                          :model-value="formPermCodes.includes('license.renew_revoke')"
                          color="primary"
                          density="compact"
                          @click="togglePerm('license.renew_revoke')"
                        />
                        <span class="text-body-2">Gia hạn / Thu hồi (license.renew_revoke)</span>
                      </label>
                    </div>
                  </td>
                </tr>

                <!-- Hàng 3: Điều phối & Cấp phát License -->
                <tr>
                  <td class="font-weight-bold text-body-2">
                    <v-icon icon="ri-git-merge-line" color="info" size="18" class="mr-1" />
                    Điều phối &amp; Cấp phát License
                  </td>
                  <td colspan="3">
                    <div class="d-flex flex-wrap gap-4 align-center">
                      <label class="d-flex align-center gap-1 cursor-pointer">
                        <v-checkbox-btn
                          :model-value="formPermCodes.includes('license.assign_staff')"
                          color="primary"
                          density="compact"
                          @click="togglePerm('license.assign_staff')"
                        />
                        <span class="text-body-2">Chỉ định IT (license.assign_staff)</span>
                      </label>

                      <label class="d-flex align-center gap-1 cursor-pointer">
                        <v-checkbox-btn
                          :model-value="formPermCodes.includes('license.allocate_key')"
                          color="primary"
                          density="compact"
                          @click="togglePerm('license.allocate_key')"
                        />
                        <span class="text-body-2">Xuất Key từ Pool (license.allocate_key)</span>
                      </label>

                      <label class="d-flex align-center gap-1 cursor-pointer">
                        <v-checkbox-btn
                          :model-value="formPermCodes.includes('license.execute')"
                          color="primary"
                          density="compact"
                          @click="togglePerm('license.execute')"
                        />
                        <span class="text-body-2">Kích hoạt cho khách (license.execute)</span>
                      </label>
                    </div>
                  </td>
                </tr>

                <!-- Hàng 4: CRM & Kanban Khách Hàng -->
                <tr>
                  <td class="font-weight-bold text-body-2">
                    <v-icon icon="ri-building-line" color="warning" size="18" class="mr-1" />
                    CRM &amp; Khách Hàng
                  </td>
                  <td colspan="3">
                    <div class="d-flex flex-wrap gap-4 align-center">
                      <label class="d-flex align-center gap-1 cursor-pointer">
                        <v-checkbox-btn
                          :model-value="formPermCodes.includes('crm.view')"
                          color="primary"
                          density="compact"
                          @click="togglePerm('crm.view')"
                        />
                        <span class="text-body-2">Xem khách hàng (crm.view)</span>
                      </label>

                      <label class="d-flex align-center gap-1 cursor-pointer">
                        <v-checkbox-btn
                          :model-value="formPermCodes.includes('crm.manage')"
                          color="primary"
                          density="compact"
                          @click="togglePerm('crm.manage')"
                        />
                        <span class="text-body-2">Thêm / Sửa khách hàng (crm.manage)</span>
                      </label>
                    </div>
                  </td>
                </tr>

                <!-- Hàng 5: Chat & Tag Phòng Ban -->
                <tr>
                  <td class="font-weight-bold text-body-2">
                    <v-icon icon="ri-wechat-line" color="success" size="18" class="mr-1" />
                    Chat &amp; Tag Phòng Ban
                  </td>
                  <td colspan="3">
                    <div class="d-flex flex-wrap gap-4 align-center">
                      <label class="d-flex align-center gap-1 cursor-pointer">
                        <v-checkbox-btn
                          :model-value="formPermCodes.includes('chat.manage_tag')"
                          color="primary"
                          density="compact"
                          @click="togglePerm('chat.manage_tag')"
                        />
                        <span class="text-body-2">Gắn/gỡ Tag phòng ban nhân sự (chat.manage_tag)</span>
                      </label>
                    </div>
                  </td>
                </tr>

                <!-- Hàng 6: Phân quyền (IAM) -->
                <tr>
                  <td class="font-weight-bold text-body-2">
                    <v-icon icon="ri-shield-key-line" color="error" size="18" class="mr-1" />
                    Hệ thống Phân quyền (IAM)
                  </td>
                  <td colspan="3">
                    <div class="d-flex flex-wrap gap-4 align-center">
                      <label class="d-flex align-center gap-1 cursor-pointer">
                        <v-checkbox-btn
                          :model-value="formPermCodes.includes('iam.view')"
                          :disabled="targetUser?.isSuperAdmin"
                          color="primary"
                          density="compact"
                          @click="togglePerm('iam.view')"
                        />
                        <span class="text-body-2">Xem Tab phân quyền (iam.view)</span>
                      </label>

                      <label class="d-flex align-center gap-1 cursor-pointer">
                        <v-checkbox-btn
                          :model-value="formPermCodes.includes('iam.edit')"
                          :disabled="targetUser?.isSuperAdmin"
                          color="primary"
                          density="compact"
                          @click="togglePerm('iam.edit')"
                        />
                        <span class="text-body-2">Cấp / Thu hồi quyền (iam.edit)</span>
                      </label>
                    </div>
                  </td>
                </tr>
              </tbody>
            </v-table>
          </div>

          <!-- Ghi chú phân quyền -->
          <div class="mt-4">
            <v-text-field
              v-model="formNote"
              label="Ghi chú lý do thay đổi quyền (tùy chọn)"
              density="compact"
              variant="outlined"
              hide-details
            />
          </div>
        </v-card-text>

        <v-card-actions class="pa-4 border-t d-flex justify-end gap-2">
          <v-btn variant="outlined" color="secondary" @click="editDialogOpen = false">
            Hủy bỏ
          </v-btn>
          <v-btn
            color="primary"
            prepend-icon="ri-check-line"
            :loading="isSubmitting"
            @click="handleSaveDialog"
          >
            Lưu thay đổi
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- =================================================================== -->
    <!-- PHẦN 4: DIALOG LỊCH SỬ CẤP QUYỀN                                   -->
    <!-- =================================================================== -->
    <v-dialog v-model="historyDialogOpen" max-width="650">
      <v-card class="rounded-lg">
        <v-card-title class="font-weight-bold d-flex align-center justify-space-between pa-4 border-b">
          <div>
            <div class="text-h6 font-weight-bold">Lịch sử phân quyền</div>
            <div class="text-caption text-medium-emphasis">
              Nhân sự: <strong>{{ historyUser?.fullName }}</strong> ({{ historyUser?.employeeCode }})
            </div>
          </div>
          <v-btn icon="ri-close-line" variant="text" size="small" @click="historyDialogOpen = false" />
        </v-card-title>

        <v-card-text class="pa-4">
          <v-timeline density="compact" side="end">
            <v-timeline-item
              v-for="(h, idx) in userHistory"
              :key="idx"
              dot-color="primary"
              size="small"
            >
              <div class="d-flex justify-space-between align-center mb-1">
                <span class="font-weight-bold text-body-2">{{ h.grantedByName || 'Admin' }}</span>
                <span class="text-caption text-medium-emphasis">{{ formatDate(h.at) }}</span>
              </div>
              <div class="text-caption text-medium-emphasis">
                <div>Phạm vi dữ liệu: <strong>{{ h.changes?.dataScope || '—' }}</strong></div>
                <div>Mẫu vai trò: <strong>{{ h.changes?.roleTemplate || 'Tùy chỉnh' }}</strong></div>
                <div>Số quyền được cấp: <strong>{{ h.changes?.permissionsCount }}</strong> quyền</div>
                <div v-if="h.changes?.note" class="mt-1 font-italic">"{{ h.changes.note }}"</div>
              </div>
            </v-timeline-item>
          </v-timeline>

          <div v-if="userHistory.length === 0" class="text-center pa-6 text-medium-emphasis text-caption">
            Chưa có ghi nhận lịch sử thay đổi quyền cho nhân sự này
          </div>
        </v-card-text>

        <v-card-actions class="pa-3 border-t">
          <v-spacer />
          <v-btn variant="outlined" @click="historyDialogOpen = false">Đóng</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.gap-1 { gap: 4px; }
.gap-2 { gap: 8px; }
.gap-3 { gap: 12px; }
.gap-4 { gap: 16px; }

/* Nhóm avatar xếp đè giống Materio Roles */
.avatar-group {
  display: flex;
}
.avatar-item {
  margin-left: -8px;
  transition: transform 0.2s;
}
.avatar-item:first-child {
  margin-left: 0;
}
.avatar-item:hover {
  transform: translateY(-2px);
  z-index: 20 !important;
}

.role-card {
  transition: transform 0.2s, box-shadow 0.2s;
}
.role-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 4px 18px 0 rgba(0, 0, 0, 0.08);
}

.add-role-card {
  border-style: dashed !important;
  border-width: 2px !important;
  transition: all 0.2s;
}
.add-role-card:hover {
  border-color: rgb(var(--v-theme-primary)) !important;
  background-color: rgba(var(--v-theme-primary), 0.04);
}

.cursor-pointer { cursor: pointer; }
.transition-all { transition: all 0.2s ease-in-out; }
.line-clamp-1 {
  display: -webkit-box;
  -webkit-line-clamp: 1;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.line-clamp-2 {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.compact-perm-table :deep(th) {
  font-size: 11px !important;
  font-weight: 700 !important;
  padding: 6px 10px !important;
  height: 36px !important;
}

.compact-perm-table :deep(td) {
  font-size: 12px !important;
  padding: 5px 10px !important;
  height: 40px !important;
}

.role-permissions-table td {
  padding-top: 12px !important;
  padding-bottom: 12px !important;
}
</style>
