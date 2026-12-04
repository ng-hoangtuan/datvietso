<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useCrmStore } from '@/stores/useCrmStore'

const crm = useCrmStore()
const data = ref<any>(null)
const isLoading = ref(false)
const builderOpen = ref(false)

const sliceForm = ref({
  name: '',
  metric: 'DEAL_VALUE',
  groupBy: 'OWNER',
  chartType: 'bar',
  allowedRoles: 'ALL',
})

const toast = ref({ show: false, text: '', color: 'success' })
const notify = (text: string, color = 'success') => {
  toast.value = { show: true, text, color }
}

const formatMoney = (v?: number) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(v || 0)
const toM = (v?: number) => Math.round((Number(v) || 0) / 1_000_000)

const fetchAnalytics = async () => {
  isLoading.value = true
  try {
    data.value = await crm.apiGet('/reports/analytics')
  }
  finally {
    isLoading.value = false
  }
}

onMounted(() => {
  fetchAnalytics()
})

// Biểu đồ 1: Phễu 7 giai đoạn (Triệu VNĐ)
const funnelSeries = computed(() => [{
  name: 'Giá trị phễu (Triệu ₫)',
  data: (data.value?.stageFunnel || []).map((s: any) => toM(s.value)),
}])
const funnelOptions = computed(() => ({
  chart: { type: 'bar', toolbar: { show: false } },
  colors: ['#2563EB'],
  plotOptions: { bar: { borderRadius: 6, columnWidth: '48%' } },
  dataLabels: { enabled: true, formatter: (v: number) => `${v}M` },
  xaxis: { categories: (data.value?.stageFunnel || []).map((s: any) => s.name) },
}))

// Biểu đồ 2: Deal Size TB & Tổng giá trị theo Nhân viên Sales
const repSeries = computed(() => [
  { name: 'Tổng giá trị (Triệu ₫)', data: (data.value?.salesPerformance || []).map((r: any) => toM(r.totalValue)) },
  { name: 'Deal Size TB (Triệu ₫)', data: (data.value?.salesPerformance || []).map((r: any) => toM(r.avgDealSize)) },
])
const repOptions = computed(() => ({
  chart: { type: 'bar', toolbar: { show: false } },
  colors: ['#6366F1', '#10B981'],
  plotOptions: { bar: { borderRadius: 5, columnWidth: '50%' } },
  xaxis: { categories: (data.value?.salesPerformance || []).map((r: any) => r.name) },
  legend: { position: 'top' },
}))

// Biểu đồ 3: Khối lượng Hoạt động tương tác (Donut)
const actSeries = computed(() => {
  const a = data.value?.actSummary || {}
  return [a.CALL || 0, a.MEETING || 0, a.EMAIL || 0, a.NOTE || 0, a.FILE || 0]
})
const actOptions = {
  chart: { type: 'donut' },
  labels: ['Cuộc gọi', 'Cuộc họp', 'Email', 'Ghi chú', 'Tệp tin'],
  colors: ['#10B981', '#2563EB', '#0EA5E9', '#F59E0B', '#64748B'],
  legend: { position: 'bottom' },
}

const saveSlice = async () => {
  if (!sliceForm.value.name.trim()) return notify('Vui lòng nhập tên lát cắt báo cáo', 'warning')
  try {
    await crm.apiSend('POST', '/reports/saved', sliceForm.value)
    notify('Đã lưu lát cắt báo cáo tùy biến!')
    builderOpen.value = false
    sliceForm.value.name = ''
    await fetchAnalytics()
  }
  catch (err: any) {
    notify(err.message || 'Lỗi lưu lát cắt báo cáo', 'error')
  }
}

const deleteSlice = async (id: string) => {
  try {
    await crm.apiSend('DELETE', `/reports/saved/${id}`)
    notify('Đã xóa lát cắt báo cáo')
    await fetchAnalytics()
  }
  catch (err: any) {
    notify(err.message || 'Không thể xóa lát cắt báo cáo', 'error')
  }
}
</script>

