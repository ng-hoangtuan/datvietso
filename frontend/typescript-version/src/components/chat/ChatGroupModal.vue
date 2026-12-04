<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useChatStore, type ChatUser } from '@/stores/useChatStore'
import { API_BASE } from '@/utils/api'

interface Props {
  modelValue: boolean
}

const props = defineProps<Props>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
  (e: 'groupCreated', group: any): void
}>()

const store = useChatStore()

const isSystemAdmin = computed(() => {
  const r = (store.currentUser.role || '').toUpperCase()
  return ['SUPER_ADMIN', 'ADMIN', 'HR_MANAGER', 'IT_LEAD', 'LEAD', 'MANAGER'].includes(r)
})

const channelType = ref<'group' | 'department' | 'general'>('group')
const selectedDepartmentTag = ref<string | null>(null)
const groupName = ref('')
const groupAvatar = ref('https://cdn.vuetifyjs.com/images/logos/vuetify-logo-300.png')
const selectedUserIds = ref<string[]>([])
const errorMessage = ref('')

// Tạo nhãn phòng ban nhanh (Admin)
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
  if (!newTagCode.value.trim() || !newTagName.value.trim()) {
    errorMessage.value = 'Mã và tên nhãn không được để trống!'
    return
  }
  isCreatingTag.value = true
  try {
    const created = await store.createDepartmentTag({
      code: newTagCode.value.trim().toUpperCase(),
      name: newTagName.value.trim(),
      color: newTagColor.value,
    })
    const cleanCode = (created?.code || newTagCode.value).trim().toUpperCase()
    selectedDepartmentTag.value = cleanCode
    newTagCode.value = ''
    newTagName.value = ''
    showNewTagForm.value = false
    onDepartmentTagSelected(cleanCode)
  }
  catch (err: any) {
    errorMessage.value = err.message || 'Không tạo được nhãn mới'
  }
  finally {
    isCreatingTag.value = false
  }
}

// Khi chọn loại kênh: tự động gợi ý tên & thành viên
const onChannelTypeChange = (type: 'group' | 'department' | 'general') => {
  channelType.value = type
  if (type === 'general') {
    if (!groupName.value || groupName.value === 'Kênh Kỹ Thuật (IT)' || groupName.value.startsWith('Kênh')) {
      groupName.value = 'Đất Việt Số - Toàn Công Ty'
    }
    selectedDepartmentTag.value = null
    // Tự động chọn tất cả nhân sự nội bộ
    selectedUserIds.value = availableContacts.value
      .filter(c => c.userType !== 'CUSTOMER' && c.role !== 'CUSTOMER')
      .map(c => c.userId)
  }
  else if (type === 'department') {
    if (store.departmentTags.length > 0 && !selectedDepartmentTag.value) {
      selectedDepartmentTag.value = store.departmentTags[0].code
      onDepartmentTagSelected(selectedDepartmentTag.value)
    }
  }
}

const onDepartmentTagSelected = (tagCode: string | null) => {
  selectedDepartmentTag.value = tagCode
  if (!tagCode) return

  const tagObj = store.departmentTags.find(t => t.code.toUpperCase() === tagCode.toUpperCase())
  const tagName = tagObj ? tagObj.name : tagCode
  groupName.value = `Kênh ${tagName} (${tagCode})`

  // Tự động chọn những nhân sự mang nhãn này
  const matched = availableContacts.value.filter(c =>
    (c.tags || []).some(t => t.toUpperCase() === tagCode.toUpperCase()))
  selectedUserIds.value = matched.map(c => c.userId)
}

// Avatar mẫu để người dùng chọn nhanh + upload từ máy
const avatarPresets = [
  'https://cdn.vuetifyjs.com/images/logos/vuetify-logo-300.png',
  'https://cdn.vuetifyjs.com/images/cards/house.jpg',
  'https://cdn.vuetifyjs.com/images/cards/road.jpg',
  'https://cdn.vuetifyjs.com/images/cards/plane.jpg',
]
const avatarInputRef = ref<HTMLInputElement | null>(null)
const isUploadingAvatar = ref(false)

const handleTriggerAvatarUpload = () => {
  avatarInputRef.value?.click()
}

const handleAvatarFileSelected = async (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return

  if (!file.type.startsWith('image/')) {
    errorMessage.value = 'Vui lòng chọn tệp hình ảnh hợp lệ (PNG, JPG, WEBP...)'
    input.value = ''
    return
  }

  isUploadingAvatar.value = true
  errorMessage.value = ''
  try {
    const formData = new FormData()
    formData.append('file', file)
    const res = await fetch(`${API_BASE}/api/upload`, {
      method: 'POST',
      body: formData,
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error || 'Tải ảnh đại diện thất bại')
    if (data.url) {
      groupAvatar.value = data.url
    }
  }
  catch (err: any) {
    // Fallback đọc preview local nếu upload gặp sự cố
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        groupAvatar.value = reader.result
      }
    }
    reader.readAsDataURL(file)
  }
  finally {
    isUploadingAvatar.value = false
    input.value = ''
  }
}

