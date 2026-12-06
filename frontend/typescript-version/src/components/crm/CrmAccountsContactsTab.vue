<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useCrmStore } from '@/stores/useCrmStore'
import { appConfirm } from '@/composables/useAppDialog'
import CrmDealDetailModal from './CrmDealDetailModal.vue'
import CrmAccountOrgChart from './CrmAccountOrgChart.vue'

const crm = useCrmStore()

const subTab = ref<'accounts' | 'contacts'>('accounts')
const accounts = ref<any[]>([])
const contacts = ref<any[]>([])
const icpProfiles = ref<any[]>([])
const search = ref('')
const isLoading = ref(false)

// Account 360° Modal
const isAccountModal = ref(false)
const accountSection = ref<'OVERVIEW' | 'TREE' | 'ENRICH'>('OVERVIEW')
const activeAccount = ref<any>(null)
const isEnriching = ref(false)

// Open Deal 3-column from Account 360
const dealModalOpen = ref(false)
const activeDealId = ref<string | null>(null)

// Dialog tạo Account / Contact / Stakeholder
const isAccDialog = ref(false)
const accForm = ref({ companyName: '', contactName: '', email: '', phone: '', industry: 'Công nghệ thông tin', region: 'TP. Hồ Chí Minh', companySize: '51 - 200 nhân sự', annualRevenue: '20 - 100 tỷ', icpId: null as string | null })

const isContactDialog = ref(false)
const contactForm = ref({ accountId: '', fullName: '', titleOrRole: '', decisionRole: 'PRIMARY_DECISION_MAKER', email: '', phone: '', interactionNotes: '' })

const toast = ref({ show: false, text: '', color: 'success' })
const notify = (text: string, color = 'success') => {
  toast.value = { show: true, text, color }
}

const formatMoney = (v?: number) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(v || 0)

const roleMeta: Record<string, { label: string; color: string }> = {
  PRIMARY_DECISION_MAKER: { label: 'Người ra quyết định chính', color: '#E11D48' },
  SECONDARY_DECISION_MAKER: { label: 'Người ra quyết định phụ', color: '#9333EA' },
  TECH_LEAD: { label: 'Ban Công nghệ / Đánh giá KT', color: '#2563EB' },
  BUDGET_PAYER: { label: 'Người trả tiền / Ngân sách', color: '#D97706' },
  IMPLEMENTER: { label: 'Người triển khai / Vận hành', color: '#059669' },
  INFLUENCER: { label: 'Người có ảnh hưởng / Nội bộ', color: '#6366F1' },
}

let accSearchTimer: ReturnType<typeof setTimeout> | null = null
let accReqSeq = 0

const fetchAll = async () => {
  const seq = ++accReqSeq
  isLoading.value = true
  try {
    const q = search.value.trim() ? `?search=${encodeURIComponent(search.value.trim())}` : ''
    const [accRes, ctRes] = await Promise.all([
      crm.apiGet(`/accounts${q}`),
      crm.apiGet(`/contacts${q}`),
    ])
    if (seq !== accReqSeq) return
    accounts.value = accRes.accounts || []
    icpProfiles.value = accRes.icpProfiles || []
    contacts.value = ctRes || []
  }
  finally {
    if (seq === accReqSeq) isLoading.value = false
  }
}

const onSearchAccounts = () => {
  if (accSearchTimer) clearTimeout(accSearchTimer)
  accSearchTimer = setTimeout(() => { fetchAll() }, 300)
}

onMounted(() => {
  fetchAll()
})

const openAccount360 = async (accountId: string, initialSection: 'OVERVIEW' | 'TREE' | 'ENRICH' = 'OVERVIEW') => {
  accountSection.value = initialSection
  activeAccount.value = await crm.apiGet(`/accounts/${accountId}`)
  isAccountModal.value = true
}

const refreshActiveAccount = async () => {
  if (!activeAccount.value?.account?.id) return
  activeAccount.value = await crm.apiGet(`/accounts/${activeAccount.value.account.id}`)
}

const createAccount = async () => {
  if (!accForm.value.companyName.trim()) return notify('Vui lòng nhập tên tổ chức', 'warning')
  try {
    await crm.apiSend('POST', '/accounts', accForm.value)
    notify('Đã thêm khách hàng tổ chức mới!')
    isAccDialog.value = false
    accForm.value.companyName = ''
    accForm.value.contactName = ''
    await fetchAll()
  }
  catch (err: any) {
    notify(err.message || 'Lỗi tạo tổ chức', 'error')
  }
}

