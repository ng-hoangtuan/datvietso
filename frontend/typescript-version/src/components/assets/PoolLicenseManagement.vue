<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  useAssetStore,
  POOL_STATUS_LABEL,
  POOL_STATUS_COLOR,
  LIC_REQ_STATUS_LABEL,
  LIC_REQ_STATUS_COLOR,
  type LicenseRequestItem,
  type PoolKeyDetail,
} from '@/stores/useAssetStore'
import { usePermissionStore } from '@/stores/usePermissionStore'
import { appConfirm, appPrompt, appAlert } from '@/composables/useAppDialog'

const props = withDefaults(
  defineProps<{
    view?: 'requests' | 'keys' | 'customers'
  }>(),
  {
    view: 'requests',
  },
)

const store = useAssetStore()
const permStore = usePermissionStore()

const reqFilterStatus = ref('ALL')
const keyFilterStatus = ref('ALL')
const selectedCustomerId = ref('')

// Dialog states
const directDispatchOpen = ref(false)
const assignMemberOpen = ref(false)
const allocateKeyOpen = ref(false)
const reassignOpen = ref(false)
const importKeysOpen = ref(false)
const createRequestOpen = ref(false)
const viewKeyOpen = ref(false)
const requestDetailsOpen = ref(false)
const keyDetailsOpen = ref(false)

// Active targets for dialogs
const targetRequest = ref<LicenseRequestItem | null>(null)
const selectedRequestDetail = ref<LicenseRequestItem | null>(null)
const selectedKeyDetail = ref<PoolKeyDetail | null>(null)
const revealedKeyData = ref<{ key: string; masked: string; licenseName: string } | null>(null)

const openRequestDetails = (req: LicenseRequestItem) => {
  selectedRequestDetail.value = req
  requestDetailsOpen.value = true
}

const openKeyDetails = (k: PoolKeyDetail) => {
  selectedKeyDetail.value = k
  keyDetailsOpen.value = true
}

// Form states
const dispatchForm = ref({
  customerId: '',
  memberId: '',
  digitalAssetId: '',
  keyId: '',
  note: '',
})

const assignForm = ref({
  memberId: '',
  note: '',
})

const allocateForm = ref({
  digitalAssetId: '',
  keyId: '',
})

const reassignForm = ref({
  newMemberId: '',
  reason: '',
})

const importForm = ref({
  digitalAssetId: '',
  rawKeys: '',
  label: '',
})

const createReqForm = ref({
  customerId: '',
  digitalAssetId: '',
  requestType: 'NEW',
  note: '',
})

const isSubmitting = ref(false)

onMounted(async () => {
  await Promise.all([
    store.fetchPoolSummary(),
    store.fetchPoolKeys(),
    store.fetchLicenseRequests(),
    store.fetchLicenseHelpers(),
  ])
  if (store.crmCustomersList.length > 0 && !selectedCustomerId.value) {
    selectedCustomerId.value = store.crmCustomersList[0].id
  }
})

watch(
  () => store.crmCustomersList,
  list => {
    if (list.length > 0 && !selectedCustomerId.value) {
      selectedCustomerId.value = list[0].id
    }
  },
)

const dmy = (d?: string | null) => (d ? new Date(d).toLocaleDateString('vi-VN') : '—')

// Danh sách Key Available theo digitalAssetId đã chọn
const availableKeysForAllocation = computed(() => {
  const assetId = allocateForm.value.digitalAssetId || dispatchForm.value.digitalAssetId
  if (!assetId) return []
  return store.poolKeys.filter(
    k => k.digitalAssetId === assetId && k.status === 'Available',
  )
})

// Mở Dialog Kịch bản B (Admin điều phối gộp)
const openDirectDispatch = () => {
  dispatchForm.value = {
    customerId: store.crmCustomersList[0]?.id || '',
    memberId: store.itMembers[0]?.id || '',
    digitalAssetId: store.digitalAssets.find(d => d.fulfillmentMethod === 'discrete_key_pool')?.id || '',
    keyId: '',
    note: '',
  }
  directDispatchOpen.value = true
}

const submitDirectDispatch = async () => {
  if (!dispatchForm.value.customerId || !dispatchForm.value.memberId || !dispatchForm.value.digitalAssetId || !dispatchForm.value.keyId) {
    store.lastError = 'Vui lòng chọn đầy đủ Khách hàng, IT Member, và Key từ Pool'
    return
  }
  isSubmitting.value = true
  try {
    const ok = await store.directDispatchLicense(dispatchForm.value)
    if (ok) directDispatchOpen.value = false
  }
  finally {
    isSubmitting.value = false
  }
}

// Mở Dialog Kịch bản A — Phân công IT Member
const openAssignMember = (req: LicenseRequestItem) => {
  targetRequest.value = req
  assignForm.value = {
    memberId: store.itMembers[0]?.id || '',
    note: '',
  }
  assignMemberOpen.value = true
}

const submitAssignMember = async () => {
  if (!targetRequest.value || !assignForm.value.memberId) return
  isSubmitting.value = true
  try {
    const ok = await store.assignMemberToRequest(
      targetRequest.value.id,
      assignForm.value.memberId,
      assignForm.value.note,
    )
    if (ok) assignMemberOpen.value = false
  }
  finally {
    isSubmitting.value = false
  }
}

// Mở Dialog Kịch bản A — Admin xuất Key từ Pool
const openAllocateKey = (req: LicenseRequestItem) => {
  targetRequest.value = req
  allocateForm.value = {
    digitalAssetId: req.digitalAssetId || store.digitalAssets.find(d => d.fulfillmentMethod === 'discrete_key_pool')?.id || '',
    keyId: '',
  }
  allocateKeyOpen.value = true
}

const submitAllocateKey = async () => {
  if (!targetRequest.value || !allocateForm.value.digitalAssetId || !allocateForm.value.keyId) {
    store.lastError = 'Vui lòng chọn Key khả dụng từ Pool'
    return
  }
  isSubmitting.value = true
  try {
    const ok = await store.allocateKeyToRequest(
      targetRequest.value.id,
      allocateForm.value.digitalAssetId,
      allocateForm.value.keyId,
    )
    if (ok) allocateKeyOpen.value = false
  }
  finally {
    isSubmitting.value = false
  }
}

// Mở Dialog Điều chuyển nhân sự (Re-assign)
const openReassign = (req: LicenseRequestItem) => {
  targetRequest.value = req
  const otherMember = store.itMembers.find(m => m.id !== req.assignedMemberId)
  reassignForm.value = {
    newMemberId: otherMember?.id || '',
    reason: '',
  }
  reassignOpen.value = true
}

