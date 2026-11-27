<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/useAuthStore'
import {
  useCrmStore,
  type Customer,
  type KanbanCard,
  type CrmDeal,
  type CustomerContact,
} from '@/stores/useCrmStore'

const route = useRoute()
const router = useRouter()
const crmStore = useCrmStore()
const authStore = useAuthStore()

// Kiểm tra quyền Admin / Quản trị để phân luồng xem All hoặc Cá nhân trên Kanban
const isAdminUser = computed(() => {
  const role = (authStore.user?.role || '').toUpperCase()
  return ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'DEPT_MANAGER', 'HR_MANAGER'].includes(role)
})

// Tabs điều hướng chính trong CRM (Docs/crm.md)
const activeTab = ref<'leads' | 'customers' | 'deals' | 'kanban' | 'activities'>('leads')

// Đồng bộ với URL path (/crm/leads, /crm/customers, /crm/kanban, /crm/deals) hoặc URL query (?tab=leads...)
const syncTabFromRoute = () => {
  const p = route.path
  const t = route.query.tab

  if (p.includes('/leads') || t === 'leads') {
    activeTab.value = 'leads'
  } else if (p.includes('/kanban') || t === 'kanban') {
    activeTab.value = 'kanban'
  } else if (p.includes('/deals') || t === 'deals') {
    activeTab.value = 'deals'
  } else if (p.includes('/activities') || t === 'activities') {
    activeTab.value = 'activities'
  } else if (p.includes('/customers') || t === 'customers') {
    activeTab.value = 'customers'
  } else {
    activeTab.value = 'leads'
  }
}

watch(() => [route.path, route.query.tab], () => {
  syncTabFromRoute()
})

const switchTab = (tabName: 'leads' | 'customers' | 'deals' | 'kanban' | 'activities') => {
  activeTab.value = tabName
  router.replace({ path: `/crm/${tabName}`, query: route.query })
}

watch(() => crmStore.filterCustomerId, (newCustId) => {
  crmStore.fetchKanban(newCustId, crmStore.kanbanScope)
})

onMounted(async () => {
  syncTabFromRoute()

  await Promise.all([
    crmStore.fetchStats(),
    crmStore.fetchLeads(),
    crmStore.fetchCustomers(),
    crmStore.fetchKanban(),
    crmStore.fetchDeals(),
    crmStore.fetchActivities(),
    crmStore.fetchStaff(),
  ])

  crmStore.initSocket()
})

// Định dạng tiền tệ VND
const formatMoney = (val?: number) => {
  if (!val) return '0 ₫'
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(val)
}

// Định dạng ngày
const formatDate = (d?: string) => {
  if (!d) return '--'
  try {
    return new Date(d).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })
  } catch {
    return '--'
  }
}

// ----------------------------------------------------------------------------
// NẠP DỮ LIỆU MẪU CRM (RESET SEED DATA)
// ----------------------------------------------------------------------------
const isResettingSeed = ref(false)
const handleResetSeedData = async () => {
  if (confirm('Bạn có chắc chắn muốn nạp lại bộ dữ liệu mẫu CRM phong phú (7 doanh nghiệp, hợp đồng, thẻ Kanban và nhật ký CSKH)?')) {
    isResettingSeed.value = true
    try {
      await crmStore.resetSeedData()
      alert('Đã nạp thành công toàn bộ dữ liệu mẫu CRM!')
    } catch (err: any) {
      alert(err.message || 'Lỗi nạp dữ liệu mẫu')
    } finally {
      isResettingSeed.value = false
    }
  }
}

// ----------------------------------------------------------------------------
// MODAL ĐỔ DỮ LIỆU KHÁCH HÀNG SANG KANBAN (PUSH CUSTOMER TO KANBAN)
// ----------------------------------------------------------------------------
const isPushModalOpen = ref(false)
const pushingCustomer = ref<Customer | null>(null)
const selectedTemplateId = ref<string>('license')

interface QuickTemplate {
  id: string
  name: string
  icon: string
  title: string
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'
  getDesc: (c: Customer) => string
  checklists: string[]
}

const quickTemplates: QuickTemplate[] = [
  {
    id: 'license',
    name: 'Cấp phát & Kích hoạt License',
    icon: 'ri-key-2-line',
    title: 'Kích hoạt bản quyền License Pool cho khách hàng',
    priority: 'URGENT',
    getDesc: (c: Customer) => `Xuất key từ Pool và kích hoạt bản quyền số cho ${c.companyName} (${c.code}). Người tiếp nhận: ${c.contactName || '--'} (ĐT: ${c.phone || '--'}). Địa chỉ: ${c.address || '--'}.`,
    checklists: [
      'Kiểm tra chủng loại License trong Pool Key',
      'Cấp phát key và kích hoạt cho máy khách',
      'Đối soát khớp yêu cầu & Ký biên bản bàn giao bản quyền',
    ],
  },
  {
    id: 'setup',
    name: 'Khảo sát & Cài đặt hệ thống',
    icon: 'ri-server-line',
    title: 'Khảo sát hạ tầng & Cài đặt phần mềm DatVietSo',
    priority: 'HIGH',
    getDesc: (c: Customer) => `Khảo sát máy chủ và cấu hình phần mềm nội bộ cho ${c.companyName} (${c.code}). Ngành nghề: ${c.industry || '--'}.`,
    checklists: [
      'Lấy thông số phần cứng CPU, RAM, OS Server',
      'Mở port và cấu hình kết nối mạng nội bộ',
      'Cài đặt phiên bản mới nhất và kiểm thử vận hành',
    ],
  },
  {
    id: 'training',
    name: 'Đào tạo & Bàn giao HDSD',
    icon: 'ri-book-open-line',
    title: 'Tập huấn sử dụng & Chuyển giao tài liệu kỹ thuật',
    priority: 'MEDIUM',
    getDesc: (c: Customer) => `Tổ chức buổi đào tạo nghiệp vụ cho cán bộ phụ trách của ${c.companyName}. Đầu mối liên hệ: ${c.contactName || '--'}.`,
    checklists: [
      'Gửi tài liệu HDSD và video bài giảng qua email',
      'Tổ chức buổi đào tạo trực tiếp / trực tuyến',
      'Xác nhận nghiệm thu đào tạo từ khách hàng',
    ],
  },
  {
    id: 'contract',
    name: 'Đàm phán & Ký kết hợp đồng',
    icon: 'ri-file-text-line',
    title: 'Đối soát điều khoản & Chốt hợp đồng kinh doanh',
    priority: 'HIGH',
    getDesc: (c: Customer) => `Thương thảo điều khoản hợp đồng và chính sách bảo hành với ban giám đốc ${c.companyName}.`,
    checklists: [
      'Soạn thảo phụ lục kỹ thuật & cam kết SLA',
      'Gửi báo giá chính thức cho phòng Mua hàng',
      'Ký số hợp đồng và kích hoạt hồ sơ VIP',
    ],
  },
]

const pushForm = ref<{
  title: string
  description: string
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'
  columnId: string
  dueDate: string
  assignees: string[]
  checklists: { title: string; isCompleted: boolean }[]
}>({
  title: '',
  description: '',
  priority: 'HIGH',
  columnId: '',
  dueDate: '',
  assignees: [],
  checklists: [],
})

const applyTemplate = (tplId: string) => {
  selectedTemplateId.value = tplId
  const tpl = quickTemplates.find(t => t.id === tplId)
  if (!tpl || !pushingCustomer.value) return

  pushForm.value.title = `${tpl.title}: ${pushingCustomer.value.companyName}`
  pushForm.value.description = tpl.getDesc(pushingCustomer.value)
  pushForm.value.priority = tpl.priority
  pushForm.value.checklists = tpl.checklists.map(c => ({ title: c, isCompleted: false }))
}

const openPushModal = (cust: Customer) => {
  pushingCustomer.value = cust
  const defaultCol = crmStore.kanbanColumns[0]?._id || ''
  pushForm.value = {
    title: '',
    description: '',
    priority: cust.customerTier === 'VIP' ? 'URGENT' : cust.customerTier === 'GOLD' ? 'HIGH' : 'MEDIUM',
    columnId: defaultCol,
    dueDate: new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0],
    assignees: crmStore.staffList.length > 0 ? [crmStore.staffList[0].id] : [],
    checklists: [],
  }
  applyTemplate('license')
  isPushModalOpen.value = true
}

const isPushing = ref(false)
const submitPushToKanban = async () => {
  if (!pushingCustomer.value?._id) return
  if (!pushForm.value.title.trim()) {
    alert('Vui lòng nhập tiêu đề công việc Kanban')
    return
  }

  isPushing.value = true
  try {
    const selectedStaff = crmStore.staffList.filter(s => pushForm.value.assignees.includes(s.id))
    const assigneesPayload = selectedStaff.map(s => ({
      userId: s.id,
      name: s.name,
      avatar: s.avatar || '',
    }))

    const payload = {
      title: pushForm.value.title.trim(),
      description: pushForm.value.description.trim(),
      columnId: pushForm.value.columnId,
      priority: pushForm.value.priority,
      dueDate: pushForm.value.dueDate || null,
      assignees: assigneesPayload,
      checklists: pushForm.value.checklists.filter(c => c.title.trim()),
    }

    await crmStore.pushCustomerToKanban(pushingCustomer.value._id, payload)
    isPushModalOpen.value = false

    // Lọc theo khách hàng này và chuyển sang tab Kanban
    crmStore.filterCustomerId = pushingCustomer.value._id
    switchTab('kanban')
  } catch (err: any) {
    alert(err.message || 'Lỗi khi đổ dữ liệu sang Kanban')
  } finally {
    isPushing.value = false
  }
}

// ----------------------------------------------------------------------------
// MODAL KHÁCH HÀNG (Tạo & Sửa)
// ----------------------------------------------------------------------------
const isCustomerModalOpen = ref(false)
const isEditCustomer = ref(false)
const customerForm = ref<Partial<Customer>>({
  code: '',
  companyName: '',
  contactName: '',
  email: '',
  phone: '',
  taxCode: '',
  address: '',
  website: '',
  industry: '',
  customerType: 'ENTERPRISE',
  customerTier: 'STANDARD',
  assignedTo: '',
  status: 'ACTIVE',
  contacts: [],
})

const openAddCustomer = () => {
  isEditCustomer.value = false
  customerForm.value = {
    code: '',
    companyName: '',
    contactName: '',
    email: '',
    phone: '',
    taxCode: '',
    address: '',
    website: '',
    industry: '',
    customerType: 'ENTERPRISE',
    customerTier: 'STANDARD',
    assignedTo: crmStore.staffList[0]?.id || '',
    status: 'ACTIVE',
    contacts: [{ fullName: '', position: 'Đại diện kinh doanh', phone: '', email: '', isPrimary: true }],
  }
  isCustomerModalOpen.value = true
}

const openEditCustomer = (cust: Customer) => {
  isEditCustomer.value = true
  customerForm.value = JSON.parse(JSON.stringify(cust))
  if (!customerForm.value.contacts || customerForm.value.contacts.length === 0) {
    customerForm.value.contacts = [{ fullName: '', position: '', phone: '', email: '', isPrimary: true }]
  }
  isCustomerModalOpen.value = true
}

const addContactRow = () => {
  if (!customerForm.value.contacts) customerForm.value.contacts = []
  customerForm.value.contacts.push({ fullName: '', position: '', phone: '', email: '', isPrimary: false })
}

const removeContactRow = (idx: number) => {
  if (customerForm.value.contacts && customerForm.value.contacts.length > 1) {
    customerForm.value.contacts.splice(idx, 1)
  }
}

const isSavingCustomer = ref(false)
const saveCustomer = async () => {
  if (!customerForm.value.companyName?.trim()) {
    alert('Vui lòng nhập tên công ty/khách hàng')
    return
  }
  isSavingCustomer.value = true
  try {
    if (isEditCustomer.value && customerForm.value._id) {
      await crmStore.updateCustomer(customerForm.value._id, customerForm.value)
    } else {
      await crmStore.createCustomer(customerForm.value)
    }
    isCustomerModalOpen.value = false
  } catch (err: any) {
    alert(err.message || 'Lỗi lưu khách hàng')
  } finally {
    isSavingCustomer.value = false
  }
}

// ----------------------------------------------------------------------------
// MODAL CHI TIẾT KHÁCH HÀNG (Detail Profile)
// ----------------------------------------------------------------------------
const isDetailModalOpen = ref(false)
const detailTab = ref<'info' | 'tasks' | 'deals' | 'activities'>('info')
const viewingCustomer = computed(() => crmStore.selectedCustomer)

const openCustomerDetail = async (cust: Customer) => {
  if (!cust._id) return
  await crmStore.fetchCustomerById(cust._id)
  detailTab.value = 'info'
  isDetailModalOpen.value = true
}

const deleteCustomerConfirm = async (cust: Customer) => {
  if (!cust._id) return
  if (confirm(`Bạn có chắc chắn muốn xóa khách hàng "${cust.companyName}" (${cust.code})?`)) {
    try {
      await crmStore.deleteCustomer(cust._id)
    } catch (err: any) {
      alert(err.message || 'Lỗi khi xóa khách hàng')
    }
  }
}

// ----------------------------------------------------------------------------
// MODAL THẺ KANBAN (Tạo & Sửa)
// ----------------------------------------------------------------------------
const isCardModalOpen = ref(false)
const isEditCard = ref(false)

// ----------------------------------------------------------------------------
// MODAL XEM CHI TIẾT THẺ KANBAN
// ----------------------------------------------------------------------------
const isCardDetailOpen = ref(false)
const viewingCard = ref<KanbanCard | null>(null)
const openCardDetail = (card: KanbanCard) => {
  viewingCard.value = card
  isCardDetailOpen.value = true
}

const cardForm = ref<{
  _id?: string
  title: string
  description: string
  customerId: string
  columnId: string
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'
  dueDate: string
  assignees: string[]
  checklists: { _id?: string; title: string; isCompleted: boolean }[]
}>({
  title: '',
  description: '',
  customerId: '',
  columnId: '',
  priority: 'MEDIUM',
  dueDate: '',
  assignees: [],
  checklists: [],
})

const openAddCard = (preselectedCustomerId?: string, colId?: string) => {
  isEditCard.value = false
  const defaultCol = colId || crmStore.kanbanColumns[0]?._id || ''
  cardForm.value = {
    title: '',
    description: '',
    customerId: preselectedCustomerId || (crmStore.customers[0]?._id || ''),
    columnId: defaultCol,
    priority: 'MEDIUM',
    dueDate: new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0],
    assignees: crmStore.staffList.length > 0 ? [crmStore.staffList[0].id] : [],
    checklists: [{ title: '', isCompleted: false }],
  }
  isCardModalOpen.value = true
}