const createContact = async () => {
  if (!contactForm.value.fullName.trim()) return notify('Vui lòng nhập họ tên liên hệ', 'warning')
  try {
    await crm.apiSend('POST', '/contacts', contactForm.value)
    notify('Đã thêm đầu mối liên hệ!')
    isContactDialog.value = false
    contactForm.value.fullName = ''
    await fetchAll()
    if (isAccountModal.value) await refreshActiveAccount()
  }
  catch (err: any) {
    notify(err.message || 'Lỗi thêm liên hệ', 'error')
  }
}

const deleteContact = async (c: any) => {
  const ok = await appConfirm({
    title: 'Xóa đầu mối liên hệ',
    message: `Bạn có chắc chắn muốn xóa liên hệ "${c.fullName}" khỏi hệ thống?`,
    confirmText: 'Xóa liên hệ',
    cancelText: 'Hủy bỏ',
    color: 'error',
    icon: 'ri-delete-bin-line',
  })
  if (!ok) return
  try {
    await crm.apiSend('DELETE', `/contacts/${c.id}`)
    notify('Đã xóa liên hệ')
    await fetchAll()
    if (isAccountModal.value) await refreshActiveAccount()
  }
  catch (err: any) {
    notify(err.message || 'Lỗi xóa liên hệ', 'error')
  }
}

const runEnrich = async () => {
  if (!activeAccount.value) return
  isEnriching.value = true
  try {
    await crm.apiSend('POST', `/accounts/${activeAccount.value.account.id}/enrich`, {})
    notify('Đã làm giàu & cập nhật hồ sơ doanh nghiệp B2B!')
    activeAccount.value = await crm.apiGet(`/accounts/${activeAccount.value.account.id}`)
  }
  catch (err: any) {
    notify(err.message || 'Lỗi làm giàu dữ liệu', 'error')
  }
  finally {
    isEnriching.value = false
  }
}
</script>

