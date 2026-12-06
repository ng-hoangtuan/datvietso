<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useCrmStore } from '@/stores/useCrmStore'
import { appConfirm, appPrompt } from '@/composables/useAppDialog'

const props = defineProps<{
  modelValue: boolean
  dealId: string | null
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', v: boolean): void
  (e: 'updated'): void
}>()

const crm = useCrmStore()

const isLoading = ref(false)
const detail = ref<any>(null)
const composerTab = ref<'NOTE' | 'MEETING' | 'EMAIL' | 'CALL' | 'FILE'>('NOTE')
const timelineFilter = ref<'ALL' | 'NOTE' | 'MEETING' | 'EMAIL' | 'CALL' | 'AUDIT'>('ALL')

// Chỉnh sửa cột trái (FR-01)
const editLeft = ref(false)
const leftForm = ref<any>({})

// Bộ soạn thảo cột giữa (FR-02)
const noteText = ref('')
const meetingForm = ref({
  title: '',
  occurredAt: new Date().toISOString().slice(0, 16),
  location: 'Google Meet / Văn phòng khách hàng',
  participants: '',
  summary: '',
  postMeetingNotes: '',
})
const emailForm = ref({
  to: '',
  templateId: '',
  subject: '',
  body: '',
  quoteLink: 'https://datvietso.vn/bao-gia/chi-tiet',
})
const callForm = ref({
  duration: '10 phút',
  outcome: 'Đã kết nối',
  summary: '',
})
const fileNote = ref('')
const isUploading = ref(false)
const isSubmitting = ref(false)

// Biên bản sau họp inline (TC-02)
const editingMeetingId = ref<string | null>(null)
const postMeetingDraft = ref('')

// Cột phải: Cộng tác đa vai trò & Phân quyền (FR-03)
const inviteDialog = ref(false)
const inviteForm = ref({
  userId: '',
  collaborationRole: 'Giải pháp',
  visibilityScope: 'FULL' as 'FULL' | 'PARTIAL',
})
const commentBody = ref('')

const toast = ref({ show: false, text: '', color: 'success' })
const notify = (text: string, color = 'success') => {
  toast.value = { show: true, text, color }
}

const formatMoney = (v?: number | null) => {
  if (v === null || v === undefined) return 'Đã ẩn (Quyền 1 phần)'
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(v)
}

const formatDateTime = (d?: string) => {
  if (!d) return ''
  const dt = new Date(d)
  return isNaN(dt.getTime()) ? '' : dt.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })
}

const loadDetail = async () => {
  if (!props.dealId) return
  isLoading.value = true
  try {
    detail.value = await crm.apiGet(`/deals/${props.dealId}`)
    const d = detail.value.deal
    leftForm.value = {
      expectedValue: d.expectedValue ?? 0,
      industry: d.industry || '',
      region: d.region || '',
      demand: d.demand || '',
      icpId: d.icpId || null,
      competitorIds: [...(d.competitorIds || [])],
      painPointIds: [...(d.painPointIds || [])],
      valuePropositionIds: [...(d.valuePropositionIds || [])],
    }
    emailForm.value.to = d.primaryContactEmail || detail.value.account?.email || ''
  }
  catch (err: any) {
    notify(err.message || 'Không có quyền truy cập thương vụ này', 'error')
    emit('update:modelValue', false)
  }
  finally {
    isLoading.value = false
  }
}

watch(() => [props.modelValue, props.dealId], ([open, id]) => {
  if (open && id) {
    editLeft.value = false
    loadDetail()
  }
})

const deal = computed(() => detail.value?.deal)
const access = computed(() => detail.value?.access || {})
const stages = computed(() => detail.value?.pipeline?.stages || [])
const dicts = computed(() => detail.value?.dictionaries || {})

const currentStageIdx = computed(() => {
  if (!deal.value) return 0
  return Math.max(0, stages.value.findIndex((s: any) => s.code === deal.value.stageCode))
})

const filteredActivities = computed(() => {
  const list = detail.value?.activities || []
  if (timelineFilter.value === 'ALL') return list
  return list.filter((a: any) => a.activityType === timelineFilter.value)
})

const resolveDictNames = (ids: string[] = [], list: any[] = []) => {
  const map = Object.fromEntries(list.map(i => [i.id, i.name]))
  return ids.map(id => map[id] || id)
}

const activeOnly = (list: any[] = []) => list.filter(i => i.isActive !== false)

const changeStage = async (stageCode: string) => {
  if (!props.dealId || access.value.isPartialView) return
  try {
    await crm.apiSend('PATCH', `/deals/${props.dealId}/stage`, { stageCode })
    notify('Đã cập nhật giai đoạn thương vụ!')
    await loadDetail()
    emit('updated')
  }
  catch (err: any) {
    notify(err.message || 'Không thể chuyển giai đoạn thương vụ', 'error')
  }
}

