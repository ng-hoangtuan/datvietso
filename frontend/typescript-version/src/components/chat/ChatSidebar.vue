<script setup lang="ts">
import { computed, ref, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { useChatStore, type ChatRoom } from '@/stores/useChatStore'

const emit = defineEmits<{
  (e: 'openCreateGroup'): void
}>()

const store = useChatStore()

const isCustomer = computed(() =>
  store.currentUser.userType === 'CUSTOMER' || store.currentUser.role === 'CUSTOMER')

const hasCustomerSupportAccess = computed(() => {
  const role = (store.currentUser.role || '').toUpperCase()
  const isSysAdmin = ['SUPER_ADMIN', 'ADMIN'].includes(role)
  if (isSysAdmin) return true

  const isIT = ['IT', 'IT_LEAD', 'IT_MEMBER'].includes(role)
    || (store.currentUser.tags || []).some(t => ['IT', 'TECH'].includes(t.toUpperCase()))
  if (isIT) return false

  return isCustomer.value || store.chatRooms.some(r => r.channelType === 'customer_support')
})

const tagColor = (code?: string | null) => {
  if (!code) return 'primary'
  const tag = store.departmentTags.find(t => t.code.toUpperCase() === code.toUpperCase())
  return tag?.color || 'secondary'
}

/**
 * Dòng xem trước dưới tên phòng.
 *
 * `lastMessage` là snapshot do server tính sẵn (conversations.lastMessage) nên có
 * sẵn senderId/senderName — không phải đi đọc collection messages để biết ai gửi.
 */
const preview = (room: ChatRoom) => {
  const lm = room.lastMessage
  if (!lm) return 'Chưa có tin nhắn'

  const body = lm.type === 'media'
    ? '[Tệp đính kèm]'
    : lm.type === 'location'
      ? '[Vị trí]'
      : lm.content

  // Tin hệ thống đứng một mình, không gắn tên người gửi
  if (lm.type === 'system' || lm.senderId === 'system') return body

  if (String(lm.senderId) === String(store.currentUser.userId)) return `Bạn: ${body}`

  // Chat 1-1 thì tên phòng đã là tên người kia, thêm tên nữa chỉ gây rối
  return room.isGroup && lm.senderName ? `${lm.senderName}: ${body}` : body
}

const partnerId = (room: ChatRoom) =>
  room.partnerId
  || room.members.find(m => String(m.userId) !== String(store.currentUser.userId))?.userId
  || ''

// Hỗ trợ cuộn chuột (Mouse Wheel) mượt mà cho danh sách nhóm chat & cuộc trò chuyện
const handleWheel = (e: WheelEvent) => {
  const target = e.currentTarget as HTMLElement
  if (target) {
    target.scrollTop += e.deltaY
  }
}

// Category tabs horizontal scrolling & drag support
const categoryScrollRef = ref<HTMLElement | null>(null)
const canScrollLeft = ref(false)
const canScrollRight = ref(false)

const checkScrollability = () => {
  const el = categoryScrollRef.value
  if (!el) return
  canScrollLeft.value = el.scrollLeft > 2
  canScrollRight.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 2
}

const scrollCategory = (direction: 'left' | 'right') => {
  const el = categoryScrollRef.value
  if (!el) return
  const offset = direction === 'left' ? -150 : 150
  el.scrollBy({ left: offset, behavior: 'smooth' })
}

// Chuyển đổi con lăn chuột (Mouse Wheel) thành cuộn ngang với non-passive listener để chặn cuộn dọc
const handleCategoryWheel = (e: WheelEvent) => {
  const el = categoryScrollRef.value
  if (!el) return
  const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
  if (delta !== 0) {
    e.preventDefault()
    el.scrollLeft += delta
    checkScrollability()
  }
}

// Kéo thả chuột ngang (Mouse drag-to-scroll)
const isMouseDown = ref(false)
let isDragging = false
let startX = 0
let scrollLeftStart = 0

const handleMouseDown = (e: MouseEvent) => {
  const el = categoryScrollRef.value
  if (!el) return
  isMouseDown.value = true
  isDragging = false
  startX = e.pageX - el.offsetLeft
  scrollLeftStart = el.scrollLeft
}

const handleMouseMove = (e: MouseEvent) => {
  if (!isMouseDown.value || !categoryScrollRef.value) return
  const el = categoryScrollRef.value
  const x = e.pageX - el.offsetLeft
  const walk = (x - startX) * 1.5
  if (Math.abs(walk) > 4) {
    isDragging = true
  }
  el.scrollLeft = scrollLeftStart - walk
  checkScrollability()
}

const handleMouseUp = () => {
  isMouseDown.value = false
  setTimeout(() => {
    isDragging = false
  }, 60)
}

const handleChipClick = (action: () => void) => {
  if (isDragging) return
  action()
}

onMounted(() => {
  const el = categoryScrollRef.value
  if (el) {
    el.addEventListener('wheel', handleCategoryWheel, { passive: false })
    nextTick(() => checkScrollability())
  }
  window.addEventListener('resize', checkScrollability)
})

onBeforeUnmount(() => {
  const el = categoryScrollRef.value
  if (el) {
    el.removeEventListener('wheel', handleCategoryWheel)
  }
  window.removeEventListener('resize', checkScrollability)
})
</script>

<template>
  <div class="chat-sidebar-wrapper d-flex flex-column h-100 border-e">
    <!-- Header: Tìm kiếm & Nút Tạo Nhóm -->
    <div class="pa-3 border-b bg-surface flex-shrink-0">
      <div class="d-flex align-center gap-2 mb-2">
        <v-text-field
          v-model="store.searchKeyword"
          placeholder="Tìm trò chuyện hoặc người dùng..."
          prepend-inner-icon="ri-search-line"
          density="compact"
          variant="outlined"
          hide-details
          clearable
          class="flex-grow-1"
        />
        <v-tooltip v-if="!isCustomer" text="Tạo nhóm chat mới" location="bottom">
          <template #activator="{ props: tipProps }">
            <v-btn
              v-bind="tipProps"
              color="primary"
              icon="ri-group-line"
              variant="tonal"
              size="small"
              @click="emit('openCreateGroup')"
            />
          </template>
        </v-tooltip>
      </div>

      <!-- Phân loại kênh (Hỗ trợ cuộn chuột ngang, kéo chuột & nút chuyển) -->
      <div v-if="!isCustomer" class="category-nav-container d-flex align-center position-relative">
        <v-btn
          v-show="canScrollLeft"
          icon="ri-arrow-left-s-line"
          size="x-small"
          variant="tonal"
          density="compact"
          color="secondary"
          class="category-scroll-btn btn-left flex-shrink-0 mr-1"
          @click="scrollCategory('left')"
        />

        <div
          ref="categoryScrollRef"
          class="d-flex align-center gap-1 overflow-x-auto pb-1 category-chips-wrapper flex-grow-1"
          :class="{ 'is-grabbing': isMouseDown }"
          @mousedown="handleMouseDown"
          @mousemove="handleMouseMove"
          @mouseup="handleMouseUp"
          @mouseleave="handleMouseUp"
          @scroll="checkScrollability"
        >
          <v-chip
            size="x-small"
            :variant="store.selectedCategory === 'ALL' ? 'flat' : 'tonal'"
            :color="store.selectedCategory === 'ALL' ? 'primary' : 'default'"
            class="cursor-pointer font-weight-medium flex-shrink-0"
            @click="handleChipClick(() => store.selectedCategory = 'ALL')"
          >
            Tất cả
          </v-chip>
          <v-chip
            size="x-small"
            :variant="store.selectedCategory === 'CHANNELS' ? 'flat' : 'tonal'"
            :color="store.selectedCategory === 'CHANNELS' ? 'primary' : 'default'"
            class="cursor-pointer font-weight-medium flex-shrink-0"
            @click="handleChipClick(() => store.selectedCategory = 'CHANNELS')"
          >
            <v-icon icon="ri-building-line" size="12" class="mr-1" />
            Kênh phòng ban
          </v-chip>
          <v-chip
            size="x-small"
            :variant="store.selectedCategory === 'DIRECT_GROUP' ? 'flat' : 'tonal'"
            :color="store.selectedCategory === 'DIRECT_GROUP' ? 'primary' : 'default'"
            class="cursor-pointer font-weight-medium flex-shrink-0"
            @click="handleChipClick(() => store.selectedCategory = 'DIRECT_GROUP')"
          >
            <v-icon icon="ri-user-voice-line" size="12" class="mr-1" />
            Trực tiếp & Nhóm
          </v-chip>
          <v-chip
            v-if="hasCustomerSupportAccess"
            size="x-small"
            :variant="store.selectedCategory === 'CUSTOMER_SUPPORT' ? 'flat' : 'tonal'"
            :color="store.selectedCategory === 'CUSTOMER_SUPPORT' ? 'primary' : 'default'"
            class="cursor-pointer font-weight-medium flex-shrink-0"
            @click="handleChipClick(() => store.selectedCategory = 'CUSTOMER_SUPPORT')"
          >
            <v-icon icon="ri-customer-service-2-line" size="12" class="mr-1" />
            Hỗ trợ KH
          </v-chip>
        </div>

        <v-btn
          v-show="canScrollRight"
          icon="ri-arrow-right-s-line"
          size="x-small"
          variant="tonal"
          density="compact"
          color="secondary"
          class="category-scroll-btn btn-right flex-shrink-0 ml-1"
          @click="scrollCategory('right')"
        />
      </div>

      <!-- Trạng thái kết nối realtime -->
      <div
        v-if="!store.isConnected"
        class="d-flex align-center gap-1 text-caption text-warning font-weight-medium mt-1"
      >
        <v-icon icon="ri-wifi-off-line" size="14" />
        Đang kết nối lại tới server chat...
      </div>
    </div>

    <!-- Danh sách Cuộc trò chuyện & Kết quả tìm kiếm người dùng (1-1) -->
    <div class="conversation-list flex-grow-1 overflow-y-auto" @wheel.passive="handleWheel">
      <v-list lines="two" class="pa-0">

        <!-- TRƯỜNG HỢP: ĐANG TÌM KIẾM - Hiển thị cả Người dùng để nhắn tin 1-1 -->
        <template v-if="store.searchKeyword.trim()">
          <!-- Nhóm 1: Kết quả Người dùng / Đồng nghiệp -->
          <v-list-subheader class="font-weight-bold text-uppercase text-caption text-primary px-3 pt-2">
            <v-icon icon="ri-user-search-line" size="14" class="mr-1" />
            Người dùng / Đồng nghiệp ({{ store.matchingUsersForDirectChat.length }})
          </v-list-subheader>

          <v-list-item
            v-for="user in store.matchingUsersForDirectChat"
            :key="`user-${user.userId}`"
            class="py-2 px-3 border-b cursor-pointer transition-all user-result-item"
            @click="store.openDirectChatWithUser(user)"
          >
            <template #prepend>
              <div class="position-relative mr-3">
                <v-avatar size="38">
                  <v-img :src="user.avatar" alt="avatar" />
                </v-avatar>
                <span
                  class="status-indicator"
                  :class="store.isUserOnline(user.userId) ? 'online' : 'offline'"
                />
              </div>
            </template>

            <v-list-item-title class="font-weight-bold text-body-2 d-flex align-center justify-space-between">
              <span class="text-truncate">{{ user.name }}</span>
              <div class="d-flex align-center gap-1 flex-shrink-0">
                <v-chip
                  v-for="t in (user.tags || [])"
                  :key="t"
                  size="x-small"
                  :color="tagColor(t)"
                  variant="tonal"
                >
                  {{ t }}
                </v-chip>
                <v-chip size="x-small" color="primary" variant="tonal" class="ml-1">
                  {{ user.employeeCode || 'DVS' }}
                </v-chip>
              </div>
            </v-list-item-title>

            <v-list-item-subtitle class="text-caption text-medium-emphasis text-truncate mt-1">
              {{ user.position || user.department || user.email }}
            </v-list-item-subtitle>

            <template #append>
              <v-tooltip text="Bắt đầu nhắn tin trực tiếp 1-1" location="left">
                <template #activator="{ props: tipProps }">
                  <v-btn
                    v-bind="tipProps"
                    icon="ri-message-3-line"
                    variant="tonal"
                    color="primary"
                    size="x-small"
                    @click.stop="store.openDirectChatWithUser(user)"
                  />
                </template>
              </v-tooltip>
            </template>
          </v-list-item>

          <div
            v-if="store.matchingUsersForDirectChat.length === 0"
            class="px-4 py-2 text-caption text-medium-emphasis font-italic"
          >
            Không tìm thấy người dùng nào phù hợp.
          </div>

          <!-- Nhóm 2: Cuộc trò chuyện / Nhóm chat -->
          <v-list-subheader class="font-weight-bold text-uppercase text-caption text-medium-emphasis px-3 pt-3">
            <v-icon icon="ri-chat-1-line" size="14" class="mr-1" />
            Cuộc trò chuyện ({{ store.sortedAndFilteredRooms.length }})
          </v-list-subheader>
        </template>

        <!-- Danh sách phòng chat (Ghim lên đầu) -->
        <v-list-item
          v-for="room in store.sortedAndFilteredRooms"
          :key="room.id"
          :active="String(store.activeRoomId) === String(room.id)"
          active-color="primary"
          class="py-3 px-3 border-b cursor-pointer transition-all room-item"
          @click="store.selectRoom(room.id)"
        >
          <!-- Avatar kèm Badge Trạng thái Online/Offline -->
          <template #prepend>
            <div class="position-relative mr-3">
              <v-avatar size="44">
                <v-img :src="room.avatar" alt="avatar" />
              </v-avatar>

              <!-- Nếu là Direct Chat: kiểm tra người đối diện có online không -->
              <span
                v-if="!room.isGroup"
                class="status-indicator"
                :class="store.isUserOnline(partnerId(room)) ? 'online' : 'offline'"
              />

              <!-- Nếu là Group Chat: hiển thị icon nhóm nhỏ ở góc -->
              <span v-else class="group-badge">
                <v-icon icon="ri-team-line" size="10" color="white" />
              </span>
            </div>
          </template>

          <!-- Tên phòng & Thời gian & Icon Ghim & Badge Nhãn Phòng Ban (Docs/chat.md 3.1, 3.2) -->
          <v-list-item-title class="font-weight-bold d-flex justify-space-between align-center">
            <div class="d-flex align-center gap-1 text-truncate flex-grow-1" style="min-width: 0;">
              <!-- Biểu tượng Ghim nếu phòng được ghim -->
              <v-icon
                v-if="room.isPinned"
                icon="ri-pushpin-2-fill"
                size="14"
                color="primary"
                class="flex-shrink-0"
              />
              <span class="text-truncate text-body-2 font-weight-bold">{{ room.name }}</span>

              <!-- Badge Toàn công ty (Kênh chung) -->
              <v-chip
                v-if="room.channelType === 'general'"
                size="x-small"
                :color="String(store.activeRoomId) === String(room.id) ? 'white' : 'primary'"
                :variant="String(store.activeRoomId) === String(room.id) ? 'flat' : 'tonal'"
                class="channel-badge channel-badge-general font-weight-bold ml-1 flex-shrink-0"
                :class="String(store.activeRoomId) === String(room.id) ? 'active-general-badge' : ''"
              >
                Toàn cty
              </v-chip>

              <!-- Badge Nhãn phòng ban (TECH, SALES, HR, LEAD) -->
              <v-chip
                v-else-if="room.channelType === 'department' && room.departmentTag"
                size="x-small"
                :color="tagColor(room.departmentTag)"
                variant="tonal"
                class="channel-badge font-weight-bold ml-1 flex-shrink-0"
              >
                {{ room.departmentTag }}
              </v-chip>

              <!-- Badge Hỗ trợ Khách hàng -->
              <v-chip
                v-else-if="room.channelType === 'customer_support'"
                size="x-small"
                color="cyan"
                variant="tonal"
                class="channel-badge font-weight-bold ml-1 flex-shrink-0"
              >
                Hỗ trợ KH
              </v-chip>
            </div>
            <span class="text-caption text-medium-emphasis flex-shrink-0 ml-1">
              {{ room.lastMessage?.time || '' }}
            </span>
          </v-list-item-title>

          <!-- Tin nhắn gần nhất & Badge chưa đọc / được nhắc tên -->
          <v-list-item-subtitle class="d-flex justify-space-between align-center mt-1">
            <span
              class="text-truncate text-caption"
              :class="room.unreadCount > 0 ? 'font-weight-bold text-high-emphasis' : 'text-medium-emphasis'"
              style="max-width: 160px;"
            >
              {{ preview(room) }}
            </span>

            <div class="d-flex align-center gap-1">
              <!-- Nút toggle Pin nhanh khi hover -->
              <v-btn
                icon
                size="x-small"
                variant="text"
                :color="room.isPinned ? 'primary' : 'grey'"
                class="pin-btn"
                @click.stop="store.togglePinRoom(room.id)"
              >
                <v-icon :icon="room.isPinned ? 'ri-pushpin-2-fill' : 'ri-pushpin-line'" size="14" />
              </v-btn>

              <!-- Badge có người nhắc tên mình -->
              <v-tooltip :text="`${room.mentionCount} tin nhắc đến bạn`" location="left">
                <template #activator="{ props: tipProps }">
                  <v-chip
                    v-if="room.mentionCount > 0"
                    v-bind="tipProps"
                    color="warning"
                    size="x-small"
                    class="font-weight-bold px-1"
                  >
                    @{{ room.mentionCount }}
                  </v-chip>
                </template>
              </v-tooltip>

              <!-- Số tin chưa đọc -->
              <v-chip
                v-if="room.unreadCount > 0"
                color="error"
                size="x-small"
                class="font-weight-bold"
              >
                {{ room.unreadCount > 99 ? '99+' : room.unreadCount }}
              </v-chip>
            </div>
          </v-list-item-subtitle>
        </v-list-item>

        <div
          v-if="store.sortedAndFilteredRooms.length === 0 && (!store.searchKeyword.trim() || store.matchingUsersForDirectChat.length === 0)"
          class="text-center py-8 text-medium-emphasis text-caption"
        >
          Không tìm thấy cuộc trò chuyện hoặc người dùng nào.
        </div>
      </v-list>
    </div>
  </div>
</template>

<style scoped>
.chat-sidebar-wrapper {
  background-color: rgb(var(--v-theme-surface));
  height: 100%;
  min-height: 0;
  overflow: hidden;
}
.conversation-list {
  flex: 1 1 0 !important;
  height: 0 !important;
  min-height: 0 !important;
  max-height: 100% !important;
  overflow-y: auto !important;
  overflow-x: hidden !important;
  overscroll-behavior-y: contain;
  -webkit-overflow-scrolling: touch;
}
.room-item:hover,
.user-result-item:hover {
  background-color: rgba(var(--v-theme-on-surface), 0.04);
}
.gap-1 { gap: 4px; }
.gap-2 { gap: 8px; }

.category-chips-wrapper {
  scrollbar-width: thin;
  scrollbar-color: rgba(var(--v-theme-on-surface), 0.16) transparent;
  user-select: none;
  cursor: grab;
}
.category-chips-wrapper.is-grabbing {
  cursor: grabbing;
}
.category-chips-wrapper::-webkit-scrollbar {
  height: 3px;
}
.category-chips-wrapper::-webkit-scrollbar-track {
  background: transparent;
}
.category-chips-wrapper::-webkit-scrollbar-thumb {
  background: rgba(var(--v-theme-on-surface), 0.16);
  border-radius: 3px;
}
.category-chips-wrapper:hover::-webkit-scrollbar-thumb {
  background: rgba(var(--v-theme-on-surface), 0.32);
}
.category-scroll-btn {
  width: 20px !important;
  height: 20px !important;
  min-width: 20px !important;
  padding: 0 !important;
}

.channel-badge {
  font-size: 10px !important;
  height: 18px !important;
  padding: 0 4px !important;
}

.active-general-badge {
  background-color: #ffffff !important;
  color: #7367f0 !important;
  font-weight: 700 !important;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.15) !important;
}

/* Status Indicator Dot */
.status-indicator {
  position: absolute;
  bottom: 0;
  right: 0;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 2px solid rgb(var(--v-theme-surface));
}
.status-indicator.online {
  background-color: #28c76f; /* Xanh lá */
}
.status-indicator.offline {
  background-color: #a8aaae; /* Xám */
}

.group-badge {
  position: absolute;
  bottom: -2px;
  right: -2px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background-color: #7367f0;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1.5px solid rgb(var(--v-theme-surface));
}

.pin-btn {
  opacity: 0.6;
}
.room-item:hover .pin-btn {
  opacity: 1;
}

/* Custom Slim Scrollbar */
.conversation-list::-webkit-scrollbar {
  width: 4px;
  height: 4px;
}
.conversation-list::-webkit-scrollbar-track {
  background: transparent;
}
.conversation-list::-webkit-scrollbar-thumb {
  background: rgba(var(--v-theme-on-surface), 0.16);
  border-radius: 4px;
}
.conversation-list::-webkit-scrollbar-thumb:hover {
  background: rgba(var(--v-theme-on-surface), 0.28);
}
.conversation-list {
  scrollbar-width: thin;
  scrollbar-color: rgba(var(--v-theme-on-surface), 0.16) transparent;
}
</style>

