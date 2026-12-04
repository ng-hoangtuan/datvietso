<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { useChatStore, type GroupRole } from '@/stores/useChatStore'
import { vnAutocompleteFilter } from '@/utils/vnSearch'

const store = useChatStore()

/**
 * Bộ sưu tập (Task 3.2) lấy từ GET /conversations/:id/attachments.
 *
 * Bản cũ lọc từ `store.activeMessages` — tức là chỉ trong những tin ĐANG nằm
 * trong bộ nhớ. Từ khi lịch sử tin nhắn được phân trang (50 tin/lần), cách đó chỉ
 * thấy đính kèm của vài chục tin gần nhất. Giờ đọc thẳng DB qua `attachmentKind`
 * đã tính sẵn lúc ghi, nên panel luôn đủ cả phòng.
 */
const refreshAttachments = () => {
  if (store.activeRoomId) store.fetchAttachments(store.activeRoomId)
}

onMounted(refreshAttachments)
watch(() => store.activeRoomId, refreshAttachments)
watch(() => store.isProfileRightOpen, isOpen => {
  if (isOpen && store.activeRoomId) refreshAttachments()
})

const extractUrl = (text: string) => {
  if (!text) return ''
  const m = text.match(/(?:https?:\/\/|www\.)[^\s]+/i)
  if (!m) return ''
  const url = m[0]
  return url.startsWith('http') ? url : `https://${url}`
}

// Các mục đang mở (dạng sổ xuống giống Zalo, có thể mở nhiều mục cùng lúc)
type SectionKey = 'members' | 'media' | 'files' | 'links'
const openSections = ref<Record<SectionKey, boolean>>({
  members: true,
  media: true,
  files: false,
  links: false,
})

const toggleSection = (key: SectionKey) => {
  openSections.value[key] = !openSections.value[key]
}

const isAddMemberDialogOpen = ref(false)
const selectedNewMemberIds = ref<string[]>([])

// Giới hạn số ảnh hiển thị ban đầu, bấm "Xem tất cả" để mở rộng
const showAllMedia = ref(false)
const MEDIA_PREVIEW_LIMIT = 6

// Reset trạng thái khi đổi cuộc trò chuyện
watch(() => store.activeRoomId, () => {
  showAllMedia.value = false
})

// Phân loại do server tính sẵn: image / video / file / link
const sharedMedia = computed(() =>
  store.attachments.filter(a => a.kind === 'image' || a.kind === 'video'))

const visibleMedia = computed(() =>
  (showAllMedia.value ? sharedMedia.value : sharedMedia.value.slice(0, MEDIA_PREVIEW_LIMIT)))

const sharedFiles = computed(() => store.attachments.filter(a => a.kind === 'file'))

const sharedLinks = computed(() => store.attachments.filter(a => a.kind === 'link'))

/** Số đếm toàn phòng (không phụ thuộc số item đang tải về). */
const mediaCount = computed(() => store.attachmentCounts.image + store.attachmentCounts.video)

// Danh sách contact chưa có trong nhóm
const availableContactsToAdd = computed(() => {
  const currentMemberIds = new Set(store.activeRoom.members.map(m => String(m.userId)))
  return store.contactList.filter(c => !currentMemberIds.has(String(c.userId)))
})

/** Bọc mọi lời gọi store có thể ném lỗi, để lỗi hiện ra thay vì rơi im lặng. */
const run = async (fn: () => Promise<any>) => {
  try {
    await fn()
  }
  catch (e: any) {
    store.lastError = e?.message || 'Thao tác không thành công'
  }
}

// Xử lý thêm thành viên mới
const handleAddMembers = async () => {
  if (selectedNewMemberIds.value.length === 0) return

  const toAdd = store.contactList.filter(c => selectedNewMemberIds.value.includes(c.userId))
  await run(() => store.addMembersToCurrentGroup(toAdd))
  selectedNewMemberIds.value = []
  isAddMemberDialogOpen.value = false
}

// --- Đổi tên nhóm / ảnh đại diện (Task 1.4: owner + admin) ------------------
const isEditGroupOpen = ref(false)
const editName = ref('')
const editAvatar = ref('')
const savingGroup = ref(false)

const AVATAR_PRESETS = [
  'https://api.dicebear.com/7.x/identicon/svg?seed=DatVietSo',
  'https://api.dicebear.com/7.x/identicon/svg?seed=ChatRealtime',
  'https://api.dicebear.com/7.x/identicon/svg?seed=KinhDoanh',
  'https://api.dicebear.com/7.x/identicon/svg?seed=KyThuat',
  'https://api.dicebear.com/7.x/shapes/svg?seed=NhanSu',
  'https://api.dicebear.com/7.x/shapes/svg?seed=DuAn',
]