// Các contact khả dụng (loại trừ chính tôi vì tôi mặc định là Owner)
const availableContacts = computed(() => {
  return store.contactList.filter(c => c.userId !== store.currentUser.userId)
})

// Tổng số thành viên của nhóm dự kiến (Tôi + những người được chọn)
const totalGroupMembersCount = computed(() => {
  return 1 + selectedUserIds.value.length
})

// Ràng buộc Task 1.3: Tối thiểu 3 thành viên
const isValidMemberCount = computed(() => {
  return totalGroupMembersCount.value >= 3
})

const handleWheel = (e: WheelEvent) => {
  const target = e.currentTarget as HTMLElement
  if (target) {
    target.scrollTop += e.deltaY
  }
}

watch(
  () => props.modelValue,
  (val) => {
    if (val) {
      channelType.value = 'group'
      selectedDepartmentTag.value = null
      showNewTagForm.value = false
      groupName.value = ''
      groupAvatar.value = avatarPresets[0]
      selectedUserIds.value = []
      errorMessage.value = ''
    }
  }
)

const handleClose = () => {
  emit('update:modelValue', false)
}

const isCreating = ref(false)

/**
 * PHẢI await store.createGroup(): nó gọi API và có thể ném lỗi.
 * Bản cũ gọi không await trong try/catch nên promise bị từ chối không rơi vào
 * catch — modal cứ đóng và báo thành công dù server đã trả lỗi.
 */
const handleCreateGroup = async () => {
  errorMessage.value = ''

  if (!groupName.value.trim()) {
    errorMessage.value = 'Vui lòng nhập tên nhóm chat!'

    return
  }

  // Task 1.3 Validation: Tối thiểu 3 thành viên
  if (!isValidMemberCount.value) {
    errorMessage.value = 'Nhóm chat bắt buộc phải có tối thiểu 3 thành viên (Bạn + ít nhất 2 người khác)!'

    return
  }

  isCreating.value = true
  try {
    const selectedUsers: ChatUser[] = store.contactList.filter(c => selectedUserIds.value.includes(c.userId))
    const newGroup = await store.createGroup(groupName.value, groupAvatar.value, selectedUsers, {
      channelType: channelType.value,
      departmentTag: channelType.value === 'department' ? selectedDepartmentTag.value : null,
    })
    emit('groupCreated', newGroup)
    emit('update:modelValue', false)
  }
  catch (err: any) {
    errorMessage.value = err.message || 'Lỗi khi tạo nhóm'
  }
  finally {
    isCreating.value = false
  }
}
</script>

