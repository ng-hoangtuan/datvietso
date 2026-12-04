<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import CrmLeadsTab from '@/components/crm/CrmLeadsTab.vue'
import CrmPipelineDealsTab from '@/components/crm/CrmPipelineDealsTab.vue'
import CrmAccountsContactsTab from '@/components/crm/CrmAccountsContactsTab.vue'
import CrmProductsTab from '@/components/crm/CrmProductsTab.vue'
import CrmReportsTab from '@/components/crm/CrmReportsTab.vue'
import CrmSettingsTab from '@/components/crm/CrmSettingsTab.vue'

const route = useRoute()

type CrmView = 'leads' | 'deals' | 'accounts' | 'products' | 'reports' | 'settings'

const activeView = computed<CrmView>(() => {
  const p = route.path
  if (p.includes('/crm/leads')) return 'leads'
  if (p.includes('/crm/accounts')) return 'accounts'
  if (p.includes('/crm/products')) return 'products'
  if (p.includes('/crm/reports')) return 'reports'
  if (p.includes('/crm/settings')) return 'settings'
  return 'deals'
})
</script>

<template>
  <div class="crm-module-root">
    <CrmLeadsTab v-if="activeView === 'leads'" />
    <CrmPipelineDealsTab v-else-if="activeView === 'deals'" />
    <CrmAccountsContactsTab v-else-if="activeView === 'accounts'" />
    <CrmProductsTab v-else-if="activeView === 'products'" />
    <CrmReportsTab v-else-if="activeView === 'reports'" />
    <CrmSettingsTab v-else />
  </div>
</template>
