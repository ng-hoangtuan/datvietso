<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useCrmStore } from '@/stores/useCrmStore'
import CrmDealDetailModal from './CrmDealDetailModal.vue'

const crm = useCrmStore()

const isLoading = ref(false)
const viewMode = ref<'kanban' | 'list'>('kanban')
const selectedPipelineId = ref<string>('')
const statusFilter = ref<'ALL' | 'OPEN' | 'WON' | 'LOST'>('ALL')
const search = ref('')

const pipelines = ref<any[]>([])
const stages = ref<any[]>([])
const deals = ref<any[]>([])
const accounts = ref<any[]>([])
const totalPipelineValue = ref(0)

// Drag & Drop
const draggingDealId = ref<string | null>(null)
const dragOverStage = ref<string | null>(null)

// Modal tạo thương vụ
const isCreateOpen = ref(false)
const isSaving = ref(false)
const createForm = ref({
  title: '',
  accountId: '',
  stageCode: 'CO_NHU_CAU',
  expectedValue: 120000000,
  region: 'TP. Hồ Chí Minh',
  industry: 'Công nghệ thông tin',
  demand: '',
  expectedCloseDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
})

// Modal chi tiết thương vụ 3 cột
const isDetailOpen = ref(false)
const activeDealId = ref<string | null>(null)

const toast = ref({ show: false, text: '', color: 'success' })
const notify = (text: string, color = 'success') => {
  toast.value = { show: true, text, color }
}

const formatMoney = (v?: number | null) => {
  if (v === null || v === undefined) return 'Đã ẩn (Quyền 1 phần)'
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(v)
}

let dealsSearchTimer: ReturnType<typeof setTimeout> | null = null
let dealsReqSeq = 0

const fetchDeals = async () => {
  const seq = ++dealsReqSeq
  isLoading.value = true
  try {
    const params = new URLSearchParams()
    if (selectedPipelineId.value) params.set('pipelineId', selectedPipelineId.value)
    params.set('status', statusFilter.value)
    if (search.value.trim()) params.set('search', search.value.trim())

    const data = await crm.apiGet(`/deals?${params.toString()}`)
    if (seq !== dealsReqSeq) return
    pipelines.value = data.pipelines || []
    if (!selectedPipelineId.value && data.activePipeline?.id) {
      selectedPipelineId.value = data.activePipeline.id
    }
    stages.value = data.stages || []
    deals.value = data.deals || []
    totalPipelineValue.value = data.totalPipelineValue || 0
  }
  catch (err: any) {
    if (seq === dealsReqSeq) notify(err.message || 'Lỗi tải danh sách thương vụ', 'error')
  }
  finally {
    if (seq === dealsReqSeq) isLoading.value = false
  }
}

const onSearchDeals = () => {
  if (dealsSearchTimer) clearTimeout(dealsSearchTimer)
  dealsSearchTimer = setTimeout(() => { fetchDeals() }, 300)
}

const fetchAccounts = async () => {
  try {
    const data = await crm.apiGet('/accounts')
    accounts.value = data.accounts || []
  }
  catch { /* ignore */ }
}

onMounted(async () => {
  await Promise.all([fetchDeals(), fetchAccounts()])
})

const getDealsByStage = (stageCode: string) => deals.value.filter(d => d.stageCode === stageCode)

const openCreate = (stageCode = 'CO_NHU_CAU') => {
  createForm.value = {
    title: '',
    accountId: accounts.value[0]?.id || '',
    stageCode,
    expectedValue: 120000000,
    region: 'TP. Hồ Chí Minh',
    industry: 'Công nghệ thông tin',
    demand: '',
    expectedCloseDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
  }
  isCreateOpen.value = true
}

