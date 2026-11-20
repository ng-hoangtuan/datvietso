<script setup lang="ts">
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'

const router = useRouter()

onMounted(() => {
  // Kanban là phân hệ con trực thuộc CRM - tự động điều hướng sang Tab Kanban của CRM
  router.replace({ path: '/crm', query: { tab: 'kanban' } })
})
</script>

<template>
  <v-card class="pa-6 rounded-lg text-center elevation-1">
    <v-progress-circular indeterminate color="primary" size="48" class="mb-3" />
    <h3 class="text-h6 font-weight-bold">Bảng Quản Lý Công Việc & Điều Phối Kanban</h3>
    <p class="text-caption text-medium-emphasis mb-3">Đang mở phân hệ Kanban trực thuộc CRM...</p>
    <v-btn color="primary" variant="tonal" size="small" to="/crm?tab=kanban">
      Mở Ngay
    </v-btn>
  </v-card>
</template>
