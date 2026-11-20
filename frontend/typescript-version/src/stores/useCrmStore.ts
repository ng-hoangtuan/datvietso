import { defineStore } from 'pinia'
import { ref } from 'vue'
import { API_BASE, authToken } from '@/utils/api'
import { io as socketIo, Socket } from 'socket.io-client'

export interface CustomerContact {
  _id?: string
  fullName: string
  position?: string
  phone?: string
  email?: string
  isPrimary: boolean
}

export interface Customer {
  _id?: string
  code: string
  companyName: string
  contactName?: string
  email?: string
  phone?: string
  taxCode?: string
  address?: string
  website?: string
  industry?: string
  customerType: 'ENTERPRISE' | 'SME' | 'INDIVIDUAL'
  customerTier: 'STANDARD' | 'SILVER' | 'GOLD' | 'VIP'
  assignedTo?: string
  assignedUser?: {
    _id?: string
    fullName: string
    email?: string
    avatar?: string
    role?: string
  }
  status: 'PROSPECT' | 'ACTIVE' | 'INACTIVE'
  contacts: CustomerContact[]
  activeDealsCount?: number
  openTasksCount?: number
  deals?: CrmDeal[]
  cards?: KanbanCard[]
  activities?: CrmActivity[]
  createdAt?: string
  updatedAt?: string
}

export interface KanbanColumn {
  _id: string
  title: string
  color: string
  position: number
  wipLimit?: number
}

export interface KanbanChecklistItem {
  _id?: string
  title: string
  isCompleted: boolean
}

export interface KanbanAssignee {
  userId?: string
  name: string
  avatar?: string
}

export interface KanbanCard {
  _id?: string
  boardId?: string
  columnId: string
  customerId?: string
  customerCode?: string
  customerName?: string
  title: string
  description?: string
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'
  startDate?: string
  dueDate?: string
  position: number
  isCompleted: boolean
  completedAt?: string
  assignees: KanbanAssignee[]
  checklists: KanbanChecklistItem[]
  createdAt?: string
  updatedAt?: string
}

export interface CrmDeal {
  _id?: string
  customerId: string
  customerName?: string
  customerCode?: string
  dealName: string
  dealValue: number
  currency: string
  pipelineStage: 'DISCOVERY' | 'PROPOSAL' | 'NEGOTIATION' | 'WON' | 'LOST'
  probability: number
  expectedCloseDate?: string
  assignedTo?: string
  note?: string
  createdAt?: string
  updatedAt?: string
}

export interface CrmActivity {
  _id?: string
  customerId: string
  dealId?: string
  activityType: 'CALL' | 'MEETING' | 'EMAIL' | 'NOTE' | 'TASK'
  title: string
  description?: string
  scheduledAt?: string
  completedAt?: string
  performedBy?: string
  status: 'PENDING' | 'COMPLETED' | 'CANCELLED'
  createdAt?: string
  updatedAt?: string
}

export interface CrmStats {
  totalCustomers: number
  vipCustomers: number
  activeCustomers: number
  totalDeals: number
  totalDealValue: number
  wonDealValue: number
  totalTasks: number
  openTasks: number
  doneTasks: number
}

export interface StaffItem {
  id: string
  name: string
  email?: string
  role?: string
  avatar?: string
  department?: string
}