const openEditCard = (card: KanbanCard) => {
  isEditCard.value = true
  cardForm.value = {
    _id: card._id,
    title: card.title,
    description: card.description || '',
    customerId: card.customerId || '',
    columnId: card.columnId,
    priority: card.priority,
    dueDate: card.dueDate ? new Date(card.dueDate).toISOString().split('T')[0] : '',
    assignees: card.assignees ? card.assignees.map(a => String(a.userId)) : [],
    checklists: card.checklists ? JSON.parse(JSON.stringify(card.checklists)) : [],
  }
  isCardModalOpen.value = true
}

const addChecklistRow = () => {
  cardForm.value.checklists.push({ title: '', isCompleted: false })
}

const removeChecklistRow = (idx: number) => {
  cardForm.value.checklists.splice(idx, 1)
}

const isSavingCard = ref(false)
const saveCard = async () => {
  if (!cardForm.value.title.trim()) {
    alert('Vui lòng nhập tiêu đề công việc')
    return
  }
  isSavingCard.value = true
  try {
    const selectedStaff = crmStore.staffList.filter(s => cardForm.value.assignees.includes(s.id))
    const assigneesPayload = selectedStaff.map(s => ({
      userId: s.id,
      name: s.name,
      avatar: s.avatar || '',
    }))

    const validChecklists = cardForm.value.checklists.filter(c => c.title.trim())

    const payload: any = {
      title: cardForm.value.title.trim(),
      description: cardForm.value.description.trim(),
      customerId: cardForm.value.customerId || null,
      columnId: cardForm.value.columnId,
      priority: cardForm.value.priority,
      dueDate: cardForm.value.dueDate || null,
      assignees: assigneesPayload,
      checklists: validChecklists,
    }

    if (isEditCard.value && cardForm.value._id) {
      await crmStore.updateKanbanCard(cardForm.value._id, payload)
    } else {
      await crmStore.createKanbanCard(payload)
    }
    isCardModalOpen.value = false
  } catch (err: any) {
    alert(err.message || 'Lỗi lưu thẻ công việc')
  } finally {
    isSavingCard.value = false
  }
}

const moveCardToColumn = async (card: KanbanCard, targetColId: string) => {
  if (!card._id || card.columnId === targetColId) return
  try {
    await crmStore.moveKanbanCard(card._id, targetColId)
  } catch (err: any) {
    alert(err.message || 'Lỗi di chuyển thẻ')
  }
}

// ----------------------------------------------------------------------------
// KANBAN DRAG & DROP (KÉO THẢ NHƯ TRELLO)
// ----------------------------------------------------------------------------
const draggedCard = ref<KanbanCard | null>(null)
const activeDropColId = ref<string | null>(null)
const isDragging = ref(false)

const onDragStartCard = (e: DragEvent, card: KanbanCard) => {
  draggedCard.value = card
  isDragging.value = true
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.dropEffect = 'move'
    e.dataTransfer.setData('text/plain', card._id || '')
  }
}

const onDragOverColumn = (colId: string) => {
  if (isDragging.value && activeDropColId.value !== colId) {
    activeDropColId.value = colId
  }
}

const onDragEnterColumn = (colId: string) => {
  if (isDragging.value) {
    activeDropColId.value = colId
  }
}

const onDragLeaveColumn = (e: DragEvent, colId: string) => {
  const currentTarget = e.currentTarget as HTMLElement | null
  const relatedTarget = e.relatedTarget as HTMLElement | null
  if (currentTarget && relatedTarget && currentTarget.contains(relatedTarget)) {
    return
  }
  if (activeDropColId.value === colId) {
    activeDropColId.value = null
  }
}

const onDropCardOnColumn = async (colId: string) => {
  if (!draggedCard.value || !draggedCard.value._id) {
    activeDropColId.value = null
    isDragging.value = false
    return
  }

  const cardToMove = draggedCard.value
  const targetColId = colId
  activeDropColId.value = null
  isDragging.value = false
  draggedCard.value = null

  if (cardToMove.columnId !== targetColId) {
    await moveCardToColumn(cardToMove, targetColId)
  }
}

const onDragEndCard = () => {
  draggedCard.value = null
  activeDropColId.value = null
  isDragging.value = false
}

const deleteCardConfirm = async (card: KanbanCard) => {
  if (!card._id) return
  if (confirm(`Bạn có chắc muốn xóa thẻ "${card.title}"?`)) {
    try {
      await crmStore.deleteKanbanCard(card._id)
    } catch (err: any) {
      alert(err.message || 'Lỗi xóa thẻ')
    }
  }
}

// ----------------------------------------------------------------------------
// MODAL & CHI TIẾT DEAL (CƠ HỘI / HỢP ĐỒNG)
// ----------------------------------------------------------------------------
const isDealDetailOpen = ref(false)
const viewingDeal = ref<CrmDeal | null>(null)

const openDealDetail = (deal: CrmDeal) => {
  viewingDeal.value = deal
  isDealDetailOpen.value = true
}

const isDealModalOpen = ref(false)
const isEditDeal = ref(false)
const dealForm = ref<{
  _id?: string
  customerId: string
  dealName: string
  dealValue: number
  pipelineStage: 'DISCOVERY' | 'PROPOSAL' | 'NEGOTIATION' | 'WON' | 'LOST'
  probability: number
  expectedCloseDate: string
  note: string
}>({
  customerId: '',
  dealName: '',
  dealValue: 0,
  pipelineStage: 'DISCOVERY',
  probability: 50,
  expectedCloseDate: '',
  note: '',
})

const openAddDeal = (customerId?: string) => {
  isEditDeal.value = false
  dealForm.value = {
    customerId: customerId || (crmStore.customers[0]?._id || ''),
    dealName: '',
    dealValue: 100000000,
    pipelineStage: 'PROPOSAL',
    probability: 60,
    expectedCloseDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
    note: '',
  }
  isDealModalOpen.value = true
}

const openEditDeal = (deal: CrmDeal) => {
  isEditDeal.value = true
  dealForm.value = {
    _id: deal._id,
    customerId: deal.customerId || (crmStore.customers[0]?._id || ''),
    dealName: deal.dealName,
    dealValue: deal.dealValue || 0,
    pipelineStage: deal.pipelineStage,
    probability: deal.probability || 50,
    expectedCloseDate: deal.expectedCloseDate ? new Date(deal.expectedCloseDate).toISOString().split('T')[0] : '',
    note: deal.note || '',
  }
  isDealModalOpen.value = true
}

const saveDeal = async () => {
  if (!dealForm.value.dealName.trim()) {
    alert('Vui lòng nhập tên hợp đồng/cơ hội')
    return
  }
  try {
    if (isEditDeal.value && dealForm.value._id) {
      const updated = await crmStore.updateDeal(dealForm.value._id, dealForm.value)
      if (viewingDeal.value && viewingDeal.value._id === dealForm.value._id) {
        viewingDeal.value = { ...viewingDeal.value, ...updated }
      }
    } else {
      await crmStore.createDeal(dealForm.value)
    }
    isDealModalOpen.value = false
  } catch (err: any) {
    alert(err.message || 'Lỗi lưu hợp đồng')
  }
}

const updateDealStage = async (deal: CrmDeal, newStage: 'DISCOVERY' | 'PROPOSAL' | 'NEGOTIATION' | 'WON' | 'LOST') => {
  if (!deal._id) return
  try {
    const updated = await crmStore.updateDeal(deal._id, { pipelineStage: newStage })
    if (viewingDeal.value && viewingDeal.value._id === deal._id) {
      viewingDeal.value.pipelineStage = newStage
    }
  } catch (err: any) {
    alert(err.message || 'Lỗi cập nhật giai đoạn')
  }
}

const deleteDealConfirm = async (deal: CrmDeal) => {
  if (!deal._id) return
  if (confirm(`Bạn có chắc muốn xóa cơ hội/hợp đồng "${deal.dealName}"?`)) {
    try {
      await crmStore.deleteDeal(deal._id)
      if (viewingDeal.value && viewingDeal.value._id === deal._id) {
        isDealDetailOpen.value = false
        viewingDeal.value = null
      }
    } catch (err: any) {
      alert(err.message || 'Lỗi xóa cơ hội')
    }
  }
}

const createKanbanFromDeal = (deal: CrmDeal) => {
  isDealDetailOpen.value = false
  openAddCard(deal.customerId)
  cardForm.value.title = `Triển khai: ${deal.dealName}`
  cardForm.value.description = `Công việc sinh tự động từ hợp đồng ${deal.dealName} (Giá trị: ${formatMoney(deal.dealValue)})\nGhi chú: ${deal.note || 'Không có'}`
}

// ----------------------------------------------------------------------------
// MODAL THÊM NHẬT KÝ HOẠT ĐỘNG
// ----------------------------------------------------------------------------
const isActivityModalOpen = ref(false)
const actForm = ref({
  customerId: '',
  activityType: 'CALL' as any,
  title: '',
  description: '',
  scheduledAt: '',
})

const openAddActivity = (customerId?: string) => {
  actForm.value = {
    customerId: customerId || (crmStore.customers[0]?._id || ''),
    activityType: 'CALL',
    title: '',
    description: '',
    scheduledAt: new Date().toISOString().split('T')[0],
  }
  isActivityModalOpen.value = true
}

const saveActivity = async () => {
  if (!actForm.value.title.trim()) {
    alert('Vui lòng nhập tiêu đề hoạt động')
    return
  }
  try {
    await crmStore.createActivity(actForm.value)
    isActivityModalOpen.value = false
  } catch (err: any) {
    alert(err.message || 'Lỗi ghi nhật ký')
  }
}

// Danh sách khách hàng bảo đảm không trùng lặp _id
const uniqueCustomers = computed(() => {
  const map = new Map<string, Customer>()
  for (const c of crmStore.customers) {
    if (c && c._id) {
      map.set(String(c._id), c)
    }
  }
  return Array.from(map.values())
})

// Lọc Kanban theo khách hàng & phạm vi phân quyền (Tất cả vs Cá nhân)
const filteredKanbanCards = computed(() => {
  const map = new Map<string, KanbanCard>()
  for (const c of crmStore.kanbanCards) {
    if (c && c._id) {
      map.set(String(c._id), c)
    }
  }
  let uniqueCards = Array.from(map.values())

  // Lọc theo khách hàng nếu người dùng chọn cụ thể
  if (crmStore.filterCustomerId !== 'ALL') {
    uniqueCards = uniqueCards.filter(c => String(c.customerId) === String(crmStore.filterCustomerId))
  }

  // Lọc theo phạm vi cá nhân (nếu scope là 'me' hoặc người dùng không có quyền xem all)
  if (crmStore.kanbanScope === 'me' && authStore.user) {
    const myId = String(authStore.user.id || authStore.user.employee_id || '')
    const myCode = authStore.user.employee_code || ''
    const myName = (authStore.user.full_name || '').toLowerCase().trim()

    uniqueCards = uniqueCards.filter(c => {
      // 1. Kiểm tra trong danh sách người được phân công (assignees)
      const isAssigned = (c.assignees || []).some(a => {
        if (a.userId && (String(a.userId) === myId || String(a.userId) === myCode)) return true
        if (a.name && myName && a.name.toLowerCase().trim() === myName) return true
        return false
      })
      if (isAssigned) return true

      // 2. Thẻ do chính cá nhân tạo
      if ((c as any).createdBy && (String((c as any).createdBy) === myId || String((c as any).createdBy) === myCode)) {
        return true
      }

      return false
    })
  }

  return uniqueCards
})

const getCardsForColumn = (columnId: string) => {
  return filteredKanbanCards.value.filter(c => c.columnId === columnId)
}

// Helper màu sắc
const getTierColor = (tier: string) => {
  switch (tier) {
    case 'VIP': return 'error'
    case 'GOLD': return 'warning'
    case 'SILVER': return 'info'
    default: return 'secondary'
  }
}

const getPriorityColor = (p: string) => {
  switch (p) {
    case 'URGENT': return 'error'
    case 'HIGH': return 'warning'
    case 'MEDIUM': return 'info'
    default: return 'success'
  }
}

const getPriorityText = (p: string) => {
  switch (p) {
    case 'URGENT': return 'Khẩn cấp'
    case 'HIGH': return 'Ưu tiên cao'
    case 'MEDIUM': return 'Trung bình'
    default: return 'Thấp'
  }
}

const getStageColor = (s: string) => {
  switch (s) {
    case 'WON': return 'success'
    case 'LOST': return 'error'
    case 'NEGOTIATION': return 'warning'
    case 'PROPOSAL': return 'primary'
    default: return 'secondary'
  }
}

const getStageText = (s: string) => {
  switch (s) {
    case 'DISCOVERY': return 'Khảo sát / Tiếp cận'
    case 'PROPOSAL': return 'Báo giá / Đề xuất'
    case 'NEGOTIATION': return 'Đàm phán hợp đồng'
    case 'WON': return 'Đã ký kết (Won)'
    case 'LOST': return 'Thất bại (Lost)'
    default: return s
  }
}

const getColumnTitle = (colId: string) => {
  const col = crmStore.kanbanColumns.find(c => c._id === colId)
  return col ? col.title : 'Chưa phân cột'
}

const getColumnColor = (colId: string) => {
  const col = crmStore.kanbanColumns.find(c => c._id === colId)
  return col ? col.color : 'grey'
}

// ============================================================================
// KHÁCH TIỀM NĂNG (LEADS) - Docs/crm.md 3.1 & 4.1
// ============================================================================
const isLeadModalOpen = ref(false)
const isEditLead = ref(false)
const isLeadSubmitting = ref(false)
const leadForm = ref<any>({
  fullName: '',
  company: '',
  email: '',
  phone: '',
  jobTitle: '',
  source: 'WEBSITE',
  estimatedBudget: 0,
  assignedTo: '',
  note: '',
})

const getLeadStatusColor = (status: string) => {
  switch (status) {
    case 'NEW': return 'info'
    case 'CONTACTED': return 'primary'
    case 'QUALIFIED': return 'warning'
    case 'DISQUALIFIED': return 'error'
    case 'CONVERTED': return 'success'
    default: return 'secondary'
  }
}

