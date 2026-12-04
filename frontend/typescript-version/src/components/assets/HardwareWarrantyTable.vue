<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { API_BASE } from '@/utils/api'
import { useAuthStore } from '@/stores/useAuthStore'
import * as XLSX from 'xlsx'

export interface HardwareItem {
  id: string
  _id?: string
  index?: number
  name: string
  productCode: string
  quantity: number
  warrantyPeriodMonths: number
  startDate: string
  endDate: string
  supplier: string
  note: string
  createdBy?: string
  createdByName?: string
  createdAt?: string
  daysRemaining?: number
  status: 'active' | 'expiring' | 'expired'
  canEdit?: boolean
  canDelete?: boolean
}

const authStore = useAuthStore()
const currentUserId = computed(() => authStore.user?.id || (authStore.user as any)?._id || '')
const isAdmin = computed(() => ['SUPER_ADMIN', 'ADMIN'].includes(authStore.user?.role || ''))

const items = ref<HardwareItem[]>([])
const isLoading = ref(false)
const search = ref('')
const statusFilter = ref<'all' | 'active' | 'expiring' | 'expired'>('all')

const snackbar = ref({
  show: false,
  text: '',
  color: 'success',
})

const showToast = (text: string, color = 'success') => {
  snackbar.value = { show: true, text, color }
}

// Dialog Thêm / Sửa
const isFormDialogOpen = ref(false)
const isSubmitting = ref(false)
const editingId = ref<string | null>(null)
const form = ref({
  name: '',
  productCode: '',
  quantity: 1,
  warrantyPeriodMonths: 12,
  startDate: new Date().toISOString().split('T')[0],
  supplier: '',
  note: '',
})

// Tự động tính Thời gian kết thúc
const calculatedEndDate = computed(() => {
  if (!form.value.startDate) return ''
  const d = new Date(form.value.startDate)
  if (isNaN(d.getTime())) return ''
  d.setMonth(d.getMonth() + (Number(form.value.warrantyPeriodMonths) || 0))
  return d.toISOString().split('T')[0]
})

// Dialog Import Excel
const isImportDialogOpen = ref(false)
const isImporting = ref(false)
const importedRows = ref<any[]>([])
const fileInputRef = ref<HTMLInputElement | null>(null)

// Dialog Xóa
const isDeleteDialogOpen = ref(false)
const itemToDelete = ref<HardwareItem | null>(null)
const isDeleting = ref(false)

// Lấy danh sách phần cứng
const fetchHardware = async () => {
  isLoading.value = true
  try {
    const actorParam = currentUserId.value ? `&actorId=${currentUserId.value}` : ''
    const statusParam = statusFilter.value !== 'all' ? `&status=${statusFilter.value}` : ''
    const searchParam = search.value ? `&q=${encodeURIComponent(search.value)}` : ''
    const res = await fetch(`${API_BASE}/api/assets/hardware?${actorParam}${statusParam}${searchParam}`)
    if (res.ok) {
      const data = await res.json()
      items.value = data
    } else {
      const err = await res.json()
      showToast(err.error || 'Lỗi khi tải danh sách phần cứng', 'error')
    }
  } catch (e: any) {
    showToast('Không thể kết nối máy chủ', 'error')
  } finally {
    isLoading.value = false
  }
}

// Thống kê nhanh
const stats = computed(() => {
  const total = items.value.length
  const active = items.value.filter(i => i.status === 'active').length
  const expiring = items.value.filter(i => i.status === 'expiring').length
  const expired = items.value.filter(i => i.status === 'expired').length
  return { total, active, expiring, expired }
})

// Mở form thêm mới
const openCreateDialog = () => {
  editingId.value = null
  form.value = {
    name: '',
    productCode: '',
    quantity: 1,
    warrantyPeriodMonths: 12,
    startDate: new Date().toISOString().split('T')[0],
    supplier: '',
    note: '',
  }
  isFormDialogOpen.value = true
}

// Mở form sửa
const openEditDialog = (item: HardwareItem) => {
  if (!canModify(item)) {
    showToast('Đã quá 3 ngày kể từ khi tạo. Bản ghi này đã bị khóa!', 'warning')
    return
  }
  editingId.value = item.id
  form.value = {
    name: item.name,
    productCode: item.productCode || '',
    quantity: item.quantity || 1,
    warrantyPeriodMonths: item.warrantyPeriodMonths || 0,
    startDate: item.startDate ? new Date(item.startDate).toISOString().split('T')[0] : '',
    supplier: item.supplier || '',
    note: item.note || '',
  }
  isFormDialogOpen.value = true
}

