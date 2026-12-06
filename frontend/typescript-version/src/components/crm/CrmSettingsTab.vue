<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useCrmStore } from '@/stores/useCrmStore'
import { appConfirm } from '@/composables/useAppDialog'

const crm = useCrmStore()

type Section = 'competitors' | 'painPoints' | 'valuePropositions' | 'icpProfiles' | 'segments' | 'emailTemplates' | 'entityFields'

const activeSection = ref<Section>('competitors')
const settings = ref<any>(null)
const addDialog = ref(false)
const addCat = ref('')
const addTitle = ref('')
const form = ref({ name: '', description: '', notes: '', barrierType: 'PAIN_POINT', targetIndustries: '', optionsText: '', subject: '', body: '', entity: 'ACCOUNT', fieldType: 'TEXT' })

const toast = ref({ show: false, text: '', color: 'success' })
const notify = (text: string, color = 'success') => {
  toast.value = { show: true, text, color }
}

const nav: Array<{ key: Section; label: string; icon: string }> = [
  { key: 'competitors', label: 'Đối thủ cạnh tranh', icon: 'ri-sword-line' },
  { key: 'painPoints', label: 'Nỗi đau & Rào cản (Pain Point)', icon: 'ri-alert-line' },
  { key: 'valuePropositions', label: 'Giá trị đề xuất (USP)', icon: 'ri-award-line' },
  { key: 'icpProfiles', label: 'Hồ sơ KH lý tưởng (ICP)', icon: 'ri-focus-3-line' },
  { key: 'segments', label: 'Phân khúc Liên hệ & KH', icon: 'ri-pie-chart-2-line' },
  { key: 'emailTemplates', label: 'Mẫu Email dùng chung', icon: 'ri-mail-check-line' },
  { key: 'entityFields', label: 'Trường thông tin chủ thể', icon: 'ri-list-settings-line' },
]

const fetchSettings = async () => {
  settings.value = await crm.apiGet('/settings')
}

onMounted(() => {
  fetchSettings()
})

const openAdd = (cat: string, title: string) => {
  addCat.value = cat
  addTitle.value = title
  form.value = { name: '', description: '', notes: '', barrierType: 'PAIN_POINT', targetIndustries: '', optionsText: '', subject: '', body: '', entity: 'ACCOUNT', fieldType: 'TEXT' }
  addDialog.value = true
}

const saveItem = async () => {
  if (!form.value.name.trim()) return notify('Vui lòng nhập tên mục cấu hình', 'warning')
  const payload: any = { name: form.value.name.trim(), description: form.value.description, notes: form.value.notes }
  if (addCat.value === 'painPoints') payload.barrierType = form.value.barrierType
  if (addCat.value === 'icpProfiles') payload.targetIndustries = form.value.targetIndustries
  if (addCat.value === 'contactSegments' || addCat.value === 'accountSegments') {
    payload.options = form.value.optionsText.split(',').map(s => s.trim()).filter(Boolean)
  }
  if (addCat.value === 'emailTemplates') {
    payload.subject = form.value.subject
    payload.body = form.value.body
    payload.sharedBy = 'Cấu hình chung'
  }
  if (addCat.value === 'entityFields') {
    payload.entity = form.value.entity
    payload.fieldType = form.value.fieldType
  }

  try {
    await crm.apiSend('POST', `/settings/${addCat.value}`, payload)
    notify('Đã thêm mục cấu hình mới!')
    addDialog.value = false
    await fetchSettings()
  }
  catch (err: any) {
    notify(err.message || 'Lỗi thêm cấu hình', 'error')
  }
}

const toggleItem = async (cat: string, item: any) => {
  try {
    await crm.apiSend('PUT', `/settings/${cat}/${item.id}`, { isActive: !item.isActive })
    await fetchSettings()
  }
  catch (err: any) {
    notify(err.message || 'Lỗi cập nhật trạng thái cấu hình', 'error')
  }
}

const deleteItem = async (cat: string, item: any) => {
  const ok = await appConfirm({
    title: 'Xóa mục cấu hình CRM',
    message: `Xóa "${item.name}" khỏi danh mục cấu hình?\n(Các thương vụ cũ đã gắn mục này vẫn giữ nguyên lịch sử an toàn.)`,
    confirmText: 'Xóa mục này',
    cancelText: 'Hủy bỏ',
    color: 'error',
    icon: 'ri-delete-bin-line',
  })
  if (!ok) return
  try {
    await crm.apiSend('DELETE', `/settings/${cat}/${item.id}`)
    notify('Đã xóa mục cấu hình')
    await fetchSettings()
  }
  catch (err: any) {
    notify(err.message || 'Lỗi xóa cấu hình', 'error')
  }
}
</script>