const submitReassign = async () => {
  if (!targetRequest.value || !reassignForm.value.newMemberId) return
  isSubmitting.value = true
  try {
    const ok = await store.reassignMember(
      targetRequest.value.id,
      reassignForm.value.newMemberId,
      reassignForm.value.reason,
    )
    if (ok) reassignOpen.value = false
  }
  finally {
    isSubmitting.value = false
  }
}

// IT Member xác nhận kích hoạt
const handleActivate = async (req: LicenseRequestItem) => {
  const confirmed = await appConfirm({
    title: 'Xác nhận kích hoạt License',
    message: `Xác nhận bạn đã kích hoạt và đối soát thành công bản quyền "${req.licenseName}" cho khách hàng "${req.customerName}"?`,
    confirmText: 'Xác nhận kích hoạt',
    cancelText: 'Hủy bỏ',
    color: 'success',
    icon: 'ri-checkbox-circle-line',
  })
  if (!confirmed) return
  isSubmitting.value = true
  try {
    const ok = await store.activateLicense(req.id)
    if (!ok && store.lastError) {
      await appAlert({
        title: 'Không thể kích hoạt License',
        message: store.lastError,
        color: 'error',
        icon: 'ri-error-warning-line',
      })
    }
  }
  catch (e: any) {
    await appAlert({
      title: 'Lỗi kích hoạt License',
      message: e?.message || 'Lỗi kích hoạt license',
      color: 'error',
      icon: 'ri-error-warning-line',
    })
  }
  finally {
    isSubmitting.value = false
  }
}

// Admin thu hồi Key về Pool (Returned -> Available)
const handleReturnKey = async (req: LicenseRequestItem) => {
  const reason = await appPrompt({
    title: `Thu hồi Key về kho Pool [${req.code}]`,
    message: `Nhập lý do thu hồi Key của khách hàng "${req.customerName}" về kho Pool:`,
    inputLabel: 'Lý do thu hồi',
    defaultValue: 'Khách hàng hủy yêu cầu / cấp nhầm loại key',
    suggestions: [
      'Khách hàng hủy yêu cầu / cấp nhầm loại key',
      'Khách hàng đổi gói bản quyền khác',
      'Điều phối lại sang dự án khác',
    ],
    confirmText: 'Thu hồi về Pool',
    cancelText: 'Hủy bỏ',
    color: 'warning',
    icon: 'ri-arrow-go-back-line',
    required: true,
  })
  if (reason === null) return
  isSubmitting.value = true
  try {
    await store.returnKeyToPool(req.id, reason)
  }
  finally {
    isSubmitting.value = false
  }
}

// Giải mã xem Key thật (IT Member / Admin)
const handleRevealKey = async (req: LicenseRequestItem) => {
  isSubmitting.value = true
  try {
    const res = await store.revealRequestSecret(req.id)
    if (res) {
      revealedKeyData.value = res
      viewKeyOpen.value = true
    }
  }
  finally {
    isSubmitting.value = false
  }
}

// Admin mở dialog nhập Key vào Pool
const openImportKeys = () => {
  importForm.value = {
    digitalAssetId: store.digitalAssets.find(d => d.fulfillmentMethod === 'discrete_key_pool')?.id || '',
    rawKeys: '',
    label: '',
  }
  importKeysOpen.value = true
}

const submitImportKeys = async () => {
  if (!importForm.value.digitalAssetId || !importForm.value.rawKeys.trim()) {
    store.lastError = 'Vui lòng chọn sản phẩm và nhập danh sách Key'
    return
  }
  const keys = importForm.value.rawKeys.split('\n').map(k => k.trim()).filter(Boolean)
  if (keys.length === 0) return
  isSubmitting.value = true
  try {
    const ok = await store.importPoolKeys(importForm.value.digitalAssetId, keys, importForm.value.label)
    if (ok) importKeysOpen.value = false
  }
  finally {
    isSubmitting.value = false
  }
}

// Tạo yêu cầu mới
const openCreateRequest = () => {
  createReqForm.value = {
    customerId: store.crmCustomersList[0]?.id || '',
    digitalAssetId: '',
    requestType: 'NEW',
    note: '',
  }
  createRequestOpen.value = true
}

const submitCreateRequest = async () => {
  if (!createReqForm.value.customerId) {
    store.lastError = 'Vui lòng chọn khách hàng'
    return
  }
  isSubmitting.value = true
  try {
    const res = await store.createLicenseRequest(createReqForm.value)
    if (res) createRequestOpen.value = false
  }
  finally {
    isSubmitting.value = false
  }
}

// Lọc danh sách requests
const filteredRequests = computed(() => {
  let list = [...store.licenseRequests]
  if (reqFilterStatus.value !== 'ALL') {
    list = list.filter(r => r.status === reqFilterStatus.value)
  }
  return list
})

// Lọc danh sách keys
const filteredKeys = computed(() => {
  let list = [...store.poolKeys]
  if (keyFilterStatus.value !== 'ALL') {
    list = list.filter(k => k.status === keyFilterStatus.value)
  }
  return list
})

// Khách hàng đang chọn ở tab Customers
const selectedCustomer = computed(() =>
  store.crmCustomersList.find(c => c.id === selectedCustomerId.value) || null,
)

// Các bản quyền của khách hàng đang chọn
const customerLicenses = computed(() => {
  if (!selectedCustomerId.value) return []
  const selCust = selectedCustomer.value
  const selName = (selCust?.name || '').toLowerCase().trim()

  return store.poolKeys.filter(k => {
    const isStatusMatch = ['Allocated', 'Active'].includes(k.status)
    if (!isStatusMatch) return false

    // 1. So khớp trực tiếp theo ID khách hàng
    if (k.customerId && String(k.customerId) === String(selectedCustomerId.value)) return true

    // 2. Fallback: So khớp linh hoạt theo tên doanh nghiệp (đảm bảo hiển thị ngay cả khi ID lệch do tái nạp dữ liệu)
    if (k.customerName && selName) {
      const kName = k.customerName.toLowerCase().trim()
      if (kName === selName || kName.includes(selName) || selName.includes(kName)) return true
    }

    return false
  })
})

defineExpose({
  openDirectDispatch,
  openImportKeys,
  openCreateRequest,
})
</script>

