<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useUserManagementStore, type UserItem } from '@/stores/useUserManagementStore'

const store = useUserManagementStore()

// State điều khiển Drawer / Dialog
const isDrawerOpen = ref(false)
const isEditing = ref(false)
const editingUserId = ref<string | null>(null)
const isResetPassDialogOpen = ref(false)
const resetPassTargetUser = ref<UserItem | null>(null)
const newResetPassword = ref('123456')
const isConfirmDeleteDialogOpen = ref(false)
const deleteTargetUser = ref<UserItem | null>(null)

// Checkbox chọn nhiều dòng
const selectedUserIds = ref<string[]>([])

// Form state
const userForm = ref({
  fullName: '',
  username: '',
  email: '',
  phone: '',
  role: 'EMPLOYEE',
  departmentId: null as string | null,
  positionId: null as string | null,
  tags: [] as string[],
  status: 'ACTIVE' as 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'PENDING',
  password: '',
})

// Lifecycle
onMounted(async () => {
  await Promise.all([
    store.fetchMetadata(),
    store.fetchStats(),
    store.fetchUsers(),
  ])
})

// Watch filters
watch(
  () => [
    store.filters.role,
    store.filters.department,
    store.filters.status,
    store.currentPage,
    store.itemsPerPage,
  ],
  () => {
    store.fetchUsers()
  },
)

let searchTimeout: any = null
const onSearchInput = () => {
  clearTimeout(searchTimeout)
  searchTimeout = setTimeout(() => {
    store.currentPage = 1
    store.fetchUsers()
  }, 350)
}

// Helpers
const getRoleBadge = (role: string) => {
  const meta = store.metadata.roles.find(r => r.value === role)
  if (meta) return meta
  switch (role) {
    case 'SUPER_ADMIN': return { label: 'Super Admin', color: 'error', icon: 'ri-vip-crown-line' }
    case 'ADMIN': return { label: 'Admin', color: 'warning', icon: 'ri-admin-line' }
    case 'IT_LEAD': return { label: 'IT Lead', color: 'info', icon: 'ri-macbook-line' }
    case 'HR_MANAGER': return { label: 'HR Lead', color: 'purple', icon: 'ri-user-heart-line' }
    case 'CUSTOMER': return { label: 'Khách hàng', color: 'success', icon: 'ri-store-2-line' }
    default: return { label: 'Nhân viên', color: 'secondary', icon: 'ri-user-line' }
  }
}

const getStatusBadge = (status: string) => {
  switch (status) {
    case 'ACTIVE': return { label: 'Hoạt động', color: 'success' }
    case 'PENDING':
    case 'PROBATION': return { label: 'Chờ duyệt', color: 'warning' }
    case 'INACTIVE': return { label: 'Tạm khóa', color: 'secondary' }
    case 'SUSPENDED': return { label: 'Đã khóa', color: 'error' }
    default: return { label: status, color: 'default' }
  }
}

const getTagColor = (tagCode: string) => {
  const t = store.metadata.tags.find(item => item.code.toUpperCase() === tagCode.toUpperCase())
  return t?.color || 'primary'
}

// Checkbox select all
const isAllSelected = computed(() => {
  return store.users.length > 0 && selectedUserIds.value.length === store.users.length
})

const toggleSelectAll = () => {
  if (isAllSelected.value) {
    selectedUserIds.value = []
  }
  else {
    selectedUserIds.value = store.users.map(u => u.id)
  }
}

// Mở Drawer thêm mới
const openAddDrawer = () => {
  isEditing.value = false
  editingUserId.value = null
  userForm.value = {
    fullName: '',
    username: '',
    email: '',
    phone: '',
    role: 'EMPLOYEE',
    departmentId: store.metadata.departments[0]?.id || null,
    positionId: store.metadata.positions[0]?.id || null,
    tags: [],
    status: 'ACTIVE',
    password: '',
  }
  isDrawerOpen.value = true
}

