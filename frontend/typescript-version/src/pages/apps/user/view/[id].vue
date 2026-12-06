<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useUserManagementStore, type UserProfileDetail } from '@/stores/useUserManagementStore'
import { useAuthStore } from '@/stores/useAuthStore'
import { appConfirm } from '@/composables/useAppDialog'

const route = useRoute()
const router = useRouter()
const store = useUserManagementStore()
const authStore = useAuthStore()

// Tab bên phải chuẩn Materio (5 tab tiếng Việt)
const activeTab = ref<'overview' | 'security' | 'plan' | 'notifications' | 'connections'>('overview')

// Tìm kiếm dự án trong tab Tổng quan
const projectSearch = ref('')

// State đổi mật khẩu trong tab Bảo mật
const newPassword = ref('')
const confirmPassword = ref('')
const showNewPass = ref(false)
const showConfirmPass = ref(false)
const isSavingPassword = ref(false)

// State bảo mật 2FA
const twoFactorEnabled = ref(false)
const twoFactorPhone = ref('')
const isSavingSecurity = ref(false)

// State cài đặt thông báo
const localNotifications = ref<UserProfileDetail['notificationPrefs']>([])
const isSavingNotifications = ref(false)

// State kết nối
const localConnections = ref<UserProfileDetail['connections']>({ apps: [], socials: [] })
const isSavingConnections = ref(false)

// Dialog chỉnh sửa hồ sơ người dùng (chuẩn Materio 2 cột)
const isEditDialogOpen = ref(false)
const isSavingEdit = ref(false)
const editForm = ref({
  fullName: '',
  username: '',
  email: '',
  phone: '',
  role: 'EMPLOYEE',
  status: 'ACTIVE',
  departmentId: null as string | null,
  positionId: null as string | null,
  taxId: '',
  dateOfBirth: '',
  language: 'Tiếng Việt',
  country: 'Việt Nam',
  address: '',
  dataScope: 'DEPARTMENT',
})

// Dialog nâng cấp / đổi vai trò nhanh (chuẩn Upgrade Plan Materio)
const isUpgradeRoleDialogOpen = ref(false)
const selectedUpgradeRole = ref('EMPLOYEE')
const selectedUpgradeScope = ref('DEPARTMENT')
const isSavingUpgrade = ref(false)

// Snackbar thông báo
const toast = ref({ show: false, text: '', color: 'success' })
const notify = (text: string, color: 'success' | 'error' | 'warning' = 'success') => {
  toast.value = { show: true, text, color }
}

// ID người dùng hiện tại đang xem
const selectedUserId = ref<string>('')

const profile = computed(() => store.currentProfile)
const user = computed(() => profile.value?.user || null)

// Lọc dự án / công việc theo ô tìm kiếm
const filteredProjects = computed(() => {
  const list = profile.value?.projects || []
  if (!projectSearch.value.trim()) return list
  const q = projectSearch.value.trim().toLowerCase()
  return list.filter(p =>
    p.title.toLowerCase().includes(q)
    || p.subtitle.toLowerCase().includes(q)
    || p.category.toLowerCase().includes(q),
  )
})

// Ánh xạ nhãn tiếng Việt cho Vai trò
const getRoleBadge = (role?: string) => {
  if (!role) return { label: 'Nhân viên', color: 'secondary', icon: 'ri-user-line' }
  const meta = store.metadata.roles.find(r => r.value === role)
  if (meta) return meta
  switch (role) {
    case 'SUPER_ADMIN': return { label: 'Quản trị cao cấp', color: 'error', icon: 'ri-vip-crown-line' }
    case 'ADMIN': return { label: 'Quản trị viên', color: 'warning', icon: 'ri-admin-line' }
    case 'IT_LEAD': return { label: 'Trưởng nhóm IT', color: 'info', icon: 'ri-macbook-line' }
    case 'HR_MANAGER': return { label: 'Trưởng phòng Nhân sự', color: 'purple', icon: 'ri-user-heart-line' }
    case 'DEPT_MANAGER': return { label: 'Quản lý phòng ban', color: 'primary', icon: 'ri-briefcase-line' }
    case 'CUSTOMER': return { label: 'Khách hàng', color: 'success', icon: 'ri-store-2-line' }
    default: return { label: 'Nhân viên', color: 'secondary', icon: 'ri-user-line' }
  }
}

const getStatusBadge = (status?: string) => {
  switch (status) {
    case 'ACTIVE': return { label: 'Đang hoạt động', color: 'success' }
    case 'PENDING':
    case 'PROBATION': return { label: 'Chờ kích hoạt', color: 'warning' }
    case 'INACTIVE': return { label: 'Tạm khóa', color: 'secondary' }
    case 'SUSPENDED': return { label: 'Đã khóa', color: 'error' }
    default: return { label: status || 'Không rõ', color: 'default' }
  }
}

const getDataScopeLabel = (scope?: string) => {
  switch (scope) {
    case 'ALL': return 'Toàn hệ thống'
    case 'DEPARTMENT': return 'Theo phòng ban'
    case 'ASSIGNED': return 'Dữ liệu được giao'
    default: return 'Theo phòng ban'
  }
}

const getAssetStatusBadge = (status: string) => {
  const s = (status || '').toUpperCase()
  if (['ACTIVE', 'COMPLETED', 'ACTIVATED'].includes(s)) return { label: 'Đang hiệu lực', color: 'success' }
  if (['PENDING', 'WAITING_IT', 'WAITING_ADMIN'].includes(s)) return { label: 'Đang xử lý', color: 'warning' }
  if (['EXPIRED', 'REVOKED'].includes(s)) return { label: 'Hết hạn / Thu hồi', color: 'error' }
  return { label: status, color: 'info' }
}

// Tính % tiến độ hoàn thành công việc cho thẻ Plan/Cấp bậc
const completionPercent = computed(() => {
  const total = profile.value?.stats.projectsCount || 0
  const done = profile.value?.stats.tasksDone || 0
  if (total === 0) return 100
  return Math.min(100, Math.round((done / total) * 100))
})

// Quyền lợi / Đặc quyền theo vai trò
const rolePrivileges = computed(() => {
  const role = user.value?.role || 'EMPLOYEE'
  if (['SUPER_ADMIN', 'ADMIN'].includes(role)) {
    return [
      'Toàn quyền quản trị người dùng & phân quyền hệ thống',
      'Quản lý kho bảo hành Phần mềm & Phần cứng không giới hạn',
      'Truy cập toàn bộ dữ liệu CRM, Hợp đồng và Báo cáo',
    ]
  }
  if (['IT_LEAD', 'DEPT_MANAGER', 'HR_MANAGER'].includes(role)) {
    return [
      'Quản lý nhân sự và phân công công việc trong phòng ban',
      'Điều phối bản quyền phần mềm & theo dõi bảo hành thiết bị',
      'Xem báo cáo tiến độ Kanban và nhật ký hoạt động nhóm',
    ]
  }
  if (role === 'CUSTOMER') {
    return [
      'Tra cứu trạng thái bản quyền & thời hạn bảo hành dịch vụ',
      'Gửi yêu cầu hỗ trợ kỹ thuật và trao đổi trực tuyến',
      'Theo dõi tiến độ bàn giao triển khai dự án',
    ]
  }
  return [
    'Truy cập không gian làm việc CRM, Lịch và Trò chuyện nội bộ',
    'Tra cứu & cập nhật thông tin bảo hành phần cứng trong 3 ngày',
    'Quản lý thẻ công việc Kanban và nhật ký tương tác cá nhân',
  ]
})