const openEditGroup = () => {
  editName.value = store.activeRoom.name
  editAvatar.value = store.activeRoom.avatar
  isEditGroupOpen.value = true
}

const saveGroupInfo = async () => {
  if (!editName.value.trim()) {
    store.lastError = 'Tên nhóm không được để trống!'

    return
  }

  savingGroup.value = true
  await run(() => store.updateGroupInfo({ name: editName.value.trim(), avatar: editAvatar.value }))
  savingGroup.value = false
  isEditGroupOpen.value = false
}

// --- Rời nhóm / xóa cuộc trò chuyện ----------------------------------------
const confirmAction = ref<'leave' | 'delete' | null>(null)

const confirmText = computed(() => {
  if (confirmAction.value === 'leave') {
    return isOwner.value
      ? 'Bạn là Trưởng nhóm. Khi rời nhóm, quyền Trưởng nhóm sẽ được chuyển cho Phó nhóm (hoặc thành viên) vào nhóm sớm nhất.'
      : 'Bạn sẽ không còn nhận tin nhắn của nhóm này nữa.'
  }

  return store.activeRoom.isGroup
    ? 'Xóa nhóm sẽ xóa vĩnh viễn TOÀN BỘ tin nhắn của nhóm với mọi thành viên. Không thể hoàn tác.'
    : 'Xóa cuộc trò chuyện sẽ xóa vĩnh viễn toàn bộ tin nhắn giữa hai người. Không thể hoàn tác.'
})

const doConfirmedAction = async () => {
  const action = confirmAction.value
  confirmAction.value = null
  if (action === 'leave') await run(() => store.leaveCurrentGroup())
  else if (action === 'delete') await run(() => store.deleteCurrentConversation())
}

// Quyền hạn hiện tại của tôi trong nhóm
const isOwner = computed(() => store.activeRoom.myRole === 'owner')
const isAdmin = computed(() => store.activeRoom.myRole === 'admin')
const canManageMembers = computed(() => isOwner.value || isAdmin.value)

// Quyền Quản trị viên hệ thống (có quyền gán/gỡ nhãn phòng ban cho bất kỳ ai)
const isSystemAdmin = computed(() => {
  const r = (store.currentUser.role || '').toUpperCase()
  return ['SUPER_ADMIN', 'ADMIN', 'HR_MANAGER', 'IT_LEAD', 'LEAD', 'MANAGER'].includes(r)
})

// Dialog Gán nhãn phòng ban cho nhân sự (Docs/chat.md mục 3.2 & 3.3)
const isTagDialogOpen = ref(false)
const selectedTagUser = ref<any>(null)
const editingUserTags = ref<string[]>([])
const savingTags = ref(false)

const showNewTagForm = ref(false)
const newTagCode = ref('')
const newTagName = ref('')
const newTagColor = ref('#7367F0')
const isCreatingTag = ref(false)

const tagPresets = [
  { label: 'Tím', color: '#7367F0' },
  { label: 'Xanh dương', color: '#00CFE8' },
  { label: 'Xanh lá', color: '#28C76F' },
  { label: 'Cam', color: '#FF9F43' },
  { label: 'Đỏ', color: '#EA5455' },
]

const handleCreateNewTag = async () => {
  if (!newTagCode.value.trim() || !newTagName.value.trim()) return
  isCreatingTag.value = true
  try {
    const created = await store.createDepartmentTag({
      code: newTagCode.value.trim().toUpperCase(),
      name: newTagName.value.trim(),
      color: newTagColor.value,
    })
    const cleanCode = (created?.code || newTagCode.value).trim().toUpperCase()
    if (!editingUserTags.value.includes(cleanCode)) {
      editingUserTags.value.push(cleanCode)
    }
    newTagCode.value = ''
    newTagName.value = ''
    showNewTagForm.value = false
  }
  catch (err: any) {
    store.lastError = err.message || 'Không tạo được nhãn mới'
  }
  finally {
    isCreatingTag.value = false
  }
}

const openTagDialog = (member: any) => {
  selectedTagUser.value = member
  showNewTagForm.value = false
  newTagCode.value = ''
  newTagName.value = ''
  const contact = store.contactList.find(c => String(c.userId) === String(member.userId))
  const currentTags = contact?.tags?.length
    ? [...contact.tags]
    : (member.tags?.length ? [...member.tags] : (String(member.userId) === String(store.currentUser.userId) ? [...(store.currentUser.tags || [])] : []))
  editingUserTags.value = currentTags
  isTagDialogOpen.value = true
}