<template>
  <div class="crm-accounts-contacts">
    <VCard class="rounded-lg border" elevation="0">
      <div class="d-flex flex-wrap align-center justify-space-between border-b px-4 py-2 gap-2">
        <VTabs v-model="subTab" color="primary">
          <VTab value="accounts" prepend-icon="ri-building-2-line">Khách hàng tổ chức ({{ accounts.length }})</VTab>
          <VTab value="contacts" prepend-icon="ri-contacts-book-line">Đầu mối Liên hệ ({{ contacts.length }})</VTab>
        </VTabs>
        <div class="d-flex align-center gap-2">
          <VTextField v-model="search" placeholder="Tìm công ty, liên hệ, SĐT..." prepend-inner-icon="ri-search-line" density="compact" variant="outlined" hide-details clearable style="min-width: 240px;" @update:model-value="onSearchAccounts" />
          <VBtn v-if="subTab === 'accounts'" color="primary" size="small" prepend-icon="ri-add-line" @click="isAccDialog = true">Thêm tổ chức</VBtn>
          <VBtn v-else color="primary" size="small" prepend-icon="ri-user-add-line" @click="contactForm.accountId = accounts[0]?.id || ''; isContactDialog = true">Thêm liên hệ</VBtn>
        </div>
      </div>

      <!-- TAB 1: DANH SÁCH TỔ CHỨC (ACCOUNTS) -->
      <div v-if="subTab === 'accounts'" class="pa-4">
        <VTable hover density="comfortable" class="border rounded-lg">
          <thead>
            <tr class="table-header-row">
              <th>TỔ CHỨC / DOANH NGHIỆP</th>
              <th>NGÀNH &amp; QUY MÔ</th>
              <th>KHU VỰC / ICP</th>
              <th class="text-center">LIÊN HỆ</th>
              <th class="text-center">THƯƠNG VỤ</th>
              <th class="text-end">TỔNG GIÁ TRỊ CƠ HỘI</th>
              <th class="text-end">THAO TÁC</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="a in accounts" :key="a.id" class="cursor-pointer" @click="openAccount360(a.id)">
              <td>
                <div class="font-weight-bold text-body-2" style="color: #2563EB;">{{ a.companyName }}</div>
                <div class="text-caption text-medium-emphasis">{{ a.code }} &bull; {{ a.contactName || '—' }}</div>
              </td>
              <td>
                <div class="text-body-2">{{ a.industry || 'Doanh nghiệp B2B' }}</div>
                <div class="text-caption text-medium-emphasis">{{ a.companySize }}</div>
              </td>
              <td>
                <VChip size="x-small" color="primary" variant="tonal" class="mb-1">{{ a.region }}</VChip>
                <div class="text-caption text-medium-emphasis text-truncate" style="max-width: 210px;">{{ a.icpName }}</div>
              </td>
              <td class="text-center font-weight-medium">{{ a.contactsCount }}</td>
              <td class="text-center font-weight-bold">{{ a.dealsCount }}</td>
              <td class="text-end font-weight-bold text-success">{{ formatMoney(a.totalDealValue) }}</td>
              <td class="text-end">
                <div class="d-inline-flex gap-1">
                  <VBtn size="small" variant="tonal" color="primary" prepend-icon="ri-organization-chart" class="text-none" @click.stop="openAccount360(a.id, 'TREE')">
                    Sơ đồ cấu trúc
                  </VBtn>
                  <VBtn size="small" variant="text" color="primary" class="text-none" @click.stop="openAccount360(a.id, 'OVERVIEW')">
                    Hồ sơ 360°
                  </VBtn>
                </div>
              </td>
            </tr>
          </tbody>
        </VTable>
      </div>

      <!-- TAB 2: DANH SÁCH LIÊN HỆ (CONTACTS) -->
      <div v-else class="pa-4">
        <VTable hover density="comfortable" class="border rounded-lg">
          <thead>
            <tr class="table-header-row">
              <th>HỌ TÊN &amp; CHỨC DANH</th>
              <th>VAI TRÒ RA QUYẾT ĐỊNH</th>
              <th>THUỘC TỔ CHỨC</th>
              <th>EMAIL / ĐIỆN THOẠI</th>
              <th>THÓI QUEN &amp; GHI CHÚ</th>
              <th class="text-end">XÓA</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="c in contacts" :key="c.id">
              <td>
                <div class="font-weight-bold text-body-2">{{ c.fullName }}</div>
                <div class="text-caption text-medium-emphasis">{{ c.titleOrRole }}</div>
              </td>
              <td>
                <VChip size="small" variant="tonal" :color="roleMeta[c.decisionRole]?.color || 'primary'">
                  {{ roleMeta[c.decisionRole]?.label || c.decisionRole }}
                </VChip>
              </td>
              <td class="font-weight-medium text-body-2" style="color: #2563EB;">{{ c.accountName }}</td>
              <td>
                <div class="text-body-2">{{ c.email || '—' }}</div>
                <div class="text-caption text-medium-emphasis">{{ c.phone || '—' }}</div>
              </td>
              <td class="text-caption text-medium-emphasis" style="max-width: 240px;">{{ c.interactionNotes || '—' }}</td>
              <td class="text-end">
                <VBtn icon="ri-delete-bin-line" size="x-small" variant="text" color="error" @click="deleteContact(c)" />
              </td>
            </tr>
          </tbody>
        </VTable>
      </div>
    </VCard>

    <!-- FULLSCREEN ACCOUNT 360° + SƠ ĐỒ CẤU TRÚC SVG + LÀM GIÀU DỮ LIỆU (Docs/tham-khao/relationship.md) -->
    <VDialog v-model="isAccountModal" fullscreen scrollable>
      <VCard v-if="activeAccount" class="account-dialog-shell">
        <div class="d-flex align-center justify-space-between px-5 py-3 border-b bg-surface flex-shrink-0">
          <div class="d-flex align-center gap-3">
            <VBtn icon="ri-arrow-left-line" variant="tonal" size="small" @click="isAccountModal = false" />
            <div>
              <h5 class="text-h5 font-weight-bold mb-0">{{ activeAccount.account.companyName }}</h5>
              <div class="text-caption text-medium-emphasis">
                {{ activeAccount.account.code }} &bull; {{ activeAccount.account.industry }} &bull; {{ activeAccount.account.region }}
              </div>
            </div>
          </div>
          <div class="d-flex align-center gap-2">
            <VChip size="small" style="background: #DBEAFE; color: #2563EB;" class="font-weight-bold">
              {{ accountSection === 'TREE' ? 'Sơ đồ cấu trúc & Ra quyết định' : accountSection === 'ENRICH' ? 'Làm giàu dữ liệu' : 'Tổng quan Khách hàng' }}
            </VChip>
            <VBtn icon="ri-close-line" variant="text" @click="isAccountModal = false" />
          </div>
        </div>

        <div class="d-flex flex-grow-1" style="min-height: 0; overflow: hidden;">
          <!-- Thanh icon con dọc sát bên trái (Khách hàng, Cấu trúc, Làm giàu dữ liệu) -->
          <nav class="account-mini-rail border-e bg-surface py-4 px-2 d-flex flex-column gap-2">
            <button type="button" class="rail-item" :class="{ active: accountSection === 'OVERVIEW' }" @click="accountSection = 'OVERVIEW'">
              <VIcon icon="ri-building-2-line" size="21" />
              <span>Khách hàng</span>
            </button>
            <button type="button" class="rail-item" :class="{ active: accountSection === 'TREE' }" @click="accountSection = 'TREE'">
              <VIcon icon="ri-organization-chart" size="21" />
              <span>Cấu trúc</span>
            </button>
            <button type="button" class="rail-item" :class="{ active: accountSection === 'ENRICH' }" @click="accountSection = 'ENRICH'">
              <VIcon icon="ri-sparkling-2-line" size="21" />
              <span>Làm giàu</span>
            </button>
          </nav>

          <!-- Nội dung chính bên phải -->
          <div class="flex-grow-1 overflow-y-auto" :class="accountSection === 'TREE' ? 'pa-0' : 'pa-5'" style="background: rgba(var(--v-theme-on-surface), 0.02); min-width: 0;">
            <!-- 1. KHÁCH HÀNG — HỒ SƠ 360° -->
            <VRow v-if="accountSection === 'OVERVIEW'">
              <VCol cols="12" lg="4">
                <VCard class="pa-4 rounded-lg border mb-4" elevation="0">
                  <div class="text-caption font-weight-bold text-uppercase text-medium-emphasis mb-2">Thông tin tổ chức</div>
                  <div class="kv"><span>Khu vực</span><strong>{{ activeAccount.account.region }}</strong></div>
                  <div class="kv"><span>Quy mô nhân sự</span><strong>{{ activeAccount.account.companySize }}</strong></div>
                  <div class="kv"><span>Doanh thu hàng năm</span><strong>{{ activeAccount.account.annualRevenue }}</strong></div>
                  <div class="kv"><span>Địa chỉ</span><strong>{{ activeAccount.account.address || '—' }}</strong></div>
                </VCard>

                <VCard class="pa-4 rounded-lg border" elevation="0">
                  <div class="d-flex align-center justify-space-between mb-3">
                    <span class="text-caption font-weight-bold text-uppercase text-medium-emphasis">
                      Đầu mối Liên hệ ({{ activeAccount.contacts.length }})
                    </span>
                    <VBtn size="x-small" variant="tonal" color="primary" prepend-icon="ri-organization-chart" class="text-none" @click="accountSection = 'TREE'">
                      Mở sơ đồ cấu trúc
                    </VBtn>
                  </div>
                  <div v-for="c in activeAccount.contacts" :key="c.id" class="py-2 border-b">
                    <div class="d-flex justify-space-between align-center gap-2">
                      <strong class="text-body-2">{{ c.fullName }}</strong>
                      <VChip size="x-small" :color="roleMeta[c.decisionRole]?.color || 'primary'" variant="tonal">
                        {{ roleMeta[c.decisionRole]?.label || c.decisionRole }}
                      </VChip>
                    </div>
                    <div class="text-caption text-medium-emphasis">{{ c.titleOrRole }} &bull; {{ c.phone }}</div>
                    <div v-if="c.interactionNotes" class="text-caption mt-1 pa-2 rounded sticky-mini">{{ c.interactionNotes }}</div>
                  </div>
                </VCard>
              </VCol>

              <VCol cols="12" lg="8">
                <VCard class="pa-4 rounded-lg border" elevation="0">
                  <div class="text-caption font-weight-bold text-uppercase text-medium-emphasis mb-3">
                    Toàn bộ Thương vụ đang chạy &amp; đã chốt ({{ activeAccount.deals.length }})
                  </div>
                  <VRow>
                    <VCol v-for="d in activeAccount.deals" :key="d.id" cols="12" md="6">
                      <VCard class="pa-4 rounded-lg border cursor-pointer hover-purple" elevation="0" @click="activeDealId = d.id; dealModalOpen = true">
                        <div class="d-flex justify-space-between align-start mb-1">
                          <span class="text-caption font-weight-bold" style="color: #2563EB;">{{ d.code }}</span>
                          <VChip size="x-small" :color="d.status === 'WON' ? 'success' : 'primary'" variant="tonal">
                            [{{ d.stageIndex }}/{{ d.totalStages }}] {{ d.stageName }}
                          </VChip>
                        </div>
                        <div class="font-weight-bold text-body-2 mb-2">{{ d.title }}</div>
                        <div class="text-subtitle-2 font-weight-bold text-success mb-2">{{ formatMoney(d.expectedValue) }}</div>
                        <div class="seg-bar">
                          <span v-for="n in d.totalStages" :key="n" class="seg" :class="{ on: n <= d.stageIndex }" />
                        </div>
                      </VCard>
                    </VCol>
                  </VRow>
                </VCard>
              </VCol>
            </VRow>

            <!-- 2. CẤU TRÚC — SƠ ĐỒ TỔ CHỨC & RA QUYẾT ĐỊNH (SVG + KÉO THẢ + ZOOM CHUẨN Docs/tham-khao/relationship.md) -->
            <CrmAccountOrgChart
              v-else-if="accountSection === 'TREE'"
              :account="activeAccount.account"
              :contacts="activeAccount.contacts || []"
              :activities="activeAccount.activities || []"
              @saved="refreshActiveAccount"
              @add-contact="contactForm.accountId = activeAccount.account.id; isContactDialog = true"
            />

            <!-- 3. LÀM GIÀU DỮ LIỆU TỔ CHỨC -->
            <VCard v-else class="pa-6 rounded-lg border" elevation="0">
              <div class="d-flex flex-wrap align-center justify-space-between gap-2 mb-5 pb-3 border-b">
                <div>
                  <h6 class="text-h6 font-weight-bold mb-0">Hồ sơ Làm giàu dữ liệu Doanh nghiệp</h6>
                  <div class="text-caption text-medium-emphasis">Tổng hợp thông tin nền tảng giúp Sales rút ngắn thời gian nghiên cứu trước khi tiếp cận B2B</div>
                </div>
                <VBtn color="primary" prepend-icon="ri-sparkling-2-line" :loading="isEnriching" @click="runEnrich">
                  Làm giàu dữ liệu mới nhất
                </VBtn>
              </div>

              <VRow>
                <VCol cols="12" md="6">
                  <div class="kv"><span>Website</span><strong class="text-primary">{{ activeAccount.account.enrichedProfile?.website }}</strong></div>
                  <div class="kv"><span>Trụ sở chính</span><strong>{{ activeAccount.account.enrichedProfile?.headquarters }}</strong></div>
                  <div class="kv"><span>Quy mô nhân sự</span><strong>{{ activeAccount.account.enrichedProfile?.employees }}</strong></div>
                  <div class="kv"><span>Doanh thu ước tính</span><strong class="text-success">{{ activeAccount.account.enrichedProfile?.annualRevenue }}</strong></div>
                  <div class="kv"><span>Mô hình kinh doanh</span><strong>{{ activeAccount.account.enrichedProfile?.businessModel }}</strong></div>
                </VCol>
                <VCol cols="12" md="6">
                  <div class="text-subtitle-2 font-weight-bold mb-2">Tóm tắt chân dung &amp; nhu cầu</div>
                  <p class="text-body-2 mb-4">{{ activeAccount.account.enrichedProfile?.summary }}</p>
                  <div class="text-subtitle-2 font-weight-bold mb-2">Hạ tầng công nghệ (Tech Stack)</div>
                  <div class="d-flex flex-wrap gap-2">
                    <VChip v-for="t in (activeAccount.account.enrichedProfile?.techStack || [])" :key="t" size="small" color="info" variant="tonal">{{ t }}</VChip>
                  </div>
                </VCol>
              </VRow>
            </VCard>
          </div>
        </div>
      </VCard>
    </VDialog>

    <!-- Dialog Thêm Tổ chức -->
    <VDialog v-model="isAccDialog" max-width="620">
      <VCard class="pa-5 rounded-lg">
        <h6 class="text-h6 font-weight-bold mb-4">Thêm Khách hàng Tổ chức mới</h6>
        <VRow>
          <VCol cols="12"><VTextField v-model="accForm.companyName" label="Tên doanh nghiệp / tổ chức *" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12" sm="6"><VTextField v-model="accForm.contactName" label="Đầu mối liên hệ chính" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12" sm="6"><VTextField v-model="accForm.phone" label="Số điện thoại" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12" sm="6"><VTextField v-model="accForm.email" label="Email" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12" sm="6"><VSelect v-model="accForm.region" :items="['TP. Hồ Chí Minh', 'Hà Nội', 'Đà Nẵng', 'Khác']" label="Khu vực" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12" sm="6"><VSelect v-model="accForm.companySize" :items="['0 - 50 nhân sự', '51 - 200 nhân sự', '201 - 500 nhân sự', 'Trên 500 nhân sự']" label="Quy mô nhân sự" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12" sm="6"><VSelect v-model="accForm.icpId" :items="icpProfiles" item-title="name" item-value="id" label="Hồ sơ ICP khớp" variant="outlined" density="comfortable" clearable /></VCol>
        </VRow>
        <div class="d-flex justify-end gap-2 mt-4">
          <VBtn variant="text" @click="isAccDialog = false">Hủy</VBtn>
          <VBtn color="primary" @click="createAccount">Lưu tổ chức</VBtn>
        </div>
      </VCard>
    </VDialog>

    <!-- Dialog Thêm Liên hệ -->
    <VDialog v-model="isContactDialog" max-width="600">
      <VCard class="pa-5 rounded-lg">
        <h6 class="text-h6 font-weight-bold mb-4">Thêm Đầu mối Liên hệ</h6>
        <VRow>
          <VCol cols="12"><VSelect v-model="contactForm.accountId" :items="accounts" item-title="companyName" item-value="id" label="Thuộc Khách hàng tổ chức *" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12" sm="6"><VTextField v-model="contactForm.fullName" label="Họ và tên *" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12" sm="6"><VTextField v-model="contactForm.titleOrRole" label="Chức danh" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12" sm="6"><VSelect v-model="contactForm.decisionRole" :items="Object.entries(roleMeta).map(([value, m]) => ({ value, title: m.label }))" label="Vai trò ra quyết định" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12" sm="6"><VTextField v-model="contactForm.phone" label="Số điện thoại" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12"><VTextField v-model="contactForm.email" label="Email" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12"><VTextarea v-model="contactForm.interactionNotes" label="Ghi chú thói quen / khung giờ làm việc" rows="2" variant="outlined" density="comfortable" /></VCol>
        </VRow>
        <div class="d-flex justify-end gap-2 mt-4">
          <VBtn variant="text" @click="isContactDialog = false">Hủy</VBtn>
          <VBtn color="primary" @click="createContact">Lưu liên hệ</VBtn>
        </div>
      </VCard>
    </VDialog>

    <CrmDealDetailModal v-model="dealModalOpen" :deal-id="activeDealId" @updated="refreshActiveAccount" />

    <VSnackbar v-model="toast.show" :color="toast.color" timeout="2500" location="top end">
      {{ toast.text }}
    </VSnackbar>
  </div>