// Kiểm tra quyền sửa/xóa theo quy tắc 3 ngày
const canModify = (item: HardwareItem) => {
  if (isAdmin.value) return true
  if (item.canEdit !== undefined) return item.canEdit
  if (!item.createdAt) return true
  const diffMs = Date.now() - new Date(item.createdAt).getTime()
  return diffMs <= 3 * 24 * 60 * 60 * 1000
}

// Lưu bản ghi (Thêm / Sửa)
const handleSave = async () => {
  if (!form.value.name.trim()) {
    showToast('Vui lòng nhập tên phần cứng / thiết bị', 'warning')
    return
  }
  if (!form.value.startDate) {
    showToast('Vui lòng chọn ngày bắt đầu bảo hành', 'warning')
    return
  }

  isSubmitting.value = true
  try {
    const actorParam = currentUserId.value ? `?actorId=${currentUserId.value}` : ''
    const url = editingId.value
      ? `${API_BASE}/api/assets/hardware/${editingId.value}${actorParam}`
      : `${API_BASE}/api/assets/hardware${actorParam}`
    const method = editingId.value ? 'PUT' : 'POST'

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form.value),
    })

    const data = await res.json()
    if (!res.ok) {
      showToast(data.error || 'Có lỗi xảy ra khi lưu', 'error')
      return
    }

    showToast(editingId.value ? 'Cập nhật thành công!' : 'Thêm mới phần cứng thành công!', 'success')
    isFormDialogOpen.value = false
    fetchHardware()
  } catch (e: any) {
    showToast('Lỗi kết nối máy chủ', 'error')
  } finally {
    isSubmitting.value = false
  }
}

// Mở xác nhận xóa
const openDeleteConfirm = (item: HardwareItem) => {
  if (!canModify(item)) {
    showToast('Đã quá 3 ngày kể từ khi tạo. Bản ghi này đã bị khóa!', 'warning')
    return
  }
  itemToDelete.value = item
  isDeleteDialogOpen.value = true
}

// Thực hiện xóa
const handleDelete = async () => {
  if (!itemToDelete.value) return
  isDeleting.value = true
  try {
    const actorParam = currentUserId.value ? `?actorId=${currentUserId.value}` : ''
    const res = await fetch(`${API_BASE}/api/assets/hardware/${itemToDelete.value.id}${actorParam}`, {
      method: 'DELETE',
    })
    const data = await res.json()
    if (!res.ok) {
      showToast(data.error || 'Lỗi khi xóa bản ghi', 'error')
      return
    }
    showToast('Đã xóa bản ghi thành công!', 'success')
    isDeleteDialogOpen.value = false
    itemToDelete.value = null
    fetchHardware()
  } catch (e) {
    showToast('Lỗi kết nối máy chủ', 'error')
  } finally {
    isDeleting.value = false
  }
}

// Xuất file Excel
const handleExportExcel = () => {
  const actorParam = currentUserId.value ? `?actorId=${currentUserId.value}` : ''
  window.open(`${API_BASE}/api/assets/hardware/export${actorParam}`, '_blank')
}

