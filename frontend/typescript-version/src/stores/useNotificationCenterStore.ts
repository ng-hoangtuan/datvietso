import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { API_BASE, authHeader } from '@/utils/api'
import { useAuthStore } from '@/stores/useAuthStore'

export interface UnifiedNotification {
  id: string
  category: 'hardware' | 'software' | 'chat'
  title: string
  code?: string
  supplier?: string
  subtitle: string
  severity: 'error' | 'warning' | 'info' | 'primary'
  to: string
  time?: string
  unreadCount?: number

  /** Cảnh báo bảo hành: người dùng đã xem chưa (chat thì dùng unreadCount) */
  isRead?: boolean

  /** Id gốc ở backend — chat bị thêm tiền tố "chat-" nên cần giữ lại để gọi API */
  rawId?: string
}

/**
 * Trung tâm thông báo: nguồn duy nhất cho badge ở sidebar và khay thông báo
 * trên header.
 *
 * Trước đây store này chỉ là ảnh chụp mỗi 45 giây và không có cách nào đánh
 * dấu đã đọc, nên đọc tin nhắn rồi mà badge vẫn y nguyên tới khi tới nhịp
 * polling kế tiếp (bảo hành thì không bao giờ giảm). Nay store tự trừ ngay tại
 * chỗ khi đánh dấu đã đọc, rồi mới gọi API — giao diện phản hồi tức thì và
 * lần fetch sau chỉ xác nhận lại.
 */
