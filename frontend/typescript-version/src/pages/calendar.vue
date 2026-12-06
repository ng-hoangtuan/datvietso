<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useCalendarStore, type CalendarEvent, type CalendarCategory } from '@/stores/useCalendarStore'
import { appAlert } from '@/composables/useAppDialog'

const calendarStore = useCalendarStore()

// State điều khiển
const isDrawerOpen = ref(false)
const isEditDialogOpen = ref(false)
const isSubmitting = ref(false)
const isDeleteConfirmOpen = ref(false)

// Form data cho sự kiện
const eventForm = ref<{
  _id?: string
  title: string
  categoryId: string | null
  startDate: string
  startTime: string
  endDate: string
  endTime: string
  isAllDay: boolean
  location: string
  meetingUrl: string
  relatedType: 'NONE' | 'KANBAN_CARD' | 'CRM_DEAL' | 'CRM_CUSTOMER' | 'ASSET_MAINTENANCE' | 'LICENSE'
  relatedId: string | null
  description: string
  attendees: string[]
}>({
  title: '',
  categoryId: null,
  startDate: '',
  startTime: '09:00',
  endDate: '',
  endTime: '10:00',
  isAllDay: false,
  location: '',
  meetingUrl: '',
  relatedType: 'NONE',
  relatedId: null,
  description: '',
  attendees: [],
})

// Tự động tải danh sách liên kết khi người dùng đổi loại nghiệp vụ trong Form
watch(() => eventForm.value.relatedType, (newType) => {
  if (newType && newType !== 'NONE') {
    calendarStore.fetchRelatedOptions(newType)
  } else {
    calendarStore.relatedOptions = []
    eventForm.value.relatedId = null
  }
})

const relatedTypeLabel = computed(() => {
  if (eventForm.value.relatedType === 'LICENSE') return 'Chọn Yêu Cầu License / Bản Quyền *'
  if (eventForm.value.relatedType === 'CRM_CUSTOMER') return 'Chọn Khách Hàng CRM *'
  if (eventForm.value.relatedType === 'KANBAN_CARD') return 'Chọn Thẻ Công Việc Kanban *'
  return 'Chọn đối tượng liên kết'
})

// Current date navigation
const viewDate = ref(new Date())

// Tên thứ trong tuần
const weekDays = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật']

// Trạng thái bộ chọn lịch inline trong Popup Form (chọn 1 ngày họp duy nhất)
const formPickerMonth = ref(new Date())

const currentFormPickerTitle = computed(() => {
  const y = formPickerMonth.value.getFullYear()
  const m = formPickerMonth.value.getMonth() + 1
  return `Tháng ${m}, ${y}`
})

const prevFormPickerMonth = () => {
  formPickerMonth.value = new Date(formPickerMonth.value.getFullYear(), formPickerMonth.value.getMonth() - 1, 1)
}

const nextFormPickerMonth = () => {
  formPickerMonth.value = new Date(formPickerMonth.value.getFullYear(), formPickerMonth.value.getMonth() + 1, 1)
}