const getLeadStatusText = (status: string) => {
  switch (status) {
    case 'NEW': return 'Mới tiếp nhận'
    case 'CONTACTED': return 'Đã tiếp cận'
    case 'QUALIFIED': return 'Đủ điều kiện'
    case 'DISQUALIFIED': return 'Không đạt'
    case 'CONVERTED': return 'Đã chuyển đổi'
    default: return status
  }
}

const getLeadSourceText = (source: string) => {
  switch (source) {
    case 'WEBSITE': return 'Website'
    case 'FACEBOOK': return 'Mạng xã hội'
    case 'GOOGLE_ADS': return 'Google Ads'
    case 'REFERRAL': return 'Giới thiệu'
    case 'EVENT': return 'Hội thảo / Sự kiện'
    case 'COLD_CALL': return 'Telesales'
    default: return 'Khác'
  }
}

const openAddLead = () => {
  isEditLead.value = false
  leadForm.value = {
    fullName: '',
    company: '',
    email: '',
    phone: '',
    jobTitle: '',
    source: 'WEBSITE',
    estimatedBudget: 0,
    assignedTo: crmStore.staffList[0]?.id || '',
    note: '',
  }
  isLeadModalOpen.value = true
}

const openEditLead = (lead: any) => {
  if (lead.isConverted) {
    alert('Lead đã chuyển đổi thành công sang khách hàng, không thể chỉnh sửa trực tiếp.')
    return
  }
  isEditLead.value = true
  leadForm.value = {
    _id: lead._id,
    fullName: lead.fullName,
    company: lead.company || '',
    email: lead.email || '',
    phone: lead.phone || '',
    jobTitle: lead.jobTitle || '',
    source: lead.source || 'OTHER',
    estimatedBudget: Number(lead.estimatedBudget) || 0,
    assignedTo: lead.assignedUser?._id || lead.assignedTo || '',
    note: lead.note || '',
  }
  isLeadModalOpen.value = true
}

const saveLead = async () => {
  if (!leadForm.value.fullName?.trim()) {
    alert('Vui lòng nhập họ và tên khách tiềm năng')
    return
  }
  isLeadSubmitting.value = true
  try {
    if (isEditLead.value && leadForm.value._id) {
      await crmStore.updateLead(leadForm.value._id, leadForm.value)
    } else {
      await crmStore.createLead(leadForm.value)
    }
    isLeadModalOpen.value = false
  } catch (err: any) {
    alert(err.message || 'Lỗi lưu Lead')
  } finally {
    isLeadSubmitting.value = false
  }
}

const deleteLeadConfirm = async (lead: any) => {
  if (!confirm(`Bạn có chắc chắn muốn xóa khách tiềm năng "${lead.fullName}"?`)) return
  try {
    await crmStore.deleteLead(lead._id)
  } catch (err: any) {
    alert(err.message || 'Lỗi xóa Lead')
  }
}

// Đánh dấu không đạt (Disqualify Lead)
const isDisqualifyModalOpen = ref(false)
const disqualifyingLead = ref<any>(null)
const disqualifyReason = ref('')

const openDisqualifyLead = (lead: any) => {
  disqualifyingLead.value = lead
  disqualifyReason.value = ''
  isDisqualifyModalOpen.value = true
}

const submitDisqualifyLead = async () => {
  if (!disqualifyReason.value.trim()) {
    alert('Vui lòng nhập lý do không đạt yêu cầu theo quy định')
    return
  }
  if (!disqualifyingLead.value?._id) return
  try {
    await crmStore.disqualifyLead(disqualifyingLead.value._id, disqualifyReason.value.trim())
    isDisqualifyModalOpen.value = false
    disqualifyingLead.value = null
  } catch (err: any) {
    alert(err.message || 'Lỗi đánh dấu không đạt')
  }
}

// Chuyển đổi Lead (Convert Lead Core Flow)
const isConvertModalOpen = ref(false)
const convertingLead = ref<any>(null)
const isConverting = ref(false)
const convertForm = ref({
  customerId: '',
  customerName: '',
  dealName: '',
  dealValue: 0,
  expectedCloseDate: '',
})

const openConvertLead = (lead: any) => {
  convertingLead.value = lead
  const estVal = Number(lead.estimatedBudget) || 0
  convertForm.value = {
    customerId: '',
    customerName: lead.company || lead.fullName,
    dealName: `Cơ hội: ${lead.company || lead.fullName}`,
    dealValue: estVal,
    expectedCloseDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
  }
  isConvertModalOpen.value = true
}

const submitConvertLead = async () => {
  if (!convertingLead.value?._id) return
  isConverting.value = true
  try {
    await crmStore.convertLead(convertingLead.value._id, convertForm.value)
    isConvertModalOpen.value = false
    convertingLead.value = null
    // Chuyển sang xem Deals
    switchTab('deals')
  } catch (err: any) {
    alert(err.message || 'Lỗi chuyển đổi Lead')
  } finally {
    isConverting.value = false
  }
}

// ============================================================================
// KANBAN DEAL PIPELINE & STAGE GATE (Docs/crm.md 4.2 & 5.1)
// ============================================================================
const PIPELINE_STAGES = [
  { key: 'DISCOVERY', title: 'Khảo sát / Tiếp cận', color: '#7367F0', probability: 40, icon: 'ri-search-eye-line' },
  { key: 'PROPOSAL', title: 'Báo giá / Đề xuất', color: '#00CFE8', probability: 60, icon: 'ri-file-text-line' },
  { key: 'NEGOTIATION', title: 'Đàm phán hợp đồng', color: '#FF9F43', probability: 80, icon: 'ri-shake-hands-line' },
  { key: 'WON', title: 'Đã ký kết (Won)', color: '#28C76F', probability: 100, icon: 'ri-check-double-line' },
  { key: 'LOST', title: 'Thất bại (Lost)', color: '#EA5455', probability: 0, icon: 'ri-close-circle-line' },
]

const getDealsForStage = (stageKey: string) => {
  return crmStore.deals.filter(d => d.pipelineStage === stageKey)
}

const getStageTotal = (stageKey: string) => {
  const ds = getDealsForStage(stageKey)
  return ds.reduce((sum, d) => sum + (Number(d.dealValue) || 0), 0)
}

const getStageExpectedRevenue = (stageKey: string) => {
  const ds = getDealsForStage(stageKey)
  return ds.reduce((sum, d) => sum + ((Number(d.dealValue) || 0) * (d.probability || 0)) / 100, 0)
}

const isLostReasonModalOpen = ref(false)
const targetDealForStage = ref<any>(null)
const targetStage = ref('')
const lostReasonInput = ref('')

const handleMoveDealStage = async (deal: any, nextStage: string) => {
  if (deal.pipelineStage === nextStage) return
  if (nextStage === 'LOST') {
    targetDealForStage.value = deal
    targetStage.value = nextStage
    lostReasonInput.value = ''
    isLostReasonModalOpen.value = true
    return
  }
  try {
    await crmStore.updateDealStage(String(deal._id), nextStage)
  } catch (err: any) {
    alert(err.message || 'Lỗi cập nhật giai đoạn')
  }
}

const submitLostReason = async () => {
  if (!lostReasonInput.value.trim()) {
    alert('Bắt buộc phải nhập lý do thất bại (Lost Reason) theo quy định')
    return
  }
  if (!targetDealForStage.value?._id) return
  try {
    await crmStore.updateDealStage(
      String(targetDealForStage.value._id),
      'LOST',
      lostReasonInput.value.trim()
    )
    isLostReasonModalOpen.value = false
    targetDealForStage.value = null
  } catch (err: any) {
    alert(err.message || 'Lỗi lưu lý do thua')
  }
}

// Hoàn thành Activity
const isOutcomeModalOpen = ref(false)
const targetActivity = ref<any>(null)
const outcomeInput = ref('')

const openCompleteActivity = (act: any) => {
  targetActivity.value = act
  outcomeInput.value = ''
  isOutcomeModalOpen.value = true
}

const submitCompleteActivity = async () => {
  if (!targetActivity.value?._id) return
  try {
    await crmStore.completeActivity(targetActivity.value._id, outcomeInput.value.trim())
    isOutcomeModalOpen.value = false
    targetActivity.value = null
  } catch (err: any) {
    alert(err.message || 'Lỗi cập nhật hoạt động')
  }
}
</script>