// Mở Drawer sửa
const openEditDrawer = (user: UserItem) => {
  isEditing.value = true
  editingUserId.value = user.id
  userForm.value = {
    fullName: user.fullName,
    username: user.username,
    email: user.email,
    phone: user.phone || '',
    role: user.role,
    departmentId: user.departmentId || null,
    positionId: user.positionId || null,
    tags: [...(user.tags || [])],
    status: user.status as any,
    password: '',
  }
  isDrawerOpen.value = true
}

// Lưu form Thêm / Sửa
const handleSaveUser = async () => {
  try {
    if (isEditing.value && editingUserId.value) {
      await store.updateUser(editingUserId.value, userForm.value)
    }
    else {
      await store.createUser(userForm.value)
    }
    isDrawerOpen.value = false
  }
  catch (e) {
    // Error đã được lưu trong store.errorMessage
  }
}

// Đổi trạng thái (Khóa / Mở khóa)
const handleToggleStatus = async (user: UserItem) => {
  try {
    await store.toggleUserStatus(user.id, user.status)
  }
  catch (e) {
    // Handled
  }
}

// Đặt lại mật khẩu
const openResetPasswordDialog = (user: UserItem) => {
  resetPassTargetUser.value = user
  newResetPassword.value = '123456'
  isResetPassDialogOpen.value = true
}

const handleConfirmResetPassword = async () => {
  if (!resetPassTargetUser.value) return
  try {
    await store.resetPassword(resetPassTargetUser.value.id, newResetPassword.value)
    isResetPassDialogOpen.value = false
  }
  catch (e) {
    // Handled
  }
}

// Xóa 1 người dùng
const openDeleteConfirmDialog = (user: UserItem) => {
  deleteTargetUser.value = user
  isConfirmDeleteDialogOpen.value = true
}

const handleConfirmDelete = async () => {
  if (!deleteTargetUser.value) return
  try {
    await store.deleteUser(deleteTargetUser.value.id)
    isConfirmDeleteDialogOpen.value = false
  }
  catch (e) {
    // Handled
  }
}

// Xóa hàng loạt
const handleBulkDelete = async () => {
  if (selectedUserIds.value.length === 0) return
  if (!confirm(`Bạn có chắc chắn muốn xóa ${selectedUserIds.value.length} người dùng đã chọn không?`)) return
  try {
    await store.bulkDeleteUsers(selectedUserIds.value)
    selectedUserIds.value = []
  }
  catch (e) {
    // Handled
  }
}

// Xuất file CSV
const exportUsersToCSV = () => {
  const headers = ['Mã NV', 'Họ và Tên', 'Username', 'Email', 'Số điện thoại', 'Vai trò', 'Phòng ban', 'Chức vụ', 'Trạng thái']
  const rows = store.users.map(u => [
    u.employeeCode,
    `"${u.fullName}"`,
    u.username,
    u.email,
    u.phone || '',
    u.role,
    `"${u.department}"`,
    `"${u.position}"`,
    u.status,
  ])
  const csvContent = 'data:text/csv;charset=utf-8,\uFEFF'
    + [headers.join(','), ...rows.map(e => e.join(','))].join('\n')
  const encodedUri = encodeURI(csvContent)
  const link = document.createElement('a')
  link.setAttribute('href', encodedUri)
  link.setAttribute('download', `danh_sach_nguoi_dung_${new Date().toISOString().slice(0, 10)}.csv`)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
}
</script>