// Xử lý chọn file Excel để Import
const handleFileChange = (e: Event) => {
  const target = e.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return

  const reader = new FileReader()
  reader.onload = (evt) => {
    try {
      const data = new Uint8Array(evt.target?.result as ArrayBuffer)
      const workbook = XLSX.read(data, { type: 'array' })
      const firstSheet = workbook.SheetNames[0]
      const worksheet = workbook.Sheets[firstSheet]
      const json: any[] = XLSX.utils.sheet_to_json(worksheet)

      if (!json || json.length === 0) {
        showToast('File Excel không có dữ liệu!', 'warning')
        return
      }

      importedRows.value = json.map((r) => {
        const name = r['Tên'] || r['Tên phần cứng'] || r['name'] || ''
        const productCode = r['MãSP'] || r['Mã sản phẩm'] || r['productCode'] || ''
        const quantity = Number(r['Số lượng'] || r['quantity'] || 1)
        const warrantyPeriodMonths = Number(r['Thời gian bảo hành (tháng)'] || r['Thời gian bảo hành'] || r['warrantyPeriodMonths'] || 12)
        const startDate = r['Thời gian bắt đầu'] || r['Ngày bắt đầu'] || r['startDate'] || new Date().toISOString().split('T')[0]
        const supplier = r['Ghi chú (tên nhà cung cấp)'] || r['Ghi chú'] || r['Nhà cung cấp'] || r['supplier'] || ''

        // Tính ngày kết thúc preview
        let endDate = ''
        if (startDate) {
          const d = new Date(startDate)
          if (!isNaN(d.getTime())) {
            d.setMonth(d.getMonth() + warrantyPeriodMonths)
            endDate = d.toISOString().split('T')[0]
          }
        }

        return {
          name,
          productCode,
          quantity,
          warrantyPeriodMonths,
          startDate,
          endDate,
          supplier,
        }
      }).filter(r => r.name)

      isImportDialogOpen.value = true
    } catch (err) {
      showToast('Lỗi khi đọc file Excel. Vui lòng kiểm tra định dạng file!', 'error')
    }
  }
  reader.readAsArrayBuffer(file)
  target.value = ''
}

