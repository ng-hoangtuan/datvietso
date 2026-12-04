<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useCrmStore } from '@/stores/useCrmStore'

const crm = useCrmStore()
const products = ref<any[]>([])
const isLoading = ref(false)
const activeProduct = ref<any>(null)
const detailOpen = ref(false)

const createOpen = ref(false)
const createForm = ref({ code: '', name: '', category: 'Phần mềm B2B', basePrice: 120000000, description: '', story: '', docsText: '' })
const courseTitle = ref('Khóa đào tạo kiến thức sản phẩm & kịch bản Demo chuẩn')
const feedbackForm = ref({ accountName: '', channelOrType: 'FEEDBACK', content: '' })

const toast = ref({ show: false, text: '', color: 'success' })
const notify = (text: string, color = 'success') => {
  toast.value = { show: true, text, color }
}

const formatMoney = (v?: number) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(v || 0)

const fetchProducts = async () => {
  isLoading.value = true
  try {
    products.value = await crm.apiGet('/products')
    if (activeProduct.value) {
      activeProduct.value = products.value.find(p => p.id === activeProduct.value.id) || activeProduct.value
    }
  }
  finally {
    isLoading.value = false
  }
}

onMounted(() => {
  fetchProducts()
})

const openProductDetail = (p: any) => {
  activeProduct.value = p
  detailOpen.value = true
}

const saveProduct = async () => {
  if (!createForm.value.name.trim()) return notify('Vui lòng nhập tên sản phẩm', 'warning')
  try {
    await crm.apiSend('POST', '/products', {
      ...createForm.value,
      docsAndUpdates: createForm.value.docsText.split('\n').map(s => s.trim()).filter(Boolean),
    })
    notify('Đã thêm sản phẩm vào danh mục!')
    createOpen.value = false
    createForm.value = { code: '', name: '', category: 'Phần mềm B2B', basePrice: 120000000, description: '', story: '', docsText: '' }
    await fetchProducts()
  }
  catch (err: any) {
    notify(err.message || 'Lỗi tạo sản phẩm', 'error')
  }
}

const completeTraining = async () => {
  if (!activeProduct.value) return
  try {
    await crm.apiSend('POST', `/products/${activeProduct.value.id}/trainings`, {
      courseTitle: courseTitle.value.trim() || 'Đào tạo kiến thức sản phẩm',
      completed: true,
    })
    notify('Đã ghi nhận hoàn thành khóa đào tạo sản phẩm!')
    await fetchProducts()
  }
  catch (err: any) {
    notify(err.message || 'Lỗi ghi nhận đào tạo', 'error')
  }
}

const addFeedback = async () => {
  if (!activeProduct.value || !feedbackForm.value.content.trim()) return notify('Vui lòng nhập nội dung phản hồi', 'warning')
  try {
    await crm.apiSend('POST', `/products/${activeProduct.value.id}/feedbacks`, feedbackForm.value)
    notify('Đã ghi nhận phản hồi / hỗ trợ vào hồ sơ sản phẩm!')
    feedbackForm.value.content = ''
    await fetchProducts()
  }
  catch (err: any) {
    notify(err.message || 'Lỗi ghi nhận phản hồi', 'error')
  }
}
</script>

