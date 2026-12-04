<script lang="ts" setup>
import type { NavGroup } from '@layouts/types'
import { ref, watchEffect } from 'vue'
import { useRoute } from 'vue-router'

const props = defineProps<{
  item: Omit<NavGroup, 'children'>
}>()

const route = useRoute()
const isOpen = ref(false)

watchEffect(() => {
  if (props.item.title === 'CRM' && route.path.includes('/crm')) {
    isOpen.value = true
  } else if (props.item.title === 'Dashboards' && (route.path.includes('/dashboard') || route.path === '/')) {
    isOpen.value = true
  } else if (props.item.title === 'Quản lý Bảo hành' && route.path.includes('/assets')) {
    isOpen.value = true
  } else if (props.item.title === 'Người Dùng' && route.path.includes('/apps/user')) {
    isOpen.value = true
  }
})
</script>

<template>
  <li
    class="nav-group"
    :class="isOpen && 'open'"
  >
    <div
      class="nav-group-label"
      @click="isOpen = !isOpen"
    >
      <VIcon
        :icon="item.icon || 'ri-checkbox-blank-circle-line'"
        class="nav-item-icon"
      />
      <span class="nav-item-title">{{ item.title }}</span>
      <span
        v-if="item.badgeContent"
        class="nav-item-badge"
        :class="item.badgeClass"
      >
        {{ item.badgeContent }}
      </span>
      <VIcon
        icon="ri-arrow-right-s-line"
        class="nav-group-arrow"
      />
    </div>
    <div class="nav-group-children-wrapper">
      <ul class="nav-group-children">
        <slot />
      </ul>
    </div>
  </li>
</template>

<style lang="scss">
.layout-vertical-nav {
  .nav-group {
    &-label {
      display: flex;
      align-items: center;
      cursor: pointer;
    }

    .nav-group-children-wrapper {
      display: grid;
      grid-template-rows: 0fr;
      transition: grid-template-rows 0.3s ease-in-out;

      .nav-group-children {
        overflow: hidden;
      }
    }

    &.open {
      .nav-group-children-wrapper {
        grid-template-rows: 1fr;
      }
    }
  }
}
</style>