const saveCreate = async () => {
  if (!createForm.value.title.trim()) return notify('Vui lòng nhập tên thương vụ', 'warning')
  isSaving.value = true
  try {
    await crm.apiSend('POST', '/deals', {
      ...createForm.value,
      pipelineId: selectedPipelineId.value,
    })
    notify('Đã tạo thương vụ mới thành công!')
    isCreateOpen.value = false
    await fetchDeals()
  }
  catch (err: any) {
    notify(err.message || 'Lỗi tạo thương vụ', 'error')
  }
  finally {
    isSaving.value = false
  }
}

const openDetail = (dealId: string) => {
  activeDealId.value = dealId
  isDetailOpen.value = true
}

// HTML5 Drag & Drop chuyển cột 7 giai đoạn
const onDragStart = (dealId: string) => {
  draggingDealId.value = dealId
}
const onDragEnd = () => {
  draggingDealId.value = null
  dragOverStage.value = null
}
const onDropStage = async (targetStageCode: string) => {
  const id = draggingDealId.value
  dragOverStage.value = null
  draggingDealId.value = null
  if (!id) return

  const deal = deals.value.find(d => d.id === id)
  if (!deal || deal.stageCode === targetStageCode) return

  const prevStage = deal.stageCode
  deal.stageCode = targetStageCode
  try {
    await crm.apiSend('PATCH', `/deals/${id}/stage`, { stageCode: targetStageCode })
    notify('Đã chuyển giai đoạn thương vụ!')
    await fetchDeals()
  }
  catch (err: any) {
    deal.stageCode = prevStage
    notify(err.message || 'Không thể chuyển giai đoạn', 'error')
  }
}

const getStageLabel = (code: string) => stages.value.find(s => s.code === code)?.name || code
</script>