const markStatus = async (status: 'WON' | 'LOST') => {
  if (!props.dealId || access.value.isPartialView) return
  let lostReason = ''
  if (status === 'LOST') {
    const r = await appPrompt({
      title: 'Ghi nhận Thương vụ thất bại',
      message: 'Chọn nhanh hoặc nhập lý do thương vụ chưa chốt được để phục vụ báo cáo phân tích:',
      inputLabel: 'Lý do thất bại',
      defaultValue: 'Khách hàng hoãn ngân sách / chọn đối thủ cạnh tranh',
      suggestions: [
        'Khách hàng hoãn ngân sách sang quý sau',
        'Khách hàng chọn đối thủ có giá thấp hơn',
        'Chưa đáp ứng yêu cầu kỹ thuật đặc thù',
        'Không liên hệ được với người ra quyết định',
      ],
      confirmText: 'Xác nhận thất bại',
      cancelText: 'Hủy bỏ',
      color: 'error',
      icon: 'ri-close-circle-line',
      required: true,
    })
    if (r === null) return
    lostReason = r
  }
  try {
    await crm.apiSend('PUT', `/deals/${props.dealId}`, {
      status,
      ...(status === 'WON' ? { stageCode: 'THANH_TOAN', probability: 100 } : { lostReason, probability: 0 }),
    })
    notify(status === 'WON' ? 'Chúc mừng chốt thương vụ thành công!' : 'Đã ghi nhận thương vụ thất bại')
    await loadDetail()
    emit('updated')
  }
  catch (err: any) {
    notify(err.message || 'Không thể cập nhật trạng thái thương vụ', 'error')
  }
}

const saveLeftAttributes = async () => {
  if (!props.dealId) return
  isSubmitting.value = true
  try {
    await crm.apiSend('PUT', `/deals/${props.dealId}`, leftForm.value)
    notify('Đã lưu thuộc tính & danh mục B2B vào thương vụ!')
    editLeft.value = false
    await loadDetail()
    emit('updated')
  }
  catch (err: any) {
    notify(err.message || 'Lỗi lưu thuộc tính thương vụ', 'error')
  }
  finally {
    isSubmitting.value = false
  }
}

const applyEmailTemplate = (tplId: string) => {
  const tpl = (dicts.value.emailTemplates || []).find((t: any) => t.id === tplId)
  if (!tpl) return
  const rep = (s: string) => s
    .replaceAll('{{companyName}}', deal.value?.accountName || 'Quý Công ty')
    .replaceAll('{{contactName}}', deal.value?.primaryContactName || 'Anh/Chị')
    .replaceAll('{{dealTitle}}', deal.value?.title || '')
  emailForm.value.subject = rep(tpl.subject || '')
  emailForm.value.body = rep(tpl.body || '')
}

const postActivity = async (activityType: string, title: string, summary: string, meta: any = {}, attachmentUrl?: string, attachmentName?: string) => {
  if (!props.dealId) return
  isSubmitting.value = true
  try {
    await crm.apiSend('POST', `/deals/${props.dealId}/activities`, {
      activityType, title, summary, meta, attachmentUrl, attachmentName,
    })
    notify('Đã ghi nhận vào dòng thời gian thương vụ!')
    await loadDetail()
    emit('updated')
  }
  catch (err: any) {
    notify(err.message || 'Lỗi ghi nhận hoạt động', 'error')
  }
  finally {
    isSubmitting.value = false
  }
}

const submitNote = async () => {
  if (!noteText.value.trim()) return notify('Vui lòng nhập nội dung ghi chú', 'warning')
  await postActivity('NOTE', 'Ghi chú thương vụ', noteText.value.trim())
  noteText.value = ''
}

const submitMeeting = async () => {
  if (!meetingForm.value.title.trim()) return notify('Vui lòng nhập tiêu đề cuộc họp', 'warning')
  await postActivity('MEETING', meetingForm.value.title.trim(), meetingForm.value.summary, {
    occurredAt: meetingForm.value.occurredAt,
    location: meetingForm.value.location,
    participants: meetingForm.value.participants,
    postMeetingNotes: meetingForm.value.postMeetingNotes,
  })
  meetingForm.value.title = ''
  meetingForm.value.summary = ''
  meetingForm.value.postMeetingNotes = ''
}

const savePostMeetingNotes = async (actId: string) => {
  if (!props.dealId) return
  try {
    await crm.apiSend('PUT', `/deals/${props.dealId}/activities/${actId}`, { postMeetingNotes: postMeetingDraft.value })
    editingMeetingId.value = null
    notify('Đã lưu biên bản sau cuộc họp!')
    await loadDetail()
  }
  catch (err: any) {
    notify(err.message || 'Lỗi lưu biên bản cuộc họp', 'error')
  }
}

const submitEmail = async () => {
  if (!emailForm.value.subject.trim()) return notify('Vui lòng nhập tiêu đề Email', 'warning')
  await postActivity('EMAIL', emailForm.value.subject.trim(), emailForm.value.body, {
    to: emailForm.value.to,
    quoteLink: emailForm.value.quoteLink,
    opened: false,
  })
  emailForm.value.subject = ''
  emailForm.value.body = ''
}

// Mô phỏng / ghi nhận Base Signal khi khách mở email hoặc click báo giá (TC-03)
const triggerBaseSignal = async (actId: string, signalType: 'OPENED' | 'CLICKED_LINK') => {
  if (!props.dealId) return
  try {
    const res = await crm.apiSend('POST', `/deals/${props.dealId}/activities/${actId}/signal`, {
      signalType,
      targetUrl: signalType === 'OPENED' ? 'Email báo giá' : 'Link Báo giá & Hồ sơ năng lực',
    })
    notify(res.message || 'Base Signal đã kích hoạt!', 'warning')
    await loadDetail()
    emit('updated')
  }
  catch (err: any) {
    notify(err.message || 'Lỗi kích hoạt Base Signal', 'error')
  }
}