<template>
  <div class="crm-reports-tab">
    <div class="d-flex flex-wrap align-center justify-space-between gap-2 mb-4">
      <div class="d-flex align-center gap-2 flex-wrap">
        <h5 class="text-h5 font-weight-bold mb-0">Báo cáo Kinh doanh &amp; Dự báo Doanh thu</h5>
        <VChip v-if="data" size="small" style="background: #DBEAFE; color: #2563EB;" class="font-weight-bold">
          Phạm vi dữ liệu: {{ data.roleScope }}
        </VChip>
      </div>
      <div class="d-flex gap-2">
        <VBtn variant="outlined" size="small" prepend-icon="ri-refresh-line" :loading="isLoading" @click="fetchAnalytics">Làm mới</VBtn>
        <VBtn color="primary" size="small" prepend-icon="ri-add-chart-line" @click="builderOpen = true">Tự thiết kế lát cắt báo cáo</VBtn>
      </div>
    </div>

    <template v-if="data">
      <!-- 4 Chỉ số KPI cốt lõi (FR-05.1) -->
      <VRow class="mb-4">
        <VCol cols="12" sm="6" lg="3">
          <VCard class="pa-4 rounded-lg border" elevation="0">
            <div class="text-caption font-weight-bold text-uppercase text-medium-emphasis">Doanh thu đã chốt (Won)</div>
            <div class="text-h5 font-weight-bold text-success mt-1">{{ formatMoney(data.summary.wonRevenue) }}</div>
            <div class="text-caption text-medium-emphasis mt-1">{{ data.summary.wonDealsCount }} thương vụ &bull; Tỷ lệ thắng {{ data.summary.winRate }}%</div>
          </VCard>
        </VCol>
        <VCol cols="12" sm="6" lg="3">
          <VCard class="pa-4 rounded-lg border" elevation="0">
            <div class="text-caption font-weight-bold text-uppercase text-medium-emphasis">Dự báo doanh thu (Forecast)</div>
            <div class="text-h5 font-weight-bold mt-1" style="color: #2563EB;">{{ formatMoney(data.summary.forecastRevenue) }}</div>
            <div class="text-caption text-medium-emphasis mt-1">{{ data.summary.openDealsCount }} thương vụ đang mở</div>
          </VCard>
        </VCol>
        <VCol cols="12" sm="6" lg="3">
          <VCard class="pa-4 rounded-lg border" elevation="0">
            <div class="text-caption font-weight-bold text-uppercase text-medium-emphasis">Deal Size trung bình</div>
            <div class="text-h5 font-weight-bold text-info mt-1">{{ formatMoney(data.summary.avgDealSize) }}</div>
            <div class="text-caption text-medium-emphasis mt-1">Tổng {{ data.summary.totalDeals }} thương vụ &bull; {{ data.summary.newLeadsCount }} Lead</div>
          </VCard>
        </VCol>
        <VCol cols="12" sm="6" lg="3">
          <VCard class="pa-4 rounded-lg border" elevation="0">
            <div class="text-caption font-weight-bold text-uppercase text-medium-emphasis">Cường độ hoạt động Sales</div>
            <div class="text-h5 font-weight-bold text-warning mt-1">{{ data.summary.totalActivities }} điểm chạm</div>
            <div class="text-caption text-medium-emphasis mt-1">Gọi: {{ data.actSummary.CALL }} &bull; Họp: {{ data.actSummary.MEETING }} &bull; Email: {{ data.actSummary.EMAIL }}</div>
          </VCard>
        </VCol>
      </VRow>

      <!-- Biểu đồ ApexCharts -->
      <VRow class="mb-4">
        <VCol cols="12" lg="7">
          <VCard class="pa-4 rounded-lg border" elevation="0">
            <h6 class="text-subtitle-1 font-weight-bold mb-2">Phễu chuyển đổi 7 giai đoạn (Triệu VNĐ)</h6>
            <VueApexCharts type="bar" height="270" :options="funnelOptions" :series="funnelSeries" />
          </VCard>
        </VCol>
        <VCol cols="12" lg="5">
          <VCard class="pa-4 rounded-lg border" elevation="0">
            <h6 class="text-subtitle-1 font-weight-bold mb-2">Cơ cấu hoạt động tương tác khách hàng</h6>
            <VueApexCharts type="donut" height="270" :options="actOptions" :series="actSeries" />
          </VCard>
        </VCol>
      </VRow>

      <VRow class="mb-4">
        <VCol cols="12" lg="7">
          <VCard class="pa-4 rounded-lg border" elevation="0">
            <h6 class="text-subtitle-1 font-weight-bold mb-2">Hiệu suất &amp; Deal Size trung bình theo Nhân sự Sales</h6>
            <VueApexCharts type="bar" height="260" :options="repOptions" :series="repSeries" />
          </VCard>
        </VCol>
        <VCol cols="12" lg="5">
          <VCard class="pa-4 rounded-lg border fill-height" elevation="0">
            <h6 class="text-subtitle-1 font-weight-bold mb-3">Thống kê tần suất gặp Đối thủ cạnh tranh</h6>
            <div v-if="!(data.competitorStats?.length)" class="text-caption text-medium-emphasis">Chưa có dữ liệu đối thủ trên thương vụ.</div>
            <div v-for="cp in (data.competitorStats || [])" :key="cp.name" class="d-flex justify-space-between align-center py-2 border-b">
              <strong class="text-body-2">{{ cp.name }}</strong>
              <div class="d-flex gap-2">
                <VChip size="x-small" color="primary" variant="tonal">Gặp {{ cp.total }} deal</VChip>
                <VChip size="x-small" color="success" variant="tonal">Thắng {{ cp.won }}</VChip>
              </div>
            </div>
          </VCard>
        </VCol>
      </VRow>

      <!-- Danh sách Lát cắt báo cáo tùy biến theo Phân quyền (FR-05.2, FR-05.3 / TC-12, TC-13) -->
      <VCard class="pa-4 rounded-lg border" elevation="0">
        <div class="d-flex justify-space-between align-center mb-3">
          <h6 class="text-subtitle-1 font-weight-bold mb-0">Các lát cắt báo cáo tùy biến của bạn ({{ data.savedReports?.length || 0 }})</h6>
          <VBtn size="x-small" variant="tonal" color="primary" prepend-icon="ri-add-line" @click="builderOpen = true">Thêm lát cắt</VBtn>
        </div>
        <VRow>
          <VCol v-for="rep in (data.savedReports || [])" :key="rep.id" cols="12" md="4">
            <VCard class="pa-4 rounded-lg border" elevation="0">
              <div class="d-flex justify-space-between align-start mb-2">
                <strong class="text-body-2">{{ rep.name }}</strong>
                <VBtn icon="ri-delete-bin-line" size="x-small" variant="text" color="error" @click="deleteSlice(rep.id)" />
              </div>
              <div class="d-flex flex-wrap gap-1">
                <VChip size="x-small" color="primary" variant="tonal">Chỉ số: {{ rep.metric }}</VChip>
                <VChip size="x-small" color="info" variant="tonal">Nhóm theo: {{ rep.groupBy }}</VChip>
                <VChip size="x-small" :color="rep.allowedRoles === 'MANAGER' ? 'warning' : 'success'" variant="tonal">
                  Quyền: {{ rep.allowedRoles === 'MANAGER' ? 'Chỉ Quản lý' : 'Toàn đội Sales' }}
                </VChip>
              </div>
            </VCard>
          </VCol>
        </VRow>
      </VCard>
    </template>

    <!-- Dialog Tự thiết kế lát cắt báo cáo (TC-12) -->
    <VDialog v-model="builderOpen" max-width="520">
      <VCard class="pa-5 rounded-lg">
        <h6 class="text-h6 font-weight-bold mb-4">Tự thiết kế lát cắt báo cáo mới</h6>
        <VTextField v-model="sliceForm.name" label="Tên lát cắt báo cáo *" placeholder="VD: Giá trị thương vụ TB theo từng Sales" variant="outlined" density="comfortable" class="mb-3" />
        <VSelect
          v-model="sliceForm.metric"
          :items="[
            { title: 'Tổng giá trị Thương vụ', value: 'DEAL_VALUE' },
            { title: 'Giá trị trung bình (Deal Size)', value: 'AVG_DEAL_SIZE' },
            { title: 'Số lượng Thương vụ mới', value: 'DEAL_COUNT' },
          ]"
          label="Chỉ số đo lường"
          variant="outlined"
          density="comfortable"
          class="mb-3"
        />
        <VSelect
          v-model="sliceForm.groupBy"
          :items="[
            { title: 'Theo Nhân viên Sales', value: 'OWNER' },
            { title: 'Theo 7 giai đoạn Phễu', value: 'STAGE' },
            { title: 'Theo Đối thủ cạnh tranh', value: 'COMPETITOR' },
          ]"
          label="Chiều phân tích (Lát cắt)"
          variant="outlined"
          density="comfortable"
          class="mb-3"
        />
        <VSelect
          v-model="sliceForm.allowedRoles"
          :items="[
            { title: 'Mọi vai trò Sales & Quản lý (ALL)', value: 'ALL' },
            { title: 'Chỉ cấp Quản lý & Ban Giám đốc (MANAGER)', value: 'MANAGER' },
          ]"
          label="Phân quyền xem báo cáo"
          variant="outlined"
          density="comfortable"
        />
        <div class="d-flex justify-end gap-2 mt-4">
          <VBtn variant="text" @click="builderOpen = false">Hủy</VBtn>
          <VBtn color="primary" @click="saveSlice">Lưu lát cắt</VBtn>
        </div>
      </VCard>
    </VDialog>

    <VSnackbar v-model="toast.show" :color="toast.color" timeout="2400" location="top end">
      {{ toast.text }}
    </VSnackbar>
  </div>
</template>