<template>
  <v-dialog :model-value="props.modelValue" @update:model-value="handleClose" max-width="680px" persistent>
    <v-card class="rounded-lg">
      <!-- Header -->
      <v-card-title class="d-flex align-center justify-space-between px-6 pt-5 pb-3">
        <div class="d-flex align-center gap-2">
          <v-avatar color="primary" variant="tonal" size="38">
            <v-icon icon="ri-group-line" size="22" />
          </v-avatar>
          <div class="text-h6 font-weight-bold">Tạo nhóm trò chuyện mới</div>
        </div>
        <v-btn icon="ri-close-line" variant="text" size="small" @click="handleClose" />
      </v-card-title>

      <v-divider />

      <v-card-text class="pa-6">
        <!-- Error Alert -->
        <v-alert
          v-if="errorMessage"
          type="error"
          variant="tonal"
          density="compact"
          class="mb-4"
          closable
          @click:close="errorMessage = ''"
        >
          {{ errorMessage }}
        </v-alert>

        <!-- 0. Phân loại phòng trò chuyện / Kênh -->
        <div class="mb-4">
          <label class="text-caption font-weight-bold text-medium-emphasis d-block mb-2">
            LOẠI PHÒNG TRÒ CHUYỆN
          </label>
          <div class="d-flex flex-wrap gap-2">
            <v-chip
              filter
              :variant="channelType === 'group' ? 'flat' : 'outlined'"
              :color="channelType === 'group' ? 'primary' : 'default'"
              class="cursor-pointer font-weight-medium"
              @click="onChannelTypeChange('group')"
            >
              <v-icon icon="ri-team-line" size="14" class="mr-1" />
              Nhóm thảo luận / Dự án
            </v-chip>
            <v-chip
              filter
              :variant="channelType === 'department' ? 'flat' : 'outlined'"
              :color="channelType === 'department' ? 'primary' : 'default'"
              class="cursor-pointer font-weight-medium"
              @click="onChannelTypeChange('department')"
            >
              <v-icon icon="ri-building-line" size="14" class="mr-1" />
              Kênh phòng ban (Gắn nhãn)
            </v-chip>
            <v-chip
              v-if="isSystemAdmin"
              filter
              :variant="channelType === 'general' ? 'flat' : 'outlined'"
              :color="channelType === 'general' ? 'primary' : 'default'"
              class="cursor-pointer font-weight-medium"
              @click="onChannelTypeChange('general')"
            >
              <v-icon icon="ri-global-line" size="14" class="mr-1" />
              Kênh toàn công ty
            </v-chip>
          </div>
        </div>

        <!-- 0.1 Chọn nhãn phòng ban khi chọn loại Kênh phòng ban -->
        <div v-if="channelType === 'department'" class="mb-4 pa-3 soft-panel rounded-lg">
          <div class="d-flex align-center justify-space-between mb-2">
            <label class="text-caption font-weight-bold text-primary">
              CHỌN NHÃN PHÒNG BAN LIÊN KẾT *
            </label>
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
          <v-card v-if="showNewTagForm" variant="outlined" class="pa-3 mb-3 bg-surface">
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
                    width: '20px',
                    height: '20px',
                    backgroundColor: p.color,
                    border: newTagColor === p.color ? '2px solid black' : '1px solid #ccc'
                  }"
                  @click="newTagColor = p.color"
                />
              </div>
              <div class="d-flex gap-2">
                <v-btn size="x-small" variant="text" @click="showNewTagForm = false">Hủy</v-btn>
                <v-btn size="x-small" color="primary" :loading="isCreatingTag" @click="handleCreateNewTag">Lưu nhãn</v-btn>
              </div>
            </div>
          </v-card>

          <!-- Selector chọn nhãn phòng ban liên kết -->
          <v-select
            :model-value="selectedDepartmentTag"
            :items="store.departmentTags"
            item-value="code"
            :item-title="(item) => `${item.code} - ${item.name}`"
            placeholder="Chọn phòng ban liên kết..."
            variant="outlined"
            density="comfortable"
            bg-color="surface"
            hide-details
            clearable
            prepend-inner-icon="ri-price-tag-3-line"
            @update:model-value="onDepartmentTagSelected"
          >
            <template #selection="{ item }">
              <div class="d-flex align-center gap-2">
                <span
                  class="rounded-circle d-inline-block"
                  :style="{ width: '10px', height: '10px', backgroundColor: item.raw.color || '#7367F0' }"
                />
                <span class="font-weight-medium">{{ item.raw.code }} - {{ item.raw.name }}</span>
              </div>
            </template>
            <template #item="{ props: itemProps, item }">
              <v-list-item v-bind="itemProps">
                <template #prepend>
                  <span
                    class="rounded-circle d-inline-block mr-3"
                    :style="{ width: '10px', height: '10px', backgroundColor: item.raw.color || '#7367F0' }"
                  />
                </template>
              </v-list-item>
            </template>
          </v-select>
        </div>

        <!-- 1. Tên nhóm -->
        <v-text-field
          v-model="groupName"
          label="Tên nhóm chat *"
          placeholder="Nhập tên nhóm trò chuyện"
          variant="outlined"
          density="comfortable"
          prepend-inner-icon="ri-team-line"
          class="mb-4"
        />

        <!-- 2. Chọn ảnh đại diện nhóm (Tải từ máy hoặc chọn ảnh có sẵn) -->
        <div class="mb-4">
          <label class="text-caption font-weight-bold text-medium-emphasis d-block mb-2">
            ẢNH ĐẠI DIỆN NHÓM
          </label>
          <div class="d-flex align-center flex-wrap gap-3">
            <!-- Xem trước ảnh hiện tại & nút tải ảnh từ máy -->
            <div class="d-flex align-center gap-3">
              <v-avatar size="52" class="selected-avatar border">
                <v-img :src="groupAvatar" cover />
              </v-avatar>

              <v-btn
                size="small"
                variant="tonal"
                color="primary"
                prepend-icon="ri-image-add-line"
                :loading="isUploadingAvatar"
                @click="handleTriggerAvatarUpload"
              >
                Chọn từ máy
              </v-btn>

              <input
                ref="avatarInputRef"
                type="file"
                accept="image/*"
                class="d-none"
                @change="handleAvatarFileSelected"
              >
            </div>

            <v-divider vertical class="mx-1 d-none sm:block" style="height: 32px;" />

            <!-- Các ảnh có sẵn chọn nhanh -->
            <div class="d-flex align-center gap-2">
              <v-avatar
                v-for="url in avatarPresets"
                :key="url"
                size="38"
                class="cursor-pointer preset-avatar"
                :class="{ 'selected-avatar': groupAvatar === url }"
                @click="groupAvatar = url"
              >
                <v-img :src="url" cover />
              </v-avatar>
            </div>
          </div>
        </div>

        <!-- 3. Chọn thành viên tham gia -->
        <div class="mb-2">
          <div class="d-flex align-center justify-space-between mb-2">
            <label class="text-caption font-weight-bold text-medium-emphasis">
              CHỌN THÀNH VIÊN THAM GIA
            </label>
            <span class="text-caption font-weight-medium text-medium-emphasis">
              Đã chọn: <strong>{{ totalGroupMembersCount }}</strong>
            </span>
          </div>

          <!-- Danh sách Checkbox thành viên -->
          <v-card variant="outlined" class="rounded-lg max-h-48 overflow-y-auto pa-2 member-list-card" @wheel.passive="handleWheel">
            <!-- Thành viên mặc định: Tôi (Owner) -->
            <v-list-item class="px-2 py-1 owner-row rounded mb-1">
              <template #prepend>
                <v-avatar size="32" class="mr-2">
                  <v-img :src="store.currentUser.avatar" />
                </v-avatar>
              </template>
              <v-list-item-title class="text-body-2 font-weight-bold text-high-emphasis">
                {{ store.currentUser.name }} (Bạn)
              </v-list-item-title>
              <template #append>
                <v-chip size="x-small" color="primary" variant="tonal">Trưởng nhóm</v-chip>
              </template>
            </v-list-item>

            <!-- Các contact khác -->
            <v-list-item
              v-for="contact in availableContacts"
              :key="contact.userId"
              class="px-2 py-1 rounded cursor-pointer"
              @click="selectedUserIds.includes(contact.userId)
                ? selectedUserIds = selectedUserIds.filter(id => id !== contact.userId)
                : selectedUserIds.push(contact.userId)"
            >
              <template #prepend>
                <v-checkbox
                  v-model="selectedUserIds"
                  :value="contact.userId"
                  density="compact"
                  hide-details
                  class="mr-2"
                  @click.stop
                />
                <v-avatar size="32" class="mr-2">
                  <v-img :src="contact.avatar || 'https://cdn.vuetifyjs.com/images/john.jpg'" />
                </v-avatar>
              </template>
              <v-list-item-title class="text-body-2 font-weight-medium">
                {{ contact.name }}
              </v-list-item-title>
              <v-list-item-subtitle class="text-caption">
                {{ contact.email }}
              </v-list-item-subtitle>
            </v-list-item>
          </v-card>
        </div>
      </v-card-text>

      <v-divider />

      <!-- Footer Buttons -->
      <v-card-actions class="px-6 py-4 justify-end gap-2">
        <v-btn variant="outlined" color="grey" @click="handleClose">
          Hủy bỏ
        </v-btn>
        <v-btn
          color="primary"
          :loading="isCreating"
          :disabled="!isValidMemberCount || !groupName.trim()"
          @click="handleCreateGroup"
        >
          <v-icon icon="ri-check-line" class="mr-1" />
          Khởi tạo nhóm
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.gap-2 { gap: 8px; }
.gap-3 { gap: 12px; }

.soft-panel {
  background-color: rgba(var(--v-theme-primary), 0.05);
  border: 1px solid rgba(var(--v-theme-primary), 0.16);
}

.member-list-card {
  background-color: rgb(var(--v-theme-surface));
  border-color: rgba(var(--v-border-color), var(--v-border-opacity)) !important;
}

.owner-row {
  background-color: rgba(var(--v-theme-primary), 0.08);
  border: 1px solid rgba(var(--v-theme-primary), 0.14);
}

.preset-avatar {
  border: 2px solid transparent;
  transition: all 0.2s;
}
.preset-avatar:hover {
  transform: scale(1.08);
}
.selected-avatar {
  border-color: #7367f0 !important;
  box-shadow: 0 0 8px rgba(115, 103, 240, 0.4);
}
.max-h-48 {
  max-height: 250px;
  scrollbar-width: thin;
  scrollbar-color: rgba(var(--v-theme-on-surface), 0.16) transparent;
}
.max-h-48::-webkit-scrollbar {
  width: 4px;
}
.max-h-48::-webkit-scrollbar-track {
  background: transparent;
}
.max-h-48::-webkit-scrollbar-thumb {
  background: rgba(var(--v-theme-on-surface), 0.16);
  border-radius: 4px;
}
</style>