<template>
  <div class="pool-license-management">
    <!-- ================================================================= -->
    <!-- PHẦN 1: YÊU CẦU & ĐIỀU PHỐI CẤP PHÁT (WORKFLOW)                  -->
    <!-- ================================================================= -->
    <div v-if="view === 'requests'">
      <!-- Thanh lọc trạng thái độc lập, rộng rãi, không bị đè chữ (Compact) -->
      <div
        class="filter-toolbar d-flex align-center justify-space-between flex-wrap gap-2 py-1 px-3 mb-2 rounded-lg bg-surface border">
        <div class="d-flex align-center flex-wrap gap-1">
          <span class="text-caption font-weight-bold text-uppercase text-medium-emphasis mr-1" style="font-size: 11px;">
            <v-icon icon="ri-filter-3-line" size="13" class="mr-1" />
            Lọc trạng thái:
          </span>
          <v-chip-group v-model="reqFilterStatus" mandatory selected-class="text-primary font-weight-bold">
            <v-chip value="ALL" size="x-small" filter variant="tonal">
              Tất cả ({{ store.licenseRequests.length }})
            </v-chip>
            <v-chip value="PENDING_ASSIGNMENT" size="x-small" filter color="secondary" variant="tonal">
              Chờ chỉ định IT
            </v-chip>
            <v-chip value="ASSIGNED_MEMBER" size="x-small" filter color="warning" variant="tonal">
              Chờ Admin cấp Key
            </v-chip>
            <v-chip value="KEY_ALLOCATED" size="x-small" filter color="info" variant="tonal">
              Đã cấp Key (Chờ kích hoạt)
            </v-chip>
            <v-chip value="ACTIVE" size="x-small" filter color="success" variant="tonal">
              Đã kích hoạt
            </v-chip>
            <v-chip value="RETURNED" size="x-small" filter color="secondary" variant="tonal">
              Đã thu hồi về Pool
            </v-chip>
          </v-chip-group>
        </div>

        <v-btn size="x-small" variant="outlined" color="primary" prepend-icon="ri-refresh-line"
          :loading="store.isLoading" @click="store.fetchLicenseRequests()">
          Làm mới
        </v-btn>
      </div>

      <!-- Bảng danh sách Yêu cầu & Cấp phát (Tối giản & Đầy đủ thông tin chung) -->
      <v-card variant="outlined" class="rounded-lg overflow-hidden">
        <v-table hover density="compact" class="compact-license-table">
          <thead>
            <tr>
              <th class="font-weight-bold" style="width: 140px;">Mã yêu cầu</th>
              <th class="font-weight-bold">Khách hàng</th>
              <th class="font-weight-bold">Bản quyền phần mềm</th>
              <th class="font-weight-bold">IT Member phụ trách</th>
              <th class="font-weight-bold text-center" style="width: 150px;">Trạng thái</th>
              <th class="font-weight-bold text-right" style="width: 190px;">Hành động</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in filteredRequests" :key="r.id">
              <td>
                <span class="font-weight-bold text-primary font-mono text-body-2">{{ r.code }}</span>
                <div v-if="r.scenario === 'SCENARIO_B'" class="text-caption text-primary font-weight-medium">
                  Kịch bản B (Gộp)
                </div>
              </td>
              <td>
                <div class="font-weight-medium text-body-2 text-truncate" style="max-width: 220px;"
                  :title="r.customerName">
                  {{ r.customerName }}
                </div>
                <div class="text-caption text-medium-emphasis">{{ r.customerCode || 'Khách hàng' }}</div>
              </td>
              <td>
                <div class="font-weight-medium text-truncate" style="max-width: 220px;" :title="r.licenseName">
                  {{ r.licenseName }}
                </div>
                <v-chip size="x-small" :color="r.requestType === 'NEW' ? 'primary' : 'warning'" class="mt-1"
                  style="height: 18px;">
                  {{ r.requestType === 'NEW' ? 'Cấp mới' : r.requestType === 'RENEW' ? 'Gia hạn' : 'Thu hồi' }}
                </v-chip>
              </td>
              <td>
                <div v-if="r.assignedMemberName" class="d-flex align-center gap-1 font-weight-medium">
                  <v-icon icon="ri-user-star-line" size="14" color="primary" />
                  {{ r.assignedMemberName }}
                </div>
                <span v-else class="text-caption text-error font-italic">Chưa chỉ định</span>
              </td>
              <td class="text-center">
                <v-chip size="small" :color="LIC_REQ_STATUS_COLOR[r.status] || 'secondary'" variant="flat"
                  class="font-weight-medium">
                  {{ LIC_REQ_STATUS_LABEL[r.status] || r.status }}
                </v-chip>
              </td>
              <td class="text-right">
                <div class="d-flex align-center justify-end gap-1">
                  <!-- Nút Chi tiết chính -->
                  <v-btn size="small" color="primary" variant="tonal" prepend-icon="ri-file-list-3-line"
                    @click="openRequestDetails(r)">
                    Chi tiết
                  </v-btn>

                  <!-- Nút hành động nhanh theo ngữ cảnh -->
                  <v-btn
                    v-if="(store.isITLead || store.isAdmin || permStore.hasPermission('license.assign_staff')) && r.status === 'PENDING_ASSIGNMENT'"
                    size="small" color="primary" variant="flat" @click="openAssignMember(r)">
                    Chỉ định
                  </v-btn>

                  <v-btn
                    v-else-if="(store.isAdmin || permStore.hasPermission('license.allocate_key')) && r.status === 'ASSIGNED_MEMBER'"
                    size="small" color="primary" variant="flat" @click="openAllocateKey(r)">
                    Xuất Key
                  </v-btn>

                  <v-btn
                    v-else-if="r.status === 'KEY_ALLOCATED' && (store.isAdmin || permStore.hasPermission('license.execute') || (store.isITMember && r.assignedMemberId === store.currentUser.id))"
                    size="small" color="success" variant="flat" @click="handleActivate(r)">
                    Kích hoạt
                  </v-btn>
                </div>
              </td>
            </tr>
            <tr v-if="filteredRequests.length === 0">
              <td colspan="6" class="text-center py-8 text-medium-emphasis">
                <v-icon icon="ri-inbox-line" size="32" class="mb-1 text-disabled" />
                <div>Không có yêu cầu cấp phát nào trong danh mục này.</div>
              </td>
            </tr>
          </tbody>
        </v-table>
      </v-card>
    </div>

    <!-- ================================================================= -->
    <!-- PHẦN 2: KHO KEY TRONG POOL (POOL INVENTORY - TỐI GIẢN)             -->
    <!-- ================================================================= -->
    <div v-else-if="view === 'keys'">
      <div
        class="filter-toolbar d-flex align-center justify-space-between flex-wrap gap-2 py-1 px-3 mb-2 rounded-lg bg-surface border">
        <div class="d-flex align-center flex-wrap gap-1">
          <span class="text-caption font-weight-bold text-uppercase text-medium-emphasis mr-1" style="font-size: 11px;">
            <v-icon icon="ri-filter-3-line" size="13" class="mr-1" />
            Lọc tình trạng:
          </span>
          <v-chip-group v-model="keyFilterStatus" mandatory selected-class="text-primary font-weight-bold">
            <v-chip value="ALL" size="x-small" filter variant="tonal">Tất cả ({{ store.poolKeys.length }})</v-chip>
            <v-chip value="Available" size="x-small" filter color="success" variant="tonal">Khả dụng
              (Available)</v-chip>
            <v-chip value="Allocated" size="x-small" filter color="warning" variant="tonal">Đã cấp IT
              (Allocated)</v-chip>
            <v-chip value="Active" size="x-small" filter color="primary" variant="tonal">Đang dùng (Active)</v-chip>
            <v-chip value="Returned" size="x-small" filter color="info" variant="tonal">Đã thu hồi (Returned)</v-chip>
          </v-chip-group>
        </div>

        <v-btn size="x-small" variant="outlined" color="primary" prepend-icon="ri-refresh-line"
          :loading="store.isLoading" @click="store.fetchPoolKeys()">
          Làm mới kho
        </v-btn>
      </div>

      <v-card variant="outlined" class="rounded-lg overflow-hidden">
        <v-table hover density="compact" class="compact-license-table">
          <thead>
            <tr>
              <th class="font-weight-bold">Sản phẩm Bản quyền</th>
              <th class="font-weight-bold">Nhãn / Vỏ hộp</th>
              <th class="font-weight-bold text-center">Tình trạng vòng đời</th>
              <th class="font-weight-bold">Khách hàng sử dụng</th>
              <th class="font-weight-bold">IT Member phụ trách</th>
              <th class="font-weight-bold text-right" style="width: 110px;">Hành động</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="k in filteredKeys" :key="k.keyId">
              <td>
                <div class="font-weight-bold text-body-2 text-truncate" style="max-width: 250px;"
                  :title="k.digitalAssetName">
                  {{ k.digitalAssetName }}
                </div>
                <div class="text-caption text-medium-emphasis">{{ k.provider }}</div>
              </td>
              <td>
                <span class="text-caption font-weight-medium">{{ k.label || 'Key điện tử' }}</span>
              </td>
              <td class="text-center">
                <v-chip size="small" :color="POOL_STATUS_COLOR[k.status] || 'secondary'" variant="flat"
                  class="font-weight-medium">
                  {{ POOL_STATUS_LABEL[k.status] || k.status }}
                </v-chip>
              </td>
              <td>
                <span v-if="k.customerName" class="font-weight-medium text-body-2 text-truncate d-inline-block"
                  style="max-width: 200px;" :title="k.customerName">
                  {{ k.customerName }}
                </span>
                <span v-else class="text-caption text-medium-emphasis">—</span>
              </td>
              <td>
                <div v-if="k.assignedToMemberName" class="d-flex align-center gap-1 font-weight-medium">
                  <v-icon icon="ri-user-star-line" size="14" color="primary" />
                  {{ k.assignedToMemberName }}
                </div>
                <span v-else class="text-caption text-medium-emphasis">—</span>
              </td>
              <td class="text-right">
                <v-btn size="small" color="primary" variant="tonal" prepend-icon="ri-information-line"
                  @click="openKeyDetails(k)">
                  Chi tiết
                </v-btn>
              </td>
            </tr>
            <tr v-if="filteredKeys.length === 0">
              <td colspan="6" class="text-center py-8 text-medium-emphasis">
                <v-icon icon="ri-key-line" size="32" class="mb-1 text-disabled" />
                <div>Không tìm thấy Key nào phù hợp với bộ lọc hiện tại.</div>
              </td>
            </tr>
          </tbody>
        </v-table>
      </v-card>
    </div>

    <!-- ================================================================= -->
    <!-- PHẦN 3: BẢN QUYỀN THEO KHÁCH HÀNG (CRM CUSTOMERS LOOKUP)          -->
    <!-- ================================================================= -->
    <div v-else-if="view === 'customers'">
      <!-- Chọn khách hàng để xem chi tiết -->
      <v-row class="mb-4">
        <v-col cols="12" md="6">
          <v-select v-model="selectedCustomerId" :items="store.crmCustomersList" item-title="name" item-value="id"
            label="Chọn Doanh nghiệp / Khách hàng" prepend-inner-icon="ri-building-line" density="comfortable"
            variant="outlined" hide-details />
        </v-col>
        <v-col cols="12" md="6">
          <v-card v-if="selectedCustomer" variant="tonal" color="primary"
            class="pa-3 rounded-lg d-flex align-center justify-space-between">
            <div>
              <div class="font-weight-bold">{{ selectedCustomer.name }} ({{ selectedCustomer.code }})</div>
              <div class="text-caption text-medium-emphasis">
                Người liên hệ: {{ selectedCustomer.contactName || 'Chưa cập nhật' }} · ĐT: {{ selectedCustomer.phone ||
                '—' }} · Email: {{ selectedCustomer.email || '—' }}
              </div>
            </div>
            <v-chip size="small" color="primary" variant="flat">
              {{ customerLicenses.length }} License đang sở hữu
            </v-chip>
          </v-card>
        </v-col>
      </v-row>

      <!-- Danh sách Bản quyền của khách hàng -->
      <v-card variant="outlined" class="rounded-lg mb-2">
        <v-card-title class="font-weight-bold d-flex align-center gap-2 py-2 px-3 border-b text-subtitle-2">
          <v-icon icon="ri-shield-check-line" color="success" size="18" />
          Danh sách License & Key bản quyền khách hàng đang sử dụng
        </v-card-title>
        <v-table hover density="compact" class="compact-license-table">
          <thead>
            <tr>
              <th class="font-weight-bold">Bản quyền phần mềm</th>
              <th class="font-weight-bold">Nhà cung cấp</th>
              <th class="font-weight-bold">Tình trạng</th>
              <th class="font-weight-bold">IT Member phụ trách</th>
              <th class="font-weight-bold">Ngày cấp</th>
              <th class="font-weight-bold">Ngày hết hạn</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="lic in customerLicenses" :key="lic.keyId">
              <td>
                <div class="font-weight-bold text-body-2">{{ lic.digitalAssetName }}</div>
                <div class="text-caption text-medium-emphasis">{{ lic.label || 'Bản quyền số' }}</div>
              </td>
              <td>{{ lic.provider }}</td>
              <td>
                <v-chip size="small" :color="POOL_STATUS_COLOR[lic.status] || 'secondary'" variant="flat">
                  {{ POOL_STATUS_LABEL[lic.status] || lic.status }}
                </v-chip>
              </td>
              <td>
                <div v-if="lic.assignedToMemberName" class="d-flex align-center gap-1 font-weight-medium">
                  <v-icon icon="ri-user-star-line" size="14" color="primary" />
                  {{ lic.assignedToMemberName }}
                </div>
                <span v-else class="text-caption text-medium-emphasis">—</span>
              </td>
              <td>{{ dmy(lic.allocatedAt) }}</td>
              <td>{{ dmy(lic.expiryDate) }}</td>
            </tr>
            <tr v-if="customerLicenses.length === 0">
              <td colspan="6" class="text-center py-8 text-medium-emphasis">
                <v-icon icon="ri-shield-line" size="32" class="mb-1 text-disabled" />
                <div>Khách hàng này chưa có license nào được kích hoạt hoặc đang cấp.</div>
              </td>
            </tr>
          </tbody>
        </v-table>
      </v-card>
    </div>

    <!-- ================================================================= -->
    <!-- DIALOGS NGHIỆP VỤ (DOCS/ASSETS.MD)                                -->
    <!-- ================================================================= -->

    <!-- DIALOG 1: KỊCH BẢN B — ADMIN ĐIỀU PHỐI TRỰC TIẾP (GỘP THAO TÁC) -->
    <v-dialog v-model="directDispatchOpen" max-width="760" persistent>
      <v-card class="pa-2">
        <v-card-title class="d-flex align-center justify-space-between">
          <span class="font-weight-bold">Điều phối License trực tiếp (Kịch bản B)</span>
          <v-btn icon="ri-close-line" variant="text" size="small" @click="directDispatchOpen = false" />
        </v-card-title>
        <v-card-subtitle class="text-caption">
          Dành riêng cho Admin khi cần xử lý khẩn cấp: vừa chọn Khách hàng, vừa chỉ định IT Member, vừa xuất Key từ Pool
          trên cùng một màn hình.
        </v-card-subtitle>
        <v-card-text>
          <v-select v-model="dispatchForm.customerId" :items="store.crmCustomersList" item-title="name" item-value="id"
            label="Chọn Khách hàng doanh nghiệp" class="mb-3" />

          <v-select v-model="dispatchForm.memberId" :items="store.itMembers" item-title="name" item-value="id"
            label="Chỉ định IT Member phụ trách" class="mb-3" />

          <v-select v-model="dispatchForm.digitalAssetId"
            :items="store.digitalAssets.filter(d => d.fulfillmentMethod === 'discrete_key_pool')" item-title="name"
            item-value="id" label="Chọn Sản phẩm Bản quyền từ Kho" class="mb-3" />

          <v-select v-model="dispatchForm.keyId" :items="availableKeysForAllocation" item-title="label"
            item-value="keyId" label="Chọn Key Khả dụng (Available) từ Pool"
            :disabled="!dispatchForm.digitalAssetId || availableKeysForAllocation.length === 0"
            :hint="availableKeysForAllocation.length === 0 ? 'Không có key khả dụng trong kho sản phẩm này' : `Có ${availableKeysForAllocation.length} key khả dụng`"
            persistent-hint class="mb-3" />

          <v-textarea v-model="dispatchForm.note" label="Ghi chú điều phối" rows="2"
            placeholder="Nội dung yêu cầu, mục đích sử dụng..." />
        </v-card-text>
        <v-card-actions class="px-4 pb-3">
          <v-spacer />
          <v-btn variant="outlined" @click="directDispatchOpen = false">Hủy</v-btn>
          <v-btn color="primary" variant="flat" :loading="isSubmitting" @click="submitDirectDispatch">
            Xuất Key & Giao việc
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- DIALOG 2: KỊCH BẢN A — IT LEAD CHỈ ĐỊNH IT MEMBER PHỤ TRÁCH -->
    <v-dialog v-model="assignMemberOpen" max-width="640" persistent>
      <v-card class="pa-2">
        <v-card-title class="font-weight-bold">Chỉ định IT Member phụ trách (Kịch bản A)</v-card-title>
        <v-card-subtitle class="text-caption">
          Yêu cầu: {{ targetRequest?.code }} — Khách hàng: {{ targetRequest?.customerName }}
        </v-card-subtitle>
        <v-card-text>
          <v-select v-model="assignForm.memberId" :items="store.itMembers" item-title="name" item-value="id"
            label="Chọn nhân viên kỹ thuật (IT Member)" class="mb-3" />
          <v-textarea v-model="assignForm.note" label="Ghi chú / Đề xuất loại Key cho Admin" rows="3"
            placeholder="Gợi ý loại key cần cấp, lưu ý kỹ thuật..." />
        </v-card-text>
        <v-card-actions class="px-4 pb-3">
          <v-spacer />
          <v-btn variant="outlined" @click="assignMemberOpen = false">Hủy</v-btn>
          <v-btn color="primary" variant="flat" :loading="isSubmitting" @click="submitAssignMember">
            Xác nhận phân công
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- DIALOG 3: KỊCH BẢN A — ADMIN DUYỆT & XUẤT KEY TỪ POOL -->
    <v-dialog v-model="allocateKeyOpen" max-width="700" persistent>
      <v-card class="pa-2">
        <v-card-title class="font-weight-bold">Xuất Key từ Pool cho IT Member</v-card-title>
        <v-card-subtitle class="text-caption">
          Giao Key cho: {{ targetRequest?.assignedMemberName }} (Khách: {{ targetRequest?.customerName }})
        </v-card-subtitle>
        <v-card-text>
          <v-select v-model="allocateForm.digitalAssetId"
            :items="store.digitalAssets.filter(d => d.fulfillmentMethod === 'discrete_key_pool')" item-title="name"
            item-value="id" label="Sản phẩm Bản quyền" class="mb-3" />

          <v-select v-model="allocateForm.keyId" :items="availableKeysForAllocation" item-title="label"
            item-value="keyId" label="Chọn Key Khả dụng (Available) từ Pool"
            :disabled="availableKeysForAllocation.length === 0"
            :hint="availableKeysForAllocation.length === 0 ? 'Hết key khả dụng!' : `Còn ${availableKeysForAllocation.length} key khả dụng`"
            persistent-hint class="mb-3" />
        </v-card-text>
        <v-card-actions class="px-4 pb-3">
          <v-spacer />
          <v-btn variant="outlined" @click="allocateKeyOpen = false">Hủy</v-btn>
          <v-btn color="primary" variant="flat" :loading="isSubmitting" @click="submitAllocateKey">
            Xuất Key (Allocated)
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- DIALOG 4: ĐIỀU CHUYỂN NHÂN SỰ (RE-ASSIGN CHỐNG XUNG ĐỘT) -->
    <v-dialog v-model="reassignOpen" max-width="640" persistent>
      <v-card class="pa-2">
        <v-card-title class="font-weight-bold text-warning">Điều chuyển phụ trách (Re-assign)</v-card-title>
        <v-card-subtitle class="text-caption">
          Đang phụ trách: {{ targetRequest?.assignedMemberName }} -> Chuyển sang nhân sự mới
        </v-card-subtitle>
        <v-card-text>
          <v-alert type="warning" variant="tonal" density="compact" class="mb-3 text-caption">
            Hệ thống sẽ tự động cập nhật người phụ trách trên CRM và chuyển giao thẻ Kanban, đồng thời gửi thông báo
            realtime cho các bên liên quan.
          </v-alert>

          <v-select v-model="reassignForm.newMemberId" :items="store.itMembers" item-title="name" item-value="id"
            label="Chọn IT Member mới" class="mb-3" />

          <v-textarea v-model="reassignForm.reason" label="Lý do điều chuyển" rows="2"
            placeholder="Lý do bàn giao công việc..." />
        </v-card-text>
        <v-card-actions class="px-4 pb-3">
          <v-spacer />
          <v-btn variant="outlined" @click="reassignOpen = false">Hủy</v-btn>
          <v-btn color="warning" variant="flat" :loading="isSubmitting" @click="submitReassign">
            Xác nhận điều chuyển
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- DIALOG 5: ADMIN NHẬP KEY MỚI VÀO POOL -->
    <v-dialog v-model="importKeysOpen" max-width="740" persistent>
      <v-card class="pa-2">
        <v-card-title class="font-weight-bold">Nhập Key mới vào kho Pool</v-card-title>
        <v-card-text>
          <v-select v-model="importForm.digitalAssetId"
            :items="store.digitalAssets.filter(d => d.fulfillmentMethod === 'discrete_key_pool')" item-title="name"
            item-value="id" label="Chọn gói Bản quyền" class="mb-3" />

          <v-text-field v-model="importForm.label" label="Nhãn lô / Ghi chú hộp (ví dụ: Hộp đợt tháng 11)"
            class="mb-3" />

          <v-textarea v-model="importForm.rawKeys" label="Danh sách Key (Mỗi key một dòng)" rows="5" placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX
