import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { API_BASE } from '@/utils/api'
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
}

export const useNotificationCenterStore = defineStore('notificationCenter', () => {
  const authStore = useAuthStore()

  const hardwareAlerts = ref<UnifiedNotification[]>([])
  const softwareAlerts = ref<UnifiedNotification[]>([])
  const chatNotifications = ref<UnifiedNotification[]>([])
  const chatUnreadTotal = ref(0)
  const isLoading = ref(false)

  const hardwareCount = computed(() => hardwareAlerts.value.length)
  const softwareCount = computed(() => softwareAlerts.value.length)
  const warrantyTotalCount = computed(() => hardwareCount.value + softwareCount.value)
  const totalCount = computed(() => warrantyTotalCount.value + chatUnreadTotal.value)

  const allNotifications = computed<UnifiedNotification[]>(() => [
    ...hardwareAlerts.value,
    ...softwareAlerts.value,
    ...chatNotifications.value,
  ])

  const fetchAll = async () => {
    const actorId = authStore.user?.id || (authStore.user as any)?._id || ''
    if (!actorId) return

    isLoading.value = true
    try {
      const [warrantyRes, chatRes] = await Promise.allSettled([
        fetch(`${API_BASE}/api/assets/warranty/summary?actorId=${actorId}`),
        fetch(`${API_BASE}/api/chat/conversations?userId=${actorId}`),
      ])

      if (warrantyRes.status === 'fulfilled' && warrantyRes.value.ok) {
        const wData = await warrantyRes.value.json()
        hardwareAlerts.value = wData.hardwareAlerts || []
        softwareAlerts.value = wData.softwareAlerts || []
      }

      if (chatRes.status === 'fulfilled' && chatRes.value.ok) {
        const cData = await chatRes.value.json()
        const rooms = Array.isArray(cData) ? cData : (cData.conversations || [])
        let unreadSum = 0
        const unreadRooms: UnifiedNotification[] = []

        for (const r of rooms) {
          const cnt = Number(r.unreadCount || 0)
          if (cnt > 0) {
            unreadSum += cnt
            unreadRooms.push({
              id: `chat-${r.id || r._id}`,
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
    }
    catch {
      // Silent fail
    }
    finally {
      isLoading.value = false
    }
  }

  return {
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
  }
})