export const useNotificationCenterStore = defineStore('notificationCenter', () => {
  const authStore = useAuthStore()

  /** Toàn bộ cảnh báo bảo hành backend trả về, kể cả đã đọc */
  const warrantyAll = ref<UnifiedNotification[]>([])
  const chatNotifications = ref<UnifiedNotification[]>([])
  const chatUnreadTotal = ref(0)
  const isLoading = ref(false)

  const actorId = () => String(authStore.user?.id || (authStore.user as any)?._id || '')

  // Badge chỉ đếm cái CHƯA đọc — đó mới là cái người dùng mong giảm đi
  const hardwareAlerts = computed(() => warrantyAll.value.filter(a => a.category === 'hardware' && !a.isRead))
  const softwareAlerts = computed(() => warrantyAll.value.filter(a => a.category === 'software' && !a.isRead))

  const hardwareCount = computed(() => hardwareAlerts.value.length)
  const softwareCount = computed(() => softwareAlerts.value.length)
  const warrantyTotalCount = computed(() => hardwareCount.value + softwareCount.value)
  const totalCount = computed(() => warrantyTotalCount.value + chatUnreadTotal.value)

  const allNotifications = computed<UnifiedNotification[]>(() => [
    ...hardwareAlerts.value,
    ...softwareAlerts.value,
    ...chatNotifications.value,
  ])

  /**
   * Dựng lại nhóm thông báo Trò chuyện từ danh sách phòng.
   *
   * Dùng cho cả hai nguồn: danh sách lấy qua HTTP ở `fetchAll`, và state sống
   * của useChatStore khi người dùng đang ở trang /chat. Trước đây hai nơi đếm
   * riêng nên đọc tin rồi badge vẫn giữ số cũ tới nhịp polling kế tiếp.
   */
  const syncChatRooms = (rooms: any[]) => {
    let unreadSum = 0
    const unreadRooms: UnifiedNotification[] = []

    for (const r of rooms || []) {
      const cnt = Number(r.unreadCount || 0)

      if (cnt > 0) {
        const rawId = String(r.id || r._id)

        unreadSum += cnt
        unreadRooms.push({
          id: `chat-${rawId}`,
          rawId,
          category: 'chat',
          title: r.name || 'Cuộc trò chuyện',
          subtitle: r.lastMessage?.content
            ? `${r.lastMessage.senderName ? `${r.lastMessage.senderName}: ` : ''}${r.lastMessage.content}`
            : `Bạn có ${cnt} tin nhắn chưa đọc`,
          severity: 'primary',
          to: '/chat',
          time: r.lastMessage?.time || '',
          unreadCount: cnt,
        })
      }
    }
    chatUnreadTotal.value = unreadSum
    chatNotifications.value = unreadRooms
  }

  const fetchAll = async () => {
    const id = actorId()
    if (!id) return

    isLoading.value = true
    try {
      const [warrantyRes, chatRes] = await Promise.allSettled([
        fetch(`${API_BASE}/api/assets/warranty/summary?actorId=${id}`, { headers: authHeader() }),
        fetch(`${API_BASE}/api/chat/conversations?userId=${id}`, { headers: authHeader() }),
      ])

      if (warrantyRes.status === 'fulfilled' && warrantyRes.value.ok) {
        const wData = await warrantyRes.value.json()

        warrantyAll.value = [
          ...(wData.hardwareAlerts || []),
          ...(wData.softwareAlerts || []),
        ].map((a: any) => ({ ...a, isRead: !!a.isRead, rawId: String(a.id) }))
      }

      if (chatRes.status === 'fulfilled' && chatRes.value.ok) {
        const cData = await chatRes.value.json()

        syncChatRooms(Array.isArray(cData) ? cData : (cData.conversations || []))
      }
    }
    catch {
      // Thông báo không phải chức năng chính, lỗi mạng thì để im
    }
    finally {
      isLoading.value = false
    }
  }

  /**
   * Trừ badge trò chuyện ngay khi người dùng mở một phòng.
   *
   * useChatStore.markRoomRead gọi sang đây, nhờ vậy badge rơi xuống cùng lúc
   * với lúc tin nhắn được đánh dấu đã đọc chứ không chờ nhịp polling 45 giây.
   * Không gọi API vì chính useChatStore đã gọi POST /conversations/:id/read.
   */
  const noteChatRoomRead = (roomId: string) => {
    const key = String(roomId)
    const hit = chatNotifications.value.find(n => n.rawId === key)

    if (!hit) return

    chatUnreadTotal.value = Math.max(0, chatUnreadTotal.value - Number(hit.unreadCount || 0))
    chatNotifications.value = chatNotifications.value.filter(n => n.rawId !== key)
  }

  /** Nút "Đọc hết" của nhóm Trò chuyện */
  const markAllChatRead = async () => {
    const id = actorId()
    if (!id) return

    // Xoá trước cho giao diện mượt; nếu API lỗi thì fetchAll sẽ dựng lại
    chatNotifications.value = []
    chatUnreadTotal.value = 0

    try {
      await fetch(`${API_BASE}/api/chat/conversations/read-all?userId=${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader() },
        body: JSON.stringify({ userId: id }),
      })
    }
    catch {
      await fetchAll()
    }
  }

  /** Đánh dấu đã đọc một/nhiều cảnh báo bảo hành */
  const markWarrantyRead = async (ids: string | string[]) => {
    const id = actorId()
    const list = (Array.isArray(ids) ? ids : [ids]).map(String).filter(Boolean)

    if (!id || !list.length) return

    const marked = new Set(list)

    warrantyAll.value = warrantyAll.value.map(a => (marked.has(String(a.rawId || a.id)) ? { ...a, isRead: true } : a))

    try {
      await fetch(`${API_BASE}/api/assets/warranty/read?actorId=${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader() },
        body: JSON.stringify({ ids: list }),
      })
    }
    catch {
      await fetchAll()
    }
  }

  /** Nút "Đọc hết" của nhóm Bảo hành */
  const markAllWarrantyRead = async () => {
    const id = actorId()
    if (!id) return

    warrantyAll.value = warrantyAll.value.map(a => ({ ...a, isRead: true }))

    try {
      await fetch(`${API_BASE}/api/assets/warranty/read?actorId=${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader() },
        body: JSON.stringify({ all: true }),
      })
    }
    catch {
      await fetchAll()
    }
  }

  return {
    warrantyAll,
    hardwareAlerts,
    softwareAlerts,
    chatNotifications,
    chatUnreadTotal,
    hardwareCount,
    softwareCount,
    warrantyTotalCount,
    totalCount,
    allNotifications,
    isLoading,
    fetchAll,
    syncChatRooms,
    noteChatRoomRead,
    markAllChatRead,
    markWarrantyRead,
    markAllWarrantyRead,
  }
})
