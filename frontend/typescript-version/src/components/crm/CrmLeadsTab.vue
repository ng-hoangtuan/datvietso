<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useCrmStore } from '@/stores/useCrmStore'
import { appConfirm } from '@/composables/useAppDialog'

const crm = useCrmStore()
const router = useRouter()

const subTab = ref<'leads' | 'rules'>('leads')
const isLoading = ref(false)
const leads = ref<any[]>([])
const rules = ref<any[]>([])
const staff = ref<any[]>([])
const stats = ref<any>({ total: 0, newCount: 0, nurturingCount: 0, qualifiedCount: 0, convertedCount: 0, sourceCounts: {} })

const search = ref('')
const statusFilter = ref('ALL')
const sourceFilter = ref('ALL')
const regionFilter = ref('ALL')

// Modal tạo Lead
const isLeadDialog = ref(false)
const leadForm = ref({
  fullName: '',
  company: '',
  email: '',
  phone: '',
  jobTitle: '',
  sourceChannel: 'LANDING_PAGE',
  companySize: '51 - 200',
  region: 'TP. Hồ Chí Minh',
  estimatedBudget: 150000000,
  demand: '',
  assignedTo: '',
})

// Modal Chuyển đổi Lead sang Deal
const isConvertDialog = ref(false)
const convertingLead = ref<any>(null)
const convertForm = ref({ companyName: '', dealTitle: '', expectedValue: 0 })

// Modal Tạo Quy tắc phân bổ
const isRuleDialog = ref(false)
const ruleForm = ref({
  name: '',
  criteriaType: 'REGION',
  criteriaValue: 'TP. Hồ Chí Minh',
  targetLevel: 'Senior Sales',
  memberId: '',
  allocationUnit: 2,
})

const toast = ref({ show: false, text: '', color: 'success' })
const notify = (text: string, color = 'success') => {
  toast.value = { show: true, text, color }
}

const formatMoney = (v?: number) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(v || 0)

const sourceOptions = [
  { value: 'LANDING_PAGE', label: 'Landing Page', icon: 'ri-global-line', color: '#6366F1' },
  { value: 'FACEBOOK', label: 'Facebook / Inbox', icon: 'ri-facebook-circle-line', color: '#2563EB' },
  { value: 'API_WEBHOOK', label: 'API / Webhook', icon: 'ri-code-s-slash-line', color: '#10B981' },
  { value: 'SCHEDULE_APP', label: 'Đặt lịch Schedule', icon: 'ri-calendar-check-line', color: '#F59E0B' },
  { value: 'EXCEL_MANUAL', label: 'Excel / Nhập tay', icon: 'ri-file-excel-2-line', color: '#64748B' },
]

const getSourceLabel = (code: string) => sourceOptions.find(s => s.value === code)?.label || code
const statusMeta: Record<string, { label: string; color: string }> = {
  NEW: { label: 'Mới tiếp nhận', color: 'info' },
  CONTACTED: { label: 'Chăm sóc sau', color: 'secondary' },
  QUALIFIED: { label: 'Cần tư vấn ngay', color: 'warning' },
  CONVERTED: { label: 'Đã mở Thương vụ', color: 'success' },
}

let leadsSearchTimer: ReturnType<typeof setTimeout> | null = null
let leadsReqSeq = 0

const fetchLeads = async () => {
  const seq = ++leadsReqSeq
  isLoading.value = true
  try {
    const params = new URLSearchParams()
    if (search.value.trim()) params.set('search', search.value.trim())
    if (statusFilter.value !== 'ALL') params.set('status', statusFilter.value)
    if (sourceFilter.value !== 'ALL') params.set('source', sourceFilter.value)
    if (regionFilter.value !== 'ALL') params.set('region', regionFilter.value)

    const data = await crm.apiGet(`/leads?${params.toString()}`)
    if (seq !== leadsReqSeq) return
    leads.value = data.leads || []
    rules.value = data.rules || []
    staff.value = data.staff || []
    stats.value = data.stats || stats.value
  }
  catch (err: any) {
    if (seq === leadsReqSeq) notify(err.message || 'Lỗi tải Leads', 'error')
  }
  finally {
    if (seq === leadsReqSeq) isLoading.value = false
  }
}