</template>

<style scoped>
.account-dialog-shell {
  display: flex;
  flex-direction: column;
  height: 100vh;
}
.account-mini-rail {
  width: 82px;
  flex-shrink: 0;
}
.rail-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 10px 6px;
  border-radius: 10px;
  border: none;
  background: transparent;
  cursor: pointer;
  font-size: 11px;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.65);
  transition: all 0.15s;
}
.rail-item:hover {
  background: rgba(37, 99, 235, 0.08);
  color: #2563EB;
}
.rail-item.active {
  background: #DBEAFE;
  color: #2563EB;
}
.table-header-row { background: rgba(var(--v-theme-on-surface), 0.035); }
.kv { display: flex; justify-content: space-between; gap: 8px; padding: 6px 0; border-bottom: 1px dashed rgba(var(--v-theme-on-surface), 0.08); font-size: 13px; }
.kv > span { color: rgba(var(--v-theme-on-surface), 0.6); }
.sticky-mini { background: #FFFBEB; border: 1px solid #FDE68A; color: #4B5563; }
.seg-bar { display: flex; gap: 3px; }
.seg { flex: 1; height: 6px; border-radius: 3px; background: rgba(var(--v-theme-on-surface), 0.12); }
.seg.on { background: #2563EB; }
.hover-purple:hover { border-color: #2563EB !important; }
.tree-canvas {
  background-color: #FAF9FF;
  background-image: radial-gradient(rgba(37, 99, 235, 0.18) 1px, transparent 1px);
  background-size: 18px 18px;
}
.unit-panel { background: rgba(255, 255, 255, 0.85); border: 1px dashed rgba(37, 99, 235, 0.35); min-height: 260px; }
</style>