<template>
  <div class="crm-settings-tab">
    <VRow dense>
      <VCol cols="12" md="3">
        <VCard class="pa-3 rounded-lg border" elevation="0">
          <div class="text-caption font-weight-bold text-uppercase text-medium-emphasis px-2 mb-2">Cấu hình hợp nhất (FR-08)</div>
          <VList density="comfortable" nav class="pa-0">
            <VListItem
              v-for="item in nav"
              :key="item.key"
              :active="activeSection === item.key"
              color="primary"
              rounded="lg"
              @click="activeSection = item.key"
            >
              <template #prepend><VIcon :icon="item.icon" size="18" class="me-2" /></template>
              <VListItemTitle class="text-body-2 font-weight-medium">{{ item.label }}</VListItemTitle>
            </VListItem>
          </VList>
        </VCard>
      </VCol>

      <VCol cols="12" md="9" v-if="settings">
        <!-- 1. Đối thủ -->
        <VCard v-if="activeSection === 'competitors'" class="pa-5 rounded-lg border" elevation="0">
          <div class="d-flex justify-space-between align-center mb-4">
            <h6 class="text-h6 font-weight-bold mb-0">Danh mục Đối thủ cạnh tranh</h6>
            <VBtn color="primary" size="small" prepend-icon="ri-add-line" @click="openAdd('competitors', 'Thêm Đối thủ cạnh tranh')">Thêm đối thủ</VBtn>
          </div>
          <div v-for="it in settings.competitors" :key="it.id" class="d-flex align-center justify-space-between py-3 border-b">
            <div>
              <div class="font-weight-bold text-body-2">{{ it.name }}</div>
              <div class="text-caption text-medium-emphasis">{{ it.notes || it.description }}</div>
            </div>
            <div class="d-flex align-center gap-2">
              <VSwitch :model-value="it.isActive" color="success" hide-details density="compact" @update:model-value="toggleItem('competitors', it)" />
              <VBtn icon="ri-delete-bin-line" size="x-small" variant="text" color="error" @click="deleteItem('competitors', it)" />
            </div>
          </div>
        </VCard>

        <!-- 2. Pain Point & Rào cản -->
        <VCard v-else-if="activeSection === 'painPoints'" class="pa-5 rounded-lg border" elevation="0">
          <div class="d-flex justify-space-between align-center mb-4">
            <h6 class="text-h6 font-weight-bold mb-0">Nỗi đau &amp; Rào cản mua hàng (Pain Point / Barriers)</h6>
            <VBtn color="primary" size="small" prepend-icon="ri-add-line" @click="openAdd('painPoints', 'Thêm Nỗi đau / Rào cản')">Thêm mới</VBtn>
          </div>
          <div v-for="it in settings.painPoints" :key="it.id" class="d-flex align-center justify-space-between py-3 border-b">
            <div class="d-flex align-center gap-2">
              <VChip size="x-small" :color="it.barrierType === 'BARRIER' ? 'warning' : 'error'" variant="tonal">
                {{ it.barrierType === 'BARRIER' ? 'Rào cản' : 'Nỗi đau' }}
              </VChip>
              <span class="text-body-2 font-weight-medium">{{ it.name }}</span>
            </div>
            <div class="d-flex align-center gap-2">
              <VSwitch :model-value="it.isActive" color="success" hide-details density="compact" @update:model-value="toggleItem('painPoints', it)" />
              <VBtn icon="ri-delete-bin-line" size="x-small" variant="text" color="error" @click="deleteItem('painPoints', it)" />
            </div>
          </div>
        </VCard>

        <!-- 3. Giá trị đề xuất -->
        <VCard v-else-if="activeSection === 'valuePropositions'" class="pa-5 rounded-lg border" elevation="0">
          <div class="d-flex justify-space-between align-center mb-4">
            <h6 class="text-h6 font-weight-bold mb-0">Giá trị đề xuất (Value Propositions)</h6>
            <VBtn color="primary" size="small" prepend-icon="ri-add-line" @click="openAdd('valuePropositions', 'Thêm Giá trị đề xuất')">Thêm mới</VBtn>
          </div>
          <div v-for="it in settings.valuePropositions" :key="it.id" class="d-flex align-center justify-space-between py-3 border-b">
            <div>
              <div class="font-weight-semibold text-body-2">{{ it.name }}</div>
              <div class="text-caption text-medium-emphasis">{{ it.description }}</div>
            </div>
            <div class="d-flex align-center gap-2">
              <VSwitch :model-value="it.isActive" color="success" hide-details density="compact" @update:model-value="toggleItem('valuePropositions', it)" />
              <VBtn icon="ri-delete-bin-line" size="x-small" variant="text" color="error" @click="deleteItem('valuePropositions', it)" />
            </div>
          </div>
        </VCard>

        <!-- 4. ICP -->
        <VCard v-else-if="activeSection === 'icpProfiles'" class="pa-5 rounded-lg border" elevation="0">
          <div class="d-flex justify-space-between align-center mb-4">
            <h6 class="text-h6 font-weight-bold mb-0">Hồ sơ Khách hàng lý tưởng (ICP)</h6>
            <VBtn color="primary" size="small" prepend-icon="ri-add-line" @click="openAdd('icpProfiles', 'Thêm Hồ sơ ICP')">Thêm ICP</VBtn>
          </div>
          <div v-for="it in settings.icpProfiles" :key="it.id" class="d-flex align-center justify-space-between py-3 border-b">
            <div>
              <div class="d-flex align-center gap-2">
                <strong class="text-body-2">{{ it.name }}</strong>
                <VChip v-if="it.targetIndustries" size="x-small" color="primary" variant="tonal">{{ it.targetIndustries }}</VChip>
              </div>
              <div class="text-caption text-medium-emphasis">{{ it.description }}</div>
            </div>
            <div class="d-flex align-center gap-2">
              <VSwitch :model-value="it.isActive" color="success" hide-details density="compact" @update:model-value="toggleItem('icpProfiles', it)" />
              <VBtn icon="ri-delete-bin-line" size="x-small" variant="text" color="error" @click="deleteItem('icpProfiles', it)" />
            </div>
          </div>
        </VCard>

        <!-- 5. Phân khúc -->
        <div v-else-if="activeSection === 'segments'">
          <VCard class="pa-5 mb-4 rounded-lg border" elevation="0">
            <div class="d-flex justify-space-between align-center mb-3">
              <h6 class="text-h6 font-weight-bold mb-0">Phân khúc Liên hệ (Contacts)</h6>
              <VBtn color="primary" size="small" prepend-icon="ri-add-line" @click="openAdd('contactSegments', 'Thêm Phân khúc Liên hệ')">Thêm</VBtn>
            </div>
            <div v-for="s in settings.contactSegments" :key="s.id" class="py-2 border-b d-flex align-center justify-space-between gap-2">
              <div>
                <div class="font-weight-semibold text-body-2 mb-1">{{ s.name }}</div>
                <div class="d-flex flex-wrap gap-1"><VChip v-for="o in (s.options || [])" :key="o" size="small" color="primary" variant="tonal">{{ o }}</VChip></div>
              </div>
              <div class="d-flex align-center gap-2">
                <VSwitch :model-value="s.isActive" color="success" hide-details density="compact" @update:model-value="toggleItem('contactSegments', s)" />
                <VBtn icon="ri-delete-bin-line" size="x-small" variant="text" color="error" @click="deleteItem('contactSegments', s)" />
              </div>
            </div>
          </VCard>
          <VCard class="pa-5 rounded-lg border" elevation="0">
            <div class="d-flex justify-space-between align-center mb-3">
              <h6 class="text-h6 font-weight-bold mb-0">Phân khúc Khách hàng tổ chức (Accounts)</h6>
              <VBtn color="primary" size="small" prepend-icon="ri-add-line" @click="openAdd('accountSegments', 'Thêm Phân khúc Khách hàng')">Thêm</VBtn>
            </div>
            <div v-for="s in settings.accountSegments" :key="s.id" class="py-2 border-b d-flex align-center justify-space-between gap-2">
              <div>
                <div class="font-weight-semibold text-body-2 mb-1">{{ s.name }}</div>
                <div class="d-flex flex-wrap gap-1"><VChip v-for="o in (s.options || [])" :key="o" size="small" color="info" variant="tonal">{{ o }}</VChip></div>
              </div>
              <div class="d-flex align-center gap-2">
                <VSwitch :model-value="s.isActive" color="success" hide-details density="compact" @update:model-value="toggleItem('accountSegments', s)" />
                <VBtn icon="ri-delete-bin-line" size="x-small" variant="text" color="error" @click="deleteItem('accountSegments', s)" />
              </div>
            </div>
          </VCard>
        </div>

        <!-- 6. Mẫu Email dùng chung -->
        <VCard v-else-if="activeSection === 'emailTemplates'" class="pa-5 rounded-lg border" elevation="0">
          <div class="d-flex justify-space-between align-center mb-4">
            <h6 class="text-h6 font-weight-bold mb-0">Kho Mẫu Email dùng chung đội Sales</h6>
            <VBtn color="primary" size="small" prepend-icon="ri-add-line" @click="openAdd('emailTemplates', 'Thêm Mẫu Email dùng chung')">Tạo mẫu thư</VBtn>
          </div>
          <div v-for="tpl in settings.emailTemplates" :key="tpl.id" class="pa-3 rounded-lg border mb-3">
            <div class="d-flex justify-space-between align-center mb-1">
              <strong class="text-body-2">{{ tpl.name }}</strong>
              <VBtn icon="ri-delete-bin-line" size="x-small" variant="text" color="error" @click="deleteItem('emailTemplates', tpl)" />
            </div>
            <div class="text-caption text-primary mb-1">Tiêu đề: {{ tpl.subject }}</div>
            <div class="text-caption text-medium-emphasis" style="white-space: pre-line;">{{ tpl.body }}</div>
          </div>
        </VCard>

        <!-- 7. Trường thông tin chủ thể -->
        <VCard v-else class="pa-5 rounded-lg border" elevation="0">
          <div class="d-flex justify-space-between align-center mb-4">
            <h6 class="text-h6 font-weight-bold mb-0">Cấu hình Trường thông tin Chủ thể tập trung</h6>
            <VBtn color="primary" size="small" prepend-icon="ri-add-line" @click="openAdd('entityFields', 'Thêm Trường thông tin chủ thể')">Thêm trường</VBtn>
          </div>
          <div v-for="ef in settings.entityFields" :key="ef.id" class="d-flex align-center justify-space-between py-2 border-b">
            <div class="d-flex align-center gap-2">
              <VChip size="x-small" color="primary" variant="tonal">{{ ef.entity }}</VChip>
              <strong class="text-body-2">{{ ef.name }}</strong>
              <span class="text-caption text-medium-emphasis">({{ ef.fieldType }})</span>
            </div>
            <VBtn icon="ri-delete-bin-line" size="x-small" variant="text" color="error" @click="deleteItem('entityFields', ef)" />
          </div>
        </VCard>
      </VCol>
    </VRow>

    <!-- Dialog Thêm cấu hình -->
    <VDialog v-model="addDialog" max-width="560">
      <VCard class="pa-5 rounded-lg">
        <h6 class="text-h6 font-weight-bold mb-4">{{ addTitle }}</h6>
        <VTextField v-model="form.name" label="Tên mục *" variant="outlined" density="comfortable" class="mb-3" />
        <VSelect v-if="addCat === 'painPoints'" v-model="form.barrierType" :items="[{ title: 'Nỗi đau (Pain Point)', value: 'PAIN_POINT' }, { title: 'Rào cản mua hàng (Barrier)', value: 'BARRIER' }]" label="Phân loại" variant="outlined" density="comfortable" class="mb-3" />
        <VTextField v-if="addCat === 'icpProfiles'" v-model="form.targetIndustries" label="Ngành nghề mục tiêu" variant="outlined" density="comfortable" class="mb-3" />
        <VTextField v-if="addCat === 'contactSegments' || addCat === 'accountSegments'" v-model="form.optionsText" label="Các giá trị phân khúc (cách nhau dấu phẩy)" variant="outlined" density="comfortable" class="mb-3" />
        <template v-if="addCat === 'emailTemplates'">
          <VTextField v-model="form.subject" label="Tiêu đề thư" variant="outlined" density="comfortable" class="mb-3" />
          <VTextarea v-model="form.body" label="Nội dung thư (hỗ trợ {{companyName}}, {{contactName}}, {{dealTitle}})" rows="4" variant="outlined" density="comfortable" />
        </template>
        <template v-else-if="addCat === 'entityFields'">
          <VSelect v-model="form.entity" :items="['ACCOUNT', 'CONTACT', 'DEAL']" label="Áp dụng cho chủ thể" variant="outlined" density="comfortable" class="mb-3" />
          <VSelect v-model="form.fieldType" :items="['TEXT', 'SELECT', 'NUMBER', 'DATE']" label="Kiểu dữ liệu" variant="outlined" density="comfortable" />
        </template>
        <VTextarea v-else v-model="form.description" label="Mô tả / Ghi chú đào tạo Sales" rows="2" variant="outlined" density="comfortable" />
        <div class="d-flex justify-end gap-2 mt-4">
          <VBtn variant="text" @click="addDialog = false">Hủy</VBtn>
          <VBtn color="primary" @click="saveItem">Lưu cấu hình</VBtn>
        </div>
      </VCard>
    </VDialog>

    <VSnackbar v-model="toast.show" :color="toast.color" timeout="2400" location="top end">
      {{ toast.text }}
    </VSnackbar>
  </div>
</template>