const onSearchLeads = () => {
  if (leadsSearchTimer) clearTimeout(leadsSearchTimer)
  leadsSearchTimer = setTimeout(() => { fetchLeads() }, 300)
}

onMounted(() => {
  fetchLeads()
})

const saveLead = async () => {
  if (!leadForm.value.fullName.trim()) return notify('Vui lòng nhập họ tên khách tiềm năng', 'warning')
  try {
    await crm.apiSend('POST', '/leads', leadForm.value)
    notify('Đã tiếp nhận khách hàng tiềm năng mới!')
    isLeadDialog.value = false
    leadForm.value.fullName = ''
    leadForm.value.company = ''
    leadForm.value.demand = ''
    await fetchLeads()
  }
  catch (err: any) {
    notify(err.message || 'Lỗi tạo khách hàng tiềm năng', 'error')
  }
}

const updateLeadStatus = async (l: any, status: string) => {
  try {
    await crm.apiSend('PUT', `/leads/${l.id}`, { status })
    notify('Đã cập nhật trạng thái khách tiềm năng!')
    await fetchLeads()
  }
  catch (err: any) {
    notify(err.message || 'Lỗi cập nhật trạng thái', 'error')
  }
}

const runAutoAssign = async () => {
  try {
    const res = await crm.apiSend('POST', '/lead-rules/run-assign', {})
    notify(res.message || 'Đã chạy phân bổ tự động!')
    await fetchLeads()
  }
  catch (err: any) {
    notify(err.message || 'Lỗi phân bổ tự động', 'error')
  }
}

const openConvert = (l: any) => {
  convertingLead.value = l
  convertForm.value = {
    companyName: l.company || l.fullName,
    dealTitle: `Thương vụ: ${l.company || l.fullName} — ${l.demand || 'Giải pháp B2B'}`,
    expectedValue: l.estimatedBudget || 120000000,
  }
  isConvertDialog.value = true
}

const confirmConvert = async () => {
  if (!convertingLead.value) return
  try {
    const res = await crm.apiSend('POST', `/leads/${convertingLead.value.id}/convert`, convertForm.value)
    notify(res.message || 'Chuyển đổi thành công!')
    isConvertDialog.value = false
    await fetchLeads()
    router.push('/crm/deals')
  }
  catch (err: any) {
    notify(err.message || 'Không thể chuyển đổi Lead', 'error')
  }
}

const deleteLead = async (l: any) => {
  const ok = await appConfirm({
    title: 'Xóa khách hàng tiềm năng',
    message: `Bạn có chắc chắn muốn xóa khách hàng tiềm năng "${l.fullName}"?`,
    confirmText: 'Xóa Lead',
    cancelText: 'Hủy bỏ',
    color: 'error',
    icon: 'ri-delete-bin-line',
  })
  if (!ok) return
  try {
    await crm.apiSend('DELETE', `/leads/${l.id}`)
    notify('Đã xóa Lead')
    await fetchLeads()
  }
  catch (err: any) {
    notify(err.message || 'Lỗi xóa Lead', 'error')
  }
}

const saveRule = async () => {
  if (!ruleForm.value.name.trim()) return notify('Vui lòng nhập tên quy tắc', 'warning')
  try {
    const chosen = staff.value.find(s => s.id === ruleForm.value.memberId)
    await crm.apiSend('POST', '/lead-rules', {
      name: ruleForm.value.name,
      criteriaType: ruleForm.value.criteriaType,
      criteriaValue: ruleForm.value.criteriaValue,
      targetLevel: ruleForm.value.targetLevel,
      memberAllocations: chosen ? [{ userId: chosen.id, fullName: chosen.fullName, allocationUnit: ruleForm.value.allocationUnit }] : [],
    })
    notify('Đã tạo quy tắc phân bổ tự động!')
    isRuleDialog.value = false
    ruleForm.value.name = ''
    await fetchLeads()
  }
  catch (err: any) {
    notify(err.message || 'Lỗi tạo quy tắc phân bổ', 'error')
  }
}

