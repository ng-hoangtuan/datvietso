<script lang="ts" setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import NavItems from '@/layouts/components/NavItems.vue'
import logo from '@images/logo.svg?raw'
import VerticalNavLayout from '@layouts/components/VerticalNavLayout.vue'
import { useNotificationCenterStore, type UnifiedNotification } from '@/stores/useNotificationCenterStore'

// Components
import NavbarThemeSwitcher from '@/layouts/components/NavbarThemeSwitcher.vue'
import UserProfile from '@/layouts/components/UserProfile.vue'

const notifStore = useNotificationCenterStore()
const isAlertMenuOpen = ref(false)
const notifFilter = ref<'all' | 'warranty' | 'chat'>('all')

const displayedNotifications = computed(() => {
  if (notifFilter.value === 'warranty') {
    return [...notifStore.hardwareAlerts, ...notifStore.softwareAlerts]
  }
  if (notifFilter.value === 'chat') {
    return notifStore.chatNotifications
  }
  return notifStore.allNotifications
})

// Bấm vào một dòng thông báo bảo hành thì coi như đã xem -> badge giảm ngay.
// Thông báo trò chuyện thì không, vì chỉ mới mở trang /chat chứ chưa đọc phòng nào;
// useChatStore.markRoomRead mới là chỗ tắt badge của phòng đó.
const onNotifClick = (item: UnifiedNotification) => {
  isAlertMenuOpen.value = false
  if (item.category !== 'chat') notifStore.markWarrantyRead(item.rawId || item.id)
}

const markAllWarranty = () => notifStore.markAllWarrantyRead()
const markAllChat = () => notifStore.markAllChatRead()

const getNotifIcon = (category: string, severity: string) => {
  if (category === 'chat') return 'ri-wechat-line'
  if (category === 'software') return severity === 'info' ? 'ri-key-2-line' : 'ri-apps-2-line'
  return severity === 'error' ? 'ri-close-circle-line' : 'ri-alarm-warning-line'
}

// Đồng hồ thời gian thực (Giờ : Phút)
const currentClock = ref('')

const updateClock = () => {
  const now = new Date()
  const hours = String(now.getHours()).padStart(2, '0')
  const minutes = String(now.getMinutes()).padStart(2, '0')
  currentClock.value = `${hours}:${minutes}`
}

let clockTimer: any = null
let alertTimer: any = null

onMounted(() => {
  updateClock()
  clockTimer = setInterval(updateClock, 1000)

  notifStore.fetchAll()
  alertTimer = setInterval(() => notifStore.fetchAll(), 45000)
})

onUnmounted(() => {
  if (clockTimer) clearInterval(clockTimer)
  if (alertTimer) clearInterval(alertTimer)
})
</script>