const saveUserTags = async () => {
  if (!selectedTagUser.value) return
  savingTags.value = true
  const targetUid = String(selectedTagUser.value.userId)
  const newTags = [...editingUserTags.value]
  await run(() => store.updateUserTags(targetUid, newTags))

  // Cập nhật ngay tức thì vào bộ nhớ local để giao diện phản ánh không cần chờ reload
  const contact = store.contactList.find(c => String(c.userId) === targetUid)
  if (contact) contact.tags = newTags
  const mem = store.activeRoom?.members?.find(m => String(m.userId) === targetUid)
  if (mem) mem.tags = newTags
  if (targetUid === String(store.currentUser.userId)) {
    store.currentUser.tags = newTags
  }

  savingTags.value = false
  isTagDialogOpen.value = false
}

const memberTags = (userId: string) => {
  const contact = store.contactList.find(c => String(c.userId) === String(userId))
  if (contact?.tags?.length) return contact.tags
  const member = store.activeRoom?.members?.find(m => String(m.userId) === String(userId))
  if (member?.tags?.length) return member.tags
  if (String(userId) === String(store.currentUser.userId)) return store.currentUser.tags || []
  return []
}

const tagColor = (code?: string | null) => {
  if (!code) return 'primary'
  const tag = store.departmentTags.find(t => t.code.toUpperCase() === code.toUpperCase())
  return tag?.color || 'secondary'
}

// Cập nhật chính sách xem lịch sử cuộc trò chuyện (Docs/chat.md mục 3.3)
const isUpdatingPolicy = ref(false)
const changeHistoryPolicy = async (policy: 'ALL' | 'FROM_JOINED') => {
  if (!store.activeRoomId) return
  isUpdatingPolicy.value = true
  await run(() => store.updateConversationSettings(store.activeRoomId, policy))
  isUpdatingPolicy.value = false
}

// Helper màu sắc vai trò
const getRoleColor = (role?: GroupRole) => {
  switch (role) {
    case 'owner': return 'error'
    case 'admin': return 'primary'
    default: return 'secondary'
  }
}

const getRoleText = (role?: GroupRole) => {
  switch (role) {
    case 'owner': return 'Trưởng nhóm'
    case 'admin': return 'Phó nhóm'
    default: return 'Thành viên'
  }
}

const openUrl = (url?: string) => {
  if (url) window.open(url, '_blank')
}
</script>