<template>
  <div class="crm-pipeline-deals">
    <!-- Thanh công cụ Phễu 7 giai đoạn (tông tím #DBEAFE / #2563EB chuẩn giao diện Đất Việt) -->
    <VCard class="pa-4 mb-4 rounded-lg border" elevation="0">
      <div class="d-flex flex-wrap align-center justify-space-between gap-3">
        <div class="d-flex flex-wrap align-center gap-3">
          <VSelect
            v-model="selectedPipelineId"
            :items="pipelines"
            item-title="name"
            item-value="id"
            label="Quy trình bán hàng (Pipeline)"
            density="comfortable"
            variant="outlined"
            hide-details
            style="min-width: 260px;"
            @update:model-value="fetchDeals"
          />
          <VTextField
            v-model="search"
            placeholder="Tìm thương vụ, khách hàng, đầu mối..."
            prepend-inner-icon="ri-search-line"
            density="comfortable"
            variant="outlined"
            hide-details
            clearable
            style="min-width: 260px;"
            @update:model-value="onSearchDeals"
          />
          <VSelect
            v-model="statusFilter"
            :items="[
              { title: 'Tất cả thương vụ', value: 'ALL' },
              { title: 'Đang theo đuổi', value: 'OPEN' },
              { title: 'Đã chốt thành công', value: 'WON' },
              { title: 'Thất bại', value: 'LOST' },
            ]"
            density="comfortable"
            variant="outlined"
            hide-details
            style="min-width: 190px;"
            @update:model-value="fetchDeals"
          />
        </div>

        <div class="d-flex flex-wrap align-center gap-2">
          <div class="pipeline-summary-pill px-3 py-2 rounded-lg">
            <span class="text-caption font-weight-medium me-2">Tổng phễu:</span>
            <strong class="text-body-2" style="color: #2563EB;">{{ formatMoney(totalPipelineValue) }}</strong>
            <span class="text-caption ms-2">&bull; {{ deals.length }} thương vụ</span>
          </div>

          <div class="d-inline-flex align-center gap-1 pa-1 rounded-lg border bg-surface">
            <VBtn
              size="small"
              :variant="viewMode === 'kanban' ? 'flat' : 'text'"
              :color="viewMode === 'kanban' ? 'primary' : 'secondary'"
              prepend-icon="ri-layout-column-line"
              class="text-none px-3"
              @click="viewMode = 'kanban'"
            >
              Kanban
            </VBtn>
            <VBtn
              size="small"
              :variant="viewMode === 'list' ? 'flat' : 'text'"
              :color="viewMode === 'list' ? 'primary' : 'secondary'"
              prepend-icon="ri-list-check-2"
              class="text-none px-3"
              @click="viewMode = 'list'"
            >
              Danh sách
            </VBtn>
          </div>

          <VBtn color="primary" prepend-icon="ri-add-line" @click="openCreate()">
            Thêm thương vụ
          </VBtn>
        </div>
      </div>
    </VCard>

    <!-- CHẾ ĐỘ 1: BẢNG KANBAN 7 GIAI ĐOẠN TIẾNG VIỆT (Có nhu cầu -> Thanh toán) -->
    <div v-if="viewMode === 'kanban'" class="kanban-scroll-wrap">
      <div class="kanban-row">
        <div
          v-for="stage in stages"
          :key="stage.code"
          class="kanban-col"
          :class="{ 'is-drag-over': dragOverStage === stage.code }"
          @dragover.prevent="dragOverStage = stage.code"
          @dragleave="dragOverStage === stage.code && (dragOverStage = null)"
          @drop.prevent="onDropStage(stage.code)"
        >
          <!-- Đầu cột dạng thẻ màu -->
          <div class="kanban-col-head pa-3 rounded-t-lg" :style="{ borderTop: `3px solid ${stage.color}` }">
            <div class="d-flex align-center justify-space-between mb-1">
              <div class="d-flex align-center gap-2">
                <span class="stage-dot" :style="{ backgroundColor: stage.color }" />
                <span class="font-weight-bold text-body-2">{{ stage.name }}</span>
              </div>
              <VChip size="x-small" variant="tonal" :color="stage.color" class="font-weight-bold">
                {{ getDealsByStage(stage.code).length }}
              </VChip>
            </div>
            <div class="d-flex align-center justify-space-between text-caption text-medium-emphasis">
              <strong class="text-high-emphasis">{{ formatMoney(stage.totalValue) }}</strong>
              <VBtn icon="ri-add-line" size="x-small" variant="text" density="compact" title="Thêm thương vụ vào bước này" @click="openCreate(stage.code)" />
            </div>
          </div>

          <!-- Danh sách thẻ thương vụ -->
          <div class="kanban-col-body pa-2">
            <div
              v-if="getDealsByStage(stage.code).length === 0"
              class="text-center py-8 text-caption text-medium-emphasis border-dashed rounded-lg"
            >
              Kéo thả thương vụ vào đây
            </div>

            <div
              v-for="d in getDealsByStage(stage.code)"
              :key="d.id"
              class="deal-card pa-3 mb-2 rounded-lg"
              draggable="true"
              @dragstart="onDragStart(d.id)"
              @dragend="onDragEnd"
              @click="openDetail(d.id)"
            >
              <div class="d-flex align-center justify-space-between mb-1">
                <span class="text-caption font-weight-bold" style="color: #2563EB;">{{ d.code }}</span>
                <div class="d-flex align-center gap-1">
                  <VChip v-if="d.signalCount > 0" size="x-small" color="warning" variant="tonal" title="Có tín hiệu Base Signal từ khách hàng">
                    <VIcon icon="ri-flashlight-fill" size="11" class="me-1" />{{ d.signalCount }}
                  </VChip>
                  <VChip v-if="d.status === 'WON'" size="x-small" color="success" variant="flat">Thắng</VChip>
                  <VChip v-else-if="d.status === 'LOST'" size="x-small" color="error" variant="flat">Thất bại</VChip>
                </div>
              </div>

              <div class="font-weight-bold text-body-2 mb-1 deal-title">{{ d.title }}</div>

              <div class="text-caption text-medium-emphasis mb-2 text-truncate">
                <VIcon icon="ri-building-2-line" size="13" class="me-1" />{{ d.accountName }}
              </div>

              <div class="d-flex align-center justify-space-between mb-2">
                <strong v-if="!d.isPartialView" class="text-body-2 text-success">{{ formatMoney(d.expectedValue) }}</strong>
                <VChip v-else size="x-small" color="secondary" variant="tonal">
                  <VIcon icon="ri-lock-line" size="11" class="me-1" />Ẩn giá trị (Quyền 1 phần)
                </VChip>
                <span class="text-caption text-medium-emphasis">{{ d.probability }}%</span>
              </div>

              <div class="d-flex align-center justify-space-between pt-2 border-t text-caption text-medium-emphasis">
                <div class="d-flex align-center gap-1 text-truncate" style="max-width: 145px;">
                  <VAvatar size="20" color="primary" variant="tonal">
                    <VImg v-if="d.owner?.avatar" :src="d.owner.avatar" />
                    <span v-else style="font-size: 10px;">{{ (d.owner?.fullName || 'S').charAt(0) }}</span>
                  </VAvatar>
                  <span class="text-truncate">{{ d.owner?.fullName }}</span>
                </div>
                <div class="d-flex align-center gap-2">
                  <span title="Số điểm chạm / hoạt động"><VIcon icon="ri-chat-history-line" size="13" class="me-1" />{{ d.touchpointCount }}</span>
                  <span title="Cộng tác viên"><VIcon icon="ri-team-line" size="13" class="me-1" />{{ d.collaboratorCount }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- CHẾ ĐỘ 2: DANH SÁCH THƯƠNG VỤ -->
    <VCard v-else class="rounded-lg border overflow-hidden" elevation="0">
      <VTable hover density="comfortable">
        <thead>
          <tr class="table-header-row">
            <th>MÃ &amp; THƯƠNG VỤ</th>
            <th>KHÁCH HÀNG TỔ CHỨC</th>
            <th>GIAI ĐOẠN</th>
            <th class="text-end">GIÁ TRỊ DỰ KIẾN</th>
            <th>PHỤ TRÁCH</th>
            <th class="text-center">ĐIỂM CHẠM</th>
            <th class="text-end">THAO TÁC</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="d in deals" :key="d.id" class="cursor-pointer" @click="openDetail(d.id)">
            <td>
              <div class="font-weight-bold text-body-2" style="color: #2563EB;">{{ d.code }}</div>
              <div class="font-weight-medium text-body-2">{{ d.title }}</div>
            </td>
            <td class="text-body-2">{{ d.accountName }}</td>
            <td><VChip size="small" color="primary" variant="tonal">{{ getStageLabel(d.stageCode) }}</VChip></td>
            <td class="text-end font-weight-bold text-success">{{ formatMoney(d.expectedValue) }}</td>
            <td class="text-body-2">{{ d.owner?.fullName }}</td>
            <td class="text-center">{{ d.touchpointCount }}</td>
            <td class="text-end">
              <VBtn size="small" variant="tonal" color="primary" @click.stop="openDetail(d.id)">Mở chi tiết 3 cột</VBtn>
            </td>
          </tr>
        </tbody>
      </VTable>
    </VCard>

    <!-- Dialog Tạo Thương vụ mới -->
    <VDialog v-model="isCreateOpen" max-width="680">
      <VCard class="pa-5 rounded-lg">
        <div class="d-flex align-center justify-space-between mb-4">
          <h6 class="text-h6 font-weight-bold mb-0">Tạo Thương vụ mới</h6>
          <VBtn icon="ri-close-line" variant="text" size="small" @click="isCreateOpen = false" />
        </div>
        <VRow>
          <VCol cols="12">
            <VTextField v-model="createForm.title" label="Tên thương vụ *" placeholder="VD: Triển khai CRM cho 50 Sales — Công ty ABC" variant="outlined" density="comfortable" />
          </VCol>
          <VCol cols="12" sm="6">
            <VSelect
              v-model="createForm.accountId"
              :items="accounts"
              item-title="companyName"
              item-value="id"
              label="Khách hàng tổ chức (Account)"
              variant="outlined"
              density="comfortable"
            />
          </VCol>
          <VCol cols="12" sm="6">
            <VSelect
              v-model="createForm.stageCode"
              :items="stages"
              item-title="name"
              item-value="code"
              label="Giai đoạn khởi tạo"
              variant="outlined"
              density="comfortable"
            />
          </VCol>
          <VCol cols="12" sm="6">
            <VTextField v-model.number="createForm.expectedValue" type="number" label="Giá trị hợp đồng dự kiến (VNĐ)" variant="outlined" density="comfortable" />
          </VCol>
          <VCol cols="12" sm="6">
            <VTextField v-model="createForm.expectedCloseDate" type="date" label="Ngày dự kiến chốt" variant="outlined" density="comfortable" />
          </VCol>
          <VCol cols="12" sm="6">
            <VSelect v-model="createForm.region" :items="['TP. Hồ Chí Minh', 'Hà Nội', 'Đà Nẵng', 'Miền Tây / Khác']" label="Khu vực địa lý" variant="outlined" density="comfortable" />
          </VCol>
          <VCol cols="12" sm="6">
            <VTextField v-model="createForm.industry" label="Ngành nghề" variant="outlined" density="comfortable" />
          </VCol>
          <VCol cols="12">
            <VTextarea v-model="createForm.demand" label="Nhu cầu cụ thể của khách hàng" rows="2" variant="outlined" density="comfortable" />
          </VCol>
        </VRow>
        <div class="d-flex justify-end gap-2 mt-4">
          <VBtn variant="text" @click="isCreateOpen = false">Hủy</VBtn>
          <VBtn color="primary" :loading="isSaving" @click="saveCreate">Tạo thương vụ</VBtn>
        </div>
      </VCard>
    </VDialog>

    <!-- Chi tiết Thương vụ 3 cột -->
    <CrmDealDetailModal
      v-model="isDetailOpen"
      :deal-id="activeDealId"
      @updated="fetchDeals"
    />

    <VSnackbar v-model="toast.show" :color="toast.color" timeout="2500" location="top end">
      {{ toast.text }}
    </VSnackbar>
  </div>
</template>

<style scoped>
.pipeline-summary-pill {
  background: #DBEAFE;
  border: 1px solid rgba(37, 99, 235, 0.2);
}
.kanban-scroll-wrap {
  overflow-x: auto;
  padding-bottom: 12px;
}
.kanban-row {
  display: flex;
  gap: 14px;
  min-width: 1750px;
}
.kanban-col {
  flex: 1 0 245px;
  max-width: 280px;
  background: rgba(var(--v-theme-on-surface), 0.025);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  transition: border-color 0.2s, background-color 0.2s;
}
.kanban-col.is-drag-over {
  border-color: #2563EB;
  background: rgba(219, 234, 254, 0.45);
}
.kanban-col-head {
  background: rgb(var(--v-theme-surface));
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}
.stage-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
}
.kanban-col-body {
  flex: 1;
  min-height: 460px;
  max-height: calc(100vh - 280px);
  overflow-y: auto;
}
.deal-card {
  background: rgb(var(--v-theme-surface));
  border: 1px solid rgba(var(--v-theme-on-surface), 0.09);
  cursor: pointer;
  transition: transform 0.15s, box-shadow 0.15s, border-color 0.15s;
}
.deal-card:hover {
  border-color: #2563EB;
  transform: translateY(-2px);
  box-shadow: 0 6px 16px rgba(37, 99, 235, 0.12);
}
.deal-title {
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.border-dashed {
  border: 1px dashed rgba(var(--v-theme-on-surface), 0.2);
}
.table-header-row {
  background: rgba(var(--v-theme-on-surface), 0.035);
}
</style>