const deleteRule = async (r: any) => {
  const ok = await appConfirm({
    title: 'Xóa quy tắc phân bổ',
    message: `Bạn có chắc chắn muốn xóa quy tắc phân bổ tự động "${r.name}"?`,
    confirmText: 'Xóa quy tắc',
    cancelText: 'Hủy bỏ',
    color: 'error',
    icon: 'ri-delete-bin-line',
  })
  if (!ok) return
  try {
    await crm.apiSend('DELETE', `/lead-rules/${r.id}`)
    notify('Đã xóa quy tắc')
    await fetchLeads()
  }
  catch (err: any) {
    notify(err.message || 'Lỗi xóa quy tắc', 'error')
  }
}
</script>

<template>
  <div class="crm-leads-tab">
    <!-- Thanh thống kê nguồn Lead đa kênh (FR-01) -->
    <VRow dense class="mb-4">
      <VCol v-for="src in sourceOptions" :key="src.value" cols="6" sm="4" lg="2">
        <VCard class="pa-3 rounded-lg border cursor-pointer" elevation="0" @click="sourceFilter = sourceFilter === src.value ? 'ALL' : src.value; fetchLeads()">
          <div class="d-flex align-center justify-space-between">
            <VAvatar size="34" :color="src.color" variant="tonal"><VIcon :icon="src.icon" size="18" /></VAvatar>
            <span class="text-h6 font-weight-bold">{{ stats.sourceCounts?.[src.value] || 0 }}</span>
          </div>
          <div class="text-caption font-weight-medium mt-2 text-truncate">{{ src.label }}</div>
        </VCard>
      </VCol>
      <VCol cols="6" sm="4" lg="2">
        <VCard class="pa-3 rounded-lg border" style="background: #DBEAFE;" elevation="0">
          <div class="d-flex align-center justify-space-between">
            <VAvatar size="34" color="primary" variant="flat"><VIcon icon="ri-user-received-2-line" size="18" /></VAvatar>
            <span class="text-h6 font-weight-bold" style="color: #2563EB;">{{ stats.total }}</span>
          </div>
          <div class="text-caption font-weight-bold mt-2" style="color: #2563EB;">Tổng Lead đa nguồn</div>
        </VCard>
      </VCol>
    </VRow>

    <!-- Sub-tabs: Danh sách Leads & Quy tắc phân bổ tự động -->
    <VCard class="rounded-lg border" elevation="0">
      <div class="d-flex flex-wrap align-center justify-space-between border-b px-4 py-2 gap-2">
        <VTabs v-model="subTab" color="primary">
          <VTab value="leads" prepend-icon="ri-user-search-line">Danh sách Khách hàng tiềm năng ({{ leads.length }})</VTab>
          <VTab value="rules" prepend-icon="ri-route-line">Quy tắc phân bổ tự động ({{ rules.length }})</VTab>
        </VTabs>
        <div class="d-flex gap-2">
          <VBtn variant="tonal" color="success" size="small" prepend-icon="ri-magic-line" @click="runAutoAssign">
            Chạy phân bổ tự động
          </VBtn>
          <VBtn v-if="subTab === 'leads'" color="primary" size="small" prepend-icon="ri-add-line" @click="isLeadDialog = true">
            Thêm Lead
          </VBtn>
          <VBtn v-else color="primary" size="small" prepend-icon="ri-add-line" @click="isRuleDialog = true">
            Tạo quy tắc chia Lead
          </VBtn>
        </div>
      </div>

      <!-- TAB 1: DANH SÁCH LEADS -->
      <div v-if="subTab === 'leads'" class="pa-4">
        <div class="d-flex flex-wrap gap-3 mb-4">
          <VTextField v-model="search" placeholder="Tìm tên, công ty, SĐT, nhu cầu..." prepend-inner-icon="ri-search-line" density="comfortable" variant="outlined" hide-details clearable style="min-width: 260px; flex: 1;" @update:model-value="onSearchLeads" />
          <VSelect v-model="statusFilter" :items="[{ title: 'Tất cả trạng thái', value: 'ALL' }, { title: 'Mới tiếp nhận', value: 'NEW' }, { title: 'Chăm sóc sau', value: 'CONTACTED' }, { title: 'Cần tư vấn ngay', value: 'QUALIFIED' }, { title: 'Đã mở Thương vụ', value: 'CONVERTED' }]" density="comfortable" variant="outlined" hide-details style="min-width: 190px;" @update:model-value="fetchLeads" />
          <VSelect
            v-model="regionFilter"
            :items="[
              { title: 'Tất cả khu vực', value: 'ALL' },
              { title: 'TP. Hồ Chí Minh', value: 'TP. Hồ Chí Minh' },
              { title: 'Hà Nội', value: 'Hà Nội' },
              { title: 'Đà Nẵng', value: 'Đà Nẵng' },
            ]"
            label="Khu vực"
            density="comfortable"
            variant="outlined"
            hide-details
            style="min-width: 185px;"
            @update:model-value="fetchLeads"
          />
        </div>

        <VTable hover density="comfortable" class="border rounded-lg">
          <thead>
            <tr class="table-header-row">
              <th>KHÁCH TIỀM NĂNG &amp; TỔ CHỨC</th>
              <th>NGUỒN / KHU VỰC</th>
              <th>QUY MÔ &amp; NHU CẦU</th>
              <th class="text-end">NGÂN SÁCH DỰ KIẾN</th>
              <th>PHỤ TRÁCH</th>
              <th class="text-center">TRẠNG THÁI</th>
              <th class="text-end">THAO TÁC</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="l in leads" :key="l.id">
              <td>
                <div class="font-weight-bold text-body-2">{{ l.fullName }} <span class="text-caption text-medium-emphasis">({{ l.jobTitle || 'Liên hệ' }})</span></div>
                <div class="text-caption font-weight-medium" style="color: #2563EB;">{{ l.company || 'Khách cá nhân' }} &bull; {{ l.phone }}</div>
              </td>
              <td>
                <VChip size="x-small" color="primary" variant="tonal" class="mb-1">{{ getSourceLabel(l.sourceChannel) }}</VChip>
                <div class="text-caption text-medium-emphasis">{{ l.region }}</div>
              </td>
              <td style="max-width: 260px;">
                <div class="text-caption font-weight-semibold">{{ l.companySize }} nhân sự</div>
                <div class="text-caption text-medium-emphasis text-truncate">{{ l.demand }}</div>
              </td>
              <td class="text-end font-weight-bold text-success">{{ formatMoney(l.estimatedBudget) }}</td>
              <td class="text-body-2">
                <VChip v-if="l.assignedUser" size="small" variant="tonal" color="primary">{{ l.assignedUser.fullName }}</VChip>
                <VChip v-else size="small" variant="tonal" color="warning">Chưa phân bổ</VChip>
              </td>
              <td class="text-center">
                <VMenu v-if="l.status !== 'CONVERTED'" location="bottom">
                  <template #activator="{ props: mp }">
                    <VChip v-bind="mp" size="small" :color="statusMeta[l.status]?.color || 'secondary'" variant="tonal" class="cursor-pointer" append-icon="ri-arrow-down-s-line">
                      {{ statusMeta[l.status]?.label || l.status }}
                    </VChip>
                  </template>
                  <VList density="compact">
                    <VListItem title="Mới tiếp nhận" @click="updateLeadStatus(l, 'NEW')" />
                    <VListItem title="Chăm sóc sau" @click="updateLeadStatus(l, 'CONTACTED')" />
                    <VListItem title="Cần tư vấn ngay" @click="updateLeadStatus(l, 'QUALIFIED')" />
                  </VList>
                </VMenu>
                <VChip v-else size="small" color="success" variant="tonal">
                  {{ statusMeta[l.status]?.label || l.status }}
                </VChip>
              </td>
              <td class="text-end">
                <VBtn v-if="l.status !== 'CONVERTED'" size="x-small" color="primary" variant="flat" class="me-1" prepend-icon="ri-arrow-right-circle-line" @click="openConvert(l)">
                  Mở Thương vụ
                </VBtn>
                <VBtn icon="ri-delete-bin-line" size="x-small" variant="text" color="error" @click="deleteLead(l)" />
              </td>
            </tr>
          </tbody>
        </VTable>
      </div>

      <!-- TAB 2: QUY TẮC PHÂN BỔ TỰ ĐỘNG (Khu vực, Chức danh, Quy mô nhân sự, Đơn vị năng lực) -->
      <div v-else class="pa-4">
        <VRow>
          <VCol v-for="r in rules" :key="r.id" cols="12" md="6">
            <VCard class="pa-4 rounded-lg border fill-height" elevation="0">
              <div class="d-flex justify-space-between align-start mb-2">
                <div>
                  <div class="font-weight-bold text-body-1">{{ r.name }}</div>
                  <div class="text-caption text-medium-emphasis">Nhóm mục tiêu: {{ r.targetLevel }}</div>
                </div>
                <VBtn icon="ri-delete-bin-line" size="x-small" variant="text" color="error" @click="deleteRule(r)" />
              </div>
              <div class="d-flex flex-wrap gap-2 my-3">
                <VChip size="small" color="warning" variant="tonal">
                  Điều kiện: {{ r.criteriaType === 'REGION' ? 'Khu vực' : r.criteriaType === 'COMPANY_SIZE' ? 'Quy mô nhân sự' : 'Vai trò người đăng ký' }} chứa "{{ r.criteriaValue }}"
                </VChip>
                <VChip size="small" color="success" variant="tonal">Đã chia: {{ r.assignedCount || 0 }} Lead</VChip>
              </div>
              <div class="text-caption text-medium-emphasis mb-1">Phân bổ theo đơn vị năng lực nhận Lead:</div>
              <div class="d-flex flex-wrap gap-1">
                <VChip v-for="m in (r.memberAllocations || [])" :key="m.userId" size="x-small" color="primary" variant="outlined">
                  {{ m.fullName }}: {{ m.allocationUnit }} đơn vị
                </VChip>
              </div>
            </VCard>
          </VCol>
        </VRow>
      </div>
    </VCard>

    <!-- Dialog Thêm Lead -->
    <VDialog v-model="isLeadDialog" max-width="640">
      <VCard class="pa-5 rounded-lg">
        <h6 class="text-h6 font-weight-bold mb-4">Tiếp nhận Khách hàng tiềm năng mới</h6>
        <VRow>
          <VCol cols="12" sm="6"><VTextField v-model="leadForm.fullName" label="Họ và tên *" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12" sm="6"><VTextField v-model="leadForm.jobTitle" label="Chức danh / Vai trò" placeholder="VD: Giám đốc, CTO, Trưởng phòng" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12" sm="6"><VTextField v-model="leadForm.company" label="Tên công ty / Tổ chức" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12" sm="6"><VTextField v-model="leadForm.phone" label="Số điện thoại" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12" sm="6"><VTextField v-model="leadForm.email" label="Email" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12" sm="6"><VSelect v-model="leadForm.sourceChannel" :items="sourceOptions" item-title="label" item-value="value" label="Nguồn Lead" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12" sm="4"><VSelect v-model="leadForm.region" :items="['TP. Hồ Chí Minh', 'Hà Nội', 'Đà Nẵng', 'Khác']" label="Khu vực" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12" sm="4"><VSelect v-model="leadForm.companySize" :items="['0 - 50', '51 - 200', '201 - 500', 'Trên 500']" label="Quy mô nhân sự" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12" sm="4"><VTextField v-model.number="leadForm.estimatedBudget" type="number" label="Ngân sách dự kiến" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12"><VTextarea v-model="leadForm.demand" label="Nhu cầu tư vấn" rows="2" variant="outlined" density="comfortable" /></VCol>
        </VRow>
        <div class="d-flex justify-end gap-2 mt-4">
          <VBtn variant="text" @click="isLeadDialog = false">Hủy</VBtn>
          <VBtn color="primary" @click="saveLead">Lưu Lead</VBtn>
        </div>
      </VCard>
    </VDialog>

    <!-- Dialog Chuyển đổi sang Thương vụ -->
    <VDialog v-model="isConvertDialog" max-width="540">
      <VCard class="pa-5 rounded-lg">
        <h6 class="text-h6 font-weight-bold mb-4">Chuyển Lead thành Khách hàng tổ chức &amp; Thương vụ</h6>
        <VTextField v-model="convertForm.companyName" label="Tên tổ chức (Account)" variant="outlined" density="comfortable" class="mb-3" />
        <VTextField v-model="convertForm.dealTitle" label="Tên thương vụ mới (đưa vào bước Có nhu cầu)" variant="outlined" density="comfortable" class="mb-3" />
        <VTextField v-model.number="convertForm.expectedValue" type="number" label="Giá trị thương vụ dự kiến (VNĐ)" variant="outlined" density="comfortable" />
        <div class="d-flex justify-end gap-2 mt-4">
          <VBtn variant="text" @click="isConvertDialog = false">Hủy</VBtn>
          <VBtn color="primary" @click="confirmConvert">Xác nhận mở Thương vụ</VBtn>
        </div>
      </VCard>
    </VDialog>

    <!-- Dialog Tạo Quy tắc phân bổ -->
    <VDialog v-model="isRuleDialog" max-width="560">
      <VCard class="pa-5 rounded-lg">
        <h6 class="text-h6 font-weight-bold mb-4">Tạo Quy tắc Phân bổ Lead tự động</h6>
        <VRow>
          <VCol cols="12"><VTextField v-model="ruleForm.name" label="Tên quy tắc *" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12" sm="6">
            <VSelect
              v-model="ruleForm.criteriaType"
              :items="[
                { title: 'Theo Khu vực địa lý', value: 'REGION' },
                { title: 'Theo Quy mô nhân sự', value: 'COMPANY_SIZE' },
                { title: 'Theo Vai trò người đăng ký', value: 'CONTACT_ROLE' },
              ]"
              label="Tiêu chí phân bổ"
              variant="outlined"
              density="comfortable"
            />
          </VCol>
          <VCol cols="12" sm="6"><VTextField v-model="ruleForm.criteriaValue" label="Giá trị khớp (VD: Hồ Chí Minh, 200, Giám đốc)" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12" sm="8"><VSelect v-model="ruleForm.memberId" :items="staff" item-title="fullName" item-value="id" label="Nhân sự Sales nhận Lead" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12" sm="4"><VTextField v-model.number="ruleForm.allocationUnit" type="number" min="1" max="5" label="Đơn vị nhận" variant="outlined" density="comfortable" /></VCol>
        </VRow>
        <div class="d-flex justify-end gap-2 mt-4">
          <VBtn variant="text" @click="isRuleDialog = false">Hủy</VBtn>
          <VBtn color="primary" @click="saveRule">Lưu quy tắc</VBtn>
        </div>
      </VCard>
    </VDialog>

    <VSnackbar v-model="toast.show" :color="toast.color" timeout="2500" location="top end">
      {{ toast.text }}
    </VSnackbar>
  </div>
</template>

<style scoped>
.table-header-row { background: rgba(var(--v-theme-on-surface), 0.035); }
</style>