<template>
  <div class="user-profile-right-wrapper border-s d-flex flex-column bg-surface">
    <!-- Header Drawer -->
    <div class="px-3 py-2 border-b d-flex align-center justify-space-between flex-shrink-0">
      <span class="text-subtitle-2 font-weight-bold">Thông tin hội thoại</span>
      <v-btn
        icon="ri-close-line"
        variant="text"
        size="small"
        @click="store.isProfileRightOpen = false"
      />
    </div>

    <!-- Nội dung cuộn bên trong panel -->
    <div class="profile-scroll-area">
      <!-- Thông tin tổng quan Avatar & Tên -->
      <div class="pa-4 text-center border-b">
        <v-avatar size="56" class="mb-2">
          <v-img :src="store.activeRoom.avatar" />
        </v-avatar>
        <div class="text-body-1 font-weight-bold text-truncate px-2">
          {{ store.activeRoom.name }}
        </div>
        <div v-if="store.activeRoom.isGroup" class="text-caption text-medium-emphasis">
          {{ store.activeRoom.members.length }} thành viên
        </div>

        <!-- Phân loại kênh chat (Docs/chat.md mục 3.1 & 3.2) -->
        <div class="mt-2 d-flex justify-center gap-1 flex-wrap">
          <v-chip
            v-if="store.activeRoom.channelType === 'general'"
            size="small"
            color="primary"
            variant="flat"
          >
            Kênh Toàn công ty
          </v-chip>
          <v-chip
            v-else-if="store.activeRoom.channelType === 'department' && store.activeRoom.departmentTag"
            size="small"
            :color="tagColor(store.activeRoom.departmentTag)"
            variant="tonal"
          >
            Kênh phòng ban [{{ store.activeRoom.departmentTag }}]
          </v-chip>
          <v-chip
            v-else-if="store.activeRoom.channelType === 'customer_support'"
            size="small"
            color="cyan"
            variant="tonal"
          >
            Hỗ trợ Khách hàng
          </v-chip>
        </div>

        <!-- Cài đặt chính sách xem lịch sử (Docs/chat.md mục 3.3) -->
        <div v-if="store.activeRoom.isGroup" class="mt-3 text-left pa-2 rounded border" style="background-color: rgba(var(--v-theme-on-surface), 0.03);">
          <div class="d-flex align-center justify-space-between mb-1">
            <span class="text-caption font-weight-bold">Chính sách lịch sử:</span>
            <v-chip size="x-small" :color="store.activeRoom.historyPolicy === 'FROM_JOINED' ? 'warning' : 'info'" variant="tonal">
              {{ store.activeRoom.historyPolicy === 'FROM_JOINED' ? 'Từ khi vào' : 'Toàn bộ' }}
            </v-chip>
          </div>
          <div class="text-caption text-medium-emphasis mb-2" style="font-size: 11px;">
            {{ store.activeRoom.historyPolicy === 'FROM_JOINED'
              ? 'Nhân sự mới chỉ đọc tin từ mốc thời gian tham gia.'
              : 'Nhân sự mới được xem toàn bộ lịch sử trao đổi.' }}
          </div>
          <div v-if="canManageMembers" class="d-flex gap-1">
            <v-btn
              size="x-small"
              :variant="store.activeRoom.historyPolicy !== 'FROM_JOINED' ? 'flat' : 'outlined'"
              color="primary"
              :loading="isUpdatingPolicy"
              class="text-none"
              @click="changeHistoryPolicy('ALL')"
            >
              Toàn bộ
            </v-btn>
            <v-btn
              size="x-small"
              :variant="store.activeRoom.historyPolicy === 'FROM_JOINED' ? 'flat' : 'outlined'"
              color="warning"
              :loading="isUpdatingPolicy"
              class="text-none"
              @click="changeHistoryPolicy('FROM_JOINED')"
            >
              Từ khi vào
            </v-btn>
          </div>
        </div>

        <!-- Đổi tên nhóm / ảnh đại diện — Task 1.4, chỉ Owner và Admin -->
        <v-btn
          v-if="store.activeRoom.isGroup && canManageMembers"
          size="small"
          variant="tonal"
          color="primary"
          class="mt-3 text-none"
          prepend-icon="ri-edit-line"
          @click="openEditGroup"
        >
          Đổi tên & ảnh nhóm
        </v-btn>
      </div>

      <!-- ===== MỤC 1: THÀNH VIÊN NHÓM ===== -->
      <div v-if="store.activeRoom.isGroup" class="border-b">
        <div class="section-header" @click="toggleSection('members')">
          <span class="section-title">Thành viên nhóm</span>
          <span class="d-flex align-center gap-1">
            <span class="text-caption text-medium-emphasis">{{ store.activeRoom.members.length }}</span>
            <v-icon :icon="openSections.members ? 'ri-arrow-up-s-line' : 'ri-arrow-down-s-line'" size="20" />
          </span>
        </div>

        <v-expand-transition>
          <div v-show="openSections.members" class="section-body">
            <!-- Nút thêm thành viên mới nếu là Owner hoặc Admin -->
            <v-btn
              v-if="canManageMembers"
              color="primary"
              variant="tonal"
              block
              size="small"
              prepend-icon="ri-user-add-line"
              class="mb-2 text-none"
              @click="isAddMemberDialogOpen = true"
            >
              Thêm thành viên
            </v-btn>

            <div
              v-for="member in store.activeRoom.members"
              :key="member.userId"
              class="member-row d-flex align-center"
            >
              <!-- Avatar + Online dot (Task 1.2) -->
              <div class="position-relative mr-2 flex-shrink-0">
                <v-avatar size="32">
                  <v-img :src="member.avatar || 'https://cdn.vuetifyjs.com/images/john.jpg'" />
                </v-avatar>
                <span
                  class="status-indicator-mini"
                  :class="store.isUserOnline(member.userId) ? 'online' : 'offline'"
                />
              </div>

              <div class="flex-grow-1 overflow-hidden">
                <div class="text-body-2 font-weight-medium text-truncate">
                  {{ member.name }}
                  <span v-if="String(member.userId) === String(store.currentUser.userId)" class="text-caption text-disabled">(Tôi)</span>
                </div>
                <div class="d-flex align-center gap-1 flex-wrap mt-1">
                  <v-chip size="x-small" :color="getRoleColor(member.role)" variant="tonal" class="font-weight-medium">
                    {{ getRoleText(member.role) }}
                  </v-chip>
                  <v-chip
                    v-for="t in memberTags(member.userId)"
                    :key="t"
                    size="x-small"
                    :color="tagColor(t)"
                    variant="tonal"
                    class="font-weight-medium"
                  >
                    {{ t }}
                  </v-chip>
                </div>
              </div>

              <!-- Nút gán nhãn phòng ban (Admin/HR) -->
              <v-tooltip v-if="isSystemAdmin" text="Gán nhãn phòng ban" location="left">
                <template #activator="{ props: tipProps }">
                  <v-btn
                    v-bind="tipProps"
                    icon="ri-price-tag-3-line"
                    size="x-small"
                    variant="text"
                    color="primary"
                    @click="openTagDialog(member)"
                  />
                </template>
              </v-tooltip>

              <!-- Menu phân quyền / nhường quyền (Task 1.4: Chỉ Owner) -->
              <v-menu v-if="isOwner && String(member.userId) !== String(store.currentUser.userId)" location="bottom end">
                <template #activator="{ props: menuProps }">
                  <v-btn
                    v-bind="menuProps"
                    icon="ri-more-2-line"
                    size="x-small"
                    variant="text"
                    color="grey"
                  />
                </template>
                <v-list density="compact">
                  <!-- Bổ nhiệm phó nhóm -->
                  <v-list-item
                    v-if="member.role === 'member'"
                    prepend-icon="ri-shield-user-line"
                    title="Bổ nhiệm làm Phó nhóm"
                    @click="run(() => store.changeMemberRole(member.userId, 'admin'))"
                  />
                  <!-- Miễn nhiệm phó nhóm -->
                  <v-list-item
                    v-if="member.role === 'admin'"
                    prepend-icon="ri-user-unfollow-line"
                    title="Miễn nhiệm Phó nhóm"
                    @click="run(() => store.changeMemberRole(member.userId, 'member'))"
                  />
                  <!-- Nhường quyền trưởng nhóm -->
                  <v-list-item
                    prepend-icon="ri-vip-crown-line"
                    title="Nhường quyền Trưởng nhóm"
                    class="text-warning"
                    @click="run(() => store.changeMemberRole(member.userId, 'owner'))"
                  />
                  <v-divider class="my-1" />
                  <!-- Xóa khỏi nhóm -->
                  <v-list-item
                    prepend-icon="ri-delete-bin-line"
                    title="Xóa khỏi nhóm"
                    class="text-error"
                    @click="run(() => store.removeMemberFromGroup(member.userId))"
                  />
                </v-list>
              </v-menu>
            </div>
          </div>
        </v-expand-transition>
      </div>

      <!-- ===== MỤC 2: ẢNH / VIDEO (Task 3.2) ===== -->
      <div class="border-b">
        <div class="section-header" @click="toggleSection('media')">
          <span class="section-title">Ảnh/Video</span>
          <span class="d-flex align-center gap-1">
            <v-progress-circular v-if="store.loadingAttachments" size="12" width="2" indeterminate />
            <span class="text-caption text-medium-emphasis">{{ mediaCount }}</span>
            <v-icon :icon="openSections.media ? 'ri-arrow-up-s-line' : 'ri-arrow-down-s-line'" size="20" />
          </span>
        </div>

        <v-expand-transition>
          <div v-show="openSections.media" class="section-body">
            <div v-if="sharedMedia.length > 0">
              <div class="media-grid">
                <div
                  v-for="m in visibleMedia"
                  :key="m.id"
                  class="media-cell"
                  @click="openUrl(m.metadata?.fileUrl)"
                >
                  <img
                    v-if="m.kind === 'image'"
                    :src="m.metadata?.fileUrl"
                    :alt="m.metadata?.filename"
                  >
                  <template v-else>
                    <video :src="m.metadata?.fileUrl" muted preload="metadata" />
                    <span class="video-badge">
                      <v-icon icon="ri-play-fill" size="16" color="white" />
                    </span>
                  </template>
                </div>
              </div>
              <v-btn
                v-if="sharedMedia.length > MEDIA_PREVIEW_LIMIT"
                block
                variant="tonal"
                color="secondary"
                size="small"
                class="mt-2 text-none"
                @click="showAllMedia = !showAllMedia"
              >
                {{ showAllMedia ? 'Thu gọn' : 'Xem tất cả' }}
              </v-btn>
            </div>
            <div v-else class="empty-text">
              Chưa có ảnh/video được chia sẻ
            </div>
          </div>
        </v-expand-transition>
      </div>

      <!-- ===== MỤC 3: FILE (Task 3.2) ===== -->
      <div class="border-b">
        <div class="section-header" @click="toggleSection('files')">
          <span class="section-title">File</span>
          <span class="d-flex align-center gap-1">
            <span class="text-caption text-medium-emphasis">{{ store.attachmentCounts.file }}</span>
            <v-icon :icon="openSections.files ? 'ri-arrow-up-s-line' : 'ri-arrow-down-s-line'" size="20" />
          </span>
        </div>

        <v-expand-transition>
          <div v-show="openSections.files" class="section-body">
            <div
              v-for="f in sharedFiles"
              :key="f.id"
              class="item-row d-flex align-center"
            >
              <v-avatar color="primary" variant="tonal" size="34" rounded="lg" class="mr-2 flex-shrink-0">
                <v-icon icon="ri-file-text-line" size="18" />
              </v-avatar>
              <div class="flex-grow-1 overflow-hidden">
                <div class="text-body-2 font-weight-medium text-truncate" :title="f.metadata?.filename || f.content">
                  {{ f.metadata?.filename || f.content }}
                </div>
                <div class="text-caption text-medium-emphasis">
                  {{ f.metadata?.fileSize || 'Tệp tin' }} • {{ f.time }}
                </div>
              </div>
              <v-btn
                icon="ri-download-line"
                size="x-small"
                variant="text"
                :href="f.metadata?.fileUrl"
                download
              />
            </div>

            <div v-if="sharedFiles.length === 0" class="empty-text">
              Chưa có file được chia sẻ
            </div>
          </div>
        </v-expand-transition>
      </div>

      <!-- ===== MỤC 4: LINK & VỊ TRÍ (Task 3.2) ===== -->
      <div class="border-b">
        <div class="section-header" @click="toggleSection('links')">
          <span class="section-title">Link</span>
          <span class="d-flex align-center gap-1">
            <span class="text-caption text-medium-emphasis">{{ store.attachmentCounts.link }}</span>
            <v-icon :icon="openSections.links ? 'ri-arrow-up-s-line' : 'ri-arrow-down-s-line'" size="20" />
          </span>
        </div>

        <v-expand-transition>
          <div v-show="openSections.links" class="section-body">
            <div
              v-for="l in sharedLinks"
              :key="l.id"
              class="item-row d-flex align-center cursor-pointer"
              @click="l.type === 'location' && l.metadata?.lat ? openUrl(`https://maps.google.com/?q=${l.metadata.lat},${l.metadata.lng}`) : openUrl(extractUrl(l.content))"
            >
              <v-avatar color="info" variant="tonal" size="34" rounded="lg" class="mr-2 flex-shrink-0">
                <v-icon :icon="l.type === 'location' ? 'ri-map-pin-line' : 'ri-links-line'" size="18" />
              </v-avatar>
              <div class="flex-grow-1 overflow-hidden">
                <div class="text-body-2 font-weight-medium text-truncate" :title="l.content">
                  {{ l.content }}
                </div>
                <div class="text-caption text-medium-emphasis text-truncate">
                  {{ l.senderName }} • {{ l.time }}
                </div>
              </div>
              <v-btn
                v-if="l.type === 'location' && l.metadata?.lat"
                icon="ri-external-link-line"
                size="x-small"
                variant="text"
                :href="`https://maps.google.com/?q=${l.metadata.lat},${l.metadata.lng}`"
                target="_blank"
                @click.stop
              />
              <v-btn
                v-else-if="extractUrl(l.content)"
                icon="ri-external-link-line"
                size="x-small"
                variant="text"
                :href="extractUrl(l.content)"
                target="_blank"
                @click.stop
              />
            </div>

            <div v-if="sharedLinks.length === 0" class="empty-text">
              Chưa có link được chia sẻ
            </div>
          </div>
        </v-expand-transition>
      </div>

      <!-- ===== MỤC 5: RỜI NHÓM / XÓA CUỘC TRÒ CHUYỆN ===== -->
      <div class="pa-3 d-flex flex-column gap-2">
        <v-btn
          v-if="store.activeRoom.isGroup"
          variant="tonal"
          color="warning"
          size="small"
          block
          class="text-none"
          prepend-icon="ri-logout-box-r-line"
          @click="confirmAction = 'leave'"
        >
          Rời nhóm
        </v-btn>

        <!-- Nhóm: chỉ Owner xóa được. Chat 1-1: ai trong cuộc cũng xóa được. -->
        <v-btn
          v-if="!store.activeRoom.isGroup || isOwner"
          variant="tonal"
          color="error"
          size="small"
          block
          class="text-none"
          prepend-icon="ri-delete-bin-line"
          @click="confirmAction = 'delete'"
        >
          {{ store.activeRoom.isGroup ? 'Xóa nhóm & toàn bộ tin nhắn' : 'Xóa cuộc trò chuyện' }}
        </v-btn>
      </div>
    </div>

    <!-- Dialog đổi tên nhóm / ảnh đại diện (Task 1.4) -->
    <v-dialog v-model="isEditGroupOpen" max-width="600px">
      <v-card class="rounded-lg">
        <v-card-title class="px-5 pt-4 pb-2 text-h6 font-weight-bold">
          Thông tin nhóm
        </v-card-title>
        <v-divider />
        <v-card-text class="pa-4">
          <v-text-field
            v-model="editName"
            label="Tên nhóm"
            variant="outlined"
            density="comfortable"
            counter="80"
            maxlength="80"
            class="mb-4"
          />

          <div class="text-caption font-weight-medium mb-2">Ảnh đại diện nhóm</div>
          <div class="d-flex flex-wrap gap-2 mb-3">
            <v-avatar
              v-for="url in AVATAR_PRESETS"
              :key="url"
              size="44"
              class="cursor-pointer avatar-option"
              :class="{ 'avatar-selected': editAvatar === url }"
              @click="editAvatar = url"
            >
              <v-img :src="url" />
            </v-avatar>
          </div>
          <v-text-field
            v-model="editAvatar"
            label="Hoặc dán URL ảnh"
            variant="outlined"
            density="compact"
            hide-details
          />
        </v-card-text>
        <v-divider />
        <v-card-actions class="px-5 py-3 justify-end gap-2">
          <v-btn variant="outlined" color="grey" @click="isEditGroupOpen = false">
            Hủy
          </v-btn>
          <v-btn color="primary" :loading="savingGroup" @click="saveGroupInfo">
            Lưu thay đổi
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Hỏi lại trước khi rời nhóm / xóa phòng: xóa phòng là cascade toàn bộ tin nhắn -->
    <v-dialog :model-value="confirmAction !== null" max-width="430px" @update:model-value="confirmAction = null">
      <v-card class="rounded-lg">
        <v-card-title class="px-5 pt-4 pb-2 text-h6 font-weight-bold">
          {{ confirmAction === 'leave' ? 'Rời nhóm?' : 'Xóa cuộc trò chuyện?' }}
        </v-card-title>
        <v-card-text class="px-5 text-body-2">
          {{ confirmText }}
        </v-card-text>
        <v-card-actions class="px-5 py-3 justify-end gap-2">
          <v-btn variant="outlined" color="grey" @click="confirmAction = null">
            Hủy
          </v-btn>
          <v-btn
            :color="confirmAction === 'leave' ? 'warning' : 'error'"
            variant="flat"
            @click="doConfirmedAction"
          >
            {{ confirmAction === 'leave' ? 'Rời nhóm' : 'Xóa vĩnh viễn' }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Dialog thêm thành viên mới vào nhóm -->
    <v-dialog v-model="isAddMemberDialogOpen" max-width="620px">
      <v-card class="rounded-lg">
        <v-card-title class="px-5 pt-4 pb-2 text-h6 font-weight-bold">
          Thêm thành viên vào nhóm
        </v-card-title>
        <v-divider />
        <v-card-text class="pa-4">
          <v-autocomplete
            v-model="selectedNewMemberIds"
            :items="availableContactsToAdd"
            item-title="name"
            item-value="userId"
            multiple
            chips
            closable-chips
            label="Chọn nhân sự cần thêm"
            placeholder="Tìm kiếm theo tên..."
            :custom-filter="vnAutocompleteFilter"
            variant="outlined"
            density="comfortable"
          >
            <template #item="{ item, props: itemProps }">
              <v-list-item v-bind="itemProps" :subtitle="item.raw.email" />
            </template>
          </v-autocomplete>
        </v-card-text>
        <v-divider />
        <v-card-actions class="px-5 py-3 justify-end gap-2">
          <v-btn variant="outlined" color="grey" @click="isAddMemberDialogOpen = false">
            Hủy
          </v-btn>
          <v-btn
            color="primary"
            :disabled="selectedNewMemberIds.length === 0"
            @click="handleAddMembers"
          >
            Thêm vào nhóm
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Dialog Gán nhãn phòng ban cho nhân sự (Docs/chat.md mục 3.2 & 3.3) -->
    <v-dialog v-model="isTagDialogOpen" max-width="450">
      <v-card class="rounded-lg">
        <v-card-title class="pa-4 d-flex align-center justify-space-between border-b">
          <span class="text-subtitle-1 font-weight-bold">
            Gán nhãn phòng ban: {{ selectedTagUser?.name }}
          </span>
          <v-btn icon="ri-close-line" variant="text" size="small" @click="isTagDialogOpen = false" />
        </v-card-title>
        <v-card-text class="pa-4">
          <div class="d-flex align-center justify-space-between mb-2">
            <div class="text-caption text-medium-emphasis">
              Chọn các nhãn phòng ban (quan hệ N-N) áp dụng cho nhân sự này.
            </div>
            <v-btn
              v-if="isSystemAdmin && !showNewTagForm"
              size="x-small"
              variant="tonal"
              color="primary"
              prepend-icon="ri-add-line"
              @click="showNewTagForm = true"
            >
              Tạo nhãn mới
            </v-btn>
          </div>

          <!-- Form tạo nhanh nhãn mới (Admin) -->
          <v-card v-if="showNewTagForm" variant="outlined" class="pa-3 mb-3 rounded" style="background-color: rgba(var(--v-theme-primary), 0.05);">
            <div class="text-caption font-weight-bold mb-2">Tạo nhãn phòng ban mới</div>
            <div class="d-flex gap-2 mb-2">
              <v-text-field
                v-model="newTagCode"
                label="Mã nhãn (VD: IT, MKT)"
                density="compact"
                variant="outlined"
                hide-details
              />
              <v-text-field
                v-model="newTagName"
                label="Tên phòng ban"
                density="compact"
                variant="outlined"
                hide-details
              />
            </div>
            <div class="d-flex align-center justify-space-between">
              <div class="d-flex align-center gap-1">
                <span
                  v-for="p in tagPresets"
                  :key="p.color"
                  class="cursor-pointer rounded-circle"
                  :style="{
                    width: '18px',
                    height: '18px',
                    backgroundColor: p.color,
                    border: newTagColor === p.color ? '2px solid black' : '1px solid #ccc'
                  }"
                  @click="newTagColor = p.color"
                />
              </div>
              <div class="d-flex gap-1">
                <v-btn size="x-small" variant="text" @click="showNewTagForm = false">Hủy</v-btn>
                <v-btn size="x-small" color="primary" :loading="isCreatingTag" @click="handleCreateNewTag">Lưu nhãn</v-btn>
              </div>
            </div>
          </v-card>

          <div class="d-flex flex-column gap-2">
            <v-checkbox
              v-for="tag in store.departmentTags"
              :key="tag.code"
              v-model="editingUserTags"
              :value="tag.code"
              density="compact"
              hide-details
            >
              <template #label>
                <div class="d-flex align-center gap-2">
                  <v-chip size="x-small" :color="tag.color" variant="flat" class="font-weight-bold">
                    {{ tag.code }}
                  </v-chip>
                  <span class="text-body-2 font-weight-medium">{{ tag.name }}</span>
                  <span v-if="tag.description" class="text-caption text-medium-emphasis">
                    - {{ tag.description }}
                  </span>
                </div>
              </template>
            </v-checkbox>
          </div>
        </v-card-text>
        <v-divider />
        <v-card-actions class="px-4 py-3 justify-end gap-2">
          <v-btn variant="outlined" color="grey" @click="isTagDialogOpen = false">
            Hủy
          </v-btn>
          <v-btn color="primary" :loading="savingTags" @click="saveUserTags">
            Lưu thay đổi
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.user-profile-right-wrapper {
  width: 320px;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}