<template>
  <div class="crm-page">
    <!-- Header banner -->
    <v-card class="mb-4 pa-4 rounded-lg elevation-1 bg-surface">
      <div class="d-flex flex-wrap align-center justify-space-between gap-3">
        <div>
          <div class="d-flex align-center gap-2">
            <v-icon icon="ri-customer-service-2-line" size="28" color="primary" />
            <h2 class="text-h6 font-weight-bold mb-0">Quản Lý Khách Hàng (CRM) & Bảng Kanban</h2>
            <v-chip size="x-small" color="primary" variant="flat" class="font-weight-bold">
              Phân hệ Cốt lõi
            </v-chip>
          </div>
        </div>

        <!-- Action buttons -->
        <div class="d-flex align-center gap-2">
          <v-btn
            color="primary"
            prepend-icon="ri-user-add-line"
            size="small"
            elevation="1"
            @click="openAddCustomer"
          >
            Thêm Khách Hàng
          </v-btn>
          <v-btn
            color="secondary"
            variant="tonal"
            prepend-icon="ri-add-line"
            size="small"
            @click="() => openAddCard()"
          >
            Tạo Việc Kanban
          </v-btn>
        </div>
      </div>

      <!-- Overview Stats Cards -->
      <v-row dense class="mt-3">
        <v-col cols="12" sm="6" md="3">
          <v-card variant="tonal" color="primary" class="pa-3 rounded-lg">
            <div class="d-flex align-center justify-space-between">
              <div>
                <span class="text-caption font-weight-medium">Tổng Khách Hàng</span>
                <h3 class="text-h6 font-weight-bold mt-1 mb-0">{{ crmStore.stats.totalCustomers }}</h3>
                <span class="text-caption text-medium-emphasis">{{ crmStore.stats.activeCustomers }} đang hoạt động</span>
              </div>
              <v-avatar color="primary" variant="flat" size="36">
                <v-icon icon="ri-building-line" size="20" color="white" />
              </v-avatar>
            </div>
          </v-card>
        </v-col>

        <v-col cols="12" sm="6" md="3">
          <v-card variant="tonal" color="error" class="pa-3 rounded-lg">
            <div class="d-flex align-center justify-space-between">
              <div>
                <span class="text-caption font-weight-medium">Khách Hàng VIP</span>
                <h3 class="text-h6 font-weight-bold mt-1 mb-0">{{ crmStore.stats.vipCustomers }}</h3>
                <span class="text-caption text-medium-emphasis">Doanh nghiệp trọng điểm</span>
              </div>
              <v-avatar color="error" variant="flat" size="36">
                <v-icon icon="ri-vip-crown-line" size="20" color="white" />
              </v-avatar>
            </div>
          </v-card>
        </v-col>

        <v-col cols="12" sm="6" md="3">
          <v-card variant="tonal" color="success" class="pa-3 rounded-lg">
            <div class="d-flex align-center justify-space-between">
              <div>
                <span class="text-caption font-weight-medium">Giá Trị Deals Đang Xử Lý</span>
                <h3 class="text-subtitle-1 font-weight-bold mt-1 mb-0">{{ formatMoney(crmStore.stats.totalDealValue) }}</h3>
                <span class="text-caption text-medium-emphasis">{{ crmStore.stats.totalDeals }} cơ hội hợp đồng</span>
              </div>
              <v-avatar color="success" variant="flat" size="36">
                <v-icon icon="ri-money-dollar-circle-line" size="20" color="white" />
              </v-avatar>
            </div>
          </v-card>
        </v-col>

        <v-col cols="12" sm="6" md="3">
          <v-card variant="tonal" color="warning" class="pa-3 rounded-lg">
            <div class="d-flex align-center justify-space-between">
              <div>
                <span class="text-caption font-weight-medium">Việc Kanban Triển Khai</span>
                <h3 class="text-h6 font-weight-bold mt-1 mb-0">{{ crmStore.stats.openTasks }}</h3>
                <span class="text-caption text-medium-emphasis">Đã xong {{ crmStore.stats.doneTasks }} / {{ crmStore.stats.totalTasks }} thẻ</span>
              </div>
              <v-avatar color="warning" variant="flat" size="36">
                <v-icon icon="ri-drag-drop-line" size="20" color="white" />
              </v-avatar>
            </div>
          </v-card>
        </v-col>
      </v-row>
    </v-card>

    <!-- ===================================================================== -->
    <!-- TAB 1: DANH SÁCH KHÁCH HÀNG (CUSTOMERS TABLE)                         -->
    <!-- ===================================================================== -->
    <div v-if="activeTab === 'customers'">
      <!-- Filter Bar -->
      <v-card class="pa-3 mb-4 rounded-lg elevation-1">
        <v-row dense align="center">
          <v-col cols="12" md="4">
            <v-text-field
              v-model="crmStore.searchQuery"
              density="compact"
              variant="outlined"
              hide-details
              placeholder="Tìm theo tên công ty, mã KH, số điện thoại, MST..."
              prepend-inner-icon="ri-search-line"
              clearable
              @update:model-value="() => crmStore.fetchCustomers()"
            />
          </v-col>
          <v-col cols="6" md="3">
            <v-select
              v-model="crmStore.filterTier"
              density="compact"
              variant="outlined"
              hide-details
              label="Hạng khách hàng"
              :items="[
                { title: 'Tất cả phân hạng', value: 'ALL' },
                { title: 'Khách VIP', value: 'VIP' },
                { title: 'Khách Vàng (Gold)', value: 'GOLD' },
                { title: 'Khách Bạc (Silver)', value: 'SILVER' },
                { title: 'Khách Tiêu Chuẩn', value: 'STANDARD' },
              ]"
              @update:model-value="() => crmStore.fetchCustomers()"
            />
          </v-col>
          <v-col cols="6" md="3">
            <v-select
              v-model="crmStore.filterStatus"
              density="compact"
              variant="outlined"
              hide-details
              label="Trạng thái"
              :items="[
                { title: 'Tất cả trạng thái', value: 'ALL' },
                { title: 'Đang hoạt động', value: 'ACTIVE' },
                { title: 'Tiềm năng (Prospect)', value: 'PROSPECT' },
                { title: 'Ngừng giao dịch', value: 'INACTIVE' },
              ]"
              @update:model-value="() => crmStore.fetchCustomers()"
            />
          </v-col>
          <v-col cols="12" md="2" class="text-end">
            <v-btn
              variant="tonal"
              size="small"
              prepend-icon="ri-refresh-line"
              @click="() => crmStore.fetchCustomers()"
            >
              Làm Mới
            </v-btn>
          </v-col>
        </v-row>
      </v-card>

      <!-- Customer Table -->
      <v-card class="rounded-lg elevation-1 overflow-hidden">
        <v-table density="compact" hover class="customer-table">
          <thead>
            <tr>
              <th class="text-left font-weight-bold" style="width: 270px;">Doanh Nghiệp / Khách Hàng</th>
              <th class="text-left font-weight-bold" style="width: 170px;">Người Đại Diện</th>
              <th class="text-center font-weight-bold" style="width: 110px;">Hạng Khách</th>
              <th class="text-center font-weight-bold" style="width: 120px;">Trạng Thái</th>
              <th class="text-left font-weight-bold" style="width: 160px;">Nhân Sự Phụ Trách</th>
              <th class="text-center font-weight-bold" style="width: 120px;">Deals & Tasks</th>
              <th class="text-center font-weight-bold" style="width: 210px;">Thao Tác Nghiệp Vụ</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="crmStore.isCustomerLoading">
              <td colspan="7" class="text-center py-6 text-caption text-medium-emphasis">
                <v-progress-circular indeterminate color="primary" size="24" class="me-2" />
                Đang tải dữ liệu khách hàng CRM...
              </td>
            </tr>
            <tr v-else-if="uniqueCustomers.length === 0">
              <td colspan="7" class="text-center py-6 text-caption text-medium-emphasis">
                Không tìm thấy khách hàng nào. Hãy bấm "Thêm Khách Hàng" ở trên!
              </td>
            </tr>
            <tr v-for="cust in uniqueCustomers" :key="cust._id">
              <!-- Doanh nghiệp -->
              <td>
                <div class="d-flex align-center gap-2 py-1">
                  <v-avatar color="primary" variant="tonal" size="32" class="font-weight-bold text-caption">
                    {{ cust.code.replace('KH-', '') }}
                  </v-avatar>
                  <div style="min-width: 0;">
                    <div class="font-weight-medium text-body-2 text-truncate" :title="cust.companyName">
                      {{ cust.companyName }}
                    </div>
                    <div class="text-caption text-medium-emphasis d-flex align-center gap-1">
                      <span class="font-weight-bold text-primary">{{ cust.code }}</span>
                      <span>•</span>
                      <span class="text-truncate">{{ cust.industry || 'Chưa cập nhật ngành' }}</span>
                    </div>
                  </div>
                </div>
              </td>

              <!-- Người đại diện -->
              <td>
                <div class="text-body-2 font-weight-medium">{{ cust.contactName || cust.contacts?.[0]?.fullName || '--' }}</div>
                <div class="text-caption text-medium-emphasis">{{ cust.phone || '--' }}</div>
              </td>

              <!-- Hạng khách -->
              <td class="text-center">
                <v-chip size="x-small" :color="getTierColor(cust.customerTier)" variant="flat" class="font-weight-bold">
                  {{ cust.customerTier }}
                </v-chip>
              </td>

              <!-- Trạng thái -->
              <td class="text-center">
                <v-chip
                  size="x-small"
                  :color="cust.status === 'ACTIVE' ? 'success' : cust.status === 'PROSPECT' ? 'info' : 'secondary'"
                  variant="tonal"
                >
                  {{ cust.status === 'ACTIVE' ? 'Hoạt động' : cust.status === 'PROSPECT' ? 'Tiềm năng' : 'Ngừng GD' }}
                </v-chip>
              </td>

              <!-- Nhân sự phụ trách -->
              <td>
                <div class="d-flex align-center gap-2">
                  <v-avatar size="24" color="secondary" variant="tonal">
                    <span class="text-caption">{{ cust.assignedUser?.fullName?.charAt(0) || 'U' }}</span>
                  </v-avatar>
                  <div class="text-caption text-truncate" style="max-width: 120px;">
                    {{ cust.assignedUser?.fullName || 'Chưa phân công' }}
                  </div>
                </div>
              </td>

              <!-- Deals & Tasks count -->
              <td class="text-center">
                <div class="d-flex align-center justify-center gap-2">
                  <v-tooltip text="Số Deal đang chạy" location="top">
                    <template #activator="{ props }">
                      <v-chip v-bind="props" size="x-small" color="primary" variant="outlined">
                        <v-icon icon="ri-money-dollar-circle-line" size="12" class="me-1" />
                        {{ cust.activeDealsCount ?? 0 }}
                      </v-chip>
                    </template>
                  </v-tooltip>
                  <v-tooltip text="Số việc Kanban mở" location="top">
                    <template #activator="{ props }">
                      <v-chip v-bind="props" size="x-small" color="warning" variant="outlined">
                        <v-icon icon="ri-drag-drop-line" size="12" class="me-1" />
                        {{ cust.openTasksCount ?? 0 }}
                      </v-chip>
                    </template>
                  </v-tooltip>
                </div>
              </td>

              <!-- Thao tác nghiệp vụ: Đổ việc sang Kanban + Xem Chi tiết + Sửa + Xóa -->
              <td class="text-center">
                <div class="d-flex align-center justify-center gap-1">
                  <!-- Nút GIAO VIỆC KANBAN -->
                  <v-tooltip text="Giao việc nhanh sang Kanban" location="top">
                    <template #activator="{ props }">
                      <v-btn
                        v-bind="props"
                        size="x-small"
                        color="primary"
                        variant="tonal"
                        prepend-icon="ri-task-line"
                        class="font-weight-bold"
                        @click="openPushModal(cust)"
                      >
                        Giao việc Kanban
                      </v-btn>
                    </template>
                  </v-tooltip>

                  <!-- Chi tiết -->
                  <v-btn
                    size="x-small"
                    color="primary"
                    variant="tonal"
                    icon="ri-eye-line"
                    title="Xem chi tiết hồ sơ"
                    @click="openCustomerDetail(cust)"
                  />
                  <!-- Sửa -->
                  <v-btn
                    icon="ri-edit-line"
                    size="x-small"
                    variant="text"
                    color="medium-emphasis"
                    title="Chỉnh sửa"
                    @click="openEditCustomer(cust)"
                  />
                  <!-- Xóa -->
                  <v-btn
                    icon="ri-delete-bin-line"
                    size="x-small"
                    variant="text"
                    color="error"
                    title="Xóa"
                    @click="deleteCustomerConfirm(cust)"
                  />
                </div>
              </td>
            </tr>
          </tbody>
        </v-table>
      </v-card>
    </div>

    <!-- ===================================================================== -->
    <!-- TAB 2: BẢNG KANBAN CÔNG VIỆC (SUB-FEATURE CỦA CRM)                     -->
    <!-- Hỗ trợ xem ở 2 chế độ: DẠNG THẺ (Card) & DẠNG DANH SÁCH (List)        -->
    <!-- ===================================================================== -->
    <div v-else-if="activeTab === 'kanban'">
      <!-- Kanban Header Control Bar: Lọc theo KH & Toggle View Mode -->
      <v-card class="pa-3 mb-4 rounded-lg elevation-1">
        <div class="d-flex flex-wrap align-center justify-space-between gap-3">
          <!-- Filter Customer -->
          <div class="d-flex align-center gap-3" style="min-width: 320px;">
            <v-icon icon="ri-filter-3-line" size="20" color="primary" />
            <v-select
              v-model="crmStore.filterCustomerId"
              density="compact"
              variant="outlined"
              hide-details
              label="Lọc theo khách hàng"
              style="max-width: 300px;"
              :items="[
                { title: 'Tất cả khách hàng', value: 'ALL' },
                ...crmStore.customers.map(c => ({ title: `${c.code} - ${c.companyName}`, value: c._id })),
              ]"
            />
          </div>

          <!-- Controls: Phân Quyền (Tất cả / Cá nhân), View Mode (Thẻ / Danh Sách) & Nút Tạo Việc -->
          <div class="d-flex flex-wrap align-center gap-3">
            <span class="text-caption text-medium-emphasis text-no-wrap">
              Tổng cộng <strong>{{ filteredKanbanCards.length }}</strong> công việc
            </span>

            <!-- Phân quyền hiển thị: Xem Tất Cả vs Xem Cá Nhân (Yêu cầu 2) -->
            <div class="d-inline-flex align-center pa-1 rounded border bg-surface" style="gap: 4px;">
              <v-btn
                v-if="crmStore.canViewAllKanban || isAdminUser"
                size="small"
                :variant="crmStore.kanbanScope === 'all' ? 'flat' : 'text'"
                :color="crmStore.kanbanScope === 'all' ? 'primary' : undefined"
                class="text-none font-weight-medium px-3"
                prepend-icon="ri-team-line"
                @click="crmStore.fetchKanban(crmStore.filterCustomerId, 'all')"
              >
                Tất Cả Công Việc
              </v-btn>
              <v-btn
                size="small"
                :variant="crmStore.kanbanScope === 'me' ? 'flat' : 'text'"
                :color="crmStore.kanbanScope === 'me' ? 'primary' : undefined"
                class="text-none font-weight-medium px-3"
                prepend-icon="ri-user-line"
                @click="crmStore.fetchKanban(crmStore.filterCustomerId, 'me')"
              >
                {{ (crmStore.canViewAllKanban || isAdminUser) ? 'Việc Của Tôi' : 'Công Việc Của Tôi' }}
              </v-btn>
            </div>

            <!-- Nút chuyển View Mode: Thẻ vs Danh sách (Segmented Button Group) -->
            <div class="d-inline-flex align-center pa-1 rounded border bg-surface" style="gap: 4px;">
              <v-btn
                size="small"
                :variant="crmStore.kanbanViewMode === 'board' ? 'flat' : 'text'"
                :color="crmStore.kanbanViewMode === 'board' ? 'primary' : undefined"
                class="text-none font-weight-medium px-3"
                prepend-icon="ri-layout-grid-line"
                @click="crmStore.kanbanViewMode = 'board'"
              >
                Dạng Thẻ
              </v-btn>
              <v-btn
                size="small"
                :variant="crmStore.kanbanViewMode === 'list' ? 'flat' : 'text'"
                :color="crmStore.kanbanViewMode === 'list' ? 'primary' : undefined"
                class="text-none font-weight-medium px-3"
                prepend-icon="ri-list-check-2"
                @click="crmStore.kanbanViewMode = 'list'"
              >
                Dạng Danh Sách
              </v-btn>
            </div>

            <v-btn
              color="primary"
              size="small"
              prepend-icon="ri-add-line"
              @click="() => openAddCard(crmStore.filterCustomerId !== 'ALL' ? crmStore.filterCustomerId : undefined)"
            >
              Tạo Thẻ Việc
            </v-btn>
          </div>
        </div>
      </v-card>

      <!-- CHẾ ĐỘ 1: DẠNG THẺ (CARD / BOARD VIEW) -->
      <div v-if="crmStore.kanbanViewMode === 'board'" class="kanban-board-container">
        <div class="kanban-columns-row">
          <div
            v-for="col in crmStore.kanbanColumns"
            :key="col._id"
            class="kanban-col-wrapper"
            :class="{ 'kanban-col-drop-active': activeDropColId === col._id && isDragging }"
            @dragover.prevent="onDragOverColumn(col._id)"
            @dragenter.prevent="onDragEnterColumn(col._id)"
            @dragleave="onDragLeaveColumn($event, col._id)"
            @drop.prevent="onDropCardOnColumn(col._id)"
          >
            <!-- Column Header -->
            <div class="kanban-col-header pa-3 d-flex align-center justify-space-between rounded-t-lg" :style="{ borderTop: `3px solid ${col.color}` }">
              <div class="d-flex align-center gap-2">
                <span class="font-weight-bold text-subtitle-2">{{ col.title }}</span>
                <v-badge
                  :content="getCardsForColumn(col._id).length"
                  :color="col.color"
                  inline
                />
              </div>
              <v-btn
                icon="ri-add-line"
                size="x-small"
                variant="text"
                @click="openAddCard(undefined, col._id)"
              />
            </div>

            <!-- Column Body / Cards List -->
            <div
              class="kanban-col-body pa-2"
              @dragover.prevent="onDragOverColumn(col._id)"
              @drop.prevent="onDropCardOnColumn(col._id)"
            >
              <div
                v-if="getCardsForColumn(col._id).length === 0 && (!isDragging || activeDropColId !== col._id)"
                class="empty-column-placeholder text-center py-8 text-caption text-medium-emphasis"
              >
                Chưa có công việc nào (kéo thả thẻ vào đây)
              </div>

              <!-- Kanban Card (Draggable như Trello) -->
              <v-card
                v-for="card in getCardsForColumn(col._id)"
                :key="card._id"
                class="kanban-card pa-3 mb-2 rounded-lg elevation-1"
                :class="{ 'kanban-card-dragging': draggedCard?._id === card._id }"
                draggable="true"
                @dragstart="onDragStartCard($event, card)"
                @dragend="onDragEndCard"
              >
                <!-- Customer Tag & Drag Handle -->
                <div class="d-flex align-center justify-space-between mb-2">
                  <div class="d-flex align-center gap-1">
                    <v-icon
                      icon="ri-draggable"
                      size="14"
                      class="text-medium-emphasis drag-handle"
                      title="Kéo thả di chuyển thẻ"
                    />
                    <v-chip
                      v-if="card.customerCode"
                      size="x-small"
                      color="primary"
                      variant="tonal"
                      class="font-weight-bold text-truncate"
                      style="max-width: 160px;"
                    >
                      <v-icon icon="ri-building-line" size="10" class="me-1" />
                      {{ card.customerCode }} - {{ card.customerName }}
                    </v-chip>
                    <span v-else class="text-caption text-medium-emphasis">Nội bộ</span>
                  </div>

                  <v-chip
                    size="x-small"
                    :color="getPriorityColor(card.priority)"
                    variant="flat"
                    class="font-weight-bold"
                  >
                    {{ getPriorityText(card.priority) }}
                  </v-chip>
                </div>

                <!-- Title & Description -->
                <div
                  class="font-weight-medium text-body-2 mb-1 cursor-pointer text-high-emphasis"
                  style="line-height: 1.3;"
                  title="Bấm để xem chi tiết thẻ việc"
                  @click="openCardDetail(card)"
                >
                  {{ card.title }}
                </div>
                <p v-if="card.description" class="text-caption text-medium-emphasis mb-2 line-clamp-2">
                  {{ card.description }}
                </p>

                <!-- Checklists Progress -->
                <div v-if="card.checklists && card.checklists.length > 0" class="mb-2">
                  <div class="d-flex align-center justify-space-between text-caption text-medium-emphasis mb-1">
                    <span>Checklist</span>
                    <span>{{ card.checklists.filter(c => c.isCompleted).length }} / {{ card.checklists.length }}</span>
                  </div>
                  <v-progress-linear
                    :model-value="(card.checklists.filter(c => c.isCompleted).length / card.checklists.length) * 100"
                    color="primary"
                    height="4"
                    rounded
                  />
                </div>

                <!-- Footer: Due date & Assignees & Move Menu -->
                <div class="d-flex align-center justify-space-between mt-2 pt-2 border-t">
                  <div class="text-caption text-medium-emphasis d-flex align-center gap-1">
                    <v-icon icon="ri-calendar-event-line" size="14" />
                    <span>{{ formatDate(card.dueDate) }}</span>
                  </div>

                  <div class="d-flex align-center gap-1">
                    <!-- View detail card -->
                    <v-btn
                      icon="ri-eye-line"
                      size="x-small"
                      variant="text"
                      color="primary"
                      title="Xem chi tiết"
                      @click="openCardDetail(card)"
                    />

                    <!-- Move Column Menu -->
                    <v-menu location="bottom end">
                      <template #activator="{ props }">
                        <v-btn
                          v-bind="props"
                          icon="ri-arrow-right-circle-line"
                          size="x-small"
                          variant="text"
                          color="primary"
                          title="Chuyển cột"
                        />
                      </template>
                      <v-list density="compact">
                        <v-list-subheader>Chuyển đến cột:</v-list-subheader>
                        <v-list-item
                          v-for="targetCol in crmStore.kanbanColumns"
                          :key="targetCol._id"
                          :disabled="targetCol._id === card.columnId"
                          @click="moveCardToColumn(card, targetCol._id)"
                        >
                          <v-list-item-title class="text-caption">
                            {{ targetCol.title }}
                          </v-list-item-title>
                        </v-list-item>
                      </v-list>
                    </v-menu>

                    <!-- Edit card -->
                    <v-btn
                      icon="ri-edit-line"
                      size="x-small"
                      variant="text"
                      color="secondary"
                      @click="openEditCard(card)"
                    />

                    <!-- Delete card -->
                    <v-btn
                      icon="ri-delete-bin-line"
                      size="x-small"
                      variant="text"
                      color="error"
                      @click="deleteCardConfirm(card)"
                    />
                  </div>
                </div>
              </v-card>

              <!-- Drop Target Placeholder indicator khi kéo thẻ tới (Trello style) -->
              <div
                v-if="isDragging && activeDropColId === col._id"
                class="kanban-drop-placeholder"
              >
                <v-icon icon="ri-download-2-line" size="16" />
                <span>Thả thẻ vào cột {{ col.title }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- CHẾ ĐỘ 2: DẠNG DANH SÁCH (LIST / TABLE VIEW) -->
      <v-card v-else class="rounded-lg elevation-1 overflow-hidden">
        <v-table density="compact" hover class="kanban-list-table">
          <thead>
            <tr>
              <th class="text-left font-weight-bold" style="width: 220px;">Khách Hàng Liên Kết</th>
              <th class="text-left font-weight-bold" style="min-width: 260px;">Tiêu Đề Công Việc</th>
              <th class="text-center font-weight-bold" style="width: 180px;">Cột Trạng Thái</th>
              <th class="text-center font-weight-bold" style="width: 120px;">Mức Ưu Tiên</th>
              <th class="text-center font-weight-bold" style="width: 130px;">Hạn Hoàn Thành</th>
              <th class="text-center font-weight-bold" style="width: 110px;">Checklist</th>
              <th class="text-left font-weight-bold" style="width: 160px;">Người Phụ Trách</th>
              <th class="text-center font-weight-bold" style="width: 130px;">Thao Tác</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="filteredKanbanCards.length === 0">
              <td colspan="8" class="text-center py-6 text-caption text-medium-emphasis">
                Không có công việc nào trong danh sách.
              </td>
            </tr>
            <tr v-for="card in filteredKanbanCards" :key="card._id">
              <!-- Khách hàng -->
              <td>
                <div v-if="card.customerCode" class="d-flex align-center gap-1">
                  <v-chip size="x-small" color="primary" variant="flat" class="font-weight-bold">
                    {{ card.customerCode }}
                  </v-chip>
                  <span class="text-caption font-weight-medium text-truncate" style="max-width: 140px;" :title="card.customerName">
                    {{ card.customerName }}
                  </span>
                </div>
                <span v-else class="text-caption text-medium-emphasis">Nội bộ</span>
              </td>

              <!-- Tiêu đề & nút Xem chi tiết -->
              <td>
                <div class="d-flex align-center justify-space-between gap-2 py-1">
                  <span
                    class="font-weight-medium text-body-2 text-truncate cursor-pointer text-high-emphasis"
                    style="max-width: 260px;"
                    :title="`Bấm để xem chi tiết: ${card.title}`"
                    @click="openCardDetail(card)"
                  >
                    {{ card.title }}
                  </span>
                  <v-btn
                    size="x-small"
                    variant="tonal"
                    color="primary"
                    prepend-icon="ri-eye-line"
                    class="text-none flex-shrink-0"
                    @click="openCardDetail(card)"
                  >
                    Chi tiết
                  </v-btn>
                </div>
              </td>

              <!-- Cột Trạng thái (Cho phép đổi cột trực tiếp) -->
              <td class="text-center">
                <v-select
                  :model-value="card.columnId"
                  density="compact"
                  variant="outlined"
                  hide-details
                  style="max-width: 170px; margin: 0 auto;"
                  :items="crmStore.kanbanColumns.map(c => ({ title: c.title, value: c._id }))"
                  @update:model-value="(newCol) => moveCardToColumn(card, newCol)"
                />
              </td>

              <!-- Mức độ ưu tiên -->
              <td class="text-center">
                <v-chip size="x-small" :color="getPriorityColor(card.priority)" variant="flat" class="font-weight-bold">
                  {{ getPriorityText(card.priority) }}
                </v-chip>
              </td>

              <!-- Hạn hoàn thành -->
              <td class="text-center text-caption font-weight-medium">
                {{ formatDate(card.dueDate) }}
              </td>

              <!-- Checklist -->
              <td class="text-center">
                <span v-if="card.checklists && card.checklists.length > 0" class="text-caption">
                  {{ card.checklists.filter(c => c.isCompleted).length }} / {{ card.checklists.length }}
                </span>
                <span v-else class="text-caption text-medium-emphasis">--</span>
              </td>

              <!-- Người phụ trách -->
              <td>
                <div class="d-flex align-center gap-1">
                  <v-avatar size="24" color="secondary" variant="tonal">
                    <span class="text-caption">{{ card.assignees?.[0]?.name?.charAt(0) || 'U' }}</span>
                  </v-avatar>
                  <span class="text-caption text-truncate" style="max-width: 110px;">
                    {{ card.assignees?.[0]?.name || 'Chưa gán' }}
                  </span>
                </div>
              </td>

              <!-- Thao tác -->
              <td class="text-center">
                <div class="d-flex align-center justify-center gap-1">
                  <v-btn
                    icon="ri-eye-line"
                    size="x-small"
                    variant="text"
                    color="primary"
                    title="Xem chi tiết"
                    @click="openCardDetail(card)"
                  />
                  <v-btn
                    icon="ri-edit-line"
                    size="x-small"
                    variant="text"
                    color="secondary"
                    title="Chỉnh sửa"
                    @click="openEditCard(card)"
                  />
                  <v-btn
                    icon="ri-delete-bin-line"
                    size="x-small"
                    variant="text"
                    color="error"
                    title="Xóa"
                    @click="deleteCardConfirm(card)"
                  />
                </div>
              </td>
            </tr>
          </tbody>
        </v-table>
      </v-card>
    </div>

    <!-- ===================================================================== -->
    <!-- TAB 3: CƠ HỘI & HỢP ĐỒNG (DEALS)                                      -->
    <!-- ===================================================================== -->
    <div v-else-if="activeTab === 'deals'">
      <v-card class="pa-3 mb-4 rounded-lg elevation-1 d-flex align-center justify-space-between">
        <div>
          <h3 class="text-subtitle-1 font-weight-bold mb-0">Danh Sách Cơ Hội & Hợp Đồng Kinh Doanh</h3>
        </div>
        <v-btn color="primary" size="small" prepend-icon="ri-add-line" @click="() => openAddDeal()">
          Thêm Cơ Hội Mới
        </v-btn>
      </v-card>

      <v-row dense>
        <v-col
          v-for="deal in crmStore.deals"
          :key="deal._id"
          cols="12"
          md="6"
        >
          <v-card
            class="pa-4 rounded-lg elevation-1 mb-3 deal-card cursor-pointer position-relative"
            @click="openDealDetail(deal)"
          >
            <div class="d-flex align-center justify-space-between mb-2">
              <v-chip size="small" :color="getStageColor(deal.pipelineStage)" variant="flat" class="font-weight-bold">
                {{ getStageText(deal.pipelineStage) }}
              </v-chip>
              <div class="d-flex align-center gap-1">
                <span class="text-subtitle-1 font-weight-bold text-primary mr-1">
                  {{ formatMoney(deal.dealValue) }}
                </span>
                <v-btn
                  icon="ri-edit-line"
                  size="x-small"
                  variant="text"
                  color="default"
                  title="Chỉnh sửa cơ hội"
                  @click.stop="openEditDeal(deal)"
                />
                <v-btn
                  icon="ri-delete-bin-line"
                  size="x-small"
                  variant="text"
                  color="error"
                  title="Xóa cơ hội"
                  @click.stop="deleteDealConfirm(deal)"
                />
              </div>
            </div>

            <h4 class="text-body-1 font-weight-bold mb-1 d-flex align-center justify-space-between">
              <span class="text-high-emphasis">{{ deal.dealName }}</span>
              <v-icon icon="ri-arrow-right-up-line" size="16" class="text-medium-emphasis ml-1" />
            </h4>
            <div class="text-caption text-medium-emphasis mb-2 d-flex align-center gap-1">
              <v-icon icon="ri-building-line" size="14" />
              <span>Khách hàng: <strong>{{ deal.customerName }}</strong> ({{ deal.customerCode }})</span>
            </div>

            <p v-if="deal.note" class="text-caption text-medium-emphasis mb-3 bg-light pa-2 rounded line-clamp-2">
              {{ deal.note }}
            </p>

            <div class="mb-2">
              <div class="d-flex justify-space-between text-caption mb-1">
                <span>Xác suất chốt</span>
                <strong :class="deal.probability >= 70 ? 'text-success' : deal.probability >= 40 ? 'text-warning' : 'text-error'">
                  {{ deal.probability }}%
                </strong>
              </div>
              <v-progress-linear
                :model-value="deal.probability"
                :color="deal.probability >= 70 ? 'success' : deal.probability >= 40 ? 'warning' : 'error'"
                height="6"
                rounded
              />
            </div>

            <div class="d-flex align-center justify-space-between text-caption border-t pt-2 mt-2">
              <span>Dự kiến ký: <strong>{{ formatDate(deal.expectedCloseDate) }}</strong></span>
              <span class="text-primary font-weight-medium d-flex align-center gap-1">
                Xem chi tiết <v-icon icon="ri-arrow-right-s-line" size="14" />
              </span>
            </div>
          </v-card>
        </v-col>
      </v-row>
    </div>

    <!-- ===================================================================== -->
    <!-- TAB 4: NHẬT KÝ CHĂM SÓC (ACTIVITIES)                                   -->
    <!-- ===================================================================== -->
    <div v-else-if="activeTab === 'activities'">
      <v-card class="pa-3 mb-4 rounded-lg elevation-1 d-flex align-center justify-space-between">
        <div>
          <h3 class="text-subtitle-1 font-weight-bold mb-0">Dòng Thời Gian Tương Tác Khách Hàng</h3>
        </div>
        <v-btn color="primary" size="small" prepend-icon="ri-add-line" @click="() => openAddActivity()">
          Ghi Nhật Ký
        </v-btn>
      </v-card>

      <v-card class="pa-4 rounded-lg elevation-1">
        <v-timeline density="compact" align="start">
          <v-timeline-item
            v-for="act in crmStore.activities"
            :key="act._id"
            :dot-color="act.activityType === 'MEETING' ? 'primary' : act.activityType === 'CALL' ? 'success' : 'warning'"
            size="x-small"
          >
            <div class="d-flex align-center justify-space-between">
              <span class="text-subtitle-2 font-weight-bold">{{ act.title }}</span>
              <span class="text-caption text-medium-emphasis">{{ formatDate(act.createdAt) }}</span>
            </div>
            <p v-if="act.description" class="text-caption text-medium-emphasis mt-1 mb-0">
              {{ act.description }}
            </p>
          </v-timeline-item>
        </v-timeline>
      </v-card>
    </div>

    <!-- ===================================================================== -->
    <!-- DIALOG: GIAO VIỆC TRIỂN KHAI CHO KHÁCH HÀNG (PUSH TO KANBAN MODAL)     -->
    <!-- ===================================================================== -->
    <v-dialog v-model="isPushModalOpen" max-width="740px" scrollable persistent class="push-kanban-dialog">
      <v-card
        v-if="pushingCustomer"
        class="rounded-xl overflow-hidden d-flex flex-column"
        style="height: 85vh; max-height: 85vh; display: flex; flex-direction: column;"
      >
        <!-- Header Popup cố định, không bị cuộn mất -->
        <v-card-title class="d-flex align-center justify-space-between px-6 py-4 border-b flex-shrink-0 bg-surface">
          <div class="d-flex align-center gap-3">
            <v-avatar color="primary" variant="tonal" size="40" class="rounded-lg">
              <v-icon icon="ri-task-line" size="22" />
            </v-avatar>
            <div>
              <h3 class="text-subtitle-1 font-weight-bold mb-0">Giao Việc Triển Khai Cho Khách Hàng</h3>
              <div class="text-caption text-medium-emphasis d-flex align-center gap-2 mt-0">
                <span>Khách hàng: <strong class="text-high-emphasis">{{ pushingCustomer.companyName }}</strong></span>
                <span>•</span>
                <span>Mã: <v-chip size="x-small" variant="tonal" color="primary" class="font-weight-bold">{{ pushingCustomer.code }}</v-chip></span>
              </div>
            </div>
          </div>
          <v-btn icon="ri-close-line" variant="text" size="small" @click="isPushModalOpen = false" />
        </v-card-title>

        <!-- Thân form cuộn mượt mà bên trong card, không tràn ra ngoài modal -->
        <v-card-text class="px-6 py-4 custom-modal-scroll flex-grow-1" style="overflow-y: auto; min-height: 0;">
          <!-- Chọn nhanh Mẫu Công Việc -->
          <div class="pa-3 mb-4 rounded-lg border bg-var-theme-background">
            <div class="text-caption font-weight-bold text-medium-emphasis mb-2 d-flex align-center gap-1">
              <v-icon icon="ri-magic-line" size="16" color="primary" />
              Chọn nhanh mẫu quy trình triển khai:
            </div>
            <div class="d-flex flex-wrap gap-2">
              <v-btn
                v-for="tpl in quickTemplates"
                :key="tpl.id"
                size="small"
                rounded="pill"
                class="text-none font-weight-medium px-3"
                :variant="selectedTemplateId === tpl.id ? 'flat' : 'outlined'"
                :color="selectedTemplateId === tpl.id ? 'primary' : 'secondary'"
                :prepend-icon="tpl.icon"
                @click="applyTemplate(tpl.id)"
              >
                {{ tpl.name }}
              </v-btn>
            </div>
          </div>

          <!-- Form thông tin công việc -->
          <v-row class="ga-y-2">
            <v-col cols="12">
              <v-text-field
                v-model="pushForm.title"
                density="comfortable"
                variant="outlined"
                label="Tiêu đề thẻ công việc *"
                placeholder="Nhập tiêu đề công việc triển khai..."
                hide-details="auto"
              />
            </v-col>

            <v-col cols="12" md="6">
              <v-select
                v-model="pushForm.columnId"
                density="comfortable"
                variant="outlined"
                label="Cột tiến độ đưa vào"
                :items="crmStore.kanbanColumns.map(col => ({ title: col.title, value: col._id }))"
                hide-details="auto"
              />
            </v-col>

            <v-col cols="12" md="6">
              <v-select
                v-model="pushForm.priority"
                density="comfortable"
                variant="outlined"
                label="Mức độ ưu tiên"
                :items="[
                  { title: 'Khẩn cấp (URGENT)', value: 'URGENT' },
                  { title: 'Ưu tiên cao (HIGH)', value: 'HIGH' },
                  { title: 'Trung bình (MEDIUM)', value: 'MEDIUM' },
                  { title: 'Thấp (LOW)', value: 'LOW' },
                ]"
                hide-details="auto"
              />
            </v-col>

            <v-col cols="12" md="6">
              <v-text-field
                v-model="pushForm.dueDate"
                type="date"
                density="comfortable"
                variant="outlined"
                label="Hạn hoàn thành"
                hide-details="auto"
              />
            </v-col>

            <v-col cols="12" md="6">
              <v-select
                v-model="pushForm.assignees"
                multiple
                chips
                closable-chips
                density="comfortable"
                variant="outlined"
                label="Nhân sự phụ trách"
                :items="crmStore.staffList.map(s => ({ title: s.name, value: s.id }))"
                hide-details="auto"
              />
            </v-col>

            <v-col cols="12">
              <v-textarea
                v-model="pushForm.description"
                rows="3"
                density="comfortable"
                variant="outlined"
                label="Nội dung & Yêu cầu công việc"
                placeholder="Mô tả chi tiết các yêu cầu từ khách hàng..."
                hide-details="auto"
              />
            </v-col>

            <!-- Checklist các bước thực hiện -->
            <v-col cols="12">
              <div class="pa-4 rounded-lg border bg-var-theme-background mt-1">
                <div class="d-flex align-center justify-space-between mb-3">
                  <span class="text-subtitle-2 font-weight-bold d-flex align-center gap-1">
                    <v-icon icon="ri-checkbox-circle-line" size="18" color="primary" />
                    Các bước cần thực hiện (Checklist):
                  </span>
                  <v-btn
                    size="x-small"
                    variant="tonal"
                    color="primary"
                    prepend-icon="ri-add-line"
                    @click="pushForm.checklists.push({ title: '', isCompleted: false })"
                  >
                    Thêm bước
                  </v-btn>
                </div>

                <div v-if="pushForm.checklists.length === 0" class="text-caption text-medium-emphasis py-2 text-center">
                  Chưa có bước thực hiện nào. Bấm "+ Thêm bước" để thêm checklist cho nhân sự phụ trách.
                </div>

                <div
                  v-for="(chk, idx) in pushForm.checklists"
                  :key="idx"
                  class="d-flex align-center gap-2 mb-2"
                >
                  <v-checkbox
                    v-model="chk.isCompleted"
                    density="compact"
                    hide-details
                    class="mt-0"
                  />
                  <v-text-field
                    v-model="chk.title"
                    density="compact"
                    variant="outlined"
                    hide-details
                    placeholder="Nội dung bước thực hiện..."
                  />
                  <v-btn
                    icon="ri-delete-bin-line"
                    variant="text"
                    size="x-small"
                    color="error"
                    @click="pushForm.checklists.splice(idx, 1)"
                  />
                </div>
              </div>
            </v-col>
          </v-row>
        </v-card-text>

        <!-- Nút hành động Footer cố định ở đáy -->
        <v-card-actions class="px-6 py-3 border-t d-flex justify-end gap-3 flex-shrink-0 bg-surface">
          <v-btn variant="outlined" color="secondary" size="default" class="px-4" @click="isPushModalOpen = false">
            Hủy
          </v-btn>
          <v-btn
            color="primary"
            size="default"
            prepend-icon="ri-check-line"
            class="px-5 font-weight-bold"
            :loading="isPushing"
            @click="submitPushToKanban"
          >
            Tạo Công Việc Kanban
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- ===================================================================== -->
    <!-- DIALOG: THÊM / SỬA KHÁCH HÀNG                                         -->
    <!-- ===================================================================== -->
    <v-dialog v-model="isCustomerModalOpen" max-width="700px" persistent>
      <v-card class="pa-4 rounded-lg">
        <v-card-title class="d-flex align-center justify-space-between pa-0 mb-3">
          <span class="text-h6 font-weight-bold">
            {{ isEditCustomer ? 'Cập Nhật Hồ Sơ Khách Hàng' : 'Thêm Mới Khách Hàng CRM' }}
          </span>
          <v-btn icon="ri-close-line" variant="text" size="small" @click="isCustomerModalOpen = false" />
        </v-card-title>

        <v-card-text class="pa-0">
          <v-row dense>
            <v-col cols="12" md="8">
              <v-text-field
                v-model="customerForm.companyName"
                density="compact"
                variant="outlined"
                label="Tên Doanh Nghiệp / Khách Hàng *"
                placeholder="vd: Tập Đoàn Công Nghệ ABC"
              />
            </v-col>
            <v-col cols="12" md="4">
              <v-text-field
                v-model="customerForm.code"
                density="compact"
                variant="outlined"
                label="Mã Khách Hàng"
                placeholder="Để trống để tự tạo KH-xxx"
              />
            </v-col>

            <v-col cols="12" md="6">
              <v-text-field
                v-model="customerForm.contactName"
                density="compact"
                variant="outlined"
                label="Người đại diện chính"
              />
            </v-col>
            <v-col cols="12" md="6">
              <v-text-field
                v-model="customerForm.phone"
                density="compact"
                variant="outlined"
                label="Số điện thoại"
              />
            </v-col>

            <v-col cols="12" md="6">
              <v-text-field
                v-model="customerForm.email"
                density="compact"
                variant="outlined"
                label="Email công ty"
              />
            </v-col>
            <v-col cols="12" md="6">
              <v-text-field
                v-model="customerForm.taxCode"
                density="compact"
                variant="outlined"
                label="Mã số thuế"
              />
            </v-col>

            <v-col cols="12" md="6">
              <v-select
                v-model="customerForm.customerTier"
                density="compact"
                variant="outlined"
                label="Phân hạng khách hàng"
                :items="[
                  { title: 'Khách Tiêu Chuẩn (Standard)', value: 'STANDARD' },
                  { title: 'Khách Bạc (Silver)', value: 'SILVER' },
                  { title: 'Khách Vàng (Gold)', value: 'GOLD' },
                  { title: 'Khách VIP Trọng Điểm', value: 'VIP' },
                ]"
              />
            </v-col>
            <v-col cols="12" md="6">
              <v-select
                v-model="customerForm.assignedTo"
                density="compact"
                variant="outlined"
                label="Nhân sự phụ trách"
                :items="crmStore.staffList.map(s => ({ title: `${s.name} (${s.role})`, value: s.id }))"
              />
            </v-col>

            <v-col cols="12">
              <v-text-field
                v-model="customerForm.address"
                density="compact"
                variant="outlined"
                label="Địa chỉ trụ sở"
              />
            </v-col>

            <v-col cols="12" md="6">
              <v-text-field
                v-model="customerForm.industry"
                density="compact"
                variant="outlined"
                label="Ngành nghề hoạt động"
              />
            </v-col>
            <v-col cols="12" md="6">
              <v-text-field
                v-model="customerForm.website"
                density="compact"
                variant="outlined"
                label="Website"
              />
            </v-col>

            <!-- Sub-contacts -->
            <v-col cols="12" class="mt-2">
              <div class="d-flex align-center justify-space-between mb-2">
                <span class="text-caption font-weight-bold">Danh sách người liên hệ phụ trách:</span>
                <v-btn size="x-small" variant="text" color="primary" prepend-icon="ri-add-line" @click="addContactRow">
                  Thêm người liên hệ
                </v-btn>
              </div>

              <div
                v-for="(ct, idx) in customerForm.contacts"
                :key="idx"
                class="d-flex align-center gap-2 mb-2"
              >
                <v-text-field
                  v-model="ct.fullName"
                  density="compact"
                  variant="outlined"
                  hide-details
                  placeholder="Họ và tên"
                />
                <v-text-field
                  v-model="ct.position"
                  density="compact"
                  variant="outlined"
                  hide-details
                  placeholder="Chức vụ"
                />
                <v-text-field
                  v-model="ct.phone"
                  density="compact"
                  variant="outlined"
                  hide-details
                  placeholder="Điện thoại"
                />
                <v-btn
                  icon="ri-close-line"
                  size="x-small"
                  variant="text"
                  color="error"
                  @click="removeContactRow(idx)"
                />
              </div>
            </v-col>
          </v-row>
        </v-card-text>

        <v-card-actions class="pa-0 mt-4 d-flex justify-end gap-2">
          <v-btn variant="tonal" size="small" @click="isCustomerModalOpen = false">Hủy</v-btn>
          <v-btn color="primary" size="small" :loading="isSavingCustomer" @click="saveCustomer">Lưu Khách Hàng</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- ===================================================================== -->
    <!-- DIALOG: CHI TIẾT HỒ SƠ KHÁCH HÀNG (DETAIL DRAWER/MODAL)               -->
    <!-- ===================================================================== -->
    <v-dialog v-model="isDetailModalOpen" max-width="850px">
      <v-card v-if="viewingCustomer" class="pa-4 rounded-lg">
        <v-card-title class="d-flex align-center justify-space-between pa-0 mb-3 border-b pb-2">
          <div class="d-flex align-center gap-2">
            <v-avatar color="primary" size="36" class="font-weight-bold">
              {{ viewingCustomer.code.replace('KH-', '') }}
            </v-avatar>
            <div>
              <h3 class="text-h6 font-weight-bold mb-0">{{ viewingCustomer.companyName }}</h3>
              <div class="text-caption text-medium-emphasis">
                Mã: <strong>{{ viewingCustomer.code }}</strong> • Hạng: <strong>{{ viewingCustomer.customerTier }}</strong>
              </div>
            </div>
          </div>
          <div class="d-flex align-center gap-1">
            <v-btn
              size="small"
              color="primary"
              variant="tonal"
              prepend-icon="ri-task-line"
              @click="openPushModal(viewingCustomer)"
            >
              Giao Việc Kanban
            </v-btn>
            <v-btn icon="ri-close-line" variant="text" size="small" @click="isDetailModalOpen = false" />
          </div>
        </v-card-title>

        <v-tabs v-model="detailTab" density="compact" color="primary" class="mb-3">
          <v-tab value="info">Thông Tin Chung</v-tab>
          <v-tab value="tasks">Việc Kanban ({{ viewingCustomer.cards?.length || 0 }})</v-tab>
          <v-tab value="deals">Deals / Hợp Đồng ({{ viewingCustomer.deals?.length || 0 }})</v-tab>
          <v-tab value="activities">Nhật Ký Tương Tác</v-tab>
        </v-tabs>

        <!-- Tab info -->
        <div v-if="detailTab === 'info'">
          <v-row dense>
            <v-col cols="6">
              <span class="text-caption text-medium-emphasis">Người đại diện:</span>
              <div class="font-weight-medium">{{ viewingCustomer.contactName || '--' }}</div>
            </v-col>
            <v-col cols="6">
              <span class="text-caption text-medium-emphasis">Số điện thoại:</span>
              <div class="font-weight-medium">{{ viewingCustomer.phone || '--' }}</div>
            </v-col>
            <v-col cols="6">
              <span class="text-caption text-medium-emphasis">Email:</span>
              <div class="font-weight-medium">{{ viewingCustomer.email || '--' }}</div>
            </v-col>
            <v-col cols="6">
              <span class="text-caption text-medium-emphasis">Mã số thuế:</span>
              <div class="font-weight-medium">{{ viewingCustomer.taxCode || '--' }}</div>
            </v-col>
            <v-col cols="12">
              <span class="text-caption text-medium-emphasis">Địa chỉ trụ sở:</span>
              <div class="font-weight-medium">{{ viewingCustomer.address || '--' }}</div>
            </v-col>
            <v-col cols="6">
              <span class="text-caption text-medium-emphasis">Ngành nghề:</span>
              <div class="font-weight-medium">{{ viewingCustomer.industry || '--' }}</div>
            </v-col>
            <v-col cols="6">
              <span class="text-caption text-medium-emphasis">Nhân sự phụ trách:</span>
              <div class="font-weight-medium text-primary">{{ viewingCustomer.assignedUser?.fullName || 'Chưa phân công' }}</div>
            </v-col>
          </v-row>

          <div v-if="viewingCustomer.contacts && viewingCustomer.contacts.length > 0" class="mt-4">
            <h5 class="text-subtitle-2 font-weight-bold mb-2">Đầu mối liên hệ:</h5>
            <v-table density="compact" class="border rounded">
              <thead>
                <tr>
                  <th>Họ Tên</th>
                  <th>Chức Vụ</th>
                  <th>Điện Thoại</th>
                  <th>Email</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="ct in viewingCustomer.contacts" :key="ct._id">
                  <td>{{ ct.fullName }}</td>
                  <td>{{ ct.position }}</td>
                  <td>{{ ct.phone }}</td>
                  <td>{{ ct.email }}</td>
                </tr>
              </tbody>
            </v-table>
          </div>
        </div>

        <!-- Tab tasks -->
        <div v-else-if="detailTab === 'tasks'">
          <div class="d-flex justify-end mb-2">
            <v-btn size="x-small" color="primary" prepend-icon="ri-add-line" @click="() => openAddCard(viewingCustomer._id)">
              Tạo Việc Mới Cho Khách
            </v-btn>
          </div>
          <div v-if="!viewingCustomer.cards || viewingCustomer.cards.length === 0" class="text-center py-6 text-caption text-medium-emphasis">
            Chưa có thẻ việc Kanban nào gắn với khách hàng này.
          </div>
          <v-card v-for="c in viewingCustomer.cards" :key="c._id" class="pa-2 mb-2 rounded border" variant="tonal">
            <div class="d-flex align-center justify-space-between">
              <span class="font-weight-bold text-body-2">{{ c.title }}</span>
              <v-chip size="x-small" :color="getPriorityColor(c.priority)">{{ getPriorityText(c.priority) }}</v-chip>
            </div>
            <div class="text-caption text-medium-emphasis mt-1">Hạn chót: {{ formatDate(c.dueDate) }}</div>
          </v-card>
        </div>

        <!-- Tab deals -->
        <div v-else-if="detailTab === 'deals'">
          <div class="d-flex justify-end mb-2">
            <v-btn size="x-small" color="primary" prepend-icon="ri-add-line" @click="() => openAddDeal(viewingCustomer._id)">
              Tạo Hợp Đồng / Deal Mới
            </v-btn>
          </div>
          <div v-if="!viewingCustomer.deals || viewingCustomer.deals.length === 0" class="text-center py-6 text-caption text-medium-emphasis">
            Chưa có deal/hợp đồng nào cho khách hàng này.
          </div>
          <v-card v-for="d in viewingCustomer.deals" :key="d._id" class="pa-2 mb-2 rounded border" variant="tonal">
            <div class="d-flex align-center justify-space-between">
              <span class="font-weight-bold text-body-2">{{ d.dealName }}</span>
              <span class="font-weight-bold text-primary">{{ formatMoney(d.dealValue) }}</span>
            </div>
            <div class="text-caption text-medium-emphasis mt-1">Giai đoạn: {{ getStageText(d.pipelineStage) }} (Xác suất: {{ d.probability }}%)</div>
          </v-card>
        </div>

        <!-- Tab activities -->
        <div v-else-if="detailTab === 'activities'">
          <div class="d-flex justify-end mb-2">
            <v-btn size="x-small" color="primary" prepend-icon="ri-add-line" @click="() => openAddActivity(viewingCustomer._id)">
              Ghi Lại Hoạt Động
            </v-btn>
          </div>
          <div v-if="!viewingCustomer.activities || viewingCustomer.activities.length === 0" class="text-center py-6 text-caption text-medium-emphasis">
            Chưa có hoạt động ghi nhận nào.
          </div>
          <div v-for="a in viewingCustomer.activities" :key="a._id" class="pa-2 mb-2 border-b">
            <div class="font-weight-bold text-caption">{{ a.title }}</div>
            <div class="text-caption text-medium-emphasis">{{ a.description }}</div>
          </div>
        </div>

        <v-card-actions class="pa-0 mt-3 d-flex justify-end">
          <v-btn variant="tonal" size="small" @click="isDetailModalOpen = false">Đóng</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- ===================================================================== -->
    <!-- DIALOG: CHI TIẾT THẺ VIỆC KANBAN                                      -->
    <!-- ===================================================================== -->
    <v-dialog v-model="isCardDetailOpen" max-width="650px" scrollable>
      <v-card v-if="viewingCard" class="pa-4 rounded-lg">
        <v-card-title class="d-flex align-center justify-space-between pa-0 mb-3 border-b pb-2">
          <div class="d-flex align-center gap-2">
            <v-icon icon="ri-file-list-3-line" color="primary" />
            <span class="text-h6 font-weight-bold">Chi Tiết Thẻ Việc Kanban</span>
          </div>
          <v-btn icon="ri-close-line" variant="text" size="small" @click="isCardDetailOpen = false" />
        </v-card-title>

        <v-card-text class="pa-0" style="max-height: 550px;">
          <!-- Tiêu đề lớn -->
          <div class="text-subtitle-1 font-weight-bold mb-2 text-high-emphasis">
            {{ viewingCard.title }}
          </div>

          <!-- Tags & Khách hàng liên kết -->
          <div class="d-flex flex-wrap align-center gap-2 mb-4">
            <v-chip v-if="viewingCard.customerCode" size="small" color="primary" variant="flat" class="font-weight-bold">
              <v-icon icon="ri-building-line" size="14" class="me-1" />
              {{ viewingCard.customerCode }} - {{ viewingCard.customerName }}
            </v-chip>
            <v-chip v-else size="small" color="secondary" variant="tonal">
              Nội bộ
            </v-chip>

            <v-chip size="small" :color="getPriorityColor(viewingCard.priority)" variant="flat" class="font-weight-bold">
              Ưu tiên: {{ getPriorityText(viewingCard.priority) }}
            </v-chip>

            <v-chip size="small" color="info" variant="outlined" class="font-weight-medium">
              Cột: {{ getColumnTitle(viewingCard.columnId) }}
            </v-chip>
          </div>

          <!-- Thông tin Người phụ trách & Hạn chót -->
          <v-row class="mb-3">
            <v-col cols="12" sm="6">
              <div class="border rounded pa-2">
                <span class="text-caption text-medium-emphasis d-block mb-1">Người phụ trách:</span>
                <div class="d-flex align-center gap-2">
                  <v-avatar size="30" color="secondary" variant="tonal">
                    <span class="text-caption font-weight-bold">{{ viewingCard.assignees?.[0]?.name?.charAt(0) || 'U' }}</span>
                  </v-avatar>
                  <div>
                    <div class="font-weight-medium text-body-2">{{ viewingCard.assignees?.[0]?.name || 'Chưa gán' }}</div>
                    <div class="text-caption text-medium-emphasis">{{ viewingCard.assignees?.[0]?.email || '' }}</div>
                  </div>
                </div>
              </div>
            </v-col>
            <v-col cols="12" sm="6">
              <div class="border rounded pa-2">
                <span class="text-caption text-medium-emphasis d-block mb-1">Hạn hoàn thành:</span>
                <div class="d-flex align-center gap-2 mt-1">
                  <v-icon icon="ri-calendar-event-line" color="warning" size="20" />
                  <div class="font-weight-medium text-body-2">{{ formatDate(viewingCard.dueDate) }}</div>
                </div>
              </div>
            </v-col>
          </v-row>

          <!-- Mô tả công việc chi tiết -->
          <div class="mb-4">
            <span class="text-caption font-weight-bold text-medium-emphasis d-block mb-1">
              MÔ TẢ CHI TIẾT CÔNG VIỆC:
            </span>
            <div class="pa-3 rounded bg-surface border text-body-2" style="white-space: pre-wrap; line-height: 1.6;">
              {{ viewingCard.description || 'Chưa có nội dung mô tả chi tiết cho công việc này.' }}
            </div>
          </div>

          <!-- Danh sách Checklist -->
          <div v-if="viewingCard.checklists && viewingCard.checklists.length > 0" class="mb-3">
            <div class="d-flex align-center justify-space-between mb-2">
              <span class="text-caption font-weight-bold text-medium-emphasis">
                CHECKLIST TIẾN ĐỘ ({{ viewingCard.checklists.filter(c => c.isCompleted).length }} / {{ viewingCard.checklists.length }} HOÀN THÀNH):
              </span>
            </div>
            <v-card variant="outlined" class="pa-2 rounded">
              <div
                v-for="(item, idx) in viewingCard.checklists"
                :key="idx"
                class="d-flex align-center gap-2 py-2 border-b last:border-b-0"
              >
                <v-icon
                  :icon="item.isCompleted ? 'ri-checkbox-circle-fill' : 'ri-checkbox-blank-circle-line'"
                  :color="item.isCompleted ? 'success' : 'medium-emphasis'"
                  size="20"
                />
                <span :class="{ 'text-decoration-line-through text-medium-emphasis': item.isCompleted, 'text-body-2': true }">
                  {{ item.title }}
                </span>
              </div>
            </v-card>
          </div>
        </v-card-text>

        <v-card-actions class="pa-0 mt-3 pt-2 border-t d-flex justify-space-between">
          <v-btn
            color="secondary"
            variant="tonal"
            prepend-icon="ri-edit-line"
            size="small"
            @click="() => { isCardDetailOpen = false; openEditCard(viewingCard!); }"
          >
            Chỉnh Sửa Thẻ Này
          </v-btn>
          <v-btn variant="flat" color="primary" size="small" @click="isCardDetailOpen = false">
            Đóng
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- ===================================================================== -->
    <!-- DIALOG: TẠO / SỬA THẺ KANBAN                                          -->
    <!-- ===================================================================== -->
    <v-dialog v-model="isCardModalOpen" max-width="600px" persistent>
      <v-card class="pa-4 rounded-lg">
        <v-card-title class="d-flex align-center justify-space-between pa-0 mb-3">
          <span class="text-h6 font-weight-bold">
            {{ isEditCard ? 'Cập Nhật Thẻ Công Việc' : 'Tạo Thẻ Việc Kanban Mới (CRM)' }}
          </span>
          <v-btn icon="ri-close-line" variant="text" size="small" @click="isCardModalOpen = false" />
        </v-card-title>

        <v-card-text class="pa-0">
          <v-row dense>
            <v-col cols="12">
              <v-text-field
                v-model="cardForm.title"
                density="compact"
                variant="outlined"
                label="Tiêu đề công việc *"
                placeholder="vd: Cài đặt và kích hoạt bản quyền cho khách hàng"
              />
            </v-col>

            <v-col cols="12" md="6">
              <v-select
                v-model="cardForm.customerId"
                density="compact"
                variant="outlined"
                label="Gắn với Khách hàng CRM *"
                :items="crmStore.customers.map(c => ({ title: `${c.code} - ${c.companyName}`, value: c._id }))"
              />
            </v-col>

            <v-col cols="12" md="6">
              <v-select
                v-model="cardForm.columnId"
                density="compact"
                variant="outlined"
                label="Cột trạng thái"
                :items="crmStore.kanbanColumns.map(col => ({ title: col.title, value: col._id }))"
              />
            </v-col>

            <v-col cols="12" md="6">
              <v-select
                v-model="cardForm.priority"
                density="compact"
                variant="outlined"
                label="Mức độ ưu tiên"
                :items="[
                  { title: 'Khẩn cấp', value: 'URGENT' },
                  { title: 'Ưu tiên cao', value: 'HIGH' },
                  { title: 'Trung bình', value: 'MEDIUM' },
                  { title: 'Thấp', value: 'LOW' },
                ]"
              />
            </v-col>

            <v-col cols="12" md="6">
              <v-text-field
                v-model="cardForm.dueDate"
                type="date"
                density="compact"
                variant="outlined"
                label="Hạn hoàn thành"
              />
            </v-col>

            <v-col cols="12">
              <v-textarea
                v-model="cardForm.description"
                rows="2"
                density="compact"
                variant="outlined"
                label="Mô tả chi tiết công việc"
              />
            </v-col>

            <v-col cols="12">
              <v-select
                v-model="cardForm.assignees"
                multiple
                chips
                density="compact"
                variant="outlined"
                label="Nhân sự thực hiện"
                :items="crmStore.staffList.map(s => ({ title: s.name, value: s.id }))"
              />
            </v-col>

            <!-- Checklist -->
            <v-col cols="12">
              <div class="d-flex align-center justify-space-between mb-1">
                <span class="text-caption font-weight-bold">Checklist các bước thực hiện:</span>
                <v-btn size="x-small" variant="text" color="primary" prepend-icon="ri-add-line" @click="addChecklistRow">
                  Thêm mục
                </v-btn>
              </div>

              <div
                v-for="(item, idx) in cardForm.checklists"
                :key="idx"
                class="d-flex align-center gap-2 mb-1"
              >
                <v-checkbox v-model="item.isCompleted" density="compact" hide-details />
                <v-text-field
                  v-model="item.title"
                  density="compact"
                  variant="outlined"
                  hide-details
                  placeholder="Nội dung công việc con"
                />
                <v-btn icon="ri-close-line" size="x-small" variant="text" color="error" @click="removeChecklistRow(idx)" />
              </div>
            </v-col>
          </v-row>
        </v-card-text>

        <v-card-actions class="pa-0 mt-3 d-flex justify-end gap-2">
          <v-btn variant="tonal" size="small" @click="isCardModalOpen = false">Hủy</v-btn>
          <v-btn color="primary" size="small" :loading="isSavingCard" @click="saveCard">Lưu Thẻ Việc</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- ===================================================================== -->
    <!-- DIALOG: CHI TIẾT CƠ HỘI & HỢP ĐỒNG (DEAL DETAIL)                      -->
    <!-- ===================================================================== -->
    <v-dialog v-model="isDealDetailOpen" max-width="650px">
      <v-card v-if="viewingDeal" class="pa-5 rounded-lg">
        <div class="d-flex align-center justify-space-between mb-3">
          <div class="d-flex align-center gap-2">
            <v-chip size="small" :color="getStageColor(viewingDeal.pipelineStage)" variant="flat" class="font-weight-bold">
              {{ getStageText(viewingDeal.pipelineStage) }}
            </v-chip>
            <span class="text-caption text-medium-emphasis">ID: {{ viewingDeal._id }}</span>
          </div>
          <v-btn icon="ri-close-line" size="small" variant="text" @click="isDealDetailOpen = false" />
        </div>

        <h3 class="text-h6 font-weight-bold mb-2">{{ viewingDeal.dealName }}</h3>

        <div class="d-flex align-center gap-2 mb-4">
          <v-chip size="default" color="primary" variant="tonal" class="font-weight-bold text-subtitle-1">
            <v-icon icon="ri-money-dollar-circle-line" class="mr-1" />
            {{ formatMoney(viewingDeal.dealValue) }}
          </v-chip>
          <v-chip size="small" variant="outlined" color="info">
            Xác suất: {{ viewingDeal.probability }}%
          </v-chip>
        </div>

        <!-- Khách hàng liên kết -->
        <v-card variant="outlined" class="pa-3 mb-4 rounded-lg bg-surface">
          <div class="text-caption font-weight-bold text-medium-emphasis mb-2">KHÁCH HÀNG LIÊN KẾT</div>
          <div class="d-flex align-center justify-space-between">
            <div class="d-flex align-center gap-2">
              <v-avatar color="primary" size="36" variant="tonal">
                <v-icon icon="ri-building-line" size="20" />
              </v-avatar>
              <div>
                <div class="font-weight-bold text-body-2">{{ viewingDeal.customerName }}</div>
                <div class="text-caption text-medium-emphasis">Mã KH: {{ viewingDeal.customerCode }}</div>
              </div>
            </div>
            <v-btn
              size="small"
              variant="text"
              color="primary"
              prepend-icon="ri-arrow-right-line"
              @click="() => {
                isDealDetailOpen = false;
                const cust = crmStore.customers.find(c => c._id === viewingDeal?.customerId);
                if (cust) openCustomerDetail(cust);
                else switchTab('customers');
              }"
            >
              Hồ Sơ KH
            </v-btn>
          </div>
        </v-card>

        <!-- Pipeline Stage Tracker -->
        <div class="mb-4">
          <div class="text-caption font-weight-bold text-medium-emphasis mb-2">TIẾN TRÌNH PIPELINE (Bấm để chuyển nhanh)</div>
          <div class="d-flex flex-wrap gap-2">
            <v-btn
              v-for="st in [
                { id: 'DISCOVERY', label: 'Khảo sát' },
                { id: 'PROPOSAL', label: 'Báo giá' },
                { id: 'NEGOTIATION', label: 'Đàm phán' },
                { id: 'WON', label: 'Thành công (Won)' },
                { id: 'LOST', label: 'Thất bại (Lost)' },
              ]"
              :key="st.id"
              size="small"
              :variant="viewingDeal.pipelineStage === st.id ? 'flat' : 'outlined'"
              :color="getStageColor(st.id)"
              class="text-caption font-weight-bold"
              @click="updateDealStage(viewingDeal, st.id as any)"
            >
              <v-icon v-if="viewingDeal.pipelineStage === st.id" icon="ri-check-line" size="14" class="mr-1" />
              {{ st.label }}
            </v-btn>
          </div>
        </div>

        <!-- Thông tin chi tiết: Xác suất, Ngày dự kiến, Ghi chú -->
        <v-row dense class="mb-3">
          <v-col cols="6">
            <div class="text-caption text-medium-emphasis">Xác suất thành công</div>
            <div class="font-weight-bold text-body-2 mb-1">{{ viewingDeal.probability }}%</div>
            <v-progress-linear
              :model-value="viewingDeal.probability"
              :color="viewingDeal.probability >= 70 ? 'success' : viewingDeal.probability >= 40 ? 'warning' : 'error'"
              height="6"
              rounded
            />
          </v-col>
          <v-col cols="6">
            <div class="text-caption text-medium-emphasis">Dự kiến ký kết</div>
            <div class="font-weight-bold text-body-2">{{ formatDate(viewingDeal.expectedCloseDate) }}</div>
          </v-col>
        </v-row>

        <div v-if="viewingDeal.note" class="mb-4">
          <div class="text-caption text-medium-emphasis mb-1">Ghi chú & Điều khoản hợp đồng:</div>
          <div class="pa-3 bg-light rounded text-body-2">
            {{ viewingDeal.note }}
          </div>
        </div>

        <v-divider class="my-3" />

        <!-- Actions -->
        <div class="d-flex flex-wrap align-center justify-space-between gap-2">
          <div class="d-flex align-center gap-2">
            <v-btn
              color="primary"
              size="small"
              variant="tonal"
              prepend-icon="ri-kanban-view"
              @click="createKanbanFromDeal(viewingDeal)"
            >
              Tạo Thẻ Việc Kanban
            </v-btn>
            <v-btn
              color="default"
              size="small"
              variant="outlined"
              prepend-icon="ri-edit-line"
              @click="() => {
                const dealToEdit = viewingDeal;
                isDealDetailOpen = false;
                if (dealToEdit) openEditDeal(dealToEdit);
              }"
            >
              Sửa
            </v-btn>
            <v-btn
              color="error"
              size="small"
              variant="text"
              icon="ri-delete-bin-line"
              title="Xóa cơ hội này"
              @click="deleteDealConfirm(viewingDeal)"
            />
          </div>

          <v-btn variant="tonal" size="small" @click="isDealDetailOpen = false">Đóng</v-btn>
        </div>
      </v-card>
    </v-dialog>

    <!-- ===================================================================== -->
    <!-- DIALOG: THÊM / SỬA DEAL                                               -->
    <!-- ===================================================================== -->
    <v-dialog v-model="isDealModalOpen" max-width="500px">
      <v-card class="pa-4 rounded-lg">
        <v-card-title class="pa-0 mb-3 font-weight-bold text-subtitle-1">
          {{ isEditDeal ? 'Cập Nhật Cơ Hội / Hợp Đồng' : 'Thêm Cơ Hội / Hợp Đồng Mới' }}
        </v-card-title>
        <v-text-field v-model="dealForm.dealName" label="Tên Hợp Đồng *" density="compact" variant="outlined" class="mb-2" />
        <v-select
          v-model="dealForm.customerId"
          label="Khách Hàng *"
          density="compact"
          variant="outlined"
          class="mb-2"
          :items="crmStore.customers.map(c => ({ title: `${c.code} - ${c.companyName}`, value: c._id }))"
        />
        <v-text-field v-model="dealForm.dealValue" type="number" label="Giá Trị Hợp Đồng (VNĐ)" density="compact" variant="outlined" class="mb-2" />
        <v-select
          v-model="dealForm.pipelineStage"
          label="Giai Đoạn Pipeline"
          density="compact"
          variant="outlined"
          class="mb-2"
          :items="[
            { title: 'Khảo sát / Tiếp cận', value: 'DISCOVERY' },
            { title: 'Báo giá / Đề xuất', value: 'PROPOSAL' },
            { title: 'Đàm phán hợp đồng', value: 'NEGOTIATION' },
            { title: 'Đã ký kết (Won)', value: 'WON' },
            { title: 'Thất bại (Lost)', value: 'LOST' },
          ]"
        />
        <v-slider
          v-model="dealForm.probability"
          label="Xác suất (%)"
          min="0"
          max="100"
          step="5"
          thumb-label="always"
          density="compact"
          class="mb-2"
        />
        <v-text-field v-model="dealForm.expectedCloseDate" type="date" label="Ngày Dự Kiến Ký" density="compact" variant="outlined" class="mb-2" />
        <v-textarea v-model="dealForm.note" label="Ghi chú điều khoản" rows="2" density="compact" variant="outlined" />

        <v-card-actions class="pa-0 mt-3 d-flex justify-end gap-2">
          <v-btn variant="tonal" size="small" @click="isDealModalOpen = false">Hủy</v-btn>
          <v-btn color="primary" size="small" @click="saveDeal">
            {{ isEditDeal ? 'Cập Nhật' : 'Lưu Hợp Đồng' }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- ===================================================================== -->
    <!-- DIALOG: THÊM HOẠT ĐỘNG CSKH                                           -->
    <!-- ===================================================================== -->
    <v-dialog v-model="isActivityModalOpen" max-width="500px">
      <v-card class="pa-4 rounded-lg">
        <v-card-title class="pa-0 mb-3 font-weight-bold text-subtitle-1">Ghi Nhận Hoạt Động Chăm Sóc</v-card-title>
        <v-select
          v-model="actForm.activityType"
          label="Hình Thức Tương Tác"
          density="compact"
          variant="outlined"
          class="mb-2"
          :items="[
            { title: 'Cuộc gọi điện thoại', value: 'CALL' },
            { title: 'Buổi họp trực tiếp / Online', value: 'MEETING' },
            { title: 'Gửi Email báo giá / tài liệu', value: 'EMAIL' },
            { title: 'Ghi chú nội bộ CSKH', value: 'NOTE' },
          ]"
        />
        <v-select
          v-model="actForm.customerId"
          label="Khách Hàng"
          density="compact"
          variant="outlined"
          class="mb-2"
          :items="crmStore.customers.map(c => ({ title: `${c.code} - ${c.companyName}`, value: c._id }))"
        />
        <v-text-field v-model="actForm.title" label="Tiêu Đề *" density="compact" variant="outlined" class="mb-2" />
        <v-textarea v-model="actForm.description" label="Nội dung trao đổi / Kết luận" rows="3" density="compact" variant="outlined" />

        <v-card-actions class="pa-0 mt-3 d-flex justify-end gap-2">
          <v-btn variant="tonal" size="small" @click="isActivityModalOpen = false">Hủy</v-btn>
          <v-btn color="primary" size="small" @click="saveActivity">Lưu Hoạt Động</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.crm-page {
  width: 100%;
}