<template>
  <VerticalNavLayout>
    <!-- 👉 navbar -->
    <template #navbar="{ toggleVerticalOverlayNavActive }">
      <div class="d-flex h-100 align-center">
        <!-- 👉 Vertical nav toggle in overlay mode -->
        <IconBtn class="ms-n3 d-lg-none" @click="toggleVerticalOverlayNavActive(true)">
          <VIcon icon="ri-menu-line" />
        </IconBtn>

        <!-- 👉 Đồng hồ hiển thị thời gian thực (Giờ : Phút) -->
        <span class="header-clock-text font-weight-bold text-high-emphasis ms-1 ms-md-2">
          {{ currentClock }}
        </span>

        <VSpacer />

        <!-- 👉 Trung tâm Thông báo tích hợp (Bảo hành Phần cứng, Bản quyền Phần mềm, Trò chuyện) -->
        <VMenu v-model="isAlertMenuOpen" :close-on-content-click="false" location="bottom end" offset="8">
          <template #activator="{ props }">
            <IconBtn v-bind="props" class="me-1" @click="notifStore.fetchAll()">
              <VBadge
                v-if="notifStore.totalCount > 0"
                color="error"
                :content="notifStore.totalCount > 99 ? '99+' : notifStore.totalCount"
                offset-x="2"
                offset-y="2"
              >
                <VIcon icon="ri-notification-3-line" />
              </VBadge>
              <VIcon v-else icon="ri-notification-3-line" />
            </IconBtn>
          </template>

          <VCard width="410" max-width="95vw" class="rounded-lg elevation-6">
            <VCardItem class="py-3 px-4 border-b">
              <div class="d-flex align-center justify-space-between">
                <div class="d-flex align-center gap-2">
                  <VIcon icon="ri-notification-3-line" color="primary" size="20" />
                  <span class="font-weight-bold text-subtitle-2">Thông báo hệ thống</span>
                </div>
                <VChip v-if="notifStore.totalCount > 0" size="x-small" color="error" variant="tonal" class="font-weight-bold">
                  {{ notifStore.totalCount }} mới
                </VChip>
              </div>
            </VCardItem>

            <!-- Bộ lọc nhanh -->
            <div class="px-3 pt-2 pb-2 border-b d-flex gap-1">
              <VChip
                size="small"
                :color="notifFilter === 'all' ? 'primary' : 'default'"
                :variant="notifFilter === 'all' ? 'flat' : 'tonal'"
                class="cursor-pointer"
                @click="notifFilter = 'all'"
              >
                Tất cả ({{ notifStore.totalCount }})
              </VChip>
              <VChip
                size="small"
                :color="notifFilter === 'warranty' ? 'error' : 'default'"
                :variant="notifFilter === 'warranty' ? 'flat' : 'tonal'"
                class="cursor-pointer"
                @click="notifFilter = 'warranty'"
              >
                Bảo hành ({{ notifStore.warrantyTotalCount }})
              </VChip>
              <VChip
                size="small"
                :color="notifFilter === 'chat' ? 'primary' : 'default'"
                :variant="notifFilter === 'chat' ? 'flat' : 'tonal'"
                class="cursor-pointer"
                @click="notifFilter = 'chat'"
              >
                Trò chuyện ({{ notifStore.chatUnreadTotal }})
              </VChip>
            </div>

            <!-- Nút đọc hết cho từng nhóm -->
            <div class="px-3 py-1 border-b d-flex gap-1 flex-wrap">
              <VBtn
                variant="text"
                color="error"
                size="x-small"
                prepend-icon="ri-check-double-line"
                :disabled="notifStore.warrantyTotalCount === 0"
                @click="markAllWarranty"
              >
                Đọc hết bảo hành
              </VBtn>
              <VBtn
                variant="text"
                color="primary"
                size="x-small"
                prepend-icon="ri-check-double-line"
                :disabled="notifStore.chatUnreadTotal === 0"
                @click="markAllChat"
              >
                Đọc hết trò chuyện
              </VBtn>
            </div>

            <VCardText class="pa-0" style="max-height: 360px; overflow-y: auto;">
              <div v-if="displayedNotifications.length === 0" class="text-center py-8 text-medium-emphasis">
                <VIcon icon="ri-checkbox-circle-line" color="success" size="38" class="mb-2" />
                <div class="text-body-2 font-weight-medium">Không có thông báo mới</div>
                <div class="text-caption">Mọi cảnh báo bảo hành và tin nhắn đều đã được xử lý.</div>
              </div>

              <VList v-else lines="two" density="compact" class="py-0">
                <VListItem
                  v-for="item in displayedNotifications"
                  :key="item.id"
                  class="border-b px-4 py-2 cursor-pointer"
                  :to="item.to"
                  @click="onNotifClick(item)"
                >
                  <template #prepend>
                    <VAvatar :color="item.severity" variant="tonal" size="34" class="mr-3">
                      <VIcon :icon="getNotifIcon(item.category, item.severity)" size="18" />
                    </VAvatar>
                  </template>

                  <VListItemTitle class="font-weight-medium text-body-2 text-truncate d-flex align-center justify-space-between gap-2">
                    <span class="text-truncate">{{ item.title }}</span>
                    <VChip v-if="item.unreadCount" size="x-small" color="error" variant="flat">
                      {{ item.unreadCount }}
                    </VChip>
                  </VListItemTitle>

                  <VListItemSubtitle class="text-caption mt-1">
                    <span v-if="item.code" class="font-weight-semibold text-primary mr-1">[{{ item.code }}]</span>
                    <span :class="item.severity === 'error' ? 'text-error font-weight-medium' : item.severity === 'warning' ? 'text-warning font-weight-medium' : 'text-medium-emphasis'">
                      {{ item.subtitle }}
                    </span>
                    <span v-if="item.supplier" class="text-medium-emphasis"> &bull; {{ item.supplier }}</span>
                  </VListItemSubtitle>
                </VListItem>
              </VList>
            </VCardText>

            <VCardActions class="pa-2 border-t d-flex justify-space-between gap-2">
              <VBtn
                variant="text"
                color="primary"
                size="small"
                to="/assets/hardware"
                @click="isAlertMenuOpen = false"
              >
                Xem Bảo hành
              </VBtn>
              <VBtn
                variant="text"
                color="primary"
                size="small"
                to="/chat"
                @click="isAlertMenuOpen = false"
              >
                Mở Trò chuyện
              </VBtn>
            </VCardActions>
          </VCard>
        </VMenu>

        <NavbarThemeSwitcher class="me-2" />

        <UserProfile />
      </div>
    </template>

    <template #vertical-nav-header="{ toggleIsOverlayNavActive }">
      <RouterLink to="/" class="app-logo app-title-wrapper">
        <!-- eslint-disable vue/no-v-html -->
        <div class="d-flex" v-html="logo" />
        <!-- eslint-enable -->

        <h1 class="font-weight-bold leading-normal text-xl text-uppercase text-primary">
          Đất Việt
        </h1>
      </RouterLink>

      <IconBtn class="d-block d-lg-none" @click="toggleIsOverlayNavActive(false)">
        <VIcon icon="ri-close-line" />
      </IconBtn>
    </template>

    <template #vertical-nav-content>
      <NavItems />
    </template>

    <!-- 👉 Pages -->
    <slot />

    <!-- 👉 Footer -->
  </VerticalNavLayout>
</template>

<style lang="scss" scoped>
.meta-key {
  border: thin solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 6px;
  block-size: 1.5625rem;
  line-height: 1.3125rem;
  padding-block: 0.125rem;
  padding-inline: 0.25rem;
}

.header-clock-text {
  font-size: 1.25rem;
  line-height: 1.75rem;
  letter-spacing: 0.5px;
  user-select: none;
}

.app-logo {
  display: flex;
  align-items: center;
  column-gap: 0.75rem;

  .app-logo-title {
    font-size: 1.25rem;
    font-weight: 500;
    line-height: 1.75rem;
    text-transform: uppercase;
  }
}
</style>