/* Chỉ phần nội dung bên trong panel được cuộn, không làm dài trang */
.profile-scroll-area {
  flex: 1 1 0;
  min-height: 0;
  overflow-y: auto;
}

/* Custom Slim Scrollbar (Item 5) */
.profile-scroll-area::-webkit-scrollbar {
  width: 4px;
  height: 4px;
}
.profile-scroll-area::-webkit-scrollbar-track {
  background: transparent;
}
.profile-scroll-area::-webkit-scrollbar-thumb {
  background: rgba(var(--v-theme-on-surface), 0.16);
  border-radius: 4px;
}
.profile-scroll-area::-webkit-scrollbar-thumb:hover {
  background: rgba(var(--v-theme-on-surface), 0.28);
}
.profile-scroll-area {
  scrollbar-width: thin;
  scrollbar-color: rgba(var(--v-theme-on-surface), 0.16) transparent;
}

.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  cursor: pointer;
  user-select: none;
  transition: background-color 0.15s;
}
.section-header:hover {
  background-color: rgba(var(--v-theme-on-surface), 0.04);
}
.section-title {
  font-size: 0.875rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.87);
}

.section-body {
  padding: 0 12px 10px;
}

.member-row,
.item-row {
  padding: 5px 4px;
  border-radius: 6px;
}
.member-row:hover,
.item-row:hover {
  background-color: rgba(var(--v-theme-on-surface), 0.04);
}

/* Lưới ảnh/video 3 cột vuông giống Zalo */
.media-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px;
}
.media-cell {
  position: relative;
  aspect-ratio: 1 / 1;
  border-radius: 6px;
  overflow: hidden;
  cursor: pointer;
  background-color: rgba(var(--v-theme-on-surface), 0.08);
}
.media-cell img,
.media-cell video {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.video-badge {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: rgba(0, 0, 0, 0.25);
}

.empty-text {
  text-align: center;
  padding: 10px 0;
  font-size: 0.775rem;
  color: rgba(var(--v-theme-on-surface), 0.5);
}

.gap-1 { gap: 4px; }
.gap-2 { gap: 8px; }

.status-indicator-mini {
  position: absolute;
  bottom: 0;
  right: 0;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  border: 1.5px solid rgb(var(--v-theme-surface));
}
.avatar-option {
  border: 2px solid transparent;
  transition: border-color 0.15s;
}
.avatar-option:hover {
  border-color: rgba(115, 103, 240, 0.4);
}
.avatar-selected {
  border-color: #7367f0;
}

.status-indicator-mini.online { background-color: #28c76f; }
.status-indicator-mini.offline { background-color: #a8aaae; }
</style>