.customer-table tbody tr:hover,
.kanban-list-table tbody tr:hover {
  background-color: rgba(var(--v-theme-primary), 0.04);
}

.kanban-board-container {
  overflow-x: auto;
  padding-bottom: 8px;
  scrollbar-width: thin;
  scrollbar-color: rgba(var(--v-theme-on-surface), 0.18) transparent;
}

.kanban-board-container::-webkit-scrollbar {
  height: 5px;
}

.kanban-board-container::-webkit-scrollbar-track {
  background: transparent;
  border-radius: 4px;
}

.kanban-board-container::-webkit-scrollbar-thumb {
  background-color: rgba(var(--v-theme-on-surface), 0.18);
  border-radius: 4px;
  transition: background-color 0.2s ease;
}

.kanban-board-container::-webkit-scrollbar-thumb:hover {
  background-color: rgba(var(--v-theme-primary), 0.5);
}

.kanban-columns-row {
  display: flex;
  gap: 16px;
  min-width: 1080px;
}

.kanban-col-wrapper {
  flex: 1;
  min-width: 260px;
  max-width: 320px;
  background-color: rgba(var(--v-theme-on-surface), 0.03);
  border-radius: 8px;
  display: flex;
  flex-direction: column;
  transition: all 0.2s ease;
  border: 2px solid transparent;
}