const submitCall = async () => {
  if (!callForm.value.summary.trim()) return notify('Vui lòng nhập nội dung cuộc gọi', 'warning')
  await postActivity('CALL', `Cuộc gọi khách hàng (${callForm.value.outcome})`, callForm.value.summary.trim(), {
    duration: callForm.value.duration,
    outcome: callForm.value.outcome,
  })
  callForm.value.summary = ''
}

const onUploadFile = async (e: Event) => {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  isUploading.value = true
  try {
    const up = await crm.uploadFile(file)
    await postActivity('FILE', `Tệp đính kèm: ${up.filename}`, fileNote.value || `Dung lượng ${(up.size / 1024).toFixed(1)} KB`, {}, up.url, up.filename)
    fileNote.value = ''
  }
  catch (err: any) {
    notify(err.message || 'Lỗi tải tệp lên', 'error')
  }
  finally {
    isUploading.value = false
    input.value = ''
  }
}

const inviteCollaborator = async () => {
  if (!inviteForm.value.userId || !props.dealId) return notify('Vui lòng chọn thành viên', 'warning')
  try {
    await crm.apiSend('POST', `/deals/${props.dealId}/collaborators`, inviteForm.value)
    notify('Đã mời cộng tác viên vào thương vụ!')
    inviteDialog.value = false
    inviteForm.value.userId = ''
    await loadDetail()
    emit('updated')
  }
  catch (err: any) {
    notify(err.message || 'Không thể mời cộng tác viên', 'error')
  }
}

const removeCollaborator = async (userId: string) => {
  if (!props.dealId) return
  const ok = await appConfirm({
    title: 'Thu hồi quyền cộng tác',
    message: 'Thu hồi quyền truy cập của cộng tác viên này khỏi thương vụ? Họ sẽ không còn xem được chi tiết thương vụ này nữa.',
    confirmText: 'Thu hồi quyền',
    cancelText: 'Hủy bỏ',
    color: 'error',
    icon: 'ri-user-unfollow-line',
  })
  if (!ok) return
  try {
    await crm.apiSend('DELETE', `/deals/${props.dealId}/collaborators/${userId}`)
    notify('Đã thu hồi quyền cộng tác viên')
    await loadDetail()
    emit('updated')
  }
  catch (err: any) {
    notify(err.message || 'Không thể thu hồi quyền cộng tác', 'error')
  }
}

const submitComment = async () => {
  if (!commentBody.value.trim() || !props.dealId) return
  try {
    await crm.apiSend('POST', `/deals/${props.dealId}/comments`, { body: commentBody.value.trim() })
    commentBody.value = ''
    await loadDetail()
  }
  catch (err: any) {
    notify(err.message || 'Lỗi gửi thảo luận', 'error')
  }
}