YYYYY-YYYYY-YYYYY-YYYYY-YYYYY" hint="Key sẽ được mã hóa chuẩn AES-256-GCM trước khi lưu vào cơ sở dữ liệu."
            persistent-hint />
        </v-card-text>
        <v-card-actions class="px-4 pb-3">
          <v-spacer />
          <v-btn variant="outlined" @click="importKeysOpen = false">Hủy</v-btn>
          <v-btn color="primary" variant="flat" :loading="isSubmitting" @click="submitImportKeys">
            Mã hóa & Nhập kho
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- DIALOG 6: TẠO YÊU CẦU MỚI TỪ KHÁCH HÀNG / SALES -->
    <v-dialog v-model="createRequestOpen" max-width="680" persistent>
      <v-card class="pa-2">
        <v-card-title class="font-weight-bold">Tạo Yêu cầu Cấp phát License</v-card-title>
        <v-card-text>
          <v-select v-model="createReqForm.customerId" :items="store.crmCustomersList" item-title="name" item-value="id"
            label="Khách hàng doanh nghiệp" class="mb-3" />

          <v-select v-model="createReqForm.digitalAssetId" :items="store.digitalAssets" item-title="name"
            item-value="id" label="Gói License yêu cầu (tùy chọn)" clearable class="mb-3" />

          <v-select v-model="createReqForm.requestType" :items="[
            { title: 'Cấp mới (NEW)', value: 'NEW' },
            { title: 'Gia hạn (RENEW)', value: 'RENEW' },
            { title: 'Thu hồi (REVOKE)', value: 'REVOKE' },
          ]" item-title="title" item-value="value" label="Loại yêu cầu" class="mb-3" />

          <v-textarea v-model="createReqForm.note" label="Mô tả nhu cầu / Ghi chú" rows="3"
            placeholder="Yêu cầu số lượng máy, bộ phận sử dụng..." />
        </v-card-text>
        <v-card-actions class="px-4 pb-3">
          <v-spacer />
          <v-btn variant="outlined" @click="createRequestOpen = false">Hủy</v-btn>
          <v-btn color="primary" variant="flat" :loading="isSubmitting" @click="submitCreateRequest">
            Gửi yêu cầu
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- DIALOG 7: GIẢI MÃ XEM KEY BẢN QUYỀN (IT MEMBER / ADMIN) -->
    <v-dialog v-model="viewKeyOpen" max-width="580">
      <v-card class="pa-2">
        <v-card-title class="d-flex align-center justify-space-between">
          <span class="font-weight-bold text-success">Key Bản Quyền Đã Giải Mã</span>
          <v-btn icon="ri-close-line" variant="text" size="small" @click="viewKeyOpen = false" />
        </v-card-title>
        <v-card-subtitle class="text-caption">
          {{ revealedKeyData?.licenseName }}
        </v-card-subtitle>
        <v-card-text class="pt-3">
          <v-alert type="info" variant="tonal" density="compact" class="mb-3 text-caption">
            Thao tác xem key đã được ghi lại trong nhật ký kiểm toán (Asset Audit Log) để đảm bảo an toàn thông tin.
          </v-alert>

          <div class="pa-3 bg-surface border rounded text-center">
            <div class="text-caption text-medium-emphasis mb-1">Product Key:</div>
            <div class="font-mono text-h6 font-weight-black text-primary select-all">
              {{ revealedKeyData?.key }}
            </div>
          </div>
        </v-card-text>
        <v-card-actions class="px-4 pb-3">
          <v-spacer />
          <v-btn color="primary" variant="flat" @click="viewKeyOpen = false">Đóng</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- DIALOG 8: XEM CHI TIẾT ĐẦY ĐỦ YÊU CẦU CẤP PHÁT (REQUEST DETAILS MODAL) -->
    <v-dialog v-model="requestDetailsOpen" max-width="820" scrollable>
      <v-card class="rounded-lg">
        <v-card-item class="py-3 px-4 border-b">
          <div class="d-flex align-center justify-space-between">
            <div class="d-flex align-center gap-2">
              <v-icon icon="ri-file-list-3-line" color="primary" size="22" />
              <v-card-title class="text-subtitle-1 font-weight-bold">
                Chi tiết Yêu cầu [{{ selectedRequestDetail?.code }}]
              </v-card-title>
              <v-chip v-if="selectedRequestDetail" size="x-small"
                :color="LIC_REQ_STATUS_COLOR[selectedRequestDetail.status] || 'secondary'" variant="flat"
                class="font-weight-bold ml-1">
                {{ LIC_REQ_STATUS_LABEL[selectedRequestDetail.status] || selectedRequestDetail.status }}
              </v-chip>
            </div>
            <v-btn icon size="x-small" variant="text" @click="requestDetailsOpen = false">
              <v-icon icon="ri-close-line" size="18" />
            </v-btn>
          </div>
        </v-card-item>

        <v-card-text class="pa-4" v-if="selectedRequestDetail">
          <!-- Section 1: Thông tin Khách hàng & Gói bản quyền -->
          <div class="mb-4">
            <div class="text-caption font-weight-bold text-uppercase text-disabled mb-2">
              Thông tin Khách hàng &amp; Gói License
            </div>
            <v-card variant="outlined" class="pa-3 rounded-lg bg-surface">
              <v-row dense>
                <v-col cols="12" sm="6">
                  <div class="text-caption text-medium-emphasis">Khách hàng:</div>
                  <div class="font-weight-bold text-body-2">{{ selectedRequestDetail.customerName }}</div>
                  <div class="text-caption text-disabled">Mã KH: {{ selectedRequestDetail.customerCode || '—' }}</div>
                </v-col>
                <v-col cols="12" sm="6">
                  <div class="text-caption text-medium-emphasis">Sản phẩm Bản quyền:</div>
                  <div class="font-weight-bold text-body-2 text-primary">{{ selectedRequestDetail.licenseName }}</div>
                  <v-chip size="x-small" :color="selectedRequestDetail.requestType === 'NEW' ? 'primary' : 'warning'" class="mt-1">
                    {{ selectedRequestDetail.requestType === 'NEW' ? 'Cấp mới' : (selectedRequestDetail.requestType === 'RENEW' ? 'Gia hạn' : 'Thu hồi') }}
                  </v-chip>
                </v-col>
                <v-col cols="12" class="mt-2" v-if="selectedRequestDetail.note">
                  <div class="text-caption text-medium-emphasis">Ghi chú yêu cầu:</div>
                  <div class="text-caption font-italic">{{ selectedRequestDetail.note }}</div>
                </v-col>
              </v-row>
            </v-card>
          </div>

          <!-- Section 2: Nhân sự phân công & Thực hiện -->
          <div class="mb-4">
            <div class="text-caption font-weight-bold text-uppercase text-disabled mb-2">
              Nhân sự &amp; Tiến trình xử lý
            </div>
            <v-card variant="outlined" class="pa-3 rounded-lg bg-surface">
              <v-row dense>
                <v-col cols="12" sm="6">
                  <div class="text-caption text-medium-emphasis">IT Member phụ trách:</div>
                  <div v-if="selectedRequestDetail.assignedMemberName"
                    class="d-flex align-center gap-1 font-weight-bold text-body-2 text-primary">
                    <v-icon icon="ri-user-star-line" size="16" />
                    {{ selectedRequestDetail.assignedMemberName }}
                  </div>
                  <span v-else class="text-caption text-error font-italic">Chưa chỉ định người phụ trách</span>
                </v-col>
                <v-col cols="12" sm="6">
                  <div class="text-caption text-medium-emphasis">Người phân công:</div>
                  <div v-if="selectedRequestDetail.assignedByName" class="font-weight-medium text-body-2">
                    {{ selectedRequestDetail.assignedByName }}
                    <span class="text-caption text-medium-emphasis">({{ selectedRequestDetail.assignedByRole || 'Điều phối' }})</span>
                  </div>
                  <span v-else class="text-caption text-medium-emphasis">—</span>
                </v-col>
                <v-col cols="12" class="mt-2"
                  v-if="selectedRequestDetail.reassignHistory && selectedRequestDetail.reassignHistory.length > 0">
                  <div class="text-caption text-warning font-weight-medium mb-1">
                    Lịch sử điều chuyển ({{ selectedRequestDetail.reassignHistory.length }} lần):
                  </div>
                  <div v-for="(h, idx) in selectedRequestDetail.reassignHistory" :key="idx"
                    class="text-caption text-medium-emphasis border-s pl-2 mb-1">
                    Từ {{ h.fromMemberName || 'IT cũ' }} sang <strong>{{ h.toMemberName }}</strong> — Lý do: "{{
                    h.reason }}" ({{ dmy(h.reassignedAt) }})
                  </div>
                </v-col>
              </v-row>
            </v-card>
          </div>

          <!-- Section 3: Thông tin Key & Bảo mật -->
          <div>
            <div class="text-caption font-weight-bold text-uppercase text-disabled mb-2">
              Key Bản quyền &amp; Kích hoạt
            </div>
            <v-card variant="outlined" class="pa-3 rounded-lg bg-surface">
              <v-row dense align="center">
                <v-col cols="12" sm="7">
                  <div class="text-caption text-medium-emphasis mb-1">Key được cấp:</div>
                  <div v-if="selectedRequestDetail.allocatedKeyMasked"
                    class="font-mono text-body-1 font-weight-bold text-success">
                    {{ selectedRequestDetail.allocatedKeyMasked }}
                  </div>
                  <span v-else class="text-caption text-medium-emphasis">Chưa xuất Key từ kho Pool</span>
                </v-col>
                <v-col cols="12" sm="5" class="text-right" v-if="selectedRequestDetail.allocatedKeyMasked">
                  <v-btn size="small" color="info" variant="tonal" prepend-icon="ri-eye-line"
                    @click="handleRevealKey(selectedRequestDetail)">
                    Xem Key đầy đủ
                  </v-btn>
                </v-col>
              </v-row>
            </v-card>
          </div>
        </v-card-text>

        <v-card-actions class="py-2 px-4 border-t d-flex flex-wrap justify-space-between gap-1">
          <!-- Actions nghiệp vụ bên trong modal -->
          <div class="d-flex flex-wrap gap-1">
            <v-btn
              v-if="(store.isITLead || store.isAdmin || permStore.hasPermission('license.assign_staff')) && selectedRequestDetail?.status === 'PENDING_ASSIGNMENT'"
              size="small" color="primary" variant="flat" prepend-icon="ri-user-add-line"
              @click="requestDetailsOpen = false; openAssignMember(selectedRequestDetail!)">
              Chỉ định IT
            </v-btn>

            <v-btn
              v-if="(store.isAdmin || permStore.hasPermission('license.allocate_key')) && selectedRequestDetail?.status === 'ASSIGNED_MEMBER'"
              size="small" color="primary" variant="flat" prepend-icon="ri-key-2-line"
              @click="requestDetailsOpen = false; openAllocateKey(selectedRequestDetail!)">
              Xuất Key từ Pool
            </v-btn>

            <v-btn
              v-if="selectedRequestDetail?.status === 'KEY_ALLOCATED' && (store.isAdmin || permStore.hasPermission('license.execute') || (store.isITMember && selectedRequestDetail?.assignedMemberId === store.currentUser.id))"
              size="small" color="success" variant="flat" prepend-icon="ri-checkbox-circle-line"
              @click="requestDetailsOpen = false; handleActivate(selectedRequestDetail!)">
              Xác nhận kích hoạt
            </v-btn>

            <v-btn
              v-if="(store.isAdmin || store.isITLead || permStore.hasPermission('license.assign_staff')) && ['ASSIGNED_MEMBER', 'KEY_ALLOCATED', 'ACTIVE'].includes(selectedRequestDetail?.status || '')"
              size="small" color="warning" variant="tonal" prepend-icon="ri-user-shared-line"
              @click="requestDetailsOpen = false; openReassign(selectedRequestDetail!)">
              Điều chuyển IT
            </v-btn>

            <v-btn
              v-if="(store.isAdmin || permStore.hasPermission('license.renew_revoke')) && selectedRequestDetail?.status === 'KEY_ALLOCATED'"
              size="small" color="error" variant="tonal" prepend-icon="ri-arrow-go-back-line"
              @click="requestDetailsOpen = false; handleReturnKey(selectedRequestDetail!)">
              Thu hồi về Pool
            </v-btn>
          </div>

          <v-btn variant="outlined" color="secondary" size="small" @click="requestDetailsOpen = false">
            Đóng
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- DIALOG 9: CHI TIẾT KEY TRONG POOL (POOL KEY DETAIL MODAL) -->
    <v-dialog v-model="keyDetailsOpen" max-width="720">
      <v-card class="rounded-lg" v-if="selectedKeyDetail">
        <v-card-item class="py-3 px-4 border-b">
          <div class="d-flex align-center justify-space-between">
            <div class="d-flex align-center gap-2">
              <v-icon icon="ri-key-2-line" color="primary" size="20" />
              <v-card-title class="text-subtitle-1 font-weight-bold">
                Chi tiết Key trong Pool
              </v-card-title>
            </div>
            <v-btn icon size="x-small" variant="text" @click="keyDetailsOpen = false">
              <v-icon icon="ri-close-line" size="18" />
            </v-btn>
          </div>
        </v-card-item>

        <v-card-text class="pa-4">
          <v-row dense>
            <v-col cols="12" class="mb-2">
              <div class="text-caption text-medium-emphasis">Sản phẩm Bản quyền:</div>
              <div class="font-weight-bold text-body-1 text-primary">{{ selectedKeyDetail.digitalAssetName }}</div>
              <div class="text-caption text-disabled">Nhà cung cấp: {{ selectedKeyDetail.provider }}</div>
            </v-col>

            <v-col cols="6" class="mb-2">
              <div class="text-caption text-medium-emphasis">Nhãn / Hộp:</div>
              <div class="font-weight-medium text-body-2">{{ selectedKeyDetail.label || 'Key điện tử' }}</div>
            </v-col>

            <v-col cols="6" class="mb-2">
              <div class="text-caption text-medium-emphasis">Vòng đời Key:</div>
              <v-chip size="small" :color="POOL_STATUS_COLOR[selectedKeyDetail.status] || 'secondary'" variant="flat"
                class="font-weight-bold mt-1">
                {{ POOL_STATUS_LABEL[selectedKeyDetail.status] || selectedKeyDetail.status }}
              </v-chip>
            </v-col>

            <v-col cols="12" class="mb-2">
              <div class="text-caption text-medium-emphasis">Khách hàng sử dụng:</div>
              <div class="font-weight-medium text-body-2">{{ selectedKeyDetail.customerName || 'Chưa cấp cho khách hàng nào' }}</div>
            </v-col>

            <v-col cols="6" class="mb-2">
              <div class="text-caption text-medium-emphasis">IT Member phụ trách:</div>
              <div class="font-weight-medium text-body-2">{{ selectedKeyDetail.assignedToMemberName || '—' }}</div>
            </v-col>

            <v-col cols="6" class="mb-2">
              <div class="text-caption text-medium-emphasis">Người xuất key:</div>
              <div class="font-weight-medium text-body-2">{{ selectedKeyDetail.assignedByName || '—' }}</div>
            </v-col>

            <v-col cols="6" class="mb-2">
              <div class="text-caption text-medium-emphasis">Thời gian cấp:</div>
              <div class="text-caption font-weight-medium">{{ selectedKeyDetail.allocatedAt ?
                dmy(selectedKeyDetail.allocatedAt) : '—' }}</div>
            </v-col>

            <v-col cols="6" class="mb-2">
              <div class="text-caption text-medium-emphasis">Hạn dùng (Expiry):</div>
              <div class="text-caption font-weight-medium">{{ selectedKeyDetail.expiryDate ?
                dmy(selectedKeyDetail.expiryDate) : 'Vĩnh viễn / Theo gói' }}</div>
            </v-col>
          </v-row>
        </v-card-text>

        <v-card-actions class="py-2 px-4 border-t d-flex justify-end">
          <v-btn variant="outlined" color="secondary" size="small" @click="keyDetailsOpen = false">
            Đóng
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.gap-1 {
  gap: 4px;
}

.gap-2 {
  gap: 8px;
}

.gap-3 {
  gap: 12px;
}

.font-mono {
  font-family: monospace;
}

.select-all {
  user-select: all;
}

.compact-license-table :deep(th) {
  font-size: 11.5px !important;
  font-weight: 700 !important;
  padding: 6px 10px !important;
  height: 38px !important;
}

.compact-license-table :deep(td) {
  font-size: 12px !important;
  padding: 6px 10px !important;
  height: 42px !important;
}
</style>