.kanban-col-drop-active {
  background-color: rgba(var(--v-theme-primary), 0.08) !important;
  border: 2px dashed rgb(var(--v-theme-primary)) !important;
}

.kanban-col-header {
  background-color: rgba(var(--v-theme-surface), 1);
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}

.kanban-col-body {
  flex: 1;
  min-height: 480px;
  max-height: calc(100vh - 280px);
  overflow-y: auto;
  transition: background-color 0.2s ease;
  scrollbar-width: thin;
  scrollbar-color: rgba(var(--v-theme-on-surface), 0.16) transparent;
}

.kanban-col-body::-webkit-scrollbar {
  width: 4px;
}

.kanban-col-body::-webkit-scrollbar-track {
  background: transparent;
  border-radius: 4px;
}

.kanban-col-body::-webkit-scrollbar-thumb {
  background-color: rgba(var(--v-theme-on-surface), 0.16);
  border-radius: 4px;
  transition: background-color 0.2s ease;
}

.kanban-col-body::-webkit-scrollbar-thumb:hover {
  background-color: rgba(var(--v-theme-primary), 0.45);
}

.kanban-card {
  transition: transform 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease;
  cursor: grab;
  user-select: none;
}

.kanban-card:active {
  cursor: grabbing;
}

.kanban-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08) !important;
}