// Định dạng ngày hiển thị
const formatDate = (val?: string | null) => {
  if (!val) return '—'
  const d = new Date(val)
  if (isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('vi-VN')
}

const formatDateTime = (val?: string | null) => {
  if (!val) return '—'
  const d = new Date(val)
  if (isNaN(d.getTime())) return '—'
  return d.toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

// Đồng bộ state cục bộ từ profile
const syncLocalFromProfile = (data: UserProfileDetail) => {
  twoFactorEnabled.value = !!data.security.twoFactorEnabled
  twoFactorPhone.value = data.security.twoFactorPhone || data.user.phone || ''
  localNotifications.value = JSON.parse(JSON.stringify(data.notificationPrefs || []))
  localConnections.value = JSON.parse(JSON.stringify(data.connections || { apps: [], socials: [] }))
}

// Tải dữ liệu hồ sơ người dùng theo ID
const loadUserProfile = async (id: string) => {
  if (!id) return
  selectedUserId.value = id
  try {
    const data = await store.fetchUserProfile(id)
    if (data) syncLocalFromProfile(data)
  }
  catch (err: any) {
    notify(err.message || 'Không thể tải thông tin người dùng', 'error')
  }
}

// Chuyển đổi người dùng từ dropdown trên cùng
const onSelectUserChange = (newId: string) => {
  if (!newId || newId === route.params.id) return
  router.replace(`/apps/user/view/${newId}`)
}

// Khởi tạo trang
const initPage = async () => {
  await Promise.all([
    store.metadata.roles.length === 0 ? store.fetchMetadata() : Promise.resolve(),
    store.users.length === 0 ? store.fetchUsers() : Promise.resolve(),
  ])

  const paramId = route.params.id as string | undefined
  if (paramId) {
    await loadUserProfile(paramId)
    return
  }

  // Nếu mở thẳng /apps/user/view từ Sidebar -> ưu tiên user đang đăng nhập hoặc user đầu tiên trong danh sách
  const loggedInId = authStore.user?.id || (authStore.user as any)?._id
  const firstId = loggedInId || store.users[0]?.id
  if (firstId) {
    router.replace(`/apps/user/view/${firstId}`)
  }
}

onMounted(() => {
  initPage()
})

watch(() => route.params.id, (newId) => {
  if (typeof newId === 'string' && newId) {
    loadUserProfile(newId)
  }
})

// Mở Dialog chỉnh sửa người dùng
const openEditDialog = () => {
  if (!user.value) return
  editForm.value = {
    fullName: user.value.fullName || '',
    username: user.value.username || '',
    email: user.value.email || '',
    phone: user.value.phone || '',
    role: user.value.role || 'EMPLOYEE',
    status: user.value.status || 'ACTIVE',
    departmentId: user.value.departmentId || null,
    positionId: user.value.positionId || null,
    taxId: user.value.taxId || '',
    dateOfBirth: user.value.dateOfBirth ? new Date(user.value.dateOfBirth).toISOString().split('T')[0] : '',
    language: user.value.language || 'Tiếng Việt',
    country: user.value.country || 'Việt Nam',
    address: user.value.address || '',
    dataScope: user.value.dataScope || 'DEPARTMENT',
  }
  isEditDialogOpen.value = true
}

const handleSaveEdit = async () => {
  if (!user.value) return
  if (!editForm.value.fullName.trim() || !editForm.value.email.trim()) {
    notify('Họ và tên và Email không được để trống', 'warning')
    return
  }
  isSavingEdit.value = true
  try {
    await store.updateUser(user.value.id, editForm.value)
    await loadUserProfile(user.value.id)
    isEditDialogOpen.value = false
    notify('Đã cập nhật thông tin người dùng thành công!')
  }
  catch (err: any) {
    notify(err.message || 'Lỗi khi cập nhật thông tin', 'error')
  }
  finally {
    isSavingEdit.value = false
  }
}

// Khóa / Mở khóa tài khoản
const handleToggleSuspend = async () => {
  if (!user.value) return
  const isAct = user.value.status === 'ACTIVE'
  const ok = await appConfirm({
    title: isAct ? 'Tạm khóa tài khoản' : 'Kích hoạt lại tài khoản',
    message: isAct
      ? `Bạn có chắc chắn muốn tạm khóa tài khoản "${user.value.fullName}"? Người dùng sẽ không thể đăng nhập cho đến khi được mở lại.`
      : `Kích hoạt lại tài khoản "${user.value.fullName}" để người dùng có thể đăng nhập trở lại?`,
    confirmText: isAct ? 'Tạm khóa' : 'Kích hoạt lại',
    cancelText: 'Hủy bỏ',
    color: isAct ? 'warning' : 'success',
    icon: isAct ? 'ri-lock-line' : 'ri-lock-unlock-line',
  })
  if (!ok) return

  try {
    await store.toggleUserStatus(user.value.id, user.value.status)
    await loadUserProfile(user.value.id)
    notify(isAct ? 'Đã tạm khóa tài khoản thành công!' : 'Đã kích hoạt lại tài khoản!')
  }
  catch (err: any) {
    notify(err.message || 'Lỗi khi đổi trạng thái tài khoản', 'error')
  }
}

// Mở modal đổi vai trò / gói quyền
const openUpgradeRoleDialog = () => {
  if (!user.value) return
  selectedUpgradeRole.value = user.value.role
  selectedUpgradeScope.value = user.value.dataScope || 'DEPARTMENT'
  isUpgradeRoleDialogOpen.value = true
}

const handleSaveUpgradeRole = async () => {
  if (!user.value) return
  isSavingUpgrade.value = true
  try {
    await store.updateUser(user.value.id, {
      role: selectedUpgradeRole.value,
      dataScope: selectedUpgradeScope.value,
    })
    await loadUserProfile(user.value.id)
    isUpgradeRoleDialogOpen.value = false
    notify('Đã cập nhật vai trò và phạm vi truy cập!')
  }
  catch (err: any) {
    notify(err.message || 'Lỗi khi cập nhật vai trò', 'error')
  }
  finally {
    isSavingUpgrade.value = false
  }
}

// Lưu mật khẩu mới (Tab Bảo mật)
const handleChangePassword = async () => {
  if (!user.value) return
  if (!newPassword.value || newPassword.value.length < 6) {
    notify('Mật khẩu mới phải có tối thiểu 6 ký tự!', 'warning')
    return
  }
  if (newPassword.value !== confirmPassword.value) {
    notify('Mật khẩu xác nhận không khớp!', 'warning')
    return
  }
  isSavingPassword.value = true
  try {
    await store.resetPassword(user.value.id, newPassword.value)
    newPassword.value = ''
    confirmPassword.value = ''
    notify('Đổi mật khẩu cho người dùng thành công!')
  }
  catch (err: any) {
    notify(err.message || 'Lỗi khi đổi mật khẩu', 'error')
  }
  finally {
    isSavingPassword.value = false
  }
}

// Lưu cấu hình 2FA (Tab Bảo mật)
const handleSaveSecurity = async () => {
  if (!user.value) return
  isSavingSecurity.value = true
  try {
    await store.updateUserSecurity(user.value.id, {
      twoFactorEnabled: twoFactorEnabled.value,
      twoFactorPhone: twoFactorPhone.value,
    })
    notify('Đã lưu cấu hình xác thực 2 bước!')
  }
  catch (err: any) {
    notify(err.message || 'Lỗi khi cập nhật bảo mật', 'error')
  }
  finally {
    isSavingSecurity.value = false
  }
}

// Lưu cài đặt thông báo (Tab Thông báo)
const handleSaveNotifications = async () => {
  if (!user.value) return
  isSavingNotifications.value = true
  try {
    await store.updateUserNotifications(user.value.id, localNotifications.value)
    notify('Đã lưu cài đặt nhận thông báo!')
  }
  catch (err: any) {
    notify(err.message || 'Lỗi khi lưu thông báo', 'error')
  }
  finally {
    isSavingNotifications.value = false
  }
}

const handleResetNotifications = () => {
  if (profile.value) {
    localNotifications.value = JSON.parse(JSON.stringify(profile.value.notificationPrefs || []))
  }
}

// Lưu trạng thái kết nối ứng dụng / mạng xã hội (Tab Kết nối)
const handleSaveConnections = async () => {
  if (!user.value) return
  isSavingConnections.value = true
  try {
    await store.updateUserConnections(user.value.id, localConnections.value)
    notify('Đã cập nhật trạng thái liên kết tài khoản!')
  }
  catch (err: any) {
    notify(err.message || 'Lỗi khi lưu kết nối', 'error')
  }
  finally {
    isSavingConnections.value = false
  }
}

const toggleSocialConnection = (key: string) => {
  const item = localConnections.value.socials.find(s => s.key === key)
  if (!item) return
  item.connected = !item.connected
  handleSaveConnections()
}

// Xuất danh sách tài sản của người dùng ra CSV
const exportAssetsCSV = () => {
  const list = profile.value?.assignedAssets || []
  if (list.length === 0) {
    notify('Người dùng chưa có tài sản hoặc bản quyền nào để xuất', 'warning')
    return
  }
  const headers = ['Mã phiếu / SP', 'Tên tài sản / bản quyền', 'Phân loại', 'Trạng thái', 'Ngày cấp', 'Chi tiết']
  const rows = list.map(a => [
    a.code,
    `"${a.name}"`,
    a.kind,
    getAssetStatusBadge(a.status).label,
    formatDate(a.date),
    `"${a.detail}"`,
  ])
  const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n')
  const link = document.createElement('a')
  link.setAttribute('href', encodeURI(csvContent))
  link.setAttribute('download', `tai_san_${user.value?.username || 'user'}.csv`)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
}
</script>

<template>
  <div class="user-view-page">
    <!-- Thanh điều hướng trên cùng: Quay lại + Chọn nhanh người dùng -->
    <div class="d-flex flex-wrap align-center justify-space-between gap-3 mb-5">
      <div class="d-flex align-center gap-2">
        <VBtn
          variant="outlined"
          color="secondary"
          size="small"
          prepend-icon="ri-arrow-left-line"
          to="/apps/user/list"
        >
          Danh sách người dùng
        </VBtn>
        <span class="text-body-2 text-medium-emphasis d-none sm:inline">
          / Hồ sơ chi tiết
        </span>
      </div>

      <div class="d-flex align-center gap-2" style="min-width: 300px; max-width: 440px; width: 100%;">
        <VSelect
          :model-value="selectedUserId"
          :items="store.users"
          item-title="fullName"
          item-value="id"
          label="Chuyển nhanh người dùng"
          density="compact"
          variant="outlined"
          hide-details
          prepend-inner-icon="ri-user-search-line"
          @update:model-value="onSelectUserChange"
        >
          <template #item="{ props: itemProps, item }">
            <VListItem v-bind="itemProps" :subtitle="item.raw.email">
              <template #prepend>
                <VAvatar size="28" class="mr-2">
                  <VImg :src="item.raw.avatar" />
                </VAvatar>
              </template>
            </VListItem>
          </template>
        </VSelect>
      </div>
    </div>

    <!-- Loading tổng thể -->
    <VCard v-if="store.profileLoading && !user" class="pa-10 text-center rounded-lg">
      <VProgressCircular indeterminate color="primary" size="36" class="mb-3" />
      <div class="text-body-2 text-medium-emphasis">
        Đang tải hồ sơ chi tiết người dùng...
      </div>
    </VCard>

    <!-- BỐ CỤC 2 CỘT CHUẨN MATERIO /apps/user/view -->
    <VRow v-else-if="user">
      <!-- ================================================================= -->
      <!-- CỘT TRÁI: THẺ HỒ SƠ (UserBioPanel) & THẺ GÓI QUYỀN (Plan Card)    -->
      <!-- ================================================================= -->
      <VCol cols="12" md="5" lg="4">
        <VRow>
          <!-- 1. THẺ HỒ SƠ CHI TIẾT (UserBioPanel) -->
          <VCol cols="12">
            <VCard class="rounded-lg elevation-1">
              <VCardText class="text-center pt-10 pb-6">
                <!-- Avatar -->
                <VAvatar
                  rounded="lg"
                  :size="108"
                  color="primary"
                  variant="tonal"
                  class="mb-4 elevation-2"
                >
                  <VImg :src="user.avatar" cover />
                </VAvatar>

                <!-- Họ tên -->
                <h5 class="text-h5 font-weight-semibold mb-2">
                  {{ user.fullName }}
                </h5>

                <!-- Chip Vai trò -->
                <VChip
                  :color="getRoleBadge(user.role).color"
                  size="small"
                  variant="tonal"
                  class="font-weight-medium"
                >
                  <VIcon :icon="getRoleBadge(user.role).icon" size="14" class="mr-1" />
                  {{ getRoleBadge(user.role).label }}
                </VChip>

                <!-- 2 chỉ số KPI ngang chuẩn Materio -->
                <div class="d-flex justify-center align-center gap-6 mt-6 flex-wrap">
                  <div class="d-flex align-center gap-3 text-start">
                    <VAvatar color="primary" variant="tonal" rounded size="40">
                      <VIcon icon="ri-check-line" size="22" />
                    </VAvatar>
                    <div>
                      <h5 class="text-h6 font-weight-bold mb-0">
                        {{ profile?.stats.tasksDone || 0 }}
                      </h5>
                      <span class="text-caption text-medium-emphasis">Việc hoàn thành</span>
                    </div>
                  </div>

                  <div class="d-flex align-center gap-3 text-start">
                    <VAvatar color="primary" variant="tonal" rounded size="40">
                      <VIcon icon="ri-briefcase-line" size="22" />
                    </VAvatar>
                    <div>
                      <h5 class="text-h6 font-weight-bold mb-0">
                        {{ profile?.stats.projectsCount || 0 }}
                      </h5>
                      <span class="text-caption text-medium-emphasis">Dự án tham gia</span>
                    </div>
                  </div>
                </div>
              </VCardText>

              <VCardText class="pt-0">
                <h6 class="text-subtitle-1 font-weight-semibold mb-2">
                  Thông tin chi tiết
                </h6>
                <VDivider class="mb-4" />

                <!-- Danh sách chi tiết chuẩn Materio -->
                <VList density="compact" class="bio-detail-list pa-0">
                  <VListItem class="px-0 min-h-auto py-1">
                    <span class="font-weight-medium text-high-emphasis mr-2">Tên đăng nhập:</span>
                    <span class="text-medium-emphasis">@{{ user.username || user.employeeCode }}</span>
                  </VListItem>

                  <VListItem class="px-0 min-h-auto py-1">
                    <span class="font-weight-medium text-high-emphasis mr-2">Mã nhân sự:</span>
                    <span class="text-medium-emphasis">{{ user.employeeCode }}</span>
                  </VListItem>

                  <VListItem class="px-0 min-h-auto py-1">
                    <span class="font-weight-medium text-high-emphasis mr-2">Email công ty:</span>
                    <span class="text-medium-emphasis">{{ user.email }}</span>
                  </VListItem>

                  <VListItem class="px-0 min-h-auto py-1">
                    <span class="font-weight-medium text-high-emphasis mr-2">Trạng thái:</span>
                    <VChip
                      :color="getStatusBadge(user.status).color"
                      size="x-small"
                      variant="tonal"
                      class="font-weight-medium"
                    >
                      {{ getStatusBadge(user.status).label }}
                    </VChip>
                  </VListItem>

                  <VListItem class="px-0 min-h-auto py-1">
                    <span class="font-weight-medium text-high-emphasis mr-2">Vai trò:</span>
                    <span class="text-medium-emphasis">{{ getRoleBadge(user.role).label }}</span>
                  </VListItem>

                  <VListItem class="px-0 min-h-auto py-1">
                    <span class="font-weight-medium text-high-emphasis mr-2">Phòng ban:</span>
                    <span class="text-medium-emphasis">{{ user.department }}</span>
                  </VListItem>

                  <VListItem class="px-0 min-h-auto py-1">
                    <span class="font-weight-medium text-high-emphasis mr-2">Chức vụ:</span>
                    <span class="text-medium-emphasis">{{ user.position }}</span>
                  </VListItem>

                  <VListItem class="px-0 min-h-auto py-1">
                    <span class="font-weight-medium text-high-emphasis mr-2">Mã số thuế:</span>
                    <span class="text-medium-emphasis">{{ user.taxId || '—' }}</span>
                  </VListItem>

                  <VListItem class="px-0 min-h-auto py-1">
                    <span class="font-weight-medium text-high-emphasis mr-2">Số điện thoại:</span>
                    <span class="text-medium-emphasis">{{ user.phone || 'Chưa cập nhật' }}</span>
                  </VListItem>

                  <VListItem class="px-0 min-h-auto py-1">
                    <span class="font-weight-medium text-high-emphasis mr-2">Ngày sinh:</span>
                    <span class="text-medium-emphasis">{{ formatDate(user.dateOfBirth) }}</span>
                  </VListItem>

                  <VListItem class="px-0 min-h-auto py-1">
                    <span class="font-weight-medium text-high-emphasis mr-2">Ngôn ngữ:</span>
                    <span class="text-medium-emphasis">{{ user.language || 'Tiếng Việt' }}</span>
                  </VListItem>

                  <VListItem class="px-0 min-h-auto py-1">
                    <span class="font-weight-medium text-high-emphasis mr-2">Quốc gia:</span>
                    <span class="text-medium-emphasis">{{ user.country || 'Việt Nam' }}</span>
                  </VListItem>
                </VList>

                <!-- 2 Nút hành động đáy thẻ -->
                <div class="d-flex justify-center gap-3 mt-6">
                  <VBtn color="primary" variant="flat" @click="openEditDialog">
                    Chỉnh sửa
                  </VBtn>
                  <VBtn
                    :color="user.status === 'ACTIVE' ? 'error' : 'success'"
                    variant="outlined"
                    @click="handleToggleSuspend"
                  >
                    {{ user.status === 'ACTIVE' ? 'Tạm khóa' : 'Kích hoạt' }}
                  </VBtn>
                </div>
              </VCardText>
            </VCard>
          </VCol>

          <!-- 2. THẺ PHÂN CẤP & QUYỀN HẠN (Chuẩn Plan Card viền tím của Materio) -->
          <VCol cols="12">
            <VCard class="rounded-lg elevation-1 plan-card-bordered">
              <VCardText>
                <div class="d-flex align-center justify-space-between mb-4">
                  <VChip color="primary" size="small" variant="tonal" class="font-weight-medium">
                    {{ user.userType === 'CUSTOMER' ? 'Tài khoản Khách hàng' : 'Nhân sự Nội bộ' }}
                  </VChip>
                  <div class="text-end">
                    <span class="text-h6 font-weight-bold text-primary">
                      {{ getDataScopeLabel(user.dataScope) }}
                    </span>
                    <div class="text-caption text-medium-emphasis">Phạm vi dữ liệu</div>
                  </div>
                </div>

                <!-- Danh sách quyền lợi -->
                <ul class="plan-feature-list mb-5">
                  <li v-for="feat in rolePrivileges" :key="feat" class="text-body-2 text-medium-emphasis mb-2">
                    {{ feat }}
                  </li>
                </ul>

                <!-- Thanh tiến độ hoàn thành công việc -->
                <div class="d-flex justify-space-between text-body-2 font-weight-medium mb-1">
                  <span>Hiệu suất công việc</span>
                  <span>{{ profile?.stats.tasksDone || 0 }} / {{ profile?.stats.projectsCount || 0 }} hạng mục</span>
                </div>
                <VProgressLinear
                  :model-value="completionPercent"
                  color="primary"
                  height="8"
                  rounded
                  class="mb-2"
                />
                <div class="text-caption text-medium-emphasis mb-5">
                  Tài sản &amp; bản quyền đang phụ trách: <strong>{{ profile?.stats.assetsCount || 0 }}</strong> mục
                </div>

                <VBtn color="primary" block @click="openUpgradeRoleDialog">
                  Điều chỉnh phân quyền
                </VBtn>
              </VCardText>
            </VCard>
          </VCol>
        </VRow>
      </VCol>

      <!-- ================================================================= -->
      <!-- CỘT PHẢI: 5 TAB CHI TIẾT CHUẨN MATERIO TIẾNG VIỆT                  -->
      <!-- ================================================================= -->
      <VCol cols="12" md="7" lg="8">
        <!-- Thanh Tabs kiểu Pill -->
        <VTabs
          v-model="activeTab"
          color="primary"
          class="v-tabs-pill mb-5 user-view-tabs"
          show-arrows
        >
          <VTab value="overview" class="rounded-lg">
            <VIcon icon="ri-user-3-line" size="18" start />
            Tổng quan
          </VTab>
          <VTab value="security" class="rounded-lg">
            <VIcon icon="ri-lock-2-line" size="18" start />
            Bảo mật
          </VTab>
          <VTab value="plan" class="rounded-lg">
            <VIcon icon="ri-bookmark-2-line" size="18" start />
            Quyền hạn &amp; Gói
          </VTab>
          <VTab value="notifications" class="rounded-lg">
            <VIcon icon="ri-notification-2-line" size="18" start />
            Thông báo
          </VTab>
          <VTab value="connections" class="rounded-lg">
            <VIcon icon="ri-link" size="18" start />
            Kết nối
          </VTab>
        </VTabs>

        <!-- NỘI DUNG TỪNG TAB -->
        <VWindow v-model="activeTab" :touch="false">
          <!-- =============================================================== -->
          <!-- TAB 1: TỔNG QUAN (Overview)                                     -->
          <!-- =============================================================== -->
          <VWindowItem value="overview">
            <VRow>
              <!-- 1.1. Danh sách Dự án & Công việc -->
              <VCol cols="12">
                <VCard class="rounded-lg elevation-1">
                  <VCardText class="d-flex flex-wrap align-center justify-space-between gap-3 pb-3">
                    <h6 class="text-h6 font-weight-semibold mb-0">
                      Danh sách Dự án &amp; Công việc
                    </h6>
                    <div style="min-width: 260px; max-width: 380px; width: 100%;">
                      <VTextField
                        v-model="projectSearch"
                        placeholder="Tìm dự án, công việc..."
                        density="compact"
                        variant="outlined"
                        prepend-inner-icon="ri-search-line"
                        hide-details
                        clearable
                      />
                    </div>
                  </VCardText>

                  <VDivider />

                  <VTable hover density="comfortable">
                    <thead>
                      <tr class="table-header-row">
                        <th class="text-caption font-weight-bold text-uppercase">DỰ ÁN / CÔNG VIỆC</th>
                        <th class="text-caption font-weight-bold text-uppercase">ĐẦU VIỆC</th>
                        <th class="text-caption font-weight-bold text-uppercase" style="min-width: 160px;">TIẾN ĐỘ</th>
                        <th class="text-caption font-weight-bold text-uppercase text-end">GIÁ TRỊ / THỜI LƯỢNG</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-if="filteredProjects.length === 0">
                        <td colspan="4" class="text-center py-6 text-medium-emphasis">
                          Chưa có dự án hoặc công việc nào được giao cho người dùng này.
                        </td>
                      </tr>
                      <tr v-for="proj in filteredProjects" :key="proj.id">
                        <td>
                          <div class="d-flex align-center gap-3 py-2">
                            <VAvatar :color="proj.color" variant="tonal" size="34" rounded>
                              <VIcon :icon="proj.icon" size="18" />
                            </VAvatar>
                            <div>
                              <div class="font-weight-medium text-body-2 text-high-emphasis">
                                {{ proj.title }}
                              </div>
                              <div class="text-caption text-medium-emphasis">
                                {{ proj.subtitle }}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td class="text-body-2">{{ proj.totalTasks }}</td>
                        <td>
                          <div class="text-caption font-weight-medium mb-1">{{ proj.progress }}%</div>
                          <VProgressLinear
                            :model-value="proj.progress"
                            :color="proj.progress >= 80 ? 'success' : proj.progress >= 40 ? 'primary' : 'warning'"
                            height="6"
                            rounded
                          />
                        </td>
                        <td class="text-end text-body-2 font-weight-medium">
                          {{ proj.hours }}
                        </td>
                      </tr>
                    </tbody>
                  </VTable>
                </VCard>
              </VCol>

              <!-- 1.2. Dòng thời gian hoạt động (Activity Timeline) -->
              <VCol cols="12">
                <VCard class="rounded-lg elevation-1">
                  <VCardItem>
                    <VCardTitle class="text-h6 font-weight-semibold">
                      Dòng thời gian hoạt động
                    </VCardTitle>
                  </VCardItem>
                  <VCardText>
                    <VTimeline
                      side="end"
                      align="start"
                      density="compact"
                      line-inset="8"
                      truncate-line="start"
                    >
                      <VTimelineItem
                        v-for="act in profile?.activities || []"
                        :key="act.id"
                        :dot-color="act.color"
                        size="x-small"
                      >
                        <div class="d-flex justify-space-between align-center flex-wrap gap-2 mb-1">
                          <span class="font-weight-semibold text-body-2 text-high-emphasis">
                            {{ act.title }}
                          </span>
                          <span class="text-caption text-disabled">
                            {{ formatDateTime(act.time) }}
                          </span>
                        </div>
                        <p class="text-body-2 text-medium-emphasis mb-1">
                          {{ act.description }}
                        </p>
                        <VChip size="x-small" :color="act.color" variant="tonal">
                          {{ act.tag }}
                        </VChip>
                      </VTimelineItem>
                    </VTimeline>
                  </VCardText>
                </VCard>
              </VCol>

              <!-- 1.3. Tài sản & Bản quyền phụ trách (tương đương Invoice List trên Materio) -->
              <VCol cols="12">
                <VCard class="rounded-lg elevation-1">
                  <VCardText class="d-flex flex-wrap align-center justify-space-between gap-2 pb-3">
                    <h6 class="text-h6 font-weight-semibold mb-0">
                      Tài sản &amp; Bản quyền phụ trách
                    </h6>
                    <VBtn
                      color="primary"
                      variant="tonal"
                      size="small"
                      prepend-icon="ri-download-2-line"
                      @click="exportAssetsCSV"
                    >
                      Xuất danh sách
                    </VBtn>
                  </VCardText>

                  <VDivider />

                  <VTable hover density="comfortable">
                    <thead>
                      <tr class="table-header-row">
                        <th class="text-caption font-weight-bold text-uppercase">MÃ SỐ</th>
                        <th class="text-caption font-weight-bold text-uppercase">TÀI SẢN / BẢN QUYỀN</th>
                        <th class="text-caption font-weight-bold text-uppercase">PHÂN LOẠI</th>
                        <th class="text-caption font-weight-bold text-uppercase">TRẠNG THÁI</th>
                        <th class="text-caption font-weight-bold text-uppercase text-end">NGÀY CẤP</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-if="!profile?.assignedAssets?.length">
                        <td colspan="5" class="text-center py-6 text-medium-emphasis">
                          Chưa có bản ghi tài sản hoặc yêu cầu bản quyền nào gắn với người dùng này.
                        </td>
                      </tr>
                      <tr v-for="asset in profile?.assignedAssets || []" :key="asset.id">
                        <td class="font-weight-medium text-primary">
                          #{{ asset.code }}
                        </td>
                        <td>
                          <div class="font-weight-medium text-body-2">{{ asset.name }}</div>
                          <div class="text-caption text-medium-emphasis">{{ asset.detail }}</div>
                        </td>
                        <td>
                          <VChip size="x-small" :color="asset.kind === 'Phần cứng' ? 'info' : 'primary'" variant="tonal">
                            {{ asset.kind }}
                          </VChip>
                        </td>
                        <td>
                          <VChip size="x-small" :color="getAssetStatusBadge(asset.status).color" variant="tonal">
                            {{ getAssetStatusBadge(asset.status).label }}
                          </VChip>
                        </td>
                        <td class="text-end text-body-2 text-medium-emphasis">
                          {{ formatDate(asset.date) }}
                        </td>
                      </tr>
                    </tbody>
                  </VTable>
                </VCard>
              </VCol>
            </VRow>
          </VWindowItem>

          <!-- =============================================================== -->
          <!-- TAB 2: BẢO MẬT (Security)                                       -->
          <!-- =============================================================== -->
          <VWindowItem value="security">
            <VRow>
              <!-- 2.1. Đổi mật khẩu -->
              <VCol cols="12">
                <VCard class="rounded-lg elevation-1">
                  <VCardItem>
                    <VCardTitle class="text-h6 font-weight-semibold">
                      Đổi mật khẩu
                    </VCardTitle>
                  </VCardItem>
                  <VCardText>
                    <VAlert
                      type="warning"
                      variant="tonal"
                      class="mb-5"
                      title="Đảm bảo đáp ứng yêu cầu bảo mật"
                      text="Mật khẩu nên có tối thiểu 6 ký tự, kết hợp chữ hoa, chữ thường và số để bảo vệ tài khoản nội bộ."
                    />

                    <VRow>
                      <VCol cols="12" md="6">
                        <VTextField
                          v-model="newPassword"
                          label="Mật khẩu mới"
                          placeholder="············"
                          :type="showNewPass ? 'text' : 'password'"
                          :append-inner-icon="showNewPass ? 'ri-eye-off-line' : 'ri-eye-line'"
                          variant="outlined"
                          density="comfortable"
                          @click:append-inner="showNewPass = !showNewPass"
                        />
                      </VCol>
                      <VCol cols="12" md="6">
                        <VTextField
                          v-model="confirmPassword"
                          label="Xác nhận mật khẩu mới"
                          placeholder="············"
                          :type="showConfirmPass ? 'text' : 'password'"
                          :append-inner-icon="showConfirmPass ? 'ri-eye-off-line' : 'ri-eye-line'"
                          variant="outlined"
                          density="comfortable"
                          @click:append-inner="showConfirmPass = !showConfirmPass"
                        />
                      </VCol>
                    </VRow>

                    <VBtn
                      color="primary"
                      class="mt-4"
                      :loading="isSavingPassword"
                      @click="handleChangePassword"
                    >
                      Đổi mật khẩu
                    </VBtn>
                  </VCardText>
                </VCard>
              </VCol>

              <!-- 2.2. Xác thực 2 bước (2FA) -->
              <VCol cols="12">
                <VCard class="rounded-lg elevation-1">
                  <VCardItem>
                    <VCardTitle class="text-h6 font-weight-semibold">
                      Xác thực hai bước (2FA)
                    </VCardTitle>
                    <VCardSubtitle>
                      Tăng cường bảo vệ tài khoản bằng mã xác thực bổ sung qua tin nhắn SMS.
                    </VCardSubtitle>
                  </VCardItem>
                  <VCardText>
                    <div class="d-flex align-center justify-space-between mb-4">
                      <div>
                        <div class="font-weight-medium text-body-1">Kích hoạt xác thực qua SMS</div>
                        <div class="text-caption text-medium-emphasis">
                          Gửi mã OTP về số điện thoại đăng ký mỗi khi đăng nhập từ thiết bị lạ.
                        </div>
                      </div>
                      <VSwitch
                        v-model="twoFactorEnabled"
                        color="primary"
                        hide-details
                        inset
                      />
                    </div>

                    <VRow align="center">
                      <VCol cols="12" sm="8">
                        <VTextField
                          v-model="twoFactorPhone"
                          label="Số điện thoại nhận mã xác thực"
                          placeholder="0912 345 678"
                          prepend-inner-icon="ri-smartphone-line"
                          variant="outlined"
                          density="compact"
                          hide-details
                        />
                      </VCol>
                      <VCol cols="12" sm="4">
                        <VBtn
                          color="primary"
                          variant="tonal"
                          block
                          :loading="isSavingSecurity"
                          @click="handleSaveSecurity"
                        >
                          Lưu cấu hình
                        </VBtn>
                      </VCol>
                    </VRow>
                  </VCardText>
                </VCard>
              </VCol>

              <!-- 2.3. Thiết bị đăng nhập gần đây -->
              <VCol cols="12">
                <VCard class="rounded-lg elevation-1">
                  <VCardItem>
                    <VCardTitle class="text-h6 font-weight-semibold">
                      Thiết bị đăng nhập gần đây
                    </VCardTitle>
                  </VCardItem>
                  <VDivider />
                  <VTable hover density="comfortable">
                    <thead>
                      <tr class="table-header-row">
                        <th class="text-caption font-weight-bold text-uppercase">TRÌNH DUYỆT</th>
                        <th class="text-caption font-weight-bold text-uppercase">THIẾT BỊ</th>
                        <th class="text-caption font-weight-bold text-uppercase">ĐỊA ĐIỂM</th>
                        <th class="text-caption font-weight-bold text-uppercase">HOẠT ĐỘNG GẦN NHẤT</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="(dev, idx) in profile?.security.recentDevices || []" :key="idx">
                        <td>
                          <div class="d-flex align-center gap-2">
                            <VIcon :icon="dev.icon" :color="dev.color" size="20" />
                            <span class="font-weight-medium text-body-2">{{ dev.browser }}</span>
                          </div>
                        </td>
                        <td class="text-body-2 text-medium-emphasis">{{ dev.device }}</td>
                        <td class="text-body-2 text-medium-emphasis">{{ dev.location }}</td>
                        <td class="text-body-2 text-medium-emphasis">{{ dev.recentActivity }}</td>
                      </tr>
                    </tbody>
                  </VTable>
                </VCard>
              </VCol>
            </VRow>
          </VWindowItem>

          <!-- =============================================================== -->
          <!-- TAB 3: QUYỀN HẠN & GÓI (Billing & Plans Việt hóa doanh nghiệp)   -->
          <!-- =============================================================== -->
          <VWindowItem value="plan">
            <VRow>
              <!-- 3.1. Cấp bậc & Gói quyền hiện tại -->
              <VCol cols="12">
                <VCard class="rounded-lg elevation-1">
                  <VCardItem>
                    <VCardTitle class="text-h6 font-weight-semibold">
                      Phân cấp &amp; Quyền truy cập hiện tại
                    </VCardTitle>
                  </VCardItem>
                  <VCardText>
                    <VRow>
                      <VCol cols="12" md="6">
                        <div class="mb-4">
                          <div class="font-weight-semibold text-body-1 mb-1">
                            Vai trò hiện tại: {{ getRoleBadge(user.role).label }}
                          </div>
                          <div class="text-body-2 text-medium-emphasis">
                            Phạm vi truy cập dữ liệu: <strong>{{ getDataScopeLabel(user.dataScope) }}</strong>
                          </div>
                        </div>

                        <div class="mb-4">
                          <div class="font-weight-semibold text-body-1 mb-1">
                            Ngày tham gia hệ thống: {{ formatDate(user.joinDate) }}
                          </div>
                          <div class="text-body-2 text-medium-emphasis">
                            Tài khoản đang ở trạng thái <strong>{{ getStatusBadge(user.status).label }}</strong>.
                          </div>
                        </div>

                        <div>
                          <div class="d-flex align-center gap-2 mb-1">
                            <span class="font-weight-semibold text-body-1">Nhãn phòng ban đang gắn</span>
                          </div>
                          <div class="d-flex flex-wrap gap-1 mt-1">
                            <VChip
                              v-for="t in user.tags"
                              :key="t"
                              size="small"
                              color="primary"
                              variant="tonal"
                            >
                              {{ t }}
                            </VChip>
                            <span v-if="!user.tags?.length" class="text-caption text-medium-emphasis">
                              Chưa gắn nhãn phòng ban
                            </span>
                          </div>
                        </div>
                      </VCol>

                      <VCol cols="12" md="6">
                        <VAlert
                          type="info"
                          variant="tonal"
                          class="mb-4"
                          title="Quản trị phân quyền tập trung"
                          text="Mọi thay đổi về vai trò hoặc phạm vi dữ liệu sẽ có hiệu lực ngay lập tức trên toàn hệ thống."
                        />

                        <div class="d-flex justify-space-between text-body-2 font-weight-medium mb-1">
                          <span>Tỷ lệ hoàn thành công việc</span>
                          <span>{{ completionPercent }}%</span>
                        </div>
                        <VProgressLinear
                          :model-value="completionPercent"
                          color="primary"
                          height="8"
                          rounded
                          class="mb-2"
                        />
                        <div class="text-caption text-medium-emphasis">
                          Đã hoàn thành {{ profile?.stats.tasksDone || 0 }} trên tổng {{ profile?.stats.projectsCount || 0 }} hạng mục được giao.
                        </div>
                      </VCol>
                    </VRow>

                    <div class="d-flex flex-wrap gap-3 mt-6">
                      <VBtn color="primary" @click="openUpgradeRoleDialog">
                        Thay đổi vai trò
                      </VBtn>
                      <VBtn color="secondary" variant="outlined" to="/permissions">
                        Mở bảng phân quyền chi tiết
                      </VBtn>
                    </div>
                  </VCardText>
                </VCard>
              </VCol>

              <!-- 3.2. Thông tin hành chính & Đơn vị công tác -->
              <VCol cols="12">
                <VCard class="rounded-lg elevation-1">
                  <VCardText class="d-flex align-center justify-space-between pb-2">
                    <h6 class="text-h6 font-weight-semibold mb-0">
                      Thông tin hành chính &amp; Liên hệ
                    </h6>
                    <VBtn color="primary" size="small" @click="openEditDialog">
                      Cập nhật thông tin
                    </VBtn>
                  </VCardText>
                  <VDivider class="mb-4" />
                  <VCardText class="pt-0">
                    <VRow>
                      <VCol cols="12" md="6">
                        <div class="mb-3 d-flex">
                          <span class="font-weight-medium text-high-emphasis" style="min-width: 140px;">Họ và tên:</span>
                          <span class="text-medium-emphasis">{{ user.fullName }}</span>
                        </div>
                        <div class="mb-3 d-flex">
                          <span class="font-weight-medium text-high-emphasis" style="min-width: 140px;">Email công ty:</span>
                          <span class="text-medium-emphasis">{{ user.email }}</span>
                        </div>
                        <div class="mb-3 d-flex">
                          <span class="font-weight-medium text-high-emphasis" style="min-width: 140px;">Mã số thuế:</span>
                          <span class="text-medium-emphasis">{{ user.taxId || '—' }}</span>
                        </div>
                        <div class="mb-3 d-flex">
                          <span class="font-weight-medium text-high-emphasis" style="min-width: 140px;">Phòng ban:</span>
                          <span class="text-medium-emphasis">{{ user.department }}</span>
                        </div>
                      </VCol>
                      <VCol cols="12" md="6">
                        <div class="mb-3 d-flex">
                          <span class="font-weight-medium text-high-emphasis" style="min-width: 140px;">Số điện thoại:</span>
                          <span class="text-medium-emphasis">{{ user.phone || '—' }}</span>
                        </div>
                        <div class="mb-3 d-flex">
                          <span class="font-weight-medium text-high-emphasis" style="min-width: 140px;">Chức vụ:</span>
                          <span class="text-medium-emphasis">{{ user.position }}</span>
                        </div>
                        <div class="mb-3 d-flex">
                          <span class="font-weight-medium text-high-emphasis" style="min-width: 140px;">Quốc gia:</span>
                          <span class="text-medium-emphasis">{{ user.country || 'Việt Nam' }}</span>
                        </div>
                        <div class="mb-3 d-flex">
                          <span class="font-weight-medium text-high-emphasis" style="min-width: 140px;">Địa chỉ:</span>
                          <span class="text-medium-emphasis">{{ user.address || 'TP. Hồ Chí Minh, Việt Nam' }}</span>
                        </div>
                      </VCol>
                    </VRow>
                  </VCardText>
                </VCard>
              </VCol>
            </VRow>
          </VWindowItem>

          <!-- =============================================================== -->
          <!-- TAB 4: THÔNG BÁO (Notifications)                                -->
          <!-- =============================================================== -->
          <VWindowItem value="notifications">
            <VCard class="rounded-lg elevation-1">
              <VCardItem>
                <VCardTitle class="text-h6 font-weight-semibold">
                  Cài đặt nhận thông báo
                </VCardTitle>
                <VCardSubtitle>
                  Tùy chọn các kênh nhận cảnh báo và cập nhật hoạt động cho tài khoản này.
                </VCardSubtitle>
              </VCardItem>

              <VDivider />

              <VTable hover density="comfortable">
                <thead>
                  <tr class="table-header-row">
                    <th class="text-caption font-weight-bold text-uppercase">LOẠI THÔNG BÁO</th>
                    <th class="text-caption font-weight-bold text-uppercase text-center">EMAIL</th>
                    <th class="text-caption font-weight-bold text-uppercase text-center">TRÌNH DUYỆT</th>
                    <th class="text-caption font-weight-bold text-uppercase text-center">ỨNG DỤNG</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="pref in localNotifications" :key="pref.key">
                    <td class="text-body-2 font-weight-medium text-high-emphasis">
                      {{ pref.label }}
                    </td>
                    <td class="text-center">
                      <VCheckbox v-model="pref.email" density="compact" hide-details class="d-inline-flex" />
                    </td>
                    <td class="text-center">
                      <VCheckbox v-model="pref.browser" density="compact" hide-details class="d-inline-flex" />
                    </td>
                    <td class="text-center">
                      <VCheckbox v-model="pref.app" density="compact" hide-details class="d-inline-flex" />
                    </td>
                  </tr>
                </tbody>
              </VTable>

              <VDivider />

              <VCardText class="d-flex gap-3">
                <VBtn color="primary" :loading="isSavingNotifications" @click="handleSaveNotifications">
                  Lưu thay đổi
                </VBtn>
                <VBtn variant="outlined" color="secondary" @click="handleResetNotifications">
                  Đặt lại
                </VBtn>
              </VCardText>
            </VCard>
          </VWindowItem>

          <!-- =============================================================== -->
          <!-- TAB 5: KẾT NỐI (Connections)                                    -->
          <!-- =============================================================== -->
          <VWindowItem value="connections">
            <VRow>
              <!-- 5.1. Tài khoản ứng dụng kết nối -->
              <VCol cols="12">
                <VCard class="rounded-lg elevation-1">
                  <VCardItem>
                    <VCardTitle class="text-h6 font-weight-semibold">
                      Tài khoản ứng dụng đã kết nối
                    </VCardTitle>
                    <VCardSubtitle>
                      Hiển thị và đồng bộ dữ liệu từ các dịch vụ làm việc tích hợp.
                    </VCardSubtitle>
                  </VCardItem>
                  <VCardText>
                    <VList lines="two" class="pa-0">
                      <VListItem
                        v-for="app in localConnections.apps"
                        :key="app.key"
                        class="px-0 py-2"
                      >
                        <template #prepend>
                          <VAvatar :color="app.color" variant="tonal" rounded size="40" class="mr-3">
                            <VIcon :icon="app.icon" size="22" />
                          </VAvatar>
                        </template>

                        <VListItemTitle class="font-weight-semibold text-body-1">
                          {{ app.name }}
                        </VListItemTitle>
                        <VListItemSubtitle class="text-caption">
                          {{ app.subtitle }}
                        </VListItemSubtitle>

                        <template #append>
                          <VSwitch
                            v-model="app.connected"
                            color="primary"
                            hide-details
                            inset
                            :loading="isSavingConnections"
                            @update:model-value="handleSaveConnections"
                          />
                        </template>
                      </VListItem>
                    </VList>
                  </VCardText>
                </VCard>
              </VCol>

              <!-- 5.2. Tài khoản mạng xã hội -->
              <VCol cols="12">
                <VCard class="rounded-lg elevation-1">
                  <VCardItem>
                    <VCardTitle class="text-h6 font-weight-semibold">
                      Tài khoản mạng xã hội
                    </VCardTitle>
                    <VCardSubtitle>
                      Liên kết hồ sơ mạng xã hội để thuận tiện trao đổi và chăm sóc khách hàng.
                    </VCardSubtitle>
                  </VCardItem>
                  <VCardText>
                    <VList lines="two" class="pa-0">
                      <VListItem
                        v-for="soc in localConnections.socials"
                        :key="soc.key"
                        class="px-0 py-2"
                      >
                        <template #prepend>
                          <VAvatar :color="soc.color" variant="tonal" rounded size="40" class="mr-3">
                            <VIcon :icon="soc.icon" size="22" />
                          </VAvatar>
                        </template>

                        <VListItemTitle class="font-weight-semibold text-body-1">
                          {{ soc.name }}
                        </VListItemTitle>
                        <VListItemSubtitle class="text-caption">
                          <span v-if="soc.connected" class="text-primary font-weight-medium">{{ soc.handle }}</span>
                          <span v-else>Chưa kết nối</span>
                        </VListItemSubtitle>

                        <template #append>
                          <VBtn
                            :icon="soc.connected ? 'ri-delete-bin-line' : 'ri-link'"
                            :color="soc.connected ? 'error' : 'secondary'"
                            variant="tonal"
                            size="small"
                            rounded
                            @click="toggleSocialConnection(soc.key)"
                          />
                        </template>
                      </VListItem>
                    </VList>
                  </VCardText>
                </VCard>
              </VCol>
            </VRow>
          </VWindowItem>
        </VWindow>
      </VCol>
    </VRow>

    <!-- ================================================================= -->
    <!-- DIALOG CHỈNH SỬA THÔNG TIN NGƯỜI DÙNG (Chuẩn Materio 2 cột)       -->
    <!-- ================================================================= -->
    <VDialog v-model="isEditDialogOpen" max-width="820">
      <VCard class="rounded-lg pa-2">
        <VCardTitle class="d-flex align-center justify-space-between pb-1">
          <div>
            <h5 class="text-h5 font-weight-semibold">Chỉnh sửa thông tin người dùng</h5>
            <div class="text-body-2 text-medium-emphasis">
              Cập nhật hồ sơ chi tiết cho tài khoản {{ user?.fullName }}.
            </div>
          </div>
          <VBtn icon="ri-close-line" variant="text" size="small" @click="isEditDialogOpen = false" />
        </VCardTitle>

        <VCardText class="pt-4">
          <VRow>
            <VCol cols="12" sm="6">
              <VTextField v-model="editForm.fullName" label="Họ và tên *" variant="outlined" density="comfortable" />
            </VCol>
            <VCol cols="12" sm="6">
              <VTextField v-model="editForm.username" label="Tên đăng nhập" variant="outlined" density="comfortable" />
            </VCol>
            <VCol cols="12" sm="6">
              <VTextField v-model="editForm.email" label="Email công ty *" variant="outlined" density="comfortable" />
            </VCol>
            <VCol cols="12" sm="6">
              <VTextField v-model="editForm.phone" label="Số điện thoại" variant="outlined" density="comfortable" />
            </VCol>
            <VCol cols="12" sm="6">
              <VSelect
                v-model="editForm.role"
                label="Vai trò"
                :items="store.metadata.roles"
                item-title="label"
                item-value="value"
                variant="outlined"
                density="comfortable"
              />
            </VCol>
            <VCol cols="12" sm="6">
              <VSelect
                v-model="editForm.status"
                label="Trạng thái"
                :items="[
                  { value: 'ACTIVE', title: 'Đang hoạt động' },
                  { value: 'PENDING', title: 'Chờ kích hoạt' },
                  { value: 'INACTIVE', title: 'Tạm khóa' },
                  { value: 'SUSPENDED', title: 'Ngưng vĩnh viễn' },
                ]"
                variant="outlined"
                density="comfortable"
              />
            </VCol>
            <VCol cols="12" sm="6">
              <VSelect
                v-model="editForm.departmentId"
                label="Phòng ban"
                :items="store.metadata.departments"
                item-title="name"
                item-value="id"
                variant="outlined"
                density="comfortable"
              />
            </VCol>
            <VCol cols="12" sm="6">
              <VSelect
                v-model="editForm.positionId"
                label="Chức vụ"
                :items="store.metadata.positions"
                item-title="title"
                item-value="id"
                variant="outlined"
                density="comfortable"
              />
            </VCol>
            <VCol cols="12" sm="6">
              <VTextField v-model="editForm.taxId" label="Mã số thuế" variant="outlined" density="comfortable" />
            </VCol>
            <VCol cols="12" sm="6">
              <VTextField v-model="editForm.dateOfBirth" label="Ngày sinh" type="date" variant="outlined" density="comfortable" />
            </VCol>
            <VCol cols="12" sm="6">
              <VTextField v-model="editForm.language" label="Ngôn ngữ" variant="outlined" density="comfortable" />
            </VCol>
            <VCol cols="12" sm="6">
              <VTextField v-model="editForm.country" label="Quốc gia" variant="outlined" density="comfortable" />
            </VCol>
            <VCol cols="12">
              <VTextField v-model="editForm.address" label="Địa chỉ liên hệ" variant="outlined" density="comfortable" />
            </VCol>
          </VRow>
        </VCardText>

        <VCardActions class="justify-center gap-3 pb-4">
          <VBtn color="primary" variant="flat" :loading="isSavingEdit" @click="handleSaveEdit">
            Lưu thay đổi
          </VBtn>
          <VBtn variant="outlined" color="secondary" @click="isEditDialogOpen = false">
            Hủy bỏ
          </VBtn>
        </VCardActions>
      </VCard>
    </VDialog>

    <!-- ================================================================= -->
    <!-- DIALOG ĐIỀU CHỈNH VAI TRÒ & PHẠM VI (Chuẩn Upgrade Plan Materio)  -->
    <!-- ================================================================= -->
    <VDialog v-model="isUpgradeRoleDialogOpen" max-width="580">
      <VCard class="rounded-lg pa-2">
        <VCardTitle class="d-flex align-center justify-space-between">
          <span class="text-h6 font-weight-semibold">Điều chỉnh phân quyền</span>
          <VBtn icon="ri-close-line" variant="text" size="small" @click="isUpgradeRoleDialogOpen = false" />
        </VCardTitle>
        <VCardText>
          <p class="text-body-2 text-medium-emphasis mb-4">
            Chọn vai trò và phạm vi truy cập dữ liệu mới cho tài khoản <strong>{{ user?.fullName }}</strong>.
          </p>
          <VSelect
            v-model="selectedUpgradeRole"
            label="Vai trò hệ thống"
            :items="store.metadata.roles"
            item-title="label"
            item-value="value"
            variant="outlined"
            density="comfortable"
            class="mb-4"
          />
          <VSelect
            v-model="selectedUpgradeScope"
            label="Phạm vi truy cập dữ liệu"
            :items="[
              { value: 'ALL', title: 'Toàn hệ thống' },
              { value: 'DEPARTMENT', title: 'Theo phòng ban' },
              { value: 'ASSIGNED', title: 'Dữ liệu được giao' },
            ]"
            variant="outlined"
            density="comfortable"
          />
        </VCardText>
        <VCardActions class="justify-end gap-2 px-4 pb-3">
          <VBtn variant="outlined" color="secondary" @click="isUpgradeRoleDialogOpen = false">
            Hủy
          </VBtn>
          <VBtn color="primary" variant="flat" :loading="isSavingUpgrade" @click="handleSaveUpgradeRole">
            Cập nhật
          </VBtn>
        </VCardActions>
      </VCard>
    </VDialog>

    <!-- Thông báo Toast -->
    <VSnackbar v-model="toast.show" :color="toast.color" location="top" :timeout="3500">
      {{ toast.text }}
    </VSnackbar>
  </div>
</template>

<style scoped>
.user-view-page {
  padding: 4px 0 24px;
}

.table-header-row {
  background-color: rgba(var(--v-theme-on-surface), 0.04);
}

.plan-card-bordered {
  border: 2px solid rgb(var(--v-theme-primary)) !important;
}

.plan-feature-list {
  padding-inline-start: 1.2rem;
}

.plan-feature-list li::marker {
  color: rgb(var(--v-theme-primary));
}

.bio-detail-list :deep(.v-list-item) {
  min-height: 28px !important;
}

.user-view-tabs :deep(.v-tab) {
  text-transform: none;
  font-weight: 500;
  letter-spacing: 0;
}

.user-view-tabs :deep(.v-tab--selected) {
  background-color: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary)) !important;
}

.user-view-tabs :deep(.v-tabs-slider) {
  display: none;
}

.gap-1 { gap: 4px; }
.gap-2 { gap: 8px; }
.gap-3 { gap: 12px; }
.gap-6 { gap: 24px; }
</style>