<template>
  <div class="user-list-page">
    <!-- Header Page -->
    <div class="d-flex align-center justify-space-between mb-4 flex-wrap gap-2">
      <div>
        <h2 class="text-h4 font-weight-bold">
          Quản Lý Người Dùng
        </h2>
        <div class="text-body-2 text-medium-emphasis">
          Quản trị tài khoản nhân sự, khách hàng, phân quyền và trạng thái hoạt động hệ thống.
        </div>
      </div>
    </div>

    <!-- Alert thông báo -->
    <v-alert
      v-if="store.successMessage"
      type="success"
      variant="tonal"
      density="compact"
      class="mb-4"
      closable
      @click:close="store.successMessage = ''"
    >
      {{ store.successMessage }}
    </v-alert>

    <v-alert
      v-if="store.errorMessage"
      type="error"
      variant="tonal"
      density="compact"
      class="mb-4"
      closable
      @click:close="store.errorMessage = ''"
    >
      {{ store.errorMessage }}
    </v-alert>

    <!-- 1. TOP 4 STATS WIDGET CARDS (Chuẩn Materio apps/user/list) -->
    <v-row class="mb-6">
      <!-- Card 1: Tổng người dùng -->
      <v-col cols="12" sm="6" md="3">
        <v-card class="stats-card pa-4 rounded-lg">
          <div class="d-flex align-center justify-space-between">
            <div>
              <div class="text-caption text-uppercase font-weight-bold text-medium-emphasis">
                Tổng người dùng
              </div>
              <div class="text-h4 font-weight-bold mt-1 text-primary">
                {{ store.stats.totalUsers }}
              </div>
              <div class="text-caption text-medium-emphasis mt-1">
                Toàn bộ tài khoản
              </div>
            </div>
            <v-avatar color="primary" variant="tonal" size="48" class="rounded">
              <v-icon icon="ri-group-line" size="26" />
            </v-avatar>
          </div>
        </v-card>
      </v-col>

      <!-- Card 2: Đang hoạt động -->
      <v-col cols="12" sm="6" md="3">
        <v-card class="stats-card pa-4 rounded-lg">
          <div class="d-flex align-center justify-space-between">
            <div>
              <div class="text-caption text-uppercase font-weight-bold text-medium-emphasis">
                Đang hoạt động
              </div>
              <div class="text-h4 font-weight-bold mt-1 text-success">
                {{ store.stats.activeUsers }}
              </div>
              <div class="text-caption text-medium-emphasis mt-1">
                Tài khoản sẵn sàng
              </div>
            </div>
            <v-avatar color="success" variant="tonal" size="48" class="rounded">
              <v-icon icon="ri-user-follow-line" size="26" />
            </v-avatar>
          </div>
        </v-card>
      </v-col>

      <!-- Card 3: Chờ duyệt / Thử việc -->
      <v-col cols="12" sm="6" md="3">
        <v-card class="stats-card pa-4 rounded-lg">
          <div class="d-flex align-center justify-space-between">
            <div>
              <div class="text-caption text-uppercase font-weight-bold text-medium-emphasis">
                Chờ kích hoạt
              </div>
              <div class="text-h4 font-weight-bold mt-1 text-warning">
                {{ store.stats.pendingUsers }}
              </div>
              <div class="text-caption text-medium-emphasis mt-1">
                Chờ duyệt / thử việc
              </div>
            </div>
            <v-avatar color="warning" variant="tonal" size="48" class="rounded">
              <v-icon icon="ri-user-search-line" size="26" />
            </v-avatar>
          </div>
        </v-card>
      </v-col>

      <!-- Card 4: Tạm khóa / Ngưng hoạt động -->
      <v-col cols="12" sm="6" md="3">
        <v-card class="stats-card pa-4 rounded-lg">
          <div class="d-flex align-center justify-space-between">
            <div>
              <div class="text-caption text-uppercase font-weight-bold text-medium-emphasis">
                Đã bị khóa
              </div>
              <div class="text-h4 font-weight-bold mt-1 text-error">
                {{ store.stats.inactiveUsers }}
              </div>
              <div class="text-caption text-medium-emphasis mt-1">
                Ngưng cấp quyền
              </div>
            </div>
            <v-avatar color="error" variant="tonal" size="48" class="rounded">
              <v-icon icon="ri-user-unfollow-line" size="26" />
            </v-avatar>
          </div>
        </v-card>
      </v-col>
    </v-row>

    <!-- 2. FILTER & DATA TABLE CARD -->
    <v-card class="rounded-lg border elevation-1">
      <!-- Bộ lọc nâng cao -->
      <v-card-text class="border-b pa-4">
        <div class="text-subtitle-2 font-weight-bold mb-3 d-flex align-center gap-1">
          <v-icon icon="ri-filter-3-line" size="18" />
          BỘ LỌC TÌM KIẾM
        </div>
        <v-row dense>
          <!-- Lọc vai trò -->
          <v-col cols="12" sm="6" md="3">
            <v-select
              v-model="store.filters.role"
              label="Chọn Vai Trò (Role)"
              density="compact"
              variant="outlined"
              hide-details
              :items="[
                { value: 'ALL', label: 'Tất cả vai trò' },
                ...store.metadata.roles.map(r => ({ value: r.value, label: r.label })),
              ]"
              item-title="label"
              item-value="value"
            />
          </v-col>

          <!-- Lọc phòng ban -->
          <v-col cols="12" sm="6" md="3">
            <v-select
              v-model="store.filters.department"
              label="Chọn Phòng Ban (Plan/Dept)"
              density="compact"
              variant="outlined"
              hide-details
              :items="[
                { value: 'ALL', name: 'Tất cả phòng ban' },
                ...store.metadata.departments,
              ]"
              item-title="name"
              item-value="id"
            />
          </v-col>

          <!-- Lọc trạng thái -->
          <v-col cols="12" sm="6" md="3">
            <v-select
              v-model="store.filters.status"
              label="Chọn Trạng Thái"
              density="compact"
              variant="outlined"
              hide-details
              :items="[
                { value: 'ALL', title: 'Tất cả trạng thái' },
                { value: 'ACTIVE', title: 'Đang hoạt động' },
                { value: 'PENDING', title: 'Chờ kích hoạt' },
                { value: 'INACTIVE', title: 'Tạm khóa / Ngưng' },
              ]"
            />
          </v-col>

          <!-- Lọc nhãn tag -->
          <v-col cols="12" sm="6" md="3">
            <v-select
              v-model="store.filters.tag"
              label="Chọn Nhãn Phòng Ban (Tag)"
              density="compact"
              variant="outlined"
              hide-details
              :items="[
                { value: 'ALL', title: 'Tất cả nhãn tag' },
                ...store.metadata.tags.map(t => ({ value: t.code, title: `${t.code} - ${t.name}` })),
              ]"
            />
          </v-col>
        </v-row>
      </v-card-text>

      <!-- Action Toolbar (Tìm kiếm, Export, Nút Add User) -->
      <div class="pa-4 d-flex align-center justify-space-between flex-wrap gap-3">
        <!-- Tìm kiếm -->
        <div class="d-flex align-center gap-2 flex-grow-1" style="max-width: 360px;">
          <v-text-field
            v-model="store.filters.search"
            placeholder="Tìm theo tên, email, username..."
            prepend-inner-icon="ri-search-line"
            density="compact"
            variant="outlined"
            hide-details
            clearable
            @input="onSearchInput"
            @click:clear="store.fetchUsers"
          />
        </div>

        <!-- Các nút thao tác -->
        <div class="d-flex align-center gap-2 flex-wrap">
          <!-- Xóa hàng loạt khi có chọn dòng -->
          <v-btn
            v-if="selectedUserIds.length > 0"
            color="error"
            variant="tonal"
            size="small"
            prepend-icon="ri-delete-bin-line"
            @click="handleBulkDelete"
          >
            Xóa ({{ selectedUserIds.length }})
          </v-btn>

          <!-- Xuất file CSV -->
          <v-btn
            color="secondary"
            variant="outlined"
            size="small"
            prepend-icon="ri-download-2-line"
            @click="exportUsersToCSV"
          >
            Xuất CSV
          </v-btn>

          <!-- Thêm người dùng mới (Nút màu tím Materio) -->
          <v-btn
            color="primary"
            variant="flat"
            size="small"
            prepend-icon="ri-add-line"
            @click="openAddDrawer"
          >
            + Thêm Người Dùng
          </v-btn>
        </div>
      </div>

      <!-- BẢNG DỮ LIỆU USER -->
      <v-table hover density="comfortable" class="user-table">
        <thead>
          <tr class="bg-surface-variant">
            <th style="width: 40px;" class="text-center">
              <v-checkbox
                :model-value="isAllSelected"
                density="compact"
                hide-details
                @click.stop="toggleSelectAll"
              />
            </th>
            <th class="font-weight-bold text-uppercase text-caption">NGƯỜI DÙNG</th>
            <th class="font-weight-bold text-uppercase text-caption">VAI TRÒ (ROLE)</th>
            <th class="font-weight-bold text-uppercase text-caption">PHÒNG BAN</th>
            <th class="font-weight-bold text-uppercase text-caption">NHÃN (TAGS)</th>
            <th class="font-weight-bold text-uppercase text-caption text-center">TRẠNG THÁI</th>
            <th class="font-weight-bold text-uppercase text-caption text-end">THAO TÁC</th>
          </tr>
        </thead>
        <tbody>
          <!-- Loading -->
          <tr v-if="store.loading && store.users.length === 0">
            <td colspan="7" class="text-center py-6 text-medium-emphasis">
              <v-progress-circular indeterminate color="primary" class="mr-2" size="20" />
              Đang tải danh sách người dùng...
            </td>
          </tr>

          <!-- Không có dữ liệu -->
          <tr v-else-if="store.users.length === 0">
            <td colspan="7" class="text-center py-8 text-medium-emphasis">
              <v-icon icon="ri-user-unfollow-line" size="36" class="mb-2 d-block mx-auto text-disabled" />
              Không tìm thấy người dùng nào phù hợp với điều kiện lọc.
            </td>
          </tr>

          <!-- Danh sách người dùng -->
          <tr v-for="user in store.users" :key="user.id" class="user-row">
            <!-- Checkbox -->
            <td class="text-center">
              <v-checkbox
                v-model="selectedUserIds"
                :value="user.id"
                density="compact"
                hide-details
              />
            </td>

            <!-- Người dùng (Avatar + Họ tên + Username/Code) -->
            <td>
              <div class="d-flex align-center gap-3 py-2">
                <v-avatar size="38" class="border">
                  <v-img :src="user.avatar" />
                </v-avatar>
                <div>
                  <div class="font-weight-bold text-body-2 text-truncate" style="max-width: 220px;">
                    {{ user.fullName }}
                  </div>
                  <div class="text-caption text-medium-emphasis d-flex align-center gap-1">
                    <span>{{ user.email }}</span>
                    <span v-if="user.employeeCode" class="text-disabled">• {{ user.employeeCode }}</span>
                  </div>
                </div>
              </div>
            </td>

            <!-- Vai trò (Role) -->
            <td>
              <v-chip
                size="small"
                variant="tonal"
                :color="getRoleBadge(user.role).color"
                class="font-weight-medium"
              >
                <v-icon :icon="getRoleBadge(user.role).icon" size="14" class="mr-1" />
                {{ getRoleBadge(user.role).label }}
              </v-chip>
            </td>

            <!-- Phòng ban & Chức vụ -->
            <td>
              <div class="text-body-2 font-weight-medium text-truncate" style="max-width: 180px;">
                {{ user.department }}
              </div>
              <div class="text-caption text-medium-emphasis text-truncate" style="max-width: 180px;">
                {{ user.position }}
              </div>
            </td>

            <!-- Nhãn (Tags) -->
            <td>
              <div class="d-flex align-center gap-1 flex-wrap" style="max-width: 160px;">
                <v-chip
                  v-for="t in user.tags"
                  :key="t"
                  size="x-small"
                  variant="flat"
                  :color="getTagColor(t)"
                  class="font-weight-bold"
                >
                  {{ t }}
                </v-chip>
                <span v-if="!user.tags || user.tags.length === 0" class="text-caption text-disabled">
                  —
                </span>
              </div>
            </td>

            <!-- Trạng thái -->
            <td class="text-center">
              <v-chip
                size="x-small"
                variant="tonal"
                :color="getStatusBadge(user.status).color"
                class="font-weight-bold cursor-pointer"
                @click="handleToggleStatus(user)"
              >
                {{ getStatusBadge(user.status).label }}
              </v-chip>
            </td>

            <!-- Thao tác -->
            <td class="text-end">
              <div class="d-flex align-center justify-end gap-1">
                <!-- Nút sửa -->
                <v-tooltip text="Chỉnh sửa thông tin" location="top">
                  <template #activator="{ props: tipProps }">
                    <v-btn
                      v-bind="tipProps"
                      icon="ri-edit-box-line"
                      size="x-small"
                      variant="text"
                      color="primary"
                      @click="openEditDrawer(user)"
                    />
                  </template>
                </v-tooltip>

                <!-- Menu thao tác bổ sung -->
                <v-menu location="bottom end">
                  <template #activator="{ props: menuProps }">
                    <v-btn
                      v-bind="menuProps"
                      icon="ri-more-2-line"
                      size="x-small"
                      variant="text"
                      color="grey"
                    />
                  </template>
                  <v-list density="compact" class="pa-1">
                    <!-- Đổi mật khẩu -->
                    <v-list-item
                      prepend-icon="ri-key-2-line"
                      title="Đặt lại mật khẩu"
                      @click="openResetPasswordDialog(user)"
                    />
                    <!-- Khóa / Mở khóa -->
                    <v-list-item
                      :prepend-icon="user.status === 'ACTIVE' ? 'ri-lock-line' : 'ri-lock-unlock-line'"
                      :title="user.status === 'ACTIVE' ? 'Khóa tài khoản' : 'Mở khóa tài khoản'"
                      @click="handleToggleStatus(user)"
                    />
                    <v-divider class="my-1" />
                    <!-- Xóa -->
                    <v-list-item
                      v-if="user.role !== 'SUPER_ADMIN'"
                      prepend-icon="ri-delete-bin-line"
                      title="Xóa người dùng"
                      class="text-error"
                      @click="openDeleteConfirmDialog(user)"
                    />
                  </v-list>
                </v-menu>
              </div>
            </td>
          </tr>
        </tbody>
      </v-table>

      <!-- Phân trang (Pagination footer) -->
      <div class="pa-4 border-t d-flex align-center justify-space-between flex-wrap gap-3">
        <div class="text-caption text-medium-emphasis">
          Hiển thị <strong>{{ store.users.length }}</strong> trong tổng số <strong>{{ store.totalUsers }}</strong> người dùng
        </div>

        <div class="d-flex align-center gap-2">
          <!-- Chọn số dòng / trang -->
          <v-select
            v-model="store.itemsPerPage"
            :items="[10, 25, 50]"
            density="compact"
            variant="outlined"
            hide-details
            style="width: 85px;"
          />
          <!-- Chuyển trang -->
          <v-pagination
            v-model="store.currentPage"
            :length="store.totalPages"
            :total-visible="5"
            density="compact"
            size="small"
          />
        </div>
      </div>
    </v-card>

    <!-- 3. NAVIGATION DRAWER: THÊM / SỬA NGƯỜI DÙNG -->
    <v-navigation-drawer
      v-model="isDrawerOpen"
      location="right"
      temporary
      width="440"
      class="elevation-4"
    >
      <div class="d-flex flex-column h-100">
        <!-- Header Drawer -->
        <div class="pa-4 border-b d-flex align-center justify-space-between bg-surface-variant">
          <div class="text-subtitle-1 font-weight-bold d-flex align-center gap-2">
            <v-icon :icon="isEditing ? 'ri-user-settings-line' : 'ri-user-add-line'" color="primary" />
            {{ isEditing ? 'Chỉnh Sửa Người Dùng' : 'Thêm Người Dùng Mới' }}
          </div>
          <v-btn icon="ri-close-line" variant="text" size="small" @click="isDrawerOpen = false" />
        </div>

        <!-- Body Drawer -->
        <div class="pa-5 flex-grow-1 overflow-y-auto">
          <!-- Họ và tên -->
          <v-text-field
            v-model="userForm.fullName"
            label="Họ và tên *"
            placeholder="VD: Nguyễn Văn An"
            variant="outlined"
            density="comfortable"
            prepend-inner-icon="ri-user-line"
            class="mb-4"
          />

          <!-- Email -->
          <v-text-field
            v-model="userForm.email"
            label="Địa chỉ Email *"
            placeholder="an.nguyen@datvietso.vn"
            type="email"
            variant="outlined"
            density="comfortable"
            prepend-inner-icon="ri-mail-line"
            class="mb-4"
          />

          <!-- Username & Số điện thoại -->
          <v-row dense class="mb-2">
            <v-col cols="6">
              <v-text-field
                v-model="userForm.username"
                label="Tên đăng nhập"
                placeholder="an.nguyen"
                variant="outlined"
                density="comfortable"
              />
            </v-col>
            <v-col cols="6">
              <v-text-field
                v-model="userForm.phone"
                label="Số điện thoại"
                placeholder="0912345678"
                variant="outlined"
                density="comfortable"
              />
            </v-col>
          </v-row>

          <!-- Vai trò (Role) -->
          <v-select
            v-model="userForm.role"
            label="Vai trò (Role) *"
            :items="store.metadata.roles"
            item-title="label"
            item-value="value"
            variant="outlined"
            density="comfortable"
            prepend-inner-icon="ri-shield-user-line"
            class="mb-4"
          />

          <!-- Phòng ban & Chức vụ -->
          <v-row dense class="mb-2">
            <v-col cols="6">
              <v-select
                v-model="userForm.departmentId"
                label="Phòng ban"
                :items="store.metadata.departments"
                item-title="name"
                item-value="id"
                variant="outlined"
                density="comfortable"
              />
            </v-col>
            <v-col cols="6">
              <v-select
                v-model="userForm.positionId"
                label="Chức vụ"
                :items="store.metadata.positions"
                item-title="title"
                item-value="id"
                variant="outlined"
                density="comfortable"
              />
            </v-col>
          </v-row>

          <!-- Nhãn phòng ban (Tags) -->
          <div class="mb-4">
            <label class="text-caption font-weight-bold text-medium-emphasis d-block mb-1">
              NHÃN PHÒNG BAN (TAGS - CHAT N-N)
            </label>
            <v-select
              v-model="userForm.tags"
              :items="store.metadata.tags"
              item-title="code"
              item-value="code"
              multiple
              chips
              closable-chips
              variant="outlined"
              density="comfortable"
              placeholder="Chọn các nhãn phòng ban..."
            >
              <template #chip="{ item, props }">
                <v-chip v-bind="props" size="small" :color="getTagColor(item.raw.code)" variant="flat">
                  {{ item.raw.code }} - {{ item.raw.name }}
                </v-chip>
              </template>
            </v-select>
          </div>

          <!-- Trạng thái -->
          <v-select
            v-model="userForm.status"
            label="Trạng thái tài khoản"
            :items="[
              { value: 'ACTIVE', title: 'Hoạt động (Active)' },
              { value: 'PENDING', title: 'Chờ kích hoạt (Pending)' },
              { value: 'INACTIVE', title: 'Tạm khóa (Inactive)' },
              { value: 'SUSPENDED', title: 'Ngưng vĩnh viễn (Suspended)' },
            ]"
            variant="outlined"
            density="comfortable"
            class="mb-4"
          />

          <!-- Mật khẩu -->
          <v-text-field
            v-model="userForm.password"
            :label="isEditing ? 'Đổi mật khẩu mới (để trống nếu không đổi)' : 'Mật khẩu khởi tạo *'"
            placeholder="Mặc định: 123456"
            type="password"
            variant="outlined"
            density="comfortable"
            prepend-inner-icon="ri-lock-password-line"
          />
        </div>

        <!-- Footer Drawer -->
        <div class="pa-4 border-t d-flex align-center justify-end gap-2 bg-surface">
          <v-btn variant="outlined" color="grey" @click="isDrawerOpen = false">
            Hủy
          </v-btn>
          <v-btn color="primary" :loading="store.loading" @click="handleSaveUser">
            {{ isEditing ? 'Lưu Thay Đổi' : 'Tạo Tài Khoản' }}
          </v-btn>
        </div>
      </div>
    </v-navigation-drawer>

    <!-- 4. DIALOG ĐẶT LẠI MẬT KHẨU -->
    <v-dialog v-model="isResetPassDialogOpen" max-width="420">
      <v-card class="rounded-lg">
        <v-card-title class="pa-4 d-flex align-center justify-space-between border-b">
          <div class="text-subtitle-1 font-weight-bold d-flex align-center gap-2">
            <v-icon icon="ri-key-2-line" color="warning" />
            Đặt Lại Mật Khẩu
          </div>
          <v-btn icon="ri-close-line" variant="text" size="small" @click="isResetPassDialogOpen = false" />
        </v-card-title>
        <v-card-text class="pa-4">
          <div class="text-body-2 mb-3">
            Đặt lại mật khẩu cho tài khoản: <strong>{{ resetPassTargetUser?.fullName }}</strong> ({{ resetPassTargetUser?.email }}).
          </div>
          <v-text-field
            v-model="newResetPassword"
            label="Mật khẩu mới"
            variant="outlined"
            density="comfortable"
            placeholder="123456"
          />
        </v-card-text>
        <v-divider />
        <v-card-actions class="pa-4 justify-end gap-2">
          <v-btn variant="outlined" color="grey" @click="isResetPassDialogOpen = false">Hủy</v-btn>
          <v-btn color="warning" @click="handleConfirmResetPassword">Xác Nhận Đổi</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- 5. DIALOG XÁC NHẬN XÓA -->
    <v-dialog v-model="isConfirmDeleteDialogOpen" max-width="420">
      <v-card class="rounded-lg">
        <v-card-title class="pa-4 d-flex align-center gap-2 text-error border-b">
          <v-icon icon="ri-alert-line" color="error" />
          Xác Nhận Xóa Tài Khoản
        </v-card-title>
        <v-card-text class="pa-4 text-body-2">
          Bạn có chắc chắn muốn xóa tài khoản <strong>{{ deleteTargetUser?.fullName }}</strong> ({{ deleteTargetUser?.email }})?
          <div class="text-caption text-error mt-2 font-weight-medium">
            * Hành động này sẽ xóa vĩnh viễn quyền truy cập và dữ liệu liên kết. Không thể hoàn tác.
          </div>
        </v-card-text>
        <v-divider />
        <v-card-actions class="pa-4 justify-end gap-2">
          <v-btn variant="outlined" color="grey" @click="isConfirmDeleteDialogOpen = false">Hủy</v-btn>
          <v-btn color="error" :loading="store.loading" @click="handleConfirmDelete">Xóa Người Dùng</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.user-list-page {
  padding: 8px 0;
}

.stats-card {
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}
.stats-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
}

.user-table {
  border-collapse: collapse;
}

.user-row:hover {
  background-color: rgba(var(--v-theme-on-surface), 0.03);
}

.gap-1 { gap: 4px; }
.gap-2 { gap: 8px; }
.gap-3 { gap: 12px; }
</style>