// Format hiển thị ngày DD/MM/YYYY
const formatDateDisplay = (isoDateStr: string) => {
  if (!isoDateStr) return ''
  const parts = isoDateStr.split('-')
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`
  return isoDateStr
}

// Tính toán danh sách ngày cho bộ lịch form (chọn 1 ngày họp duy nhất)
const formPickerDays = computed(() => {
  const baseDate = formPickerMonth.value
  const year = baseDate.getFullYear()
  const month = baseDate.getMonth()
  const firstDay = new Date(year, month, 1)
  const lastDay = new Date(year, month + 1, 0)

  // Thứ 2 = 0, Chủ nhật = 6
  let startDayOfWeek = firstDay.getDay() - 1
  if (startDayOfWeek === -1) startDayOfWeek = 6

  const days: {
    dateStr: string
    dayNumber: number
    isCurrentMonth: boolean
    isSelected: boolean
    isToday: boolean
  }[] = []

  const todayStr = formatDateKey(new Date())
  const selectedDateStr = eventForm.value.startDate

  // Ngày tháng trước đệm đầu
  const prevMonthLastDay = new Date(year, month, 0).getDate()
  for (let i = startDayOfWeek - 1; i >= 0; i--) {
    const d = prevMonthLastDay - i
    const m = month === 0 ? 12 : month
    const y = month === 0 ? year - 1 : year
    const dStr = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    days.push({
      dateStr: dStr,
      dayNumber: d,
      isCurrentMonth: false,
      isSelected: dStr === selectedDateStr,
      isToday: dStr === todayStr,
      isPast: dStr < todayStr,
    })
  }

  // Ngày trong tháng hiện tại
  for (let d = 1; d <= lastDay.getDate(); d++) {
    const dStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    days.push({
      dateStr: dStr,
      dayNumber: d,
      isCurrentMonth: true,
      isSelected: dStr === selectedDateStr,
      isToday: dStr === todayStr,
      isPast: dStr < todayStr,
    })
  }

  // Ngày tháng sau đệm cuối
  const remaining = (7 - (days.length % 7)) % 7
  for (let d = 1; d <= remaining; d++) {
    const m = month === 11 ? 1 : month + 2
    const y = month === 11 ? year + 1 : year
    const dStr = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    days.push({
      dateStr: dStr,
      dayNumber: d,
      isCurrentMonth: false,
      isSelected: dStr === selectedDateStr,
      isToday: dStr === todayStr,
      isPast: dStr < todayStr,
    })
  }

  return days
})

// Trạng thái thông báo lỗi ngày giờ không hợp lệ
const formError = ref<string>('')

// Kiểm tra tính hợp lệ của thời gian họp
const validateFormDateTime = (): boolean => {
  if (!eventForm.value.startDate) return true
  const now = new Date()
  const todayStr = formatDateKey(now)

  // Khi tạo mới: Không cho phép chọn ngày đã qua
  if (!isEditDialogOpen.value && eventForm.value.startDate < todayStr) {
    formError.value = 'Không thể đặt lịch họp vào ngày trong quá khứ. Vui lòng chọn ngày từ hôm nay trở đi.'
    return false
  }

  if (eventForm.value.startTime) {
    const startIso = `${eventForm.value.startDate}T${eventForm.value.startTime}:00`
    const startObj = new Date(startIso)

    // Khi tạo mới: Không cho phép giờ bắt đầu đã qua (dung sai 2 phút)
    if (!isEditDialogOpen.value && startObj.getTime() < now.getTime() - 2 * 60 * 1000) {
      formError.value = 'Thời gian bắt đầu họp đã trôi qua. Vui lòng chọn khung giờ từ hiện tại trở đi.'
      return false
    }

    if (eventForm.value.endTime) {
      const endIso = `${eventForm.value.endDate || eventForm.value.startDate}T${eventForm.value.endTime}:00`
      const endObj = new Date(endIso)
      if (endObj <= startObj) {
        formError.value = 'Thời gian kết thúc cuộc họp phải sau thời gian bắt đầu.'
        return false
      }
    }
  }

  formError.value = ''
  return true
}

watch(
  () => [eventForm.value.startDate, eventForm.value.startTime, eventForm.value.endTime],
  () => {
    validateFormDateTime()
  }
)

const onSelectFormDay = (dateStr: string) => {
  const todayStr = formatDateKey(new Date())
  if (!isEditDialogOpen.value && dateStr < todayStr) {
    formError.value = 'Không thể đặt lịch họp vào ngày trong quá khứ. Vui lòng chọn ngày từ hôm nay trở đi.'
    return
  }
  formError.value = ''
  eventForm.value.startDate = dateStr
  eventForm.value.endDate = dateStr
  validateFormDateTime()
}

// Danh sách các khung giờ chọn nhanh (cách nhau 30 phút)
const timeOptions = [
  '06:00', '06:30', '07:00', '07:30', '08:00', '08:30',
  '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
  '12:00', '12:30', '13:00', '13:30', '14:00', '14:30',
  '15:00', '15:30', '16:00', '16:30', '17:00', '17:30',
  '18:00', '18:30', '19:00', '19:30', '20:00', '20:30',
  '21:00', '21:30', '22:00',
]

// Chọn nhanh thời lượng cuộc họp
const setDuration = (hours: number) => {
  if (!eventForm.value.startTime) return
  const [h, m] = eventForm.value.startTime.split(':').map(Number)
  const totalMins = (h || 0) * 60 + (m || 0) + Math.round(hours * 60)
  const endH = Math.floor(totalMins / 60) % 24
  const endM = totalMins % 60
  eventForm.value.endTime = `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`
}

onMounted(async () => {
  await Promise.all([
    calendarStore.fetchCategories(),
    calendarStore.fetchAttendees(),
    calendarStore.fetchEvents(),
  ])
  calendarStore.initSocket()
})

// Tiêu đề Tháng Năm hiện tại (Tiếng Việt)
const currentMonthYearTitle = computed(() => {
  const y = viewDate.value.getFullYear()
  const m = viewDate.value.getMonth() + 1
  return `Tháng ${m}, ${y}`
})

// Xử lý Checkbox Xem tất cả
const isAllCategoriesSelected = computed(() => {
  if (calendarStore.categories.length === 0) return true
  return calendarStore.selectedCategories.length === calendarStore.categories.length
})

const isIndeterminateCategories = computed(() => {
  const selLen = calendarStore.selectedCategories.length
  return selLen > 0 && selLen < calendarStore.categories.length
})

function toggleAllCategories() {
  if (isAllCategoriesSelected.value) {
    calendarStore.selectedCategories = []
  } else {
    calendarStore.selectedCategories = calendarStore.categories.map(c => c.name)
  }
}

function toggleCategory(catName: string) {
  const idx = calendarStore.selectedCategories.indexOf(catName)
  if (idx > -1) {
    calendarStore.selectedCategories.splice(idx, 1)
  } else {
    calendarStore.selectedCategories.push(catName)
  }
}

// Điều hướng tháng/ngày
function goToday() {
  viewDate.value = new Date()
  calendarStore.currentDate = new Date()
}

function prevPeriod() {
  const d = new Date(viewDate.value)
  if (calendarStore.currentView === 'month') {
    d.setMonth(d.getMonth() - 1)
  } else if (calendarStore.currentView === 'week') {
    d.setDate(d.getDate() - 7)
  } else if (calendarStore.currentView === 'day') {
    d.setDate(d.getDate() - 1)
  } else {
    d.setMonth(d.getMonth() - 1)
  }
  viewDate.value = d
}

function nextPeriod() {
  const d = new Date(viewDate.value)
  if (calendarStore.currentView === 'month') {
    d.setMonth(d.getMonth() + 1)
  } else if (calendarStore.currentView === 'week') {
    d.setDate(d.getDate() + 7)
  } else if (calendarStore.currentView === 'day') {
    d.setDate(d.getDate() + 1)
  } else {
    d.setMonth(d.getMonth() + 1)
  }
  viewDate.value = d
}

// Helper định dạng ngày YYYY-MM-DD
function formatDateKey(d: Date): string {
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function formatDisplayDate(dateStr: string | Date): string {
  const d = new Date(dateStr)
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

function formatDisplayTime(dateStr: string | Date): string {
  const d = new Date(dateStr)
  return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false })
}

function isSameDay(d1: Date, d2: Date): boolean {
  return (
    d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate()
  )
}

// Tính toán ô cho Month View (Lịch tháng)
interface CalendarDayCell {
  date: Date
  dateKey: string
  dayNumber: number
  isCurrentMonth: boolean
  isToday: boolean
  events: CalendarEvent[]
}

const monthDays = computed<CalendarDayCell[]>(() => {
  const year = viewDate.value.getFullYear()
  const month = viewDate.value.getMonth()
  const today = new Date()

  const firstDayOfMonth = new Date(year, month, 1)
  let firstDayIndex = firstDayOfMonth.getDay() - 1
  if (firstDayIndex === -1) firstDayIndex = 6 // Chủ nhật

  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const daysInPrevMonth = new Date(year, month, 0).getDate()

  const cells: CalendarDayCell[] = []

  // 1. Ngày của tháng trước
  for (let i = firstDayIndex - 1; i >= 0; i--) {
    const day = daysInPrevMonth - i
    const d = new Date(year, month - 1, day)
    const key = formatDateKey(d)
    cells.push({
      date: d,
      dateKey: key,
      dayNumber: day,
      isCurrentMonth: false,
      isToday: isSameDay(d, today),
      events: getEventsForDate(key),
    })
  }

  // 2. Ngày của tháng hiện tại
  for (let day = 1; day <= daysInMonth; day++) {
    const d = new Date(year, month, day)
    const key = formatDateKey(d)
    cells.push({
      date: d,
      dateKey: key,
      dayNumber: day,
      isCurrentMonth: true,
      isToday: isSameDay(d, today),
      events: getEventsForDate(key),
    })
  }

  // 3. Ngày của tháng tiếp theo
  const remainingCells = (7 - (cells.length % 7)) % 7
  for (let day = 1; day <= remainingCells; day++) {
    const d = new Date(year, month + 1, day)
    const key = formatDateKey(d)
    cells.push({
      date: d,
      dateKey: key,
      dayNumber: day,
      isCurrentMonth: false,
      isToday: isSameDay(d, today),
      events: getEventsForDate(key),
    })
  }

  return cells
})

// Lấy sự kiện theo ngày
function getEventsForDate(dateKey: string): CalendarEvent[] {
  return calendarStore.filteredEvents.filter(evt => {
    const s = formatDateKey(new Date(evt.startTime))
    const e = formatDateKey(new Date(evt.endTime))
    return dateKey >= s && dateKey <= e
  })
}

// Tính toán ngày trong Tuần (Week View)
const weekDaysList = computed(() => {
  const curr = new Date(viewDate.value)
  let dayOfWeek = curr.getDay() - 1
  if (dayOfWeek === -1) dayOfWeek = 6 // Chủ nhật

  const monday = new Date(curr)
  monday.setDate(curr.getDate() - dayOfWeek)

  const days: { date: Date; dateKey: string; dayName: string; dayNumber: number; isToday: boolean }[] = []
  const today = new Date()

  for (let i = 0; i < 7; i++) {
    const d = new Date(monday)
    d.setDate(monday.getDate() + i)
    days.push({
      date: d,
      dateKey: formatDateKey(d),
      dayName: weekDays[i],
      dayNumber: d.getDate(),
      isToday: isSameDay(d, today),
    })
  }
  return days
})

// Mở Drawer thêm sự kiện
function openAddEventDrawer(defaultDate?: Date) {
  const now = new Date()
  const d = defaultDate || now
  const dateStr = formatDateKey(d)

  // Khởi tạo giờ bắt đầu và kết thúc thông minh (tròn 30 phút kế tiếp nếu là hôm nay)
  let defaultStart = '09:00'
  let defaultEnd = '10:00'

  if (dateStr === formatDateKey(now)) {
    const currentMins = now.getMinutes()
    const nextSlot = new Date(now)
    if (currentMins < 30) {
      nextSlot.setMinutes(30, 0, 0)
    } else {
      nextSlot.setHours(now.getHours() + 1, 0, 0, 0)
    }
    const h = String(nextSlot.getHours()).padStart(2, '0')
    const m = String(nextSlot.getMinutes()).padStart(2, '0')
    defaultStart = `${h}:${m}`

    const endSlot = new Date(nextSlot.getTime() + 60 * 60 * 1000)
    const eh = String(endSlot.getHours()).padStart(2, '0')
    const em = String(endSlot.getMinutes()).padStart(2, '0')
    defaultEnd = `${eh}:${em}`
  }

  eventForm.value = {
    title: '',
    categoryId: calendarStore.categories[0]?._id || null,
    startDate: dateStr,
    startTime: defaultStart,
    endDate: dateStr,
    endTime: defaultEnd,
    isAllDay: false,
    location: '',
    meetingUrl: '',
    relatedType: 'NONE',
    relatedId: null,
    description: '',
    attendees: [],
  }
  formError.value = ''
  formPickerMonth.value = new Date(d)
  calendarStore.relatedOptions = []
  isEditDialogOpen.value = false
  isDrawerOpen.value = true
}

// Mở Modal xem / sửa sự kiện
function openEditEvent(evt: CalendarEvent) {
  const sDate = new Date(evt.startTime)
  const eDate = new Date(evt.endTime)

  formPickerMonth.value = new Date(sDate)
  formError.value = ''

  // So khớp danh mục chuẩn xác
  const matchedCat = calendarStore.categories.find(
    c => (evt.categoryId && String(c._id) === String(evt.categoryId)) || c.name === evt.category?.name
  )

  const attendeeIds: string[] = []
  if (Array.isArray(evt.attendees)) {
    evt.attendees.forEach(a => {
      if (a.userId) attendeeIds.push(String(a.userId))
      else {
        const found = calendarStore.attendeesList.find(u => u.fullName === a.name || u.email === a.email)
        if (found) attendeeIds.push(String(found._id))
      }
    })
  }

  eventForm.value = {
    _id: evt._id,
    title: evt.title,
    categoryId: matchedCat ? (matchedCat._id || null) : (evt.categoryId || null),
    startDate: formatDateKey(sDate),
    startTime: sDate.toTimeString().substring(0, 5),
    endDate: formatDateKey(eDate),
    endTime: eDate.toTimeString().substring(0, 5),
    isAllDay: Boolean(evt.isAllDay),
    location: evt.location || '',
    meetingUrl: evt.meetingUrl || '',
    relatedType: evt.relatedType || 'NONE',
    relatedId: evt.relatedId ? String(evt.relatedId) : null,
    description: evt.description || '',
    attendees: attendeeIds,
  }

  if (evt.relatedType && evt.relatedType !== 'NONE') {
    calendarStore.fetchRelatedOptions(evt.relatedType)
  }

  isEditDialogOpen.value = true
  isDrawerOpen.value = true
}

// Lưu sự kiện (Thêm mới hoặc Cập nhật)
async function saveEvent() {
  if (!eventForm.value.title.trim()) {
    formError.value = 'Vui lòng nhập tiêu đề cuộc họp / sự kiện'
    return
  }

  // Kiểm tra thời gian quá khứ & logic hợp lệ
  if (!validateFormDateTime()) {
    if (formError.value) {
      await appAlert({
        title: 'Thời gian không hợp lệ',
        message: formError.value,
        color: 'warning',
        icon: 'ri-calendar-close-line',
      })
    }
    return
  }

  isSubmitting.value = true
  try {
    const startIso = `${eventForm.value.startDate}T${eventForm.value.startTime || '00:00'}:00`
    const endIso = `${eventForm.value.endDate}T${eventForm.value.endTime || '23:59'}:00`

    // Map attendees từ danh sách nhân sự
    const selectedUsers = calendarStore.attendeesList.filter(u =>
      eventForm.value.attendees.includes(String(u._id))
    )
    const attendeesPayload = selectedUsers.map(u => ({
      userId: u._id,
      name: u.fullName,
      email: u.email,
      status: 'PENDING',
    }))

    const selectedCat = calendarStore.categories.find(c => String(c._id) === String(eventForm.value.categoryId))

    const payload: Partial<CalendarEvent> = {
      title: eventForm.value.title.trim(),
      description: eventForm.value.description.trim(),
      categoryId: eventForm.value.categoryId,
      category: selectedCat
        ? { name: selectedCat.name, color: selectedCat.color }
        : { name: 'Chung', color: '#7367F0' },
      startTime: startIso,
      endTime: endIso,
      isAllDay: eventForm.value.isAllDay,
      location: eventForm.value.location.trim(),
      meetingUrl: eventForm.value.meetingUrl.trim(),
      relatedType: eventForm.value.relatedType,
      relatedId: eventForm.value.relatedId,
      attendees: attendeesPayload as any,
    }

    if (isEditDialogOpen.value && eventForm.value._id) {
      await calendarStore.updateEvent(eventForm.value._id, payload)
    } else {
      await calendarStore.createEvent(payload)
    }

    // Làm mới danh sách để đảm bảo dữ liệu đồng bộ tức thì
    await calendarStore.fetchEvents()
    isDrawerOpen.value = false
  } catch (err: any) {
    await appAlert({
      title: 'Không thể lưu sự kiện',
      message: err.message || 'Lỗi khi lưu sự kiện',
      color: 'error',
      icon: 'ri-error-warning-line',
    })
  } finally {
    isSubmitting.value = false
  }
}

// Xóa sự kiện
async function confirmDeleteEvent() {
  if (!eventForm.value._id) return
  isSubmitting.value = true
  try {
    await calendarStore.deleteEvent(eventForm.value._id)
    await calendarStore.fetchEvents()
    isDeleteConfirmOpen.value = false
    isDrawerOpen.value = false
  } catch (err: any) {
    await appAlert({
      title: 'Không thể xóa sự kiện',
      message: err.message || 'Lỗi khi xóa sự kiện',
      color: 'error',
      icon: 'ri-error-warning-line',
    })
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <div class="calendar-app-wrapper">
    <VCard class="calendar-main-card">
      <div class="d-flex calendar-layout-container">
        <!-- ======================= 1. LEFT SIDEBAR (COMPACT 240px) ======================= -->
        <div class="calendar-sidebar pa-3 d-flex flex-column">
          <!-- Button Thêm sự kiện -->
          <VBtn
            block
            color="primary"
            density="comfortable"
            class="mb-3 font-weight-bold"
            prepend-icon="ri-add-line"
            @click="openAddEventDrawer()"
          >
            Thêm sự kiện
          </VBtn>

          <!-- Mini Calendar Navigator -->
          <div class="mini-calendar mb-3">
            <div class="d-flex align-center justify-space-between mb-2 px-1">
              <span class="text-caption font-weight-bold text-high-emphasis">
                {{ currentMonthYearTitle }}
              </span>
              <div class="d-flex">
                <VBtn icon size="x-small" variant="text" @click="prevPeriod">
                  <VIcon icon="ri-arrow-left-s-line" size="16" />
                </VBtn>
                <VBtn icon size="x-small" variant="text" @click="nextPeriod">
                  <VIcon icon="ri-arrow-right-s-line" size="16" />
                </VBtn>
              </div>
            </div>

            <!-- Mini Grid -->
            <div class="mini-grid">
              <div v-for="w in ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']" :key="w" class="mini-header-cell">
                {{ w }}
              </div>
              <div
                v-for="(cell, idx) in monthDays"
                :key="idx"
                class="mini-day-cell"
                :class="{
                  'other-month': !cell.isCurrentMonth,
                  'is-today': cell.isToday,
                  'has-events': cell.events.length > 0,
                }"
                @click="viewDate = cell.date; calendarStore.currentView = 'day'"
              >
                {{ cell.dayNumber }}
              </div>
            </div>
          </div>

          <VDivider class="mb-3" />

          <!-- Event Filters / Lọc theo danh mục -->
          <div class="category-filters flex-grow-1 overflow-y-auto">
            <div class="d-flex align-center justify-space-between mb-1">
              <span class="text-caption font-weight-bold text-uppercase text-disabled" style="font-size: 11px;">
                Lọc Danh Mục
              </span>
            </div>

            <!-- View All Checkbox -->
            <div class="d-flex align-center py-0 cursor-pointer" @click="toggleAllCategories">
              <VCheckbox
                :model-value="isAllCategoriesSelected"
                :indeterminate="isIndeterminateCategories"
                color="primary"
                hide-details
                density="compact"
                class="mr-1"
                @click.stop="toggleAllCategories"
              />
              <span class="text-caption font-weight-medium">Xem tất cả</span>
            </div>

            <!-- Categories Checkboxes with Color Dots -->
            <div
              v-for="cat in calendarStore.categories"
              :key="cat._id || cat.name"
              class="d-flex align-center py-0 cursor-pointer"
              @click="toggleCategory(cat.name)"
            >
              <VCheckbox
                :model-value="calendarStore.selectedCategories.includes(cat.name)"
                hide-details
                density="compact"
                class="mr-1"
                :color="cat.color"
                @click.stop="toggleCategory(cat.name)"
              />
              <div class="d-flex align-center flex-grow-1 text-truncate">
                <span
                  class="color-dot mr-1"
                  :style="{ backgroundColor: cat.color }"
                />
                <span class="text-caption text-truncate" :title="cat.name">
                  {{ cat.name }}
                </span>
              </div>
            </div>
          </div>
        </div>

        <!-- ======================= 2. MAIN CALENDAR ======================= -->
        <div class="calendar-content flex-grow-1 d-flex flex-column">
          <!-- Calendar Header Toolbar (Compact) -->
          <div class="calendar-toolbar py-2 px-3 d-flex flex-wrap align-center justify-space-between border-b">
            <!-- Left: Navigation controls -->
            <div class="d-flex align-center gap-1 mb-1 mb-sm-0">
              <VBtn
                variant="outlined"
                color="secondary"
                size="small"
                density="compact"
                class="mr-1"
                @click="goToday"
              >
                Hôm nay
              </VBtn>

              <div class="d-flex align-center">
                <VBtn icon size="small" variant="text" density="compact" @click="prevPeriod">
                  <VIcon icon="ri-arrow-left-s-line" size="18" />
                </VBtn>
                <VBtn icon size="small" variant="text" density="compact" @click="nextPeriod">
                  <VIcon icon="ri-arrow-right-s-line" size="18" />
                </VBtn>
              </div>

              <h2 class="text-subtitle-1 font-weight-bold ml-2 mb-0">
                {{ currentMonthYearTitle }}
              </h2>
            </div>

            <!-- Right: Search & View Toggle -->
            <div class="d-flex align-center gap-2 flex-shrink-0">
              <!-- Search box -->
              <VTextField
                v-model="calendarStore.searchQuery"
                placeholder="Tìm sự kiện..."
                prepend-inner-icon="ri-search-line"
                density="compact"
                variant="outlined"
                hide-details
                style="width: 170px;"
                class="flex-shrink-1"
                clearable
              />

              <!-- View switch toggle -->
              <VBtnToggle
                v-model="calendarStore.currentView"
                mandatory
                color="primary"
                density="compact"
                variant="outlined"
                divided
                class="calendar-view-toggle"
              >
                <VBtn value="month" size="small" class="view-btn">
                  Tháng
                </VBtn>
                <VBtn value="week" size="small" class="view-btn">
                  Tuần
                </VBtn>
                <VBtn value="day" size="small" class="view-btn">
                  Ngày
                </VBtn>
                <VBtn value="list" size="small" class="view-btn">
                  Danh sách
                </VBtn>
              </VBtnToggle>
            </div>
          </div>

          <!-- =================== VIEW 1: THÁNG (MONTH VIEW - COMPACT) =================== -->
          <div v-if="calendarStore.currentView === 'month'" class="month-view flex-grow-1">
            <!-- Header 7 Thứ -->
            <div class="month-weekdays-row">
              <div v-for="day in weekDays" :key="day" class="weekday-header-cell">
                {{ day }}
              </div>
            </div>

            <!-- Grid các ô ngày -->
            <div class="month-grid-cells">
              <div
                v-for="(cell, idx) in monthDays"
                :key="idx"
                class="month-cell"
                :class="{
                  'other-month': !cell.isCurrentMonth,
                  'is-today': cell.isToday,
                }"
                @click="openAddEventDrawer(cell.date)"
              >
                <!-- Cell Header (Day Number) -->
                <div class="cell-top d-flex justify-space-between align-center">
                  <span class="day-number" :class="{ 'today-badge': cell.isToday }">
                    {{ cell.dayNumber }}
                  </span>
                  <span v-if="cell.events.length > 0" class="text-caption text-disabled pr-1" style="font-size: 10px;">
                    {{ cell.events.length }}
                  </span>
                </div>

                <!-- Event chips list -->
                <div class="cell-events" @click.stop>
                  <div
                    v-for="evt in cell.events.slice(0, 3)"
                    :key="evt._id"
                    class="event-pill text-truncate"
                    :style="{
                      borderLeftColor: evt.category?.color || '#7367F0',
                      backgroundColor: (evt.category?.color || '#7367F0') + '16',
                      color: evt.category?.color || '#7367F0',
                    }"
                    :title="`${evt.title} (${formatDisplayTime(evt.startTime)})`"
                    @click="openEditEvent(evt)"
                  >
                    <span class="event-time font-weight-bold mr-1">
                      {{ formatDisplayTime(evt.startTime) }}
                    </span>
                    <span class="event-title font-weight-medium">
                      {{ evt.title }}
                    </span>
                  </div>

                  <!-- Badge nếu quá 3 sự kiện -->
                  <div
                    v-if="cell.events.length > 3"
                    class="more-events-btn text-caption font-weight-bold text-primary pl-1"
                    style="font-size: 10px;"
                    @click="viewDate = cell.date; calendarStore.currentView = 'day'"
                  >
                    +{{ cell.events.length - 3 }} mục
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- =================== VIEW 2: TUẦN (WEEK VIEW) =================== -->
          <div v-else-if="calendarStore.currentView === 'week'" class="week-view flex-grow-1 d-flex flex-column overflow-y-auto">
            <!-- Week Header 7 columns -->
            <div class="week-header-row d-flex border-b">
              <div class="week-time-col-header" />
              <div
                v-for="w in weekDaysList"
                :key="w.dateKey"
                class="week-col-header flex-1 text-center py-2 border-s"
                :class="{ 'bg-primary-lighten': w.isToday }"
              >
                <div class="text-caption text-medium-emphasis" style="font-size: 11px;">{{ w.dayName }}</div>
                <div
                  class="text-subtitle-2 font-weight-bold"
                  :class="{ 'text-primary': w.isToday }"
                >
                  {{ w.dayNumber }}
                </div>
              </div>
            </div>

            <!-- Week Schedule Grid -->
            <div class="week-body flex-grow-1">
              <div v-for="hour in [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]" :key="hour" class="week-time-row d-flex border-b">
                <div class="week-time-label text-caption text-medium-emphasis pa-1 text-right" style="font-size: 11px;">
                  {{ String(hour).padStart(2, '0') }}:00
                </div>
                <div
                  v-for="w in weekDaysList"
                  :key="w.dateKey"
                  class="week-time-slot flex-1 border-s pa-1 position-relative"
                  @click="openAddEventDrawer(w.date)"
                >
                  <div
                    v-for="evt in getEventsForDate(w.dateKey).filter(e => new Date(e.startTime).getHours() === hour)"
                    :key="evt._id"
                    class="week-event-card pa-1 rounded mb-1 cursor-pointer"
                    :style="{
                      backgroundColor: evt.category?.color || '#7367F0',
                      color: '#ffffff',
                    }"
                    @click.stop="openEditEvent(evt)"
                  >
                    <div class="d-flex align-center justify-space-between">
                      <span class="text-caption font-weight-bold" style="font-size: 10px;">
                        {{ formatDisplayTime(evt.startTime) }} - {{ formatDisplayTime(evt.endTime) }}
                      </span>
                      <VChip
                        v-if="evt.meetingUrl"
                        size="x-small"
                        color="white"
                        variant="flat"
                        class="px-1 text-primary"
                        style="height: 16px; font-size: 9px;"
                      >
                        Meet
                      </VChip>
                    </div>
                    <div class="text-caption font-weight-bold text-truncate" style="font-size: 11px;">
                      {{ evt.title }}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- =================== VIEW 3: NGÀY (DAY VIEW) =================== -->
          <div v-else-if="calendarStore.currentView === 'day'" class="day-view flex-grow-1 pa-3 overflow-y-auto">
            <div class="d-flex align-center justify-space-between mb-3 pb-2 border-b">
              <div>
                <h3 class="text-subtitle-1 font-weight-bold mb-0">
                  {{ viewDate.toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) }}
                </h3>
                <span class="text-caption text-medium-emphasis">
                  {{ getEventsForDate(formatDateKey(viewDate)).length }} sự kiện được lên lịch
                </span>
              </div>
              <VBtn color="primary" size="small" prepend-icon="ri-add-line" @click="openAddEventDrawer(viewDate)">
                Thêm sự kiện ngày này
              </VBtn>
            </div>

            <!-- Danh sách sự kiện trong ngày -->
            <div v-if="getEventsForDate(formatDateKey(viewDate)).length === 0" class="text-center py-8">
              <VIcon icon="ri-calendar-event-line" size="42" color="disabled" class="mb-2" />
              <div class="text-subtitle-2 text-medium-emphasis">Không có sự kiện nào trong ngày này</div>
              <p class="text-caption text-disabled">Nhấp nút "Thêm sự kiện ngày này" để lên lịch làm việc mới</p>
            </div>

            <div v-else class="day-events-timeline">
              <VCard
                v-for="evt in getEventsForDate(formatDateKey(viewDate))"
                :key="evt._id"
                class="mb-3 rounded-lg border cursor-pointer hover-elevation"
                elevation="0"
                @click="openEditEvent(evt)"
              >
                <div class="d-flex">
                  <div class="event-color-strip" :style="{ backgroundColor: evt.category?.color || '#7367F0' }" />
                  <div class="pa-3 flex-grow-1">
                    <div class="d-flex align-center justify-space-between mb-1">
                      <div class="d-flex align-center gap-1">
                        <VChip
                          size="x-small"
                          :color="evt.category?.color || 'primary'"
                          variant="tonal"
                          class="font-weight-medium"
                        >
                          {{ evt.category?.name || 'Sự kiện' }}
                        </VChip>
                        <span class="text-caption font-weight-bold text-medium-emphasis">
                          {{ formatDisplayTime(evt.startTime) }} — {{ formatDisplayTime(evt.endTime) }}
                        </span>
                        <VChip v-if="evt.isAllDay" size="x-small" color="secondary" variant="outlined">
                          Cả ngày
                        </VChip>
                      </div>

                      <div class="d-flex align-center gap-1" @click.stop>
                        <VBtn
                          v-if="evt.meetingUrl"
                          color="info"
                          variant="flat"
                          size="x-small"
                          prepend-icon="ri-video-chat-line"
                          :href="evt.meetingUrl"
                          target="_blank"
                        >
                          Tham gia họp
                        </VBtn>
                        <VBtn icon size="x-small" variant="text" color="error" @click="openEditEvent(evt); isDeleteConfirmOpen = true">
                          <VIcon icon="ri-delete-bin-line" size="16" />
                        </VBtn>
                      </div>
                    </div>

                    <h4 class="text-subtitle-2 font-weight-bold mb-1">{{ evt.title }}</h4>

                    <p v-if="evt.description" class="text-caption text-medium-emphasis mb-2">
                      {{ evt.description }}
                    </p>

                    <div class="d-flex flex-wrap align-center gap-3 text-caption text-medium-emphasis" style="font-size: 11px;">
                      <span v-if="evt.location" class="d-flex align-center">
                        <VIcon icon="ri-map-pin-line" size="14" class="mr-1 text-primary" />
                        {{ evt.location }}
                      </span>
                      <span v-if="evt.relatedType && evt.relatedType !== 'NONE'" class="d-flex align-center">
                        <VIcon icon="ri-links-line" size="14" class="mr-1 text-info" />
                        Liên kết: {{ evt.relatedType }}
                      </span>
                      <span v-if="evt.attendees && evt.attendees.length > 0" class="d-flex align-center">
                        <VIcon icon="ri-group-line" size="14" class="mr-1 text-success" />
                        {{ evt.attendees.length }} người tham dự
                      </span>
                    </div>
                  </div>
                </div>
              </VCard>
            </div>
          </div>

          <!-- =================== VIEW 4: DANH SÁCH (LIST VIEW) =================== -->
          <div v-else-if="calendarStore.currentView === 'list'" class="list-view flex-grow-1 pa-3 overflow-y-auto">
            <div v-if="calendarStore.filteredEvents.length === 0" class="text-center py-8">
              <VIcon icon="ri-inbox-line" size="42" color="disabled" class="mb-2" />
              <div class="text-subtitle-2 text-medium-emphasis">Không có sự kiện nào phù hợp bộ lọc</div>
            </div>

            <div v-else class="agenda-list">
              <VCard
                v-for="evt in calendarStore.filteredEvents"
                :key="evt._id"
                class="mb-2 rounded-lg border cursor-pointer"
                elevation="0"
                @click="openEditEvent(evt)"
              >
                <div class="d-flex align-center pa-2">
                  <div class="event-indicator mr-2" :style="{ backgroundColor: evt.category?.color || '#7367F0' }" />
                  
                  <div class="mr-3 text-center" style="min-width: 80px;">
                    <div class="text-caption font-weight-bold text-primary" style="font-size: 11px;">
                      {{ formatDisplayDate(evt.startTime) }}
                    </div>
                    <div class="text-caption text-medium-emphasis" style="font-size: 10px;">
                      {{ formatDisplayTime(evt.startTime) }}
                    </div>
                  </div>

                  <div class="flex-grow-1 text-truncate">
                    <div class="d-flex align-center gap-2 mb-1">
                      <span class="text-body-2 font-weight-bold">{{ evt.title }}</span>
                      <VChip size="x-small" :color="evt.category?.color || 'primary'" variant="tonal">
                        {{ evt.category?.name || 'Sự kiện' }}
                      </VChip>
                    </div>
                    <div class="text-caption text-medium-emphasis text-truncate" style="font-size: 11px;">
                      {{ evt.description || evt.location || 'Không có ghi chú thêm' }}
                    </div>
                  </div>

                  <div class="d-flex align-center gap-1" @click.stop>
                    <VBtn
                      v-if="evt.meetingUrl"
                      icon
                      variant="text"
                      color="info"
                      size="x-small"
                      :href="evt.meetingUrl"
                      target="_blank"
                      title="Mở link họp trực tuyến"
                    >
                      <VIcon icon="ri-video-chat-line" size="16" />
                    </VBtn>
                    <VBtn icon variant="text" size="x-small" @click="openEditEvent(evt)">
                      <VIcon icon="ri-edit-line" size="16" />
                    </VBtn>
                  </div>
                </div>
              </VCard>
            </div>
          </div>
        </div>
      </div>
    </VCard>

    <!-- ======================= 3. EVENT FORM DIALOG: ĐẶT LỊCH PHÒNG HỌP 3 CỘT ======================= -->
    <VDialog v-model="isDrawerOpen" max-width="960" scrollable>
      <VCard class="rounded-lg">
        <VCardItem class="border-b py-3 px-5">
          <div class="d-flex align-center justify-space-between">
            <VCardTitle class="text-subtitle-1 font-weight-bold d-flex align-center gap-2">
              <VIcon :icon="isEditDialogOpen ? 'ri-edit-line' : 'ri-calendar-event-line'" color="primary" size="20" />
              <span>{{ isEditDialogOpen ? 'Cập nhật lịch họp' : 'Đặt lịch phòng họp' }}</span>
            </VCardTitle>
            <VBtn icon variant="text" size="x-small" @click="isDrawerOpen = false">
              <VIcon icon="ri-close-line" size="20" />
            </VBtn>
          </div>
        </VCardItem>

        <VCardText class="pa-5">
          <!-- Cảnh báo lỗi ngày giờ không hợp lệ -->
          <VAlert
            v-if="formError"
            type="error"
            variant="tonal"
            density="compact"
            class="mb-3"
            closable
            @click:close="formError = ''"
          >
            {{ formError }}
          </VAlert>

          <VForm @submit.prevent="saveEvent">
            <VRow class="gy-3">
              <!-- Hàng trên: Tiêu đề & Danh mục -->
              <VCol cols="12" sm="8" class="pb-1">
                <label class="form-field-label">
                  Tiêu đề cuộc họp / sự kiện <span class="text-error">*</span>
                </label>
                <VTextField
                  v-model="eventForm.title"
                  placeholder="Ví dụ: Họp giao ban đầu tuần, Thảo luận dự án DatVietSo..."
                  variant="outlined"
                  density="compact"
                  hide-details="auto"
                  required
                />
              </VCol>

              <VCol cols="12" sm="4" class="pb-1">
                <label class="form-field-label">
                  Danh mục sự kiện <span class="text-error">*</span>
                </label>
                <VSelect
                  v-model="eventForm.categoryId"
                  :items="calendarStore.categories"
                  item-title="name"
                  item-value="_id"
                  variant="outlined"
                  density="compact"
                  hide-details="auto"
                >
                  <template #item="{ item, props }">
                    <VListItem v-bind="props">
                      <template #prepend>
                        <span
                          class="color-dot mr-2"
                          :style="{ backgroundColor: (item.raw as CalendarCategory).color }"
                        />
                      </template>
                    </VListItem>
                  </template>
                  <template #selection="{ item }">
                    <div class="d-flex align-center">
                      <span
                        class="color-dot mr-2"
                        :style="{ backgroundColor: (item.raw as CalendarCategory).color }"
                      />
                      <span>{{ item.raw.name }}</span>
                    </div>
                  </template>
                </VSelect>
              </VCol>

              <!-- ================= 3 CỘT: 1 NGÀY | 1 GIỜ | 1 THÔNG TIN ================= -->
              <!-- CỘT 1: CHỌN 1 NGÀY (LỊCH TRỰC QUAN NHƯ SIDEBAR NGOÀI) -->
              <VCol cols="12" md="4" class="py-1">
                <div class="column-panel pa-3 rounded-lg border bg-surface h-100 d-flex flex-column justify-center">
                  <!-- Mini Calendar trực quan -->
                  <div class="form-mini-calendar pa-2 rounded-lg border bg-surface flex-grow-1 d-flex flex-column justify-center">
                    <div>
                      <!-- Header tháng & nút điều hướng -->
                      <div class="d-flex align-center justify-space-between mb-2 px-1">
                        <span class="text-caption font-weight-bold text-high-emphasis">
                          {{ currentFormPickerTitle }}
                        </span>
                        <div class="d-flex">
                          <VBtn icon size="x-small" variant="text" @click="prevFormPickerMonth">
                            <VIcon icon="ri-arrow-left-s-line" size="16" />
                          </VBtn>
                          <VBtn icon size="x-small" variant="text" @click="nextFormPickerMonth">
                            <VIcon icon="ri-arrow-right-s-line" size="16" />
                          </VBtn>
                        </div>
                      </div>

                      <!-- Lưới 7 thứ & ngày tròn -->
                      <div class="mini-grid">
                        <div v-for="w in ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']" :key="w" class="mini-header-cell">
                          {{ w }}
                        </div>
                        <div
                          v-for="(cell, idx) in formPickerDays"
                          :key="idx"
                          class="mini-day-cell"
                          :class="{
                            'other-month': !cell.isCurrentMonth,
                            'is-selected': cell.isSelected,
                            'is-past': !isEditDialogOpen && cell.isPast,
                          }"
                          @click="onSelectFormDay(cell.dateStr)"
                        >
                          {{ cell.dayNumber }}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </VCol>

              <!-- CỘT 2: GIỜ BẮT ĐẦU & KẾT THÚC (ĐỂ DỌC) -->
              <VCol cols="12" sm="6" md="3" class="py-1">
                <div class="column-panel pa-3 rounded-lg border bg-surface h-100 d-flex flex-column justify-space-between">
                  <div>
                    <label class="form-field-label mb-2 d-flex align-center gap-1">
                      <VIcon icon="ri-time-line" size="16" color="primary" />
                      2. Khung Giờ Họp <span class="text-error">*</span>
                    </label>

                    <!-- Giờ bắt đầu -->
                    <div class="mb-3">
                      <label class="form-field-label">Giờ bắt đầu <span class="text-error">*</span></label>
                      <VCombobox
                        v-model="eventForm.startTime"
                        :items="timeOptions"
                        placeholder="09:00"
                        variant="outlined"
                        density="compact"
                        prepend-inner-icon="ri-time-line"
                        hide-details="auto"
                      />
                    </div>

                    <!-- Giờ kết thúc -->
                    <div class="mb-3">
                      <label class="form-field-label">Giờ kết thúc <span class="text-error">*</span></label>
                      <VCombobox
                        v-model="eventForm.endTime"
                        :items="timeOptions"
                        placeholder="10:00"
                        variant="outlined"
                        density="compact"
                        prepend-inner-icon="ri-time-line"
                        hide-details="auto"
                      />
                    </div>
                  </div>

                  <!-- Phím chọn nhanh thời lượng -->
                  <div class="pt-2 border-t">
                    <span class="text-caption text-medium-emphasis d-block mb-1.5 font-weight-medium" style="font-size: 11px;">
                      Thời lượng nhanh:
                    </span>
                    <div class="d-flex flex-wrap gap-1">
                      <VChip size="x-small" variant="tonal" color="primary" class="cursor-pointer" @click="setDuration(0.5)">30 phút</VChip>
                      <VChip size="x-small" variant="tonal" color="primary" class="cursor-pointer" @click="setDuration(1)">1 giờ</VChip>
                      <VChip size="x-small" variant="tonal" color="primary" class="cursor-pointer" @click="setDuration(1.5)">1.5 giờ</VChip>
                      <VChip size="x-small" variant="tonal" color="primary" class="cursor-pointer" @click="setDuration(2)">2 giờ</VChip>
                    </div>
                  </div>
                </div>
              </VCol>

              <!-- CỘT 3: THÔNG TIN (ĐỊA ĐIỂM, LINK, NGƯỜI) -->
              <VCol cols="12" sm="6" md="5" class="py-1">
                <div class="column-panel pa-3 rounded-lg border bg-surface h-100 d-flex flex-column gap-2.5">
                  <label class="form-field-label mb-0 d-flex align-center gap-1">
                    <VIcon icon="ri-information-line" size="16" color="primary" />
                    3. Thông Tin Phòng Họp
                  </label>

                  <!-- Địa điểm -->
                  <div>
                    <label class="form-field-label">Địa điểm / Phòng họp</label>
                    <VTextField
                      v-model="eventForm.location"
                      placeholder="Ví dụ: Phòng họp Tầng 2, Phòng VIP..."
                      prepend-inner-icon="ri-map-pin-line"
                      variant="outlined"
                      density="compact"
                      hide-details="auto"
                    />
                  </div>

                  <!-- Link họp online -->
                  <div>
                    <label class="form-field-label">Link họp online</label>
                    <VTextField
                      v-model="eventForm.meetingUrl"
                      placeholder="https://meet.google.com/... hoặc Zoom"
                      prepend-inner-icon="ri-video-chat-line"
                      variant="outlined"
                      density="compact"
                      hide-details="auto"
                    />
                  </div>

                  <!-- Người tham dự (Attendees) -->
                  <div>
                    <label class="form-field-label">Người tham gia</label>
                    <VSelect
                      v-model="eventForm.attendees"
                      :items="calendarStore.attendeesList"
                      item-title="fullName"
                      item-value="_id"
                      multiple
                      chips
                      closable-chips
                      variant="outlined"
                      density="compact"
                      prepend-inner-icon="ri-group-line"
                      placeholder="Chọn nhân sự tham gia..."
                      hide-details="auto"
                    >
                      <template #item="{ item, props }">
                        <VListItem v-bind="props" :subtitle="item.raw.email">
                          <template #prepend>
                            <VAvatar size="24" color="primary" variant="tonal" class="mr-2">
                              <span class="text-caption font-weight-bold">{{ item.raw.fullName.charAt(0) }}</span>
                            </VAvatar>
                          </template>
                        </VListItem>
                      </template>
                    </VSelect>
                  </div>

                  <!-- Ghi chú / Mô tả -->
                  <div>
                    <label class="form-field-label">Nội dung / Ghi chú</label>
                    <VTextarea
                      v-model="eventForm.description"
                      placeholder="Nội dung tóm tắt cuộc họp..."
                      rows="2"
                      variant="outlined"
                      density="compact"
                      hide-details="auto"
                    />
                  </div>
                </div>
              </VCol>
            </VRow>
          </VForm>
        </VCardText>

        <VCardActions class="border-t py-2 px-4 d-flex justify-space-between">
          <div>
            <VBtn
              v-if="isEditDialogOpen"
              color="error"
              variant="tonal"
              size="small"
              prepend-icon="ri-delete-bin-line"
              @click="isDeleteConfirmOpen = true"
            >
              Xóa sự kiện
            </VBtn>
          </div>

          <div class="d-flex gap-2">
            <VBtn variant="outlined" color="secondary" size="small" @click="isDrawerOpen = false">
              Hủy bỏ
            </VBtn>
            <VBtn
              color="primary"
              size="small"
              :loading="isSubmitting"
              :disabled="!eventForm.title.trim()"
              @click="saveEvent"
            >
              {{ isEditDialogOpen ? 'Lưu thay đổi' : 'Thêm sự kiện' }}
            </VBtn>
          </div>
        </VCardActions>
      </VCard>
    </VDialog>

    <!-- Modal Xác nhận xóa sự kiện -->
    <VDialog v-model="isDeleteConfirmOpen" max-width="380">
      <VCard class="pa-4 text-center rounded-lg">
        <VIcon icon="ri-error-warning-line" size="40" color="error" class="mb-2" />
        <h3 class="text-subtitle-1 font-weight-bold mb-1">Xác nhận xóa sự kiện?</h3>
        <p class="text-caption text-medium-emphasis mb-3">
          Sự kiện này sẽ bị xóa khỏi lịch và thông báo đến người tham gia.
        </p>
        <div class="d-flex justify-center gap-2">
          <VBtn variant="outlined" color="secondary" size="small" @click="isDeleteConfirmOpen = false">
            Hủy
          </VBtn>
          <VBtn color="error" size="small" :loading="isSubmitting" @click="confirmDeleteEvent">
            Xác nhận xóa
          </VBtn>
        </div>
      </VCard>
    </VDialog>
  </div>
</template>

<style scoped lang="scss">
.calendar-app-wrapper {
  height: calc(100vh - 128px);
  min-height: 520px;
}

.calendar-main-card {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: 10px;
}

.calendar-layout-container {
  height: 100%;
  overflow: hidden;
}

/* ==================== SIDEBAR ==================== */
.calendar-sidebar {
  width: 240px;
  min-width: 240px;
  border-right: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  background-color: rgb(var(--v-theme-surface));
  overflow-y: auto;
}

.mini-grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 1px;
  text-align: center;
}

.mini-header-cell {
  font-size: 10px;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.4);
  padding: 2px 0;
}

.mini-day-cell {
  font-size: 11px;
  padding: 2px 0;
  cursor: pointer;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 1;
  transition: all 0.15s ease;

  &:hover {
    background-color: rgba(var(--v-theme-primary), 0.1);
  }

  &.other-month {
    opacity: 0.3;
  }

  &.is-today {
    background-color: rgb(var(--v-theme-primary));
    color: #ffffff;
    font-weight: bold;
  }

  &.has-events:not(.is-today) {
    font-weight: bold;
    color: rgb(var(--v-theme-primary));
  }
}

.color-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  display: inline-block;
  flex-shrink: 0;
}

/* ==================== MONTH VIEW (COMPACT GRID) ==================== */
.month-view {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow-y: auto;
}

.month-weekdays-row {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  background-color: rgba(var(--v-theme-on-surface), 0.02);
}

.weekday-header-cell {
  padding: 6px 4px;
  text-align: center;
  font-weight: 600;
  font-size: 11.5px;
  color: rgba(var(--v-theme-on-surface), 0.7);
  border-right: 1px solid rgba(var(--v-border-color), 0.05);

  &:last-child {
    border-right: none;
  }
}

.month-grid-cells {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  grid-auto-rows: minmax(68px, 1fr);
  flex-grow: 1;
}

.month-cell {
  border-right: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  padding: 4px;
  display: flex;
  flex-direction: column;
  background-color: rgb(var(--v-theme-surface));
  cursor: pointer;
  transition: background-color 0.15s ease;
  min-width: 0;
  overflow: hidden;

  &:nth-child(7n) {
    border-right: none;
  }

  &:hover {
    background-color: rgba(var(--v-theme-primary), 0.03);
  }

  &.other-month {
    background-color: rgba(var(--v-theme-on-surface), 0.02);
    .day-number {
      opacity: 0.35;
    }
  }

  .day-number {
    font-size: 11px;
    font-weight: 500;
    width: 20px;
    height: 20px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    flex-shrink: 0;

    &.today-badge {
      background-color: rgb(var(--v-theme-primary));
      color: #ffffff;
      font-weight: bold;
    }
  }

  .cell-events {
    margin-top: 2px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    overflow: hidden;
  }
}

.event-pill {
  font-size: 10px;
  padding: 1px 4px;
  border-radius: 3px;
  border-left-width: 3px;
  border-left-style: solid;
  cursor: pointer;
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  display: flex;
  align-items: center;
  min-width: 0;
  max-width: 100%;
  transition: transform 0.1s ease;

  &:hover {
    transform: translateY(-1px);
    filter: brightness(0.95);
  }

  .event-time {
    flex-shrink: 0;
    font-size: 9.5px;
  }

  .event-title {
    flex: 1 1 0;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

/* ==================== WEEK VIEW ==================== */
.week-time-col-header {
  width: 56px;
  min-width: 56px;
}

.week-time-label {
  width: 56px;
  min-width: 56px;
}

.week-time-slot {
  min-height: 40px;
  cursor: pointer;
  min-width: 0;
  overflow: hidden;

  &:hover {
    background-color: rgba(var(--v-theme-primary), 0.02);
  }
}

.week-event-card {
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
  transition: transform 0.15s ease;
  min-width: 0;
  overflow: hidden;

  &:hover {
    transform: translateY(-1px);
  }

  .text-truncate {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

/* ==================== DAY / LIST VIEW ==================== */
.event-color-strip {
  width: 5px;
  border-top-left-radius: 8px;
  border-bottom-left-radius: 8px;
}

.event-indicator {
  width: 3px;
  height: 30px;
  border-radius: 3px;
}

.cursor-pointer {
  cursor: pointer;
}

.gap-1 {
  gap: 4px;
}
.gap-2 {
  gap: 8px;
}
.gap-3 {
  gap: 12px;
}

/* ==================== CALENDAR VIEW TOGGLE BUTTONS ==================== */
.calendar-view-toggle {
  display: inline-flex !important;
  flex-shrink: 0 !important;
  border-radius: 6px !important;
  overflow: hidden !important;
  border: 1px solid rgba(var(--v-theme-primary), 0.35) !important;
}

.calendar-view-toggle .view-btn,
.calendar-view-toggle :deep(.v-btn) {
  min-width: 68px !important;
  height: 32px !important;
  padding: 0 8px !important;
  font-size: 0.8125rem !important;
  font-weight: 500 !important;
  text-transform: none !important;
  letter-spacing: normal !important;
  white-space: nowrap !important;
  flex-shrink: 0 !important;
}

.calendar-view-toggle :deep(.v-btn__content) {
  white-space: nowrap !important;
  overflow: visible !important;
  text-overflow: clip !important;
}

/* ==================== FORM LABELS & PICKUP CALENDAR ==================== */
.form-field-label {
  font-size: 0.8125rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.85);
  margin-bottom: 5px;
  display: block;
}

.time-block {
  background-color: rgba(var(--v-theme-on-surface), 0.02);
  border-color: rgba(var(--v-theme-on-surface), 0.1) !important;
}

.picker-calendar-card {
  user-select: none;
}

.form-mini-calendar {
  user-select: none;
}

.column-panel {
  background-color: rgba(var(--v-theme-on-surface), 0.02);
  border-color: rgba(var(--v-theme-on-surface), 0.1) !important;
}

.mini-day-cell.is-selected {
  background-color: rgb(var(--v-theme-primary)) !important;
  color: #ffffff !important;
  font-weight: bold;
}

.mini-day-cell.is-past {
  opacity: 0.35;
  text-decoration: line-through;
  cursor: not-allowed;
}

.mini-day-cell.is-past:hover {
  background-color: rgba(var(--v-theme-error), 0.08) !important;
  color: rgb(var(--v-theme-error)) !important;
}
</style>