const actBadge = (t: string) => {
  switch (t) {
    case 'NOTE': return { label: 'Ghi chú', color: 'warning', icon: 'ri-sticky-note-line' }
    case 'MEETING': return { label: 'Cuộc họp', color: 'primary', icon: 'ri-calendar-event-line' }
    case 'EMAIL': return { label: 'Email', color: 'info', icon: 'ri-mail-send-line' }
    case 'CALL': return { label: 'Cuộc gọi', color: 'success', icon: 'ri-phone-line' }
    case 'FILE': return { label: 'Tệp tin', color: 'secondary', icon: 'ri-attachment-2' }
    default: return { label: 'Nhật ký Audit', color: 'secondary', icon: 'ri-history-line' }
  }
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    fullscreen
    scrollable
    transition="dialog-bottom-transition"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <VCard class="deal-modal-root">
      <!-- HEADER + THANH 7 GIAI ĐOẠN TƯƠNG TÁC -->
      <div class="px-5 py-3 border-b bg-surface">
        <div class="d-flex flex-wrap align-center justify-space-between gap-3 mb-3">
          <div class="d-flex align-center gap-3">
            <VBtn icon="ri-arrow-left-line" variant="tonal" size="small" @click="emit('update:modelValue', false)" />
            <div>
              <div class="d-flex align-center gap-2 flex-wrap">
                <VChip v-if="deal" size="small" style="background: #DBEAFE; color: #2563EB;" class="font-weight-bold">{{ deal.code }}</VChip>
                <h5 class="text-h5 font-weight-bold mb-0">{{ deal?.title || 'Chi tiết Thương vụ' }}</h5>
                <VChip v-if="access.isPartialView" size="small" color="warning" variant="tonal" prepend-icon="ri-lock-line">
                  Quyền xem một phần (Ẩn giá trị thương mại)
                </VChip>
              </div>
              <div class="text-body-2 text-medium-emphasis mt-1 d-flex flex-wrap gap-4">
                <span><VIcon icon="ri-building-2-line" size="15" class="me-1" />{{ deal?.accountName }}</span>
                <span v-if="deal?.primaryContactName"><VIcon icon="ri-user-line" size="15" class="me-1" />{{ deal.primaryContactName }}</span>
                <span v-if="!access.isPartialView" class="font-weight-bold text-success">{{ formatMoney(deal?.expectedValue) }}</span>
              </div>
            </div>
          </div>

          <div class="d-flex align-center gap-2">
            <template v-if="!access.isPartialView">
              <VBtn color="success" variant="flat" size="small" prepend-icon="ri-checkbox-circle-line" @click="markStatus('WON')">Thành công</VBtn>
              <VBtn color="error" variant="flat" size="small" prepend-icon="ri-close-circle-line" @click="markStatus('LOST')">Thất bại</VBtn>
            </template>
            <VBtn icon="ri-close-line" variant="text" @click="emit('update:modelValue', false)" />
          </div>
        </div>

        <!-- Thanh 7 bước phễu -->
        <div v-if="stages.length" class="chevron-bar">
          <button
            v-for="(st, idx) in stages"
            :key="st.code"
            type="button"
            class="chevron-item"
            :class="{ passed: idx < currentStageIdx, active: st.code === deal?.stageCode }"
            @click="changeStage(st.code)"
          >
            {{ idx + 1 }}. {{ st.name }}
          </button>
        </div>
      </div>

      <!-- BỐ CỤC 3 CỘT CHUẨN tabCRM.md -->
      <VCardText class="pa-4 deal-modal-bg">
        <div v-if="isLoading && !detail" class="py-12 text-center">
          <VProgressCircular indeterminate color="primary" size="40" />
        </div>

        <VRow v-else-if="deal" dense>
          <!-- CỘT TRÁI: THÔNG TIN THUỘC TÍNH & DANH MỤC B2B CHUẨN HÓA (FR-01) -->
          <VCol cols="12" lg="3" class="pe-lg-2">
            <VCard class="pa-4 mb-3 rounded-lg border" elevation="0">
              <div class="d-flex align-center justify-space-between mb-3">
                <span class="text-caption font-weight-bold text-uppercase text-medium-emphasis">Thông tin thương vụ</span>
                <VBtn v-if="!editLeft" size="x-small" variant="tonal" color="primary" @click="editLeft = true">Chỉnh sửa</VBtn>
                <div v-else class="d-flex gap-1">
                  <VBtn size="x-small" variant="text" @click="editLeft = false">Hủy</VBtn>
                  <VBtn size="x-small" color="primary" :loading="isSubmitting" @click="saveLeftAttributes">Lưu</VBtn>
                </div>
              </div>

              <template v-if="!editLeft">
                <div class="kv"><span>Giá trị dự kiến</span><strong :class="access.isPartialView ? 'text-medium-emphasis' : 'text-success'">{{ formatMoney(deal.expectedValue) }}</strong></div>
                <div class="kv"><span>Xác suất</span><strong style="color: #2563EB;">{{ deal.probability }}%</strong></div>
                <div class="kv"><span>Khu vực</span><strong>{{ deal.region || '—' }}</strong></div>
                <div class="kv"><span>Ngành nghề</span><strong>{{ deal.industry || '—' }}</strong></div>
                <div class="kv"><span>Nhu cầu</span><strong>{{ deal.demand || '—' }}</strong></div>
              </template>
              <template v-else>
                <VTextField v-if="!access.isPartialView" v-model.number="leftForm.expectedValue" type="number" label="Giá trị dự kiến (VNĐ)" density="compact" variant="outlined" class="mb-2" />
                <VSelect v-model="leftForm.region" :items="['TP. Hồ Chí Minh', 'Hà Nội', 'Đà Nẵng', 'Miền Tây / Khác']" label="Khu vực" density="compact" variant="outlined" class="mb-2" />
                <VTextField v-model="leftForm.industry" label="Ngành nghề" density="compact" variant="outlined" class="mb-2" />
                <VTextarea v-model="leftForm.demand" label="Nhu cầu cụ thể" rows="2" density="compact" variant="outlined" />
              </template>
            </VCard>

            <!-- Danh mục chiến lược B2B gắn từ Setting (FR-01.3) -->
            <VCard class="pa-4 mb-3 rounded-lg border" elevation="0">
              <div class="text-caption font-weight-bold text-uppercase text-medium-emphasis mb-3">Danh mục B2B chuẩn hóa</div>
              <template v-if="!editLeft">
                <div class="mb-3">
                  <div class="text-caption text-medium-emphasis mb-1">Đối thủ cạnh tranh</div>
                  <div class="d-flex flex-wrap gap-1">
                    <VChip v-for="n in resolveDictNames(deal.competitorIds, dicts.competitors)" :key="n" size="x-small" color="error" variant="tonal">{{ n }}</VChip>
                    <span v-if="!(deal.competitorIds?.length)" class="text-caption text-medium-emphasis">Chưa gắn</span>
                  </div>
                </div>
                <div class="mb-3">
                  <div class="text-caption text-medium-emphasis mb-1">Nỗi đau &amp; Rào cản (Pain Point)</div>
                  <div class="d-flex flex-wrap gap-1">
                    <VChip v-for="n in resolveDictNames(deal.painPointIds, dicts.painPoints)" :key="n" size="x-small" color="warning" variant="tonal">{{ n }}</VChip>
                    <span v-if="!(deal.painPointIds?.length)" class="text-caption text-medium-emphasis">Chưa gắn</span>
                  </div>
                </div>
                <div class="mb-3">
                  <div class="text-caption text-medium-emphasis mb-1">Giá trị đề xuất (Value Proposition)</div>
                  <div class="d-flex flex-wrap gap-1">
                    <VChip v-for="n in resolveDictNames(deal.valuePropositionIds, dicts.valuePropositions)" :key="n" size="x-small" color="success" variant="tonal">{{ n }}</VChip>
                    <span v-if="!(deal.valuePropositionIds?.length)" class="text-caption text-medium-emphasis">Chưa gắn</span>
                  </div>
                </div>
                <div>
                  <div class="text-caption text-medium-emphasis mb-1">Hồ sơ khách hàng lý tưởng (ICP)</div>
                  <strong class="text-caption">{{ resolveDictNames(deal.icpId ? [deal.icpId] : [], dicts.icpProfiles)[0] || 'Chưa gắn ICP' }}</strong>
                </div>
              </template>
              <template v-else>
                <VSelect v-model="leftForm.competitorIds" :items="activeOnly(dicts.competitors)" item-title="name" item-value="id" label="Đối thủ cạnh tranh" multiple chips density="compact" variant="outlined" class="mb-2" />
                <VSelect v-model="leftForm.painPointIds" :items="activeOnly(dicts.painPoints)" item-title="name" item-value="id" label="Pain Point & Rào cản" multiple chips density="compact" variant="outlined" class="mb-2" />
                <VSelect v-model="leftForm.valuePropositionIds" :items="activeOnly(dicts.valuePropositions)" item-title="name" item-value="id" label="Giá trị đề xuất (USP)" multiple chips density="compact" variant="outlined" class="mb-2" />
                <VSelect v-model="leftForm.icpId" :items="activeOnly(dicts.icpProfiles)" item-title="name" item-value="id" label="Hồ sơ khách hàng lý tưởng (ICP)" density="compact" variant="outlined" clearable />
              </template>
            </VCard>

            <!-- Bộ đếm điểm chạm (FR-01.4) -->
            <VCard class="pa-4 rounded-lg border" elevation="0">
              <div class="text-caption font-weight-bold text-uppercase text-medium-emphasis mb-3">Thống kê điểm chạm</div>
              <VRow dense>
                <VCol cols="6"><div class="stat-pill pa-2 rounded text-center"><div class="text-h6 font-weight-bold text-success">{{ detail.touchCounters.CALL }}</div><div class="text-caption">Cuộc gọi</div></div></VCol>
                <VCol cols="6"><div class="stat-pill pa-2 rounded text-center"><div class="text-h6 font-weight-bold text-primary">{{ detail.touchCounters.MEETING }}</div><div class="text-caption">Cuộc họp</div></div></VCol>
                <VCol cols="6"><div class="stat-pill pa-2 rounded text-center"><div class="text-h6 font-weight-bold text-info">{{ detail.touchCounters.EMAIL }}</div><div class="text-caption">Email</div></div></VCol>
                <VCol cols="6"><div class="stat-pill pa-2 rounded text-center"><div class="text-h6 font-weight-bold text-warning">{{ detail.touchCounters.SIGNAL }}</div><div class="text-caption">Base Signal</div></div></VCol>
              </VRow>
            </VCard>
          </VCol>

          <!-- CỘT GIỮA: HOẠT ĐỘNG, EMAIL MẪU, BASE SIGNAL & AUDIT TIMELINE (FR-02) -->
          <VCol cols="12" lg="6" class="px-lg-2">
            <VCard class="mb-4 rounded-lg border" elevation="0">
              <VTabs v-model="composerTab" color="primary" class="border-b px-2">
                <VTab value="NOTE" prepend-icon="ri-sticky-note-line">Ghi chú</VTab>
                <VTab value="MEETING" prepend-icon="ri-calendar-event-line">Cuộc họp</VTab>
                <VTab value="EMAIL" prepend-icon="ri-mail-send-line">Email &amp; Signal</VTab>
                <VTab value="CALL" prepend-icon="ri-phone-line">Gọi điện</VTab>
                <VTab value="FILE" prepend-icon="ri-attachment-2">Tệp tin</VTab>
              </VTabs>

              <div class="pa-4">
                <!-- Ghi chú -->
                <div v-if="composerTab === 'NOTE'" class="sticky-box pa-3 rounded-lg">
                  <VTextarea v-model="noteText" placeholder="Nhập ghi chú trao đổi với khách hàng..." rows="3" variant="plain" hide-details />
                  <div class="d-flex justify-end mt-2">
                    <VBtn color="primary" size="small" :loading="isSubmitting" @click="submitNote">Lưu ghi chú</VBtn>
                  </div>
                </div>

                <!-- Cuộc họp + biên bản sau họp -->
                <div v-else-if="composerTab === 'MEETING'">
                  <VRow dense>
                    <VCol cols="12" sm="7"><VTextField v-model="meetingForm.title" label="Tiêu đề cuộc họp *" variant="outlined" density="comfortable" /></VCol>
                    <VCol cols="12" sm="5"><VTextField v-model="meetingForm.occurredAt" type="datetime-local" label="Thời gian" variant="outlined" density="comfortable" /></VCol>
                    <VCol cols="12" sm="6"><VTextField v-model="meetingForm.location" label="Địa điểm / Link họp" variant="outlined" density="comfortable" /></VCol>
                    <VCol cols="12" sm="6"><VTextField v-model="meetingForm.participants" label="Người tham gia" placeholder="VD: CEO, CTO, Sales..." variant="outlined" density="comfortable" /></VCol>
                    <VCol cols="12"><VTextarea v-model="meetingForm.summary" label="Nội dung cuộc họp" rows="2" variant="outlined" density="comfortable" /></VCol>
                    <VCol cols="12"><VTextarea v-model="meetingForm.postMeetingNotes" label="Biên bản / Ghi chú sau cuộc họp" rows="2" variant="outlined" density="comfortable" /></VCol>
                  </VRow>
                  <div class="d-flex justify-end mt-2">
                    <VBtn color="primary" :loading="isSubmitting" @click="submitMeeting">Lưu cuộc họp</VBtn>
                  </div>
                </div>

                <!-- Email theo mẫu dùng chung + Base Signal -->
                <div v-else-if="composerTab === 'EMAIL'">
                  <VRow dense>
                    <VCol cols="12" sm="6"><VTextField v-model="emailForm.to" label="Email người nhận" variant="outlined" density="comfortable" /></VCol>
                    <VCol cols="12" sm="6">
                      <VSelect
                        v-model="emailForm.templateId"
                        :items="dicts.emailTemplates || []"
                        item-title="name"
                        item-value="id"
                        label="Chọn mẫu Email dùng chung"
                        variant="outlined"
                        density="comfortable"
                        clearable
                        @update:model-value="v => v && applyEmailTemplate(v)"
                      />
                    </VCol>
                    <VCol cols="12"><VTextField v-model="emailForm.subject" label="Tiêu đề Email *" variant="outlined" density="comfortable" /></VCol>
                    <VCol cols="12"><VTextField v-model="emailForm.quoteLink" label="Đường dẫn báo giá / tài liệu theo dõi (Base Signal)" prepend-inner-icon="ri-flashlight-line" variant="outlined" density="comfortable" /></VCol>
                    <VCol cols="12"><VTextarea v-model="emailForm.body" label="Nội dung thư" rows="4" variant="outlined" density="comfortable" /></VCol>
                  </VRow>
                  <div class="d-flex justify-end mt-2">
                    <VBtn color="primary" prepend-icon="ri-send-plane-line" :loading="isSubmitting" @click="submitEmail">Gửi Email &amp; Bật Base Signal</VBtn>
                  </div>
                </div>

                <!-- Gọi điện -->
                <div v-else-if="composerTab === 'CALL'">
                  <VRow dense>
                    <VCol cols="12" sm="6">
                      <VSelect v-model="callForm.outcome" :items="['Đã kết nối', 'Không nghe máy', 'Hẹn gọi lại', 'Đồng ý Demo']" label="Kết quả cuộc gọi" variant="outlined" density="comfortable" />
                    </VCol>
                    <VCol cols="12" sm="6"><VTextField v-model="callForm.duration" label="Thời lượng" variant="outlined" density="comfortable" /></VCol>
                    <VCol cols="12"><VTextarea v-model="callForm.summary" label="Nội dung trao đổi cuộc gọi *" rows="3" variant="outlined" density="comfortable" /></VCol>
                  </VRow>
                  <div class="d-flex justify-end mt-2">
                    <VBtn color="success" prepend-icon="ri-phone-line" :loading="isSubmitting" @click="submitCall">Lưu cuộc gọi</VBtn>
                  </div>
                </div>

                <!-- Tệp tin -->
                <div v-else>
                  <VTextField v-model="fileNote" label="Ghi chú tài liệu đính kèm" variant="outlined" density="comfortable" class="mb-3" />
                  <div class="pa-5 text-center rounded-lg border-dashed">
                    <VIcon icon="ri-upload-cloud-2-line" size="32" color="primary" class="mb-2" />
                    <div class="text-body-2 mb-2">Chọn tài liệu báo giá, hợp đồng hoặc yêu cầu kỹ thuật từ máy</div>
                    <VBtn color="primary" variant="tonal" size="small" :loading="isUploading" tag="label">
                      Chọn tệp tin
                      <input type="file" hidden @change="onUploadFile">
                    </VBtn>
                  </div>
                </div>
              </div>
            </VCard>

            <!-- Dòng thời gian Hoạt động & Nhật ký Audit -->
            <VCard class="pa-4 rounded-lg border" elevation="0">
              <div class="d-flex flex-wrap align-center justify-space-between gap-2 mb-3">
                <h6 class="text-subtitle-1 font-weight-bold mb-0">Dòng thời gian hoạt động ({{ filteredActivities.length }})</h6>
                <div class="d-flex flex-wrap align-center gap-1">
                  <VBtn
                    v-for="tab in [
                      { value: 'ALL', label: 'Tất cả' },
                      { value: 'NOTE', label: 'Ghi chú' },
                      { value: 'MEETING', label: 'Cuộc họp' },
                      { value: 'EMAIL', label: 'Email' },
                      { value: 'CALL', label: 'Gọi' },
                      { value: 'AUDIT', label: 'Audit' },
                    ]"
                    :key="tab.value"
                    size="x-small"
                    :variant="timelineFilter === tab.value ? 'flat' : 'tonal'"
                    :color="timelineFilter === tab.value ? 'primary' : 'secondary'"
                    class="text-none px-2"
                    @click="timelineFilter = tab.value as any"
                  >
                    {{ tab.label }}
                  </VBtn>
                </div>
              </div>

              <div v-for="act in filteredActivities" :key="act.id" class="pa-3 rounded-lg border mb-3" :class="{ 'sticky-box': act.activityType === 'NOTE' }">
                <div class="d-flex align-center justify-space-between gap-2 mb-1">
                  <div class="d-flex align-center gap-2">
                    <VAvatar size="26" :color="actBadge(act.activityType).color" variant="tonal">
                      <VIcon :icon="actBadge(act.activityType).icon" size="14" />
                    </VAvatar>
                    <strong class="text-body-2">{{ act.title }}</strong>
                    <VChip size="x-small" :color="actBadge(act.activityType).color" variant="tonal">{{ actBadge(act.activityType).label }}</VChip>
                  </div>
                  <span class="text-caption text-medium-emphasis">{{ formatDateTime(act.occurredAt || act.createdAt) }}</span>
                </div>

                <div class="text-body-2 mt-2" style="white-space: pre-line;">{{ act.summary }}</div>

                <!-- Biên bản sau họp (TC-02) -->
                <div v-if="act.activityType === 'MEETING'" class="mt-2 pt-2 border-t">
                  <div v-if="editingMeetingId === act.id" class="d-flex gap-2">
                    <VTextField v-model="postMeetingDraft" label="Nhập biên bản sau cuộc họp" density="compact" variant="outlined" hide-details />
                    <VBtn size="small" color="primary" @click="savePostMeetingNotes(act.id)">Lưu</VBtn>
                  </div>
                  <div v-else class="d-flex align-center justify-space-between gap-2">
                    <span class="text-caption"><strong>Biên bản sau họp:</strong> {{ act.meta?.postMeetingNotes || 'Chưa cập nhật' }}</span>
                    <VBtn size="x-small" variant="text" color="primary" @click="editingMeetingId = act.id; postMeetingDraft = act.meta?.postMeetingNotes || ''">Cập nhật biên bản</VBtn>
                  </div>
                </div>

                <!-- Base Signal trên Email (FR-02.3 & TC-03) -->
                <div v-if="act.activityType === 'EMAIL'" class="mt-2 pt-2 border-t">
                  <div class="d-flex flex-wrap align-center justify-space-between gap-2">
                    <div class="d-flex flex-wrap gap-1">
                      <VChip v-if="act.meta?.opened" size="x-small" color="success" variant="tonal" prepend-icon="ri-mail-open-line">Đã mở Email</VChip>
                      <VChip v-for="sig in (act.signals || [])" :key="sig.id" size="x-small" color="warning" variant="flat" prepend-icon="ri-flashlight-fill">
                        Base Signal: {{ sig.signalType === 'OPENED' ? 'Mở thư' : 'Nhấp ' + sig.targetUrl }}
                      </VChip>
                    </div>
                    <div class="d-flex gap-1">
                      <VBtn size="x-small" variant="tonal" color="warning" prepend-icon="ri-flashlight-line" @click="triggerBaseSignal(act.id, 'CLICKED_LINK')">
                        Ghi nhận khách bấm link báo giá
                      </VBtn>
                    </div>
                  </div>
                </div>

                <div v-if="act.attachmentUrl" class="mt-2">
                  <VBtn :href="act.attachmentUrl" target="_blank" size="x-small" variant="tonal" color="primary" prepend-icon="ri-download-line">
                    {{ act.attachmentName || 'Tải tệp đính kèm' }}
                  </VBtn>
                </div>

                <div class="text-caption text-medium-emphasis mt-2">Bởi: <strong>{{ act.userName }}</strong></div>
              </div>
            </VCard>
          </VCol>

          <!-- CỘT PHẢI: CỘNG TÁC ĐA VAI TRÒ, PHÂN QUYỀN & THẢO LUẬN NỘI BỘ (FR-03) -->
          <VCol cols="12" lg="3" class="ps-lg-2">
            <VCard class="pa-4 mb-3 rounded-lg border" elevation="0">
              <div class="text-caption font-weight-bold text-uppercase text-medium-emphasis mb-2">Chủ sở hữu thương vụ</div>
              <div class="d-flex align-center gap-3">
                <VAvatar size="38" color="primary" variant="tonal">
                  <VImg v-if="deal.owner?.avatar" :src="deal.owner.avatar" />
                  <span v-else>{{ (deal.owner?.fullName || 'S').charAt(0) }}</span>
                </VAvatar>
                <div>
                  <div class="font-weight-bold text-body-2">{{ deal.owner?.fullName }}</div>
                  <div class="text-caption text-medium-emphasis">{{ deal.owner?.role }}</div>
                </div>
              </div>
            </VCard>

            <!-- Cộng tác viên đa vai trò có phân quyền Toàn bộ / Một phần -->
            <VCard class="pa-4 mb-3 rounded-lg border" elevation="0">
              <div class="d-flex align-center justify-space-between mb-3">
                <span class="text-caption font-weight-bold text-uppercase text-medium-emphasis">Cộng tác viên ({{ deal.collaborators?.length || 0 }})</span>
                <VBtn v-if="access.canManageCollaborators" size="x-small" color="primary" variant="tonal" prepend-icon="ri-user-add-line" @click="inviteDialog = true">
                  Mời
                </VBtn>
              </div>
              <div v-if="!(deal.collaborators?.length)" class="text-caption text-medium-emphasis">Chưa có cộng tác viên</div>
              <div v-for="c in (deal.collaborators || [])" :key="c.userId" class="py-2 border-b d-flex align-center justify-space-between gap-2">
                <div>
                  <div class="font-weight-semibold text-body-2">{{ c.fullName }}</div>
                  <div class="d-flex align-center gap-1 mt-1">
                    <VChip size="x-small" color="primary" variant="tonal">{{ c.collaborationRole }}</VChip>
                    <VChip size="x-small" :color="c.visibilityScope === 'PARTIAL' ? 'warning' : 'success'" variant="tonal">
                      {{ c.visibilityScope === 'PARTIAL' ? 'Xem 1 phần' : 'Xem toàn bộ' }}
                    </VChip>
                  </div>
                </div>
                <VBtn v-if="access.canManageCollaborators" icon="ri-close-line" size="x-small" variant="text" color="error" title="Thu hồi quyền cộng tác" @click="removeCollaborator(c.userId)" />
              </div>
            </VCard>

            <!-- Thảo luận nội bộ gắn ngữ cảnh trên Deal (FR-03.4) -->
            <VCard class="pa-4 rounded-lg border" elevation="0">
              <div class="text-caption font-weight-bold text-uppercase text-medium-emphasis mb-2">
                Thảo luận nội bộ ({{ detail.comments?.length || 0 }})
              </div>
              <div class="d-flex gap-2 mb-3">
                <VTextField
                  v-model="commentBody"
                  placeholder="Trao đổi trực tiếp, dùng @tên..."
                  density="compact"
                  variant="outlined"
                  hide-details
                  @keyup.enter="submitComment"
                />
                <VBtn color="primary" icon="ri-send-plane-2-line" size="small" @click="submitComment" />
              </div>

              <div v-for="cm in (detail.comments || [])" :key="cm.id" class="comment-card pa-3 rounded-lg mb-2">
                <div class="d-flex justify-space-between align-center mb-1">
                  <strong class="text-caption" style="color: #2563EB;">{{ cm.authorName }}</strong>
                  <span class="text-caption text-medium-emphasis">{{ formatDateTime(cm.createdAt) }}</span>
                </div>
                <div class="text-body-2">{{ cm.body }}</div>
              </div>
            </VCard>
          </VCol>
        </VRow>
      </VCardText>
    </VCard>

    <!-- Dialog Mời Cộng tác viên đa vai trò (FR-03.2, FR-03.3) -->
    <VDialog v-model="inviteDialog" max-width="500">
      <VCard class="pa-5 rounded-lg">
        <h6 class="text-h6 font-weight-bold mb-4">Mời Cộng tác viên tham gia Thương vụ</h6>
        <VSelect
          v-model="inviteForm.userId"
          :items="detail?.staff || []"
          item-title="fullName"
          item-value="id"
          label="Chọn nhân sự nội bộ *"
          variant="outlined"
          density="comfortable"
          class="mb-3"
        />
        <VSelect
          v-model="inviteForm.collaborationRole"
          :items="['Giải pháp', 'Báo giá / Hợp đồng', 'Quản trị', 'Hỗ trợ kỹ thuật']"
          label="Vai trò cộng tác"
          variant="outlined"
          density="comfortable"
          class="mb-3"
        />
        <VSelect
          v-model="inviteForm.visibilityScope"
          :items="[
            { title: 'Xem toàn bộ thông tin (FULL)', value: 'FULL' },
            { title: 'Chỉ xem một phần — Ẩn giá trị hợp đồng & đơn giá (PARTIAL)', value: 'PARTIAL' },
          ]"
          label="Phạm vi hiển thị dữ liệu"
          variant="outlined"
          density="comfortable"
        />
        <div class="d-flex justify-end gap-2 mt-4">
          <VBtn variant="text" @click="inviteDialog = false">Hủy</VBtn>
          <VBtn color="primary" @click="inviteCollaborator">Thêm cộng tác viên</VBtn>
        </div>
      </VCard>
    </VDialog>

    <VSnackbar v-model="toast.show" :color="toast.color" timeout="2600" location="top end">
      {{ toast.text }}
    </VSnackbar>
  </VDialog>