.kanban-card-dragging {
  opacity: 0.35 !important;
  transform: scale(0.98) rotate(1.5deg) !important;
  border: 1px dashed rgba(var(--v-theme-primary), 0.6) !important;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.15) !important;
}

.drag-handle {
  cursor: grab;
  opacity: 0.6;
}

.drag-handle:hover {
  opacity: 1;
}

.kanban-drop-placeholder {
  border: 2px dashed rgba(var(--v-theme-primary), 0.45);
  background-color: rgba(var(--v-theme-primary), 0.05);
  color: rgb(var(--v-theme-primary));
  border-radius: 8px;
  padding: 12px;
  text-align: center;
  font-size: 0.75rem;
  font-weight: 600;
  margin-top: 4px;
  margin-bottom: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  animation: pulse-drop 1.5s infinite;
}

@keyframes pulse-drop {
  0%, 100% {
    opacity: 0.6;
  }
  50% {
    opacity: 1;
  }
}

.line-clamp-2 {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.crm-nav-tab {
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  background-color: rgba(var(--v-theme-surface), 1);
  transition: all 0.2s ease;
}

.crm-nav-tab:hover {
  background-color: rgba(var(--v-theme-primary), 0.05);
  border-color: rgba(var(--v-theme-primary), 0.25);
  transform: translateX(2px);
}

.crm-nav-tab-active {
  background-color: rgba(var(--v-theme-primary), 0.08) !important;
  border-color: rgb(var(--v-theme-primary)) !important;
  box-shadow: 0 2px 8px rgba(var(--v-theme-primary), 0.12);
}

.sticky-tab-nav {
  position: sticky;
  top: 75px;
}

.deal-card {
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}

.deal-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.1) !important;
}

.custom-modal-scroll {
  scrollbar-width: thin;
  scrollbar-color: rgba(var(--v-theme-on-surface), 0.2) transparent;
}
.custom-modal-scroll::-webkit-scrollbar {
  width: 6px;
}
.custom-modal-scroll::-webkit-scrollbar-track {
  background: transparent;
}
.custom-modal-scroll::-webkit-scrollbar-thumb {
  background-color: rgba(var(--v-theme-on-surface), 0.2);
  border-radius: 4px;
}
.custom-modal-scroll::-webkit-scrollbar-thumb:hover {
  background-color: rgba(var(--v-theme-on-surface), 0.35);
}

:deep(.push-kanban-dialog > .v-overlay__content) {
  overflow: hidden !important;
  max-height: 85vh !important;
  border-radius: 16px !important;
}

:deep(.push-kanban-dialog .v-card) {
  overflow: hidden !important;
  display: flex !important;
  flex-direction: column !important;
  height: 85vh !important;
  max-height: 85vh !important;
  border-radius: 16px !important;
}

:deep(.push-kanban-dialog .v-card-text) {
  overflow-y: auto !important;
  min-height: 0 !important;
}
</style>
