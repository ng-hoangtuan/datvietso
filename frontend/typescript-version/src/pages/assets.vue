<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useAssetStore } from '@/stores/useAssetStore'
import { usePermissionStore } from '@/stores/usePermissionStore'
import DigitalAssetTable from '@/components/assets/DigitalAssetTable.vue'
import PoolLicenseManagement from '@/components/assets/PoolLicenseManagement.vue'

/**
 * Phân hệ Quản lý Bản Quyền & Kho Key License (Bán cho khách hàng & Kho Pool Key)
 * Theo đặc tả Docs/assets.md
 */
const store = useAssetStore()
const permStore = usePermissionStore()

const tab = ref<'requests' | 'keys' | 'products' | 'customers'>('requests')
const poolRef = ref<any>(null)

onMounted(() => {
  store.refreshAll()
})

const handleOpenDirectDispatch = () => {
  tab.value = 'requests'
  poolRef.value?.openDirectDispatch()
}

const handleOpenImportKeys = () => {
  tab.value = 'keys'
  poolRef.value?.openImportKeys()
}

const handleOpenCreateRequest = () => {
  tab.value = 'requests'
  poolRef.value?.openCreateRequest()
}
</script>

<template>
  <div class="assets-page">
    <!-- Tiêu đề + Hành động chính (Compact) -->
    <div class="d-flex flex-wrap align-center justify-space-between gap-2 mb-2">
      <div>
        <h4 class="text-subtitle-1 font-weight-bold mb-0">Quản lý Bản quyền &amp; Kho Key License</h4>
        <div class="text-caption text-medium-emphasis">
          Kho Key (Pool Key), điều phối license và theo dõi bản quyền bán cho khách hàng
        </div>
      </div>

      <div class="d-flex flex-wrap gap-1">
        <v-btn v-if="store.isAdmin || permStore.hasPermission('license.allocate_key')" variant="outlined"
          color="secondary" size="small" prepend-icon="ri-flashlight-line" @click="handleOpenDirectDispatch">
          Cấp phát trực tiếp
        </v-btn>

        <v-btn v-if="store.isAdmin || permStore.hasPermission('pool.manage')" color="primary" variant="tonal"
          size="small" prepend-icon="ri-file-add-line" @click="handleOpenImportKeys">
          Nhập Key vào Pool
        </v-btn>

        <v-btn v-if="store.isAdmin || permStore.hasPermission('qlts.create') || permStore.hasPermission('pool.view')"
          color="primary" size="small" prepend-icon="ri-add-line" @click="handleOpenCreateRequest">
          Tạo Yêu cầu License
        </v-btn>

        <v-btn variant="outlined" size="small" prepend-icon="ri-refresh-line" :loading="store.isLoading"
          @click="store.refreshAll()">
          Tải lại
        </v-btn>
      </div>
    </div>

    <!-- Cảnh báo bản quyền sắp hết hạn / cần xử lý -->
    <v-alert v-for="a in store.alerts" :key="a.text" :type="a.color === 'error' ? 'error' : 'warning'" variant="tonal"
      density="compact" class="mb-2 py-1" :icon="a.icon">
      <div class="text-caption font-weight-medium">{{ a.text }}</div>
    </v-alert>

    <!-- Thống kê KPI Kho Key & Bản quyền (6 chỉ số kinh doanh thu gọn) -->
    <v-row class="mb-2" dense>
      <!-- Khả dụng trong kho -->
      <v-col cols="6" sm="4" md="2">
        <v-card variant="outlined" class="pa-2 rounded-lg fill-height d-flex flex-column justify-center">
          <div class="d-flex align-center gap-2">
            <v-avatar color="success" variant="tonal" size="30">
              <v-icon icon="ri-checkbox-circle-line" size="16" />
            </v-avatar>
            <div>
              <div class="text-subtitle-2 font-weight-bold lh-tight">{{ store.poolSummary?.available || 0 }}</div>
              <div class="text-caption text-medium-emphasis" style="font-size: 10.5px;">Khả dụng (Kho)</div>
            </div>
          </div>
        </v-card>
      </v-col>

      <!-- Đã cấp IT Member -->
      <v-col cols="6" sm="4" md="2">
        <v-card variant="outlined" class="pa-2 rounded-lg fill-height d-flex flex-column justify-center">
          <div class="d-flex align-center gap-2">
            <v-avatar color="warning" variant="tonal" size="30">
              <v-icon icon="ri-user-shared-line" size="16" />
            </v-avatar>
            <div>
              <div class="text-subtitle-2 font-weight-bold lh-tight">{{ store.poolSummary?.allocated || 0 }}</div>
              <div class="text-caption text-medium-emphasis" style="font-size: 10.5px;">Giao IT giữ</div>
            </div>
          </div>
        </v-card>
      </v-col>

      <!-- Đang kích hoạt cho khách -->
      <v-col cols="6" sm="4" md="2">
        <v-card variant="outlined" class="pa-2 rounded-lg fill-height d-flex flex-column justify-center">
          <div class="d-flex align-center gap-2">
            <v-avatar color="info" variant="tonal" size="30">
              <v-icon icon="ri-shield-check-line" size="16" />
            </v-avatar>
            <div>
              <div class="text-subtitle-2 font-weight-bold lh-tight">{{ store.poolSummary?.active || 0 }}</div>
              <div class="text-caption text-medium-emphasis" style="font-size: 10.5px;">Khách đang dùng</div>
            </div>
          </div>
        </v-card>
      </v-col>

      <!-- Thu hồi về kho -->
      <v-col cols="6" sm="4" md="2">
        <v-card variant="outlined" class="pa-2 rounded-lg fill-height d-flex flex-column justify-center">
          <div class="d-flex align-center gap-2">
            <v-avatar color="secondary" variant="tonal" size="30">
              <v-icon icon="ri-arrow-go-back-line" size="16" />
            </v-avatar>
            <div>
              <div class="text-subtitle-2 font-weight-bold lh-tight">{{ store.poolSummary?.returned || 0 }}</div>
              <div class="text-caption text-medium-emphasis" style="font-size: 10.5px;">Đã thu hồi</div>
            </div>
          </div>
        </v-card>
      </v-col>

      <!-- Sắp hết hạn trong 30 ngày -->
      <v-col cols="6" sm="4" md="2">
        <v-card variant="outlined" class="pa-2 rounded-lg fill-height d-flex flex-column justify-center">
          <div class="d-flex align-center gap-2">
            <v-avatar :color="store.stats?.expiringIn30Days ? 'error' : 'success'" variant="tonal" size="30">
              <v-icon icon="ri-alarm-warning-line" size="16" />
            </v-avatar>
            <div>
              <div class="text-subtitle-2 font-weight-bold lh-tight">{{ store.stats?.expiringIn30Days || 0 }}</div>
              <div class="text-caption text-medium-emphasis" style="font-size: 10.5px;">Hết hạn (30 ngày)</div>
            </div>
          </div>
        </v-card>
      </v-col>

      <!-- Tổng Key trong Pool -->
      <v-col cols="6" sm="4" md="2">
        <v-card variant="outlined" class="pa-2 rounded-lg fill-height d-flex flex-column justify-center">
          <div class="d-flex align-center gap-2">
            <v-avatar color="primary" variant="tonal" size="30">
              <v-icon icon="ri-key-2-line" size="16" />
            </v-avatar>
            <div>
              <div class="text-subtitle-2 font-weight-bold lh-tight">{{ store.poolSummary?.totalKeys || 0 }}</div>
              <div class="text-caption text-medium-emphasis" style="font-size: 10.5px;">Tổng Key Pool</div>
            </div>
          </div>
        </v-card>
      </v-col>
    </v-row>

    <!-- Các Tab quản lý chuyên biệt cho Key & License -->
    <v-card class="rounded-lg">
      <v-tabs v-model="tab" color="primary" density="compact" class="border-b">
        <v-tab value="requests" class="text-caption font-weight-medium">
          <v-icon icon="ri-git-merge-line" size="16" start />
          Yêu cầu &amp; Điều phối License
          <v-chip v-if="store.licenseRequests.length > 0" size="x-small" color="primary" class="ml-1 font-weight-bold"
            style="height: 18px;">
            {{ store.licenseRequests.length }}
          </v-chip>
        </v-tab>

        <v-tab value="keys" class="text-caption font-weight-medium">
          <v-icon icon="ri-key-2-line" size="16" start />
          Kho Key trong Pool (Pool Key)
          <v-chip v-if="store.poolKeys.length > 0" size="x-small" color="secondary" class="ml-1" style="height: 18px;">
            {{ store.poolKeys.length }}
          </v-chip>
        </v-tab>

        <v-tab value="products" class="text-caption font-weight-medium">
          <v-icon icon="ri-apps-2-line" size="16" start />
          Gói Bản quyền &amp; Sản phẩm
          <v-chip v-if="store.digitalAssets.length > 0" size="x-small" color="info" class="ml-1" style="height: 18px;">
            {{ store.digitalAssets.length }}
          </v-chip>
        </v-tab>

        <v-tab value="customers" class="text-caption font-weight-medium">
          <v-icon icon="ri-building-line" size="16" start />
          Bản quyền theo Khách hàng
          <v-chip v-if="store.crmCustomersList.length > 0" size="x-small" color="success" class="ml-1"
            style="height: 18px;">
            {{ store.crmCustomersList.length }}
          </v-chip>
        </v-tab>
      </v-tabs>

      <v-card-text class="pa-3">
        <!-- Tab Gói Bản quyền & Sản phẩm -->
        <div v-show="tab === 'products'">
          <DigitalAssetTable />
        </div>

        <!-- Các Tab liên quan đến Pool & Khách hàng -->
        <div v-show="tab !== 'products'">
          <PoolLicenseManagement ref="poolRef" :view="tab === 'products' ? 'requests' : tab" />
        </div>
      </v-card-text>
    </v-card>

    <!-- Thông báo kết quả -->
    <v-snackbar :model-value="!!store.lastSuccess" color="success" location="top" :timeout="4000"
      @update:model-value="store.lastSuccess = ''">
      {{ store.lastSuccess }}
    </v-snackbar>

    <v-snackbar :model-value="!!store.lastError" color="error" location="top" :timeout="6000"
      @update:model-value="store.lastError = ''">
      {{ store.lastError }}
    </v-snackbar>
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

.lh-tight {
  line-height: 1.2;
}
</style>