<template>
  <div class="crm-products-tab">
    <VCard class="pa-4 mb-4 rounded-lg border d-flex flex-wrap align-center justify-space-between gap-3" elevation="0">
      <div>
        <h5 class="text-h5 font-weight-bold mb-0">Danh mục Sản phẩm &amp; Vòng đời Sản phẩm (Product-Centric)</h5>
        <div class="text-caption text-medium-emphasis">Gom tập trung Giá bán, Tài liệu, Đào tạo Sales, Doanh thu và Phản hồi khách hàng xoay quanh từng sản phẩm</div>
      </div>
      <VBtn color="primary" prepend-icon="ri-add-line" @click="createOpen = true">Thêm sản phẩm</VBtn>
    </VCard>

    <VRow>
      <VCol v-for="p in products" :key="p.id" cols="12" md="6" lg="4">
        <VCard class="pa-4 rounded-lg border fill-height d-flex flex-column justify-space-between hover-purple cursor-pointer" elevation="0" @click="openProductDetail(p)">
          <div>
            <div class="d-flex align-center justify-space-between mb-2">
              <VChip size="small" style="background: #DBEAFE; color: #2563EB;" class="font-weight-bold">{{ p.code }}</VChip>
              <VChip size="x-small" color="info" variant="tonal">{{ p.category }}</VChip>
            </div>
            <h6 class="text-subtitle-1 font-weight-bold mb-1">{{ p.name }}</h6>
            <p class="text-caption text-medium-emphasis mb-3">{{ p.description }}</p>

            <div class="d-flex justify-space-between align-baseline mb-3 pa-3 rounded-lg" style="background: rgba(var(--v-theme-on-surface), 0.03);">
              <div>
                <div class="text-caption text-medium-emphasis">Giá niêm yết</div>
                <strong class="text-body-2">{{ formatMoney(p.basePrice) }}</strong>
              </div>
              <div class="text-end">
                <div class="text-caption text-medium-emphasis">Doanh thu mang về</div>
                <strong class="text-subtitle-1 text-success">{{ formatMoney(p.revenue) }}</strong>
              </div>
            </div>
          </div>

          <div>
            <div class="d-flex justify-space-between text-caption mb-1">
              <span>Hoàn thành đào tạo Sales</span>
              <strong>{{ p.trainingStats?.completionRate || 0 }}% ({{ p.trainingStats?.completed || 0 }}/{{ p.trainingStats?.enrolled || 0 }})</strong>
            </div>
            <VProgressLinear :model-value="p.trainingStats?.completionRate || 0" color="primary" height="7" rounded class="mb-3" />

            <div class="d-flex align-center justify-space-between pt-2 border-t text-caption text-medium-emphasis">
              <span><VIcon icon="ri-book-open-line" size="14" class="me-1" />{{ p.docsCount }} tài liệu</span>
              <span><VIcon icon="ri-feedback-line" size="14" class="me-1" />{{ p.feedbackCount }} phản hồi</span>
              <span><VIcon icon="ri-eye-line" size="14" class="me-1" />{{ p.viewsCount }} lượt xem</span>
            </div>
          </div>
        </VCard>
      </VCol>
    </VRow>

    <!-- Chi tiết Sức khỏe sản phẩm: Tài liệu + Đào tạo + Phản hồi -->
    <VDialog v-model="detailOpen" max-width="960" scrollable>
      <VCard v-if="activeProduct" class="rounded-lg">
        <div class="d-flex align-center justify-space-between px-5 py-4 border-b">
          <div>
            <div class="d-flex align-center gap-2">
              <VChip size="small" style="background: #DBEAFE; color: #2563EB;" class="font-weight-bold">{{ activeProduct.code }}</VChip>
              <h5 class="text-h5 font-weight-bold mb-0">{{ activeProduct.name }}</h5>
            </div>
            <div class="text-caption text-medium-emphasis mt-1">Giá bán: <strong>{{ formatMoney(activeProduct.basePrice) }}</strong> &bull; Doanh thu: <strong class="text-success">{{ formatMoney(activeProduct.revenue) }}</strong></div>
          </div>
          <VBtn icon="ri-close-line" variant="text" @click="detailOpen = false" />
        </div>

        <VCardText class="pa-5">
          <VRow>
            <!-- Câu chuyện & Tài liệu sản phẩm -->
            <VCol cols="12" md="6">
              <VCard class="pa-4 rounded-lg border mb-4" elevation="0">
                <div class="text-caption font-weight-bold text-uppercase text-primary mb-2">Câu chuyện &amp; Định vị sản phẩm</div>
                <p class="text-body-2 mb-3">{{ activeProduct.story || activeProduct.description }}</p>
                <div class="text-caption font-weight-bold text-uppercase text-medium-emphasis mb-2">Tài liệu &amp; Cập nhật tính năng</div>
                <ul class="ps-5 text-body-2">
                  <li v-for="(doc, i) in (activeProduct.docsAndUpdates || [])" :key="i" class="mb-1">{{ doc }}</li>
                </ul>
              </VCard>

              <!-- Đào tạo Sales (FR-06.2 / TC-15) -->
              <VCard class="pa-4 rounded-lg border" elevation="0">
                <div class="d-flex justify-space-between align-center mb-3">
                  <span class="text-caption font-weight-bold text-uppercase text-primary">Đào tạo sản phẩm cho Sales ({{ activeProduct.trainingStats?.completionRate || 0 }}%)</span>
                </div>
                <div class="d-flex gap-2 mb-3">
                  <VTextField v-model="courseTitle" label="Tên khóa đào tạo" density="compact" variant="outlined" hide-details />
                  <VBtn color="success" size="small" @click="completeTraining">Xác nhận đã học</VBtn>
                </div>
                <div v-for="t in (activeProduct.trainingStats?.items || [])" :key="t.id" class="d-flex justify-space-between align-center py-2 border-b text-caption">
                  <div>
                    <div class="font-weight-semibold">{{ t.userName }}</div>
                    <div class="text-medium-emphasis">{{ t.courseTitle }}</div>
                  </div>
                  <VChip size="x-small" :color="t.completed ? 'success' : 'warning'" variant="tonal">
                    {{ t.completed ? 'Hoàn thành' : 'Đang học' }}
                  </VChip>
                </div>
              </VCard>
            </VCol>

            <!-- Phản hồi & Hỗ trợ xoay quanh sản phẩm (FR-06.3 / TC-16) -->
            <VCol cols="12" md="6">
              <VCard class="pa-4 rounded-lg border" elevation="0">
                <div class="text-caption font-weight-bold text-uppercase text-primary mb-3">Phản hồi khách hàng &amp; Hỗ trợ sau bán ({{ activeProduct.feedbacks?.length || 0 }})</div>
                <VRow dense class="mb-2">
                  <VCol cols="7"><VTextField v-model="feedbackForm.accountName" label="Khách hàng" placeholder="VD: Công ty Sao Mai" density="compact" variant="outlined" hide-details /></VCol>
                  <VCol cols="5"><VSelect v-model="feedbackForm.channelOrType" :items="[{ title: 'Góp ý sản phẩm', value: 'FEEDBACK' }, { title: 'Yêu cầu hỗ trợ', value: 'SUPPORT' }]" density="compact" variant="outlined" hide-details /></VCol>
                  <VCol cols="12" class="mt-2"><VTextarea v-model="feedbackForm.content" label="Nội dung phản hồi / yêu cầu *" rows="2" density="compact" variant="outlined" hide-details /></VCol>
                </VRow>
                <div class="d-flex justify-end mb-4">
                  <VBtn color="primary" size="small" @click="addFeedback">Ghi nhận phản hồi</VBtn>
                </div>

                <div v-for="f in (activeProduct.feedbacks || [])" :key="f.id" class="pa-3 rounded-lg border mb-2">
                  <div class="d-flex justify-space-between align-center mb-1">
                    <strong class="text-caption">{{ f.accountName }}</strong>
                    <VChip size="x-small" :color="f.channelOrType === 'SUPPORT' ? 'warning' : 'info'" variant="tonal">
                      {{ f.channelOrType === 'SUPPORT' ? 'Hỗ trợ' : 'Phản hồi' }}
                    </VChip>
                  </div>
                  <div class="text-body-2">{{ f.content }}</div>
                </div>
              </VCard>
            </VCol>
          </VRow>
        </VCardText>
      </VCard>
    </VDialog>

    <!-- Dialog Thêm Sản phẩm -->
    <VDialog v-model="createOpen" max-width="620">
      <VCard class="pa-5 rounded-lg">
        <h6 class="text-h6 font-weight-bold mb-4">Thêm Sản phẩm vào Danh mục</h6>
        <VRow>
          <VCol cols="12" sm="4"><VTextField v-model="createForm.code" label="Mã SP (VD: SP-ERP)" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12" sm="8"><VTextField v-model="createForm.name" label="Tên sản phẩm / dịch vụ *" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12" sm="6"><VSelect v-model="createForm.category" :items="['Phần mềm B2B', 'Dịch vụ Tư vấn', 'Bản quyền & Hạ tầng']" label="Nhóm sản phẩm" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12" sm="6"><VTextField v-model.number="createForm.basePrice" type="number" label="Giá bán niêm yết (VNĐ)" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12"><VTextarea v-model="createForm.description" label="Mô tả sản phẩm" rows="2" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12"><VTextarea v-model="createForm.story" label="Câu chuyện sản phẩm & Giá trị nổi bật" rows="2" variant="outlined" density="comfortable" /></VCol>
          <VCol cols="12"><VTextarea v-model="createForm.docsText" label="Danh sách tài liệu / cập nhật (mỗi dòng 1 mục)" rows="2" variant="outlined" density="comfortable" /></VCol>
        </VRow>
        <div class="d-flex justify-end gap-2 mt-4">
          <VBtn variant="text" @click="createOpen = false">Hủy</VBtn>
          <VBtn color="primary" @click="saveProduct">Lưu sản phẩm</VBtn>
        </div>
      </VCard>
    </VDialog>

    <VSnackbar v-model="toast.show" :color="toast.color" timeout="2500" location="top end">
      {{ toast.text }}
    </VSnackbar>
  </div>
</template>

<style scoped>
.hover-purple:hover { border-color: #2563EB !important; }
</style>