export const useCrmStore = defineStore('crm', () => {
  const stats = ref<CrmStats>({
    totalCustomers: 0,
    vipCustomers: 0,
    activeCustomers: 0,
    totalDeals: 0,
    totalDealValue: 0,
    wonDealValue: 0,
    totalTasks: 0,
    openTasks: 0,
    doneTasks: 0,
  })

  const customers = ref<Customer[]>([])
  const selectedCustomer = ref<Customer | null>(null)
  const isCustomerLoading = ref<boolean>(false)

  // Kanban state
  const kanbanColumns = ref<KanbanColumn[]>([])
  const kanbanCards = ref<KanbanCard[]>([])
  const kanbanTags = ref<{ _id: string; name: string; color: string }[]>([])
  const isKanbanLoading = ref<boolean>(false)

  // Deals & Activities state
  const deals = ref<CrmDeal[]>([])
  const activities = ref<CrmActivity[]>([])
  const staffList = ref<StaffItem[]>([])

  // UI state
  const searchQuery = ref<string>('')
  const filterTier = ref<string>('ALL')
  const filterStatus = ref<string>('ALL')
  const filterCustomerId = ref<string>('ALL')
  const kanbanViewMode = ref<'board' | 'list'>('board')

  let socket: Socket | null = null

  // ==========================================================================
  // HELPER CHỐNG TRÙNG LẶP DỮ LIỆU (DE-DUPLICATION UPSERT)
  // ==========================================================================
  const upsertCustomer = (cust: Customer, prepend = true) => {
    if (!cust || !cust._id) return
    const id = String(cust._id)
    const idx = customers.value.findIndex(c => String(c._id) === id)
    if (idx !== -1) {
      customers.value[idx] = { ...customers.value[idx], ...cust }
    } else if (prepend) {
      customers.value.unshift(cust)
    } else {
      customers.value.push(cust)
    }
  }

  const upsertKanbanCard = (card: KanbanCard, prepend = false) => {
    if (!card || !card._id) return
    const id = String(card._id)
    const idx = kanbanCards.value.findIndex(c => String(c._id) === id)
    if (idx !== -1) {
      kanbanCards.value[idx] = { ...kanbanCards.value[idx], ...card }
    } else if (prepend) {
      kanbanCards.value.unshift(card)
    } else {
      kanbanCards.value.push(card)
    }
  }

  const upsertDeal = (deal: CrmDeal, prepend = true) => {
    if (!deal || !deal._id) return
    const id = String(deal._id)
    const idx = deals.value.findIndex(d => String(d._id) === id)
    if (idx !== -1) {
      deals.value[idx] = { ...deals.value[idx], ...deal }
    } else if (prepend) {
      deals.value.unshift(deal)
    } else {
      deals.value.push(deal)
    }
  }

  const getHeaders = () => {
    const token = authToken()
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    }
  }

  // 1. Lấy thống kê
  const fetchStats = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/crm/stats`, { headers: getHeaders() })
      if (res.ok) {
        stats.value = await res.json()
      }
    } catch (err) {
      console.error('[CRM] fetchStats error:', err)
    }
  }

  // 2. Lấy danh sách khách hàng
  const fetchCustomers = async (params: { search?: string; tier?: string; status?: string; assignedTo?: string } = {}) => {
    isCustomerLoading.value = true
    try {
      const query = new URLSearchParams()
      const s = params.search ?? searchQuery.value
      const t = params.tier ?? filterTier.value
      const st = params.status ?? filterStatus.value

      if (s) query.append('search', s)
      if (t && t !== 'ALL') query.append('tier', t)
      if (st && st !== 'ALL') query.append('status', st)
      if (params.assignedTo) query.append('assignedTo', params.assignedTo)

      const res = await fetch(`${API_BASE}/api/crm/customers?${query.toString()}`, { headers: getHeaders() })
      if (res.ok) {
        const json = await res.json()
        const raw: Customer[] = json.data || []
        const map = new Map<string, Customer>()
        for (const item of raw) {
          if (item?._id) map.set(String(item._id), item)
        }
        customers.value = Array.from(map.values())
      }
    } catch (err) {
      console.error('[CRM] fetchCustomers error:', err)
    } finally {
      isCustomerLoading.value = false
    }
  }

  // 3. Chi tiết khách hàng
  const fetchCustomerById = async (id: string) => {
    try {
      const res = await fetch(`${API_BASE}/api/crm/customers/${id}`, { headers: getHeaders() })
      if (res.ok) {
        const data = await res.json()
        selectedCustomer.value = data
        return data
      }
    } catch (err) {
      console.error('[CRM] fetchCustomerById error:', err)
    }
    return null
  }

  // 4. Tạo mới khách hàng
  const createCustomer = async (payload: Partial<Customer>) => {
    try {
      const res = await fetch(`${API_BASE}/api/crm/customers`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(payload),
      })
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}))
        throw new Error(errJson.error || 'Lỗi tạo khách hàng')
      }
      const created = await res.json()
      upsertCustomer(created, true)
      await fetchStats()
      return created
    } catch (err) {
      console.error('[CRM] createCustomer error:', err)
      throw err
    }
  }

  // 5. Cập nhật khách hàng
  const updateCustomer = async (id: string, payload: Partial<Customer>) => {
    try {
      const res = await fetch(`${API_BASE}/api/crm/customers/${id}`, {
        method: 'PUT',
        headers: getHeaders(),
        body: JSON.stringify(payload),
      })
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}))
        throw new Error(errJson.error || 'Lỗi cập nhật khách hàng')
      }
      const updated = await res.json()
      upsertCustomer(updated, false)
      if (selectedCustomer.value && String(selectedCustomer.value._id) === String(id)) {
        selectedCustomer.value = { ...selectedCustomer.value, ...updated }
      }
      await fetchStats()
      return updated
    } catch (err) {
      console.error('[CRM] updateCustomer error:', err)
      throw err
    }
  }

  // 6. Xóa khách hàng
  const deleteCustomer = async (id: string) => {
    try {
      const res = await fetch(`${API_BASE}/api/crm/customers/${id}`, {
        method: 'DELETE',
        headers: getHeaders(),
      })
      if (!res.ok) throw new Error('Lỗi xóa khách hàng')
      customers.value = customers.value.filter(c => String(c._id) !== String(id))
      if (selectedCustomer.value && String(selectedCustomer.value._id) === String(id)) {
        selectedCustomer.value = null
      }
      await fetchStats()
      return true
    } catch (err) {
      console.error('[CRM] deleteCustomer error:', err)
      throw err
    }
  }

  // 7. Lấy Kanban board & cards
  const fetchKanban = async (customerId?: string) => {
    isKanbanLoading.value = true
    try {
      const query = new URLSearchParams()
      if (customerId && customerId !== 'ALL') query.append('customerId', customerId)
      const res = await fetch(`${API_BASE}/api/crm/kanban?${query.toString()}`, { headers: getHeaders() })
      if (res.ok) {
        const data = await res.json()
        kanbanColumns.value = data.columns || []
        const rawCards: KanbanCard[] = data.cards || []
        const map = new Map<string, KanbanCard>()
        for (const c of rawCards) {
          if (c?._id) map.set(String(c._id), c)
        }
        kanbanCards.value = Array.from(map.values())
        kanbanTags.value = data.tags || []
      }
    } catch (err) {
      console.error('[CRM] fetchKanban error:', err)
    } finally {
      isKanbanLoading.value = false
    }
  }

  // 8. Tạo thẻ Kanban
  const createKanbanCard = async (payload: Partial<KanbanCard>) => {
    try {
      const res = await fetch(`${API_BASE}/api/crm/kanban/cards`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(payload),
      })
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}))
        throw new Error(errJson.error || 'Lỗi tạo thẻ Kanban')
      }
      const created = await res.json()
      upsertKanbanCard(created, false)
      await fetchStats()
      return created
    } catch (err) {
      console.error('[CRM] createKanbanCard error:', err)
      throw err
    }
  }

  // 9. Di chuyển thẻ Kanban (đổi cột / vị trí)
  const moveKanbanCard = async (id: string, columnId: string, position?: number) => {
    const card = kanbanCards.value.find(c => c._id === id)
    const oldColId = card?.columnId
    if (card) {
      card.columnId = columnId
      const targetCol = kanbanColumns.value.find(col => col._id === columnId)
      if (targetCol && /Hoàn thành|Done/i.test(targetCol.title)) {
        card.isCompleted = true
      } else {
        card.isCompleted = false
      }
    }

    try {
      const res = await fetch(`${API_BASE}/api/crm/kanban/cards/${id}/move`, {
        method: 'PUT',
        headers: getHeaders(),
        body: JSON.stringify({ columnId, position }),
      })
      if (!res.ok) {
        if (card && oldColId) card.columnId = oldColId
        throw new Error('Lỗi cập nhật vị trí thẻ')
      }
      const updated = await res.json()
      const idx = kanbanCards.value.findIndex(c => c._id === id)
      if (idx !== -1) kanbanCards.value[idx] = updated
      await fetchStats()
      return updated
    } catch (err) {
      console.error('[CRM] moveKanbanCard error:', err)
      throw err
    }
  }

  // 10. Cập nhật thẻ Kanban
  const updateKanbanCard = async (id: string, payload: Partial<KanbanCard>) => {
    try {
      const res = await fetch(`${API_BASE}/api/crm/kanban/cards/${id}`, {
        method: 'PUT',
        headers: getHeaders(),
        body: JSON.stringify(payload),
      })
      if (!res.ok) throw new Error('Lỗi cập nhật thẻ')
      const updated = await res.json()
      const idx = kanbanCards.value.findIndex(c => c._id === id)
      if (idx !== -1) kanbanCards.value[idx] = updated
      return updated
    } catch (err) {
      console.error('[CRM] updateKanbanCard error:', err)
      throw err
    }
  }

  // 11. Xóa thẻ Kanban
  const deleteKanbanCard = async (id: string) => {
    try {
      const res = await fetch(`${API_BASE}/api/crm/kanban/cards/${id}`, {
        method: 'DELETE',
        headers: getHeaders(),
      })
      if (!res.ok) throw new Error('Lỗi xóa thẻ')
      kanbanCards.value = kanbanCards.value.filter(c => c._id !== id)
      await fetchStats()
      return true
    } catch (err) {
      console.error('[CRM] deleteKanbanCard error:', err)
      throw err
    }
  }

  // 12. Deals
  const fetchDeals = async (customerId?: string, stage?: string) => {
    try {
      const q = new URLSearchParams()
      if (customerId && customerId !== 'ALL') q.append('customerId', customerId)
      if (stage && stage !== 'ALL') q.append('stage', stage)
      const res = await fetch(`${API_BASE}/api/crm/deals?${q.toString()}`, { headers: getHeaders() })
      if (res.ok) {
        deals.value = await res.json()
      }
    } catch (err) {
      console.error('[CRM] fetchDeals error:', err)
    }
  }

  const createDeal = async (payload: Partial<CrmDeal>) => {
    try {
      const res = await fetch(`${API_BASE}/api/crm/deals`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(payload),
      })
      if (!res.ok) throw new Error('Lỗi tạo Deal')
      const created = await res.json()
      deals.value.unshift(created)
      await fetchStats()
      return created
    } catch (err) {
      console.error('[CRM] createDeal error:', err)
      throw err
    }
  }

  const updateDeal = async (id: string, payload: Partial<CrmDeal>) => {
    try {
      const res = await fetch(`${API_BASE}/api/crm/deals/${id}`, {
        method: 'PUT',
        headers: getHeaders(),
        body: JSON.stringify(payload),
      })
      if (!res.ok) throw new Error('Lỗi cập nhật Deal')
      const updated = await res.json()
      const idx = deals.value.findIndex(d => d._id === id)
      if (idx !== -1) deals.value[idx] = updated
      await fetchStats()
      return updated
    } catch (err) {
      console.error('[CRM] updateDeal error:', err)
      throw err
    }
  }

  const deleteDeal = async (id: string) => {
    try {
      const res = await fetch(`${API_BASE}/api/crm/deals/${id}`, {
        method: 'DELETE',
        headers: getHeaders(),
      })
      if (!res.ok) throw new Error('Lỗi xóa Deal')
      deals.value = deals.value.filter(d => String(d._id) !== String(id))
      await fetchStats()
      return true
    } catch (err) {
      console.error('[CRM] deleteDeal error:', err)
      throw err
    }
  }

  // 13. Activities
  const fetchActivities = async (customerId?: string) => {
    try {
      const q = new URLSearchParams()
      if (customerId && customerId !== 'ALL') q.append('customerId', customerId)
      const res = await fetch(`${API_BASE}/api/crm/activities?${q.toString()}`, { headers: getHeaders() })
      if (res.ok) {
        activities.value = await res.json()
      }
    } catch (err) {
      console.error('[CRM] fetchActivities error:', err)
    }
  }

  const createActivity = async (payload: Partial<CrmActivity>) => {
    try {
      const res = await fetch(`${API_BASE}/api/crm/activities`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(payload),
      })
      if (!res.ok) throw new Error('Lỗi ghi nhật ký')
      const created = await res.json()
      activities.value.unshift(created)
      return created
    } catch (err) {
      console.error('[CRM] createActivity error:', err)
      throw err
    }
  }

  // 14. Đổ dữ liệu khách hàng sang Kanban
  const pushCustomerToKanban = async (customerId: string, payload: any) => {
    try {
      const res = await fetch(`${API_BASE}/api/crm/customers/${customerId}/push-to-kanban`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(payload),
      })
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}))
        throw new Error(errJson.error || 'Lỗi đổ dữ liệu sang Kanban')
      }
      const card = await res.json()
      upsertKanbanCard(card, false)
      await fetchStats()
      return card
    } catch (err) {
      console.error('[CRM] pushCustomerToKanban error:', err)
      throw err
    }
  }

  // 15. Reset và nạp lại toàn bộ dữ liệu mẫu CRM phong phú
  const resetSeedData = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/crm/reset-seed`, {
        method: 'POST',
        headers: getHeaders(),
      })
      if (!res.ok) throw new Error('Lỗi nạp dữ liệu mẫu')
      await Promise.all([
        fetchStats(),
        fetchCustomers(),
        fetchKanban(),
        fetchDeals(),
        fetchActivities(),
      ])
      return true
    } catch (err) {
      console.error('[CRM] resetSeedData error:', err)
      throw err
    }
  }

  // 16. Nhân sự
  const fetchStaff = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/crm/staff`, { headers: getHeaders() })
      if (res.ok) {
        staffList.value = await res.json()
      }
    } catch (err) {
      console.error('[CRM] fetchStaff error:', err)
    }
  }

  // 15. WebSocket Realtime
  const initSocket = () => {
    if (socket) return
    try {
      socket = socketIo(API_BASE, { credentials: true, transports: ['websocket', 'polling'] })

      socket.on('crm:customer_created', (newCust: Customer) => {
        upsertCustomer(newCust, true)
        fetchStats()
      })

      socket.on('crm:customer_updated', (updated: Customer) => {
        upsertCustomer(updated, false)
        if (selectedCustomer.value && String(selectedCustomer.value._id) === String(updated._id)) {
          selectedCustomer.value = { ...selectedCustomer.value, ...updated }
        }
      })

      socket.on('crm:customer_deleted', ({ id }: { id: string }) => {
        customers.value = customers.value.filter(c => String(c._id) !== String(id))
        if (selectedCustomer.value && String(selectedCustomer.value._id) === String(id)) {
          selectedCustomer.value = null
        }
        fetchStats()
      })

      socket.on('crm:kanban_card_created', (card: KanbanCard) => {
        upsertKanbanCard(card, false)
        fetchStats()
      })

      socket.on('crm:kanban_card_moved', (card: KanbanCard) => {
        upsertKanbanCard(card, false)
      })

      socket.on('crm:kanban_card_updated', (card: KanbanCard) => {
        upsertKanbanCard(card, false)
      })

      socket.on('crm:kanban_card_deleted', ({ id }: { id: string }) => {
        kanbanCards.value = kanbanCards.value.filter(c => String(c._id) !== String(id))
        fetchStats()
      })
    } catch (err) {
      console.warn('[CRM] Socket connect failed:', err)
    }
  }

  return {
    stats,
    customers,
    selectedCustomer,
    isCustomerLoading,
    kanbanColumns,
    kanbanCards,
    kanbanTags,
    isKanbanLoading,
    deals,
    activities,
    staffList,
    searchQuery,
    filterTier,
    filterStatus,
    filterCustomerId,
    kanbanViewMode,
    fetchStats,
    fetchCustomers,
    fetchCustomerById,
    createCustomer,
    updateCustomer,
    deleteCustomer,
    pushCustomerToKanban,
    resetSeedData,
    fetchKanban,
    createKanbanCard,
    moveKanbanCard,
    updateKanbanCard,
    deleteKanbanCard,
    fetchDeals,
    createDeal,
    updateDeal,
    deleteDeal,
    fetchActivities,
    createActivity,
    fetchStaff,
    initSocket,
  }
})