</template>

<style scoped>
.deal-modal-bg {
  background: rgba(var(--v-theme-on-surface), 0.02);
}
.chevron-bar {
  display: flex;
  gap: 5px;
  overflow-x: auto;
}
.chevron-item {
  flex: 1 1 135px;
  border: none;
  cursor: pointer;
  padding: 8px 14px;
  font-size: 12.5px;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.72);
  background: rgba(var(--v-theme-on-surface), 0.06);
  clip-path: polygon(0 0, calc(100% - 10px) 0, 100% 50%, calc(100% - 10px) 100%, 0 100%, 8px 50%);
  transition: all 0.15s;
}
.chevron-item:first-child {
  clip-path: polygon(0 0, calc(100% - 10px) 0, 100% 50%, calc(100% - 10px) 100%, 0 100%);
  border-radius: 6px 0 0 6px;
}
.chevron-item.passed {
  background: #DBEAFE;
  color: #2563EB;
}
.chevron-item.active {
  background: #2563EB;
  color: #fff;
}
.kv {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
  border-bottom: 1px dashed rgba(var(--v-theme-on-surface), 0.08);
  font-size: 13px;
}
.kv > span { color: rgba(var(--v-theme-on-surface), 0.6); }
.stat-pill { background: rgba(var(--v-theme-on-surface), 0.035); }
.sticky-box {
  background: #FFFBEB;
  border: 1px solid #FDE68A !important;
  color: #1E293B;
}
.comment-card { background: rgba(var(--v-theme-on-surface), 0.035); }
.border-dashed { border: 1.5px dashed rgba(37, 99, 235, 0.35); }
</style>