// Gửi dữ liệu Import lên Backend
const handleConfirmImport = async () => {
  if (importedRows.value.length === 0) {
    showToast('Không có dữ liệu hợp lệ để nhập!', 'warning')
    return
  }

  isImporting.value = true
  try {
    const actorParam = currentUserId.value ? `?actorId=${currentUserId.value}` : ''
    const res = await fetch(`${API_BASE}/api/assets/hardware/import${actorParam}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: importedRows.value }),
    })

    const data = await res.json()
    if (!res.ok) {
      showToast(data.error || 'Có lỗi xảy ra khi nhập dữ liệu', 'error')
      return
    }

    showToast(data.message || `Đã nhập thành công ${data.importedCount} thiết bị!`, 'success')
    isImportDialogOpen.value = false
    importedRows.value = []
    fetchHardware()
  } catch (e) {
    showToast('Lỗi kết nối máy chủ', 'error')
  } finally {
    isImporting.value = false
  }
}

// Tải mẫu Excel
const downloadTemplate = () => {
  const sampleData = [
    {
      'STT': 1,
      'Tên phần cứng': 'Máy chủ Dell PowerEdge R740',
      'MãSP': 'DELL-R740-01',
      'Số lượng': 2,
      'Thời gian bảo hành (tháng)': 36,
      'Thời gian bắt đầu': '2024-01-01',
      'Ghi chú (tên nhà cung cấp)': 'Công ty Dell Việt Nam',
    },
    {
      'STT': 2,
      'Tên phần cứng': 'Switch Cisco Catalyst 2960X',
      'MãSP': 'CISCO-2960X-24TS',
      'Số lượng': 5,
      'Thời gian bảo hành (tháng)': 24,
      'Thời gian bắt đầu': '2024-06-15',
      'Ghi chú (tên nhà cung cấp)': 'FPT Synnex',
    },
  ]
  const wb = XLSX.utils.book_new()
  const ws = XLSX.utils.json_to_sheet(sampleData)
  ws['!cols'] = [
    { wch: 6 },
    { wch: 30 },
    { wch: 20 },
    { wch: 10 },
    { wch: 26 },
    { wch: 18 },
    { wch: 30 },
  ]
  XLSX.utils.book_append_sheet(wb, ws, 'Mau_Import_Phan_Cung')
  XLSX.writeFile(wb, 'Mau_Import_Bao_Hanh_Phan_Cung.xlsx')
}

// Định dạng ngày
const formatDate = (val: string | undefined) => {
  if (!val) return '—'
  const d = new Date(val)
  if (isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('vi-VN')
}

onMounted(() => {
  fetchHardware()
})

watch([statusFilter], () => {
  fetchHardware()
})
</script>

<template>
  <div class="hardware-warranty-management">
    <!-- Thanh công cụ & Thao tác chính -->
    <div class="d-flex flex-wrap align-center justify-space-between gap-2 mb-3">
      <div class="d-flex align-center gap-3 flex-grow-1 flex-wrap" style="max-width: 780px;">
        <VTextField
          v-model="search"
          placeholder="Tìm tên thiết bị, mã SP, nhà cung cấp..."
          density="comfortable"
          variant="outlined"
          prepend-inner-icon="ri-search-line"
          clearable
          hide-details
          style="min-width: 300px; flex: 1 1 300px;"
          @keyup.enter="fetchHardware"
          @click:clear="fetchHardware"
        />

        <VSelect
          v-model="statusFilter"
          :items="[
            { title: 'Tất cả trạng thái', value: 'all' },
            { title: 'Đang còn hạn', value: 'active' },
            { title: 'Sắp hết hạn (<= 30 ngày)', value: 'expiring' },
            { title: 'Đã hết hạn bảo hành', value: 'expired' },
          ]"
          density="comfortable"
          variant="outlined"
          hide-details
          style="min-width: 240px;"
        />
      </div>

      <div class="d-flex flex-wrap gap-2">
        <VBtn
          color="primary"
          size="small"
          prepend-icon="ri-add-line"
          @click="openCreateDialog"
        >
          Thêm Thiết Bị
        </VBtn>

        <VBtn
          color="success"
          variant="tonal"
          size="small"
          prepend-icon="ri-file-excel-2-line"
          @click="fileInputRef?.click()"
        >
          Nhập Excel
        </VBtn>

        <VBtn
          color="secondary"
          variant="outlined"
          size="small"
          prepend-icon="ri-download-2-line"
          @click="handleExportExcel"
        >
          Xuất Excel
        </VBtn>

        <VBtn
          variant="text"
          size="small"
          icon="ri-refresh-line"
          :loading="isLoading"
          @click="fetchHardware"
        />

        <!-- Input ẩn để upload file Excel -->
        <input
          ref="fileInputRef"
          type="file"
          accept=".xlsx, .xls, .csv"
          style="display: none;"
          @change="handleFileChange"
        >
      </div>
    </div>

    <!-- 4 Khối thống kê mini -->
    <VRow dense class="mb-3">
      <VCol cols="6" sm="3">
        <VCard variant="outlined" class="pa-2 rounded-lg">
          <div class="d-flex align-center gap-2">
            <VAvatar color="primary" variant="tonal" size="32">
              <VIcon icon="ri-computer-line" size="18" />
            </VAvatar>
            <div>
              <div class="text-subtitle-2 font-weight-bold">{{ stats.total }}</div>
              <div class="text-caption text-medium-emphasis">Tổng thiết bị</div>
            </div>
          </div>
        </VCard>
      </VCol>

      <VCol cols="6" sm="3">
        <VCard variant="outlined" class="pa-2 rounded-lg">
          <div class="d-flex align-center gap-2">
            <VAvatar color="success" variant="tonal" size="32">
              <VIcon icon="ri-checkbox-circle-line" size="18" />
            </VAvatar>
            <div>
              <div class="text-subtitle-2 font-weight-bold">{{ stats.active }}</div>
              <div class="text-caption text-medium-emphasis">Đang còn hạn</div>
            </div>
          </div>
        </VCard>
      </VCol>

      <VCol cols="6" sm="3">
        <VCard variant="outlined" class="pa-2 rounded-lg">
          <div class="d-flex align-center gap-2">
            <VAvatar color="warning" variant="tonal" size="32">
              <VIcon icon="ri-alarm-warning-line" size="18" />
            </VAvatar>
            <div>
              <div class="text-subtitle-2 font-weight-bold">{{ stats.expiring }}</div>
              <div class="text-caption text-medium-emphasis">Sắp hết hạn (&le;30 ngày)</div>
            </div>
          </div>
        </VCard>
      </VCol>

      <VCol cols="6" sm="3">
        <VCard variant="outlined" class="pa-2 rounded-lg">
          <div class="d-flex align-center gap-2">
            <VAvatar color="error" variant="tonal" size="32">
              <VIcon icon="ri-close-circle-line" size="18" />
            </VAvatar>
            <div>
              <div class="text-subtitle-2 font-weight-bold">{{ stats.expired }}</div>
              <div class="text-caption text-medium-emphasis">Đã quá hạn BH</div>
            </div>
          </div>
        </VCard>
      </VCol>
    </VRow>

    <!-- Bảng danh sách thiết bị phần cứng -->
    <VCard variant="outlined" class="rounded-lg overflow-hidden">
      <VTable density="compact" hover class="text-no-wrap">
        <thead>
          <tr class="bg-var-theme-background">
            <th class="text-center" style="width: 50px;">STT</th>
            <th>TÊN THIẾT BỊ / PHẦN CỨNG</th>
            <th>MÃ SP</th>
            <th class="text-center">SỐ LƯỢNG</th>
            <th class="text-center">THỜI GIAN BH</th>
            <th>BẮT ĐẦU</th>
            <th>KẾT THÚC (TỰ TÍNH)</th>
            <th>GHI CHÚ (NHÀ CUNG CẤP)</th>
            <th class="text-center">TRẠNG THÁI</th>
            <th class="text-center" style="width: 100px;">THAO TÁC</th>
          </tr>
        </thead>

        <tbody>
          <tr v-if="isLoading">
            <td colspan="10" class="text-center py-6">
              <VProgressCircular indeterminate color="primary" size="24" class="mr-2" />
              Đang tải danh sách bảo hành phần cứng...
            </td>
          </tr>

          <tr v-else-if="items.length === 0">
            <td colspan="10" class="text-center py-6 text-medium-emphasis">
              <VIcon icon="ri-inbox-line" size="32" class="d-block mx-auto mb-1 opacity-50" />
              Không có bản ghi phần cứng nào
            </td>
          </tr>

          <tr v-for="(item, idx) in items" :key="item.id">
            <td class="text-center text-caption font-weight-medium text-medium-emphasis">
              {{ idx + 1 }}
            </td>

            <td>
              <div class="font-weight-medium text-high-emphasis">
                {{ item.name }}
              </div>
              <div v-if="item.createdByName" class="text-caption text-medium-emphasis" style="font-size: 11px;">
                Tạo bởi: {{ item.createdByName }} &bull; {{ formatDate(item.createdAt) }}
              </div>
            </td>

            <td>
              <VChip v-if="item.productCode" size="x-small" variant="outlined" color="primary" class="font-mono">
                {{ item.productCode }}
              </VChip>
              <span v-else class="text-medium-emphasis">—</span>
            </td>

            <td class="text-center font-weight-bold">
              {{ item.quantity }}
            </td>

            <td class="text-center">
              <span class="font-weight-medium">{{ item.warrantyPeriodMonths }}</span> tháng
            </td>

            <td>
              {{ formatDate(item.startDate) }}
            </td>

            <td>
              <span class="font-weight-bold" :class="item.status === 'expired' ? 'text-error' : item.status === 'expiring' ? 'text-warning' : 'text-success'">
                {{ formatDate(item.endDate) }}
              </span>
              <div v-if="item.daysRemaining !== undefined && item.daysRemaining !== null" class="text-caption" style="font-size: 11px;">
                <span v-if="item.daysRemaining < 0" class="text-error">
                  Quá {{ Math.abs(item.daysRemaining) }} ngày
                </span>
                <span v-else-if="item.daysRemaining <= 30" class="text-warning font-weight-bold">
                  Còn {{ item.daysRemaining }} ngày
                </span>
                <span v-else class="text-medium-emphasis">
                  Còn {{ item.daysRemaining }} ngày
                </span>
              </div>
            </td>

            <td>
              <span v-if="item.supplier" class="text-body-2 font-weight-medium">
                {{ item.supplier }}
              </span>
              <span v-else class="text-medium-emphasis">—</span>
              <div v-if="item.note" class="text-caption text-medium-emphasis" style="font-size: 11px;">
                {{ item.note }}
              </div>
            </td>

            <td class="text-center">
              <VChip
                v-if="item.status === 'expired'"
                size="small"
                color="error"
                variant="tonal"
                class="font-weight-medium"
              >
                Đã hết hạn
              </VChip>
              <VChip
                v-else-if="item.status === 'expiring'"
                size="small"
                color="warning"
                variant="tonal"
                class="font-weight-bold"
              >
                Sắp hết hạn
              </VChip>
              <VChip
                v-else
                size="small"
                color="success"
                variant="tonal"
                class="font-weight-medium"
              >
                Còn hạn
              </VChip>
            </td>

            <td class="text-center">
              <div class="d-flex align-center justify-center gap-1">
                <!-- Nút Sửa -->
                <VTooltip v-if="!canModify(item)" text="Đã quá 3 ngày kể từ khi tạo. Bản ghi đã khóa chức năng sửa!" location="top">
                  <template #activator="{ props }">
                    <span v-bind="props">
                      <VBtn
                        icon="ri-edit-line"
                        size="x-small"
                        variant="text"
                        disabled
                      />
                    </span>
                  </template>
                </VTooltip>
                <VBtn
                  v-else
                  icon="ri-edit-line"
                  size="x-small"
                  variant="text"
                  color="primary"
                  @click="openEditDialog(item)"
                />

                <!-- Nút Xóa -->
                <VTooltip v-if="!canModify(item)" text="Đã quá 3 ngày kể từ khi tạo. Bản ghi đã khóa chức năng xóa!" location="top">
                  <template #activator="{ props }">
                    <span v-bind="props">
                      <VBtn
                        icon="ri-delete-bin-line"
                        size="x-small"
                        variant="text"
                        disabled
                      />
                    </span>
                  </template>
                </VTooltip>
                <VBtn
                  v-else
                  icon="ri-delete-bin-line"
                  size="x-small"
                  variant="text"
                  color="error"
                  @click="openDeleteConfirm(item)"
                />
              </div>
            </td>
          </tr>
        </tbody>
      </VTable>
    </VCard>

    <!-- Dialog Thêm / Sửa phần cứng -->
    <VDialog v-model="isFormDialogOpen" max-width="740" persistent>
      <VCard class="pa-3 rounded-lg">
        <VCardTitle class="d-flex align-center justify-space-between pb-2">
          <span class="text-h6 font-weight-bold">
            {{ editingId ? 'Sửa Bản Ghi Bảo Hành Phần Cứng' : 'Thêm Mới Thiết Bị Phần Cứng' }}
          </span>
          <VBtn icon="ri-close-line" variant="text" size="small" @click="isFormDialogOpen = false" />
        </VCardTitle>

        <VCardText class="pt-3">
          <VRow>
            <VCol cols="12">
              <VTextField
                v-model="form.name"
                label="Tên phần cứng / thiết bị *"
                placeholder="VD: Máy chủ Dell PowerEdge R740"
                variant="outlined"
                density="comfortable"
                required
              />
            </VCol>

            <VCol cols="12" sm="6">
              <VTextField
                v-model="form.productCode"
                label="Mã sản phẩm (MãSP)"
                placeholder="VD: DELL-R740-01"
                variant="outlined"
                density="comfortable"
              />
            </VCol>

            <VCol cols="12" sm="6">
              <VTextField
                v-model.number="form.quantity"
                label="Số lượng"
                type="number"
                min="1"
                variant="outlined"
                density="comfortable"
              />
            </VCol>

            <VCol cols="12" sm="6">
              <VTextField
                v-model.number="form.warrantyPeriodMonths"
                label="Thời gian bảo hành (tháng) *"
                type="number"
                min="0"
                variant="outlined"
                density="comfortable"
                suffix="tháng"
              />
            </VCol>

            <VCol cols="12" sm="6">
              <VTextField
                v-model="form.startDate"
                label="Thời gian bắt đầu *"
                type="date"
                variant="outlined"
                density="comfortable"
              />
            </VCol>

            <VCol cols="12">
              <VTextField
                :model-value="calculatedEndDate"
                label="Thời gian kết thúc (Tự động tính)"
                readonly
                density="comfortable"
                variant="filled"
                prepend-inner-icon="ri-calculator-line"
                class="font-weight-bold"
              />
            </VCol>

            <VCol cols="12">
              <VTextField
                v-model="form.supplier"
                label="Nhà cung cấp"
                placeholder="VD: Công ty Dell Việt Nam / FPT Synnex"
                variant="outlined"
                density="comfortable"
              />
            </VCol>

            <VCol cols="12">
              <VTextarea
                v-model="form.note"
                label="Ghi chú"
                rows="3"
                variant="outlined"
                density="comfortable"
                placeholder="Thông tin thêm về cấu hình, phòng ban sử dụng..."
              />
            </VCol>
          </VRow>
        </VCardText>

        <VCardActions class="justify-end gap-2 px-4 pb-3">
          <VBtn variant="text" color="secondary" @click="isFormDialogOpen = false">
            Hủy
          </VBtn>
          <VBtn color="primary" variant="flat" :loading="isSubmitting" @click="handleSave">
            {{ editingId ? 'Cập nhật' : 'Thêm mới' }}
          </VBtn>
        </VCardActions>
      </VCard>
    </VDialog>

    <!-- Dialog Xem trước & Xác nhận Import Excel -->
    <VDialog v-model="isImportDialogOpen" max-width="1040" persistent>
      <VCard class="pa-2">
        <VCardTitle class="d-flex align-center justify-space-between pb-2">
          <div class="d-flex align-center gap-2">
            <VIcon icon="ri-file-excel-2-line" color="success" />
            <span class="text-h6 font-weight-bold">
              Xem trước dữ liệu Import Excel ({{ importedRows.length }} dòng)
            </span>
          </div>
          <VBtn icon="ri-close-line" variant="text" size="small" @click="isImportDialogOpen = false" />
        </VCardTitle>

        <VCardText class="pt-2">
          <div class="d-flex justify-space-between align-center mb-2">
            <span class="text-caption text-medium-emphasis">
              Kiểm tra các cột dữ liệu trước khi lưu vào hệ thống:
            </span>
            <VBtn
              size="x-small"
              variant="text"
              color="primary"
              prepend-icon="ri-download-line"
              @click="downloadTemplate"
            >
              Tải file mẫu Excel
            </VBtn>
          </div>

          <div style="max-height: 380px; overflow-y: auto;" class="border rounded">
            <VTable density="compact">
              <thead>
                <tr class="bg-var-theme-background">
                  <th>STT</th>
                  <th>Tên thiết bị</th>
                  <th>Mã SP</th>
                  <th>Số lượng</th>
                  <th>BH (tháng)</th>
                  <th>Bắt đầu</th>
                  <th>Kết thúc</th>
                  <th>Nhà cung cấp</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(row, idx) in importedRows" :key="idx">
                  <td>{{ idx + 1 }}</td>
                  <td class="font-weight-medium">{{ row.name }}</td>
                  <td>{{ row.productCode || '—' }}</td>
                  <td>{{ row.quantity }}</td>
                  <td>{{ row.warrantyPeriodMonths }} tháng</td>
                  <td>{{ row.startDate }}</td>
                  <td class="font-weight-bold text-success">{{ row.endDate }}</td>
                  <td>{{ row.supplier || '—' }}</td>
                </tr>
              </tbody>
            </VTable>
          </div>
        </VCardText>

        <VCardActions class="justify-end gap-2 px-4 pb-3">
          <VBtn variant="text" color="secondary" @click="isImportDialogOpen = false">
            Hủy
          </VBtn>
          <VBtn
            color="success"
            variant="flat"
            :loading="isImporting"
            prepend-icon="ri-check-line"
            @click="handleConfirmImport"
          >
            Xác nhận Nhập dữ liệu
          </VBtn>
        </VCardActions>
      </VCard>
    </VDialog>

    <!-- Dialog xác nhận xóa -->
    <VDialog v-model="isDeleteDialogOpen" max-width="420">
      <VCard class="pa-4 text-center">
        <VIcon icon="ri-error-warning-line" color="error" size="48" class="mx-auto mb-2" />
        <h3 class="text-h6 font-weight-bold mb-1">
          Xác nhận Xóa Thiết Bị
        </h3>
        <p class="text-body-2 text-medium-emphasis mb-4">
          Bạn có chắc chắn muốn xóa bản ghi <strong>{{ itemToDelete?.name }}</strong>? Thao tác này không thể hoàn tác.
        </p>

        <div class="d-flex justify-center gap-2">
          <VBtn variant="outlined" color="secondary" @click="isDeleteDialogOpen = false">
            Hủy
          </VBtn>
          <VBtn color="error" variant="flat" :loading="isDeleting" @click="handleDelete">
            Đồng ý Xóa
          </VBtn>
        </div>
      </VCard>
    </VDialog>

    <!-- Toast thông báo -->
    <VSnackbar v-model="snackbar.show" :color="snackbar.color" location="top" :timeout="4000">
      {{ snackbar.text }}
    </VSnackbar>
  </div>
</template>

<style scoped>
.gap-1 {
  gap: 4px;
}
.gap-2 {
  gap: 8px;
}
.font-mono {
  font-family: monospace;
}
</style>
