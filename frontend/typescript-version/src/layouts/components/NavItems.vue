<script lang="ts" setup>
import VerticalNavSectionTitle from '@/@layouts/components/VerticalNavSectionTitle.vue'
import VerticalNavGroup from '@layouts/components/VerticalNavGroup.vue'
import VerticalNavLink from '@layouts/components/VerticalNavLink.vue'
import { useNotificationCenterStore } from '@/stores/useNotificationCenterStore'

const notifStore = useNotificationCenterStore()
</script>

<template>
  <!-- 👉 Dashboards -->
  <VerticalNavGroup :item="{
    title: 'Dashboards',
    icon: 'ri-home-smile-line',
  }">
    <VerticalNavLink :item="{
      title: 'Analytics',
      to: '/dashboard',
    }" />
    <VerticalNavLink :item="{
      title: 'ECommerce',
      href: 'https://demos.themeselection.com/materio-vuetify-vuejs-admin-template/demo-1/dashboards/ecommerce',
      target: '_blank',
      badgeContent: 'Pro',
      badgeClass: 'bg-light-primary text-primary',
    }" />
    <VerticalNavLink :item="{
      title: 'Academy',
      href: 'https://demos.themeselection.com/materio-vuetify-vuejs-admin-template/demo-1/dashboards/academy',
      target: '_blank',
      badgeContent: 'Pro',
      badgeClass: 'bg-light-primary text-primary',
    }" />
    <VerticalNavLink :item="{
      title: 'Logistics',
      href: 'https://demos.themeselection.com/materio-vuetify-vuejs-admin-template/demo-1/dashboards/logistics',
      target: '_blank',
      badgeContent: 'Pro',
      badgeClass: 'bg-light-primary text-primary',
    }" />
  </VerticalNavGroup>

  <!-- 👉 Front Pages -->
  <!-- <VerticalNavGroup
    :item="{
      title: 'Front Pages',
      icon: 'ri-file-copy-line',
      badgeContent: 'Pro',
      badgeClass: 'bg-light-primary text-primary',
    }"
  >
    <VerticalNavLink
      :item="{
        title: 'Landing',
        href: 'https://demos.themeselection.com/materio-vuetify-vuejs-admin-template/demo-1/front-pages/landing-page',
        target: '_blank',
      }"
    />
    <VerticalNavLink
      :item="{
        title: 'Pricing',
        href: 'https://demos.themeselection.com/materio-vuetify-vuejs-admin-template/demo-1/front-pages/pricing',
        target: '_blank',
      }"
    />
    <VerticalNavLink
      :item="{
        title: 'Payment',
        href: 'https://demos.themeselection.com/materio-vuetify-vuejs-admin-template/demo-1/front-pages/payment',
        target: '_blank',
      }"
    />
    <VerticalNavLink
      :item="{
        title: 'Checkout',
        href: 'https://demos.themeselection.com/materio-vuetify-vuejs-admin-template/demo-1/front-pages/checkout',
        target: '_blank',
      }"
    />
    <VerticalNavLink
      :item="{
        title: 'Help Center',
        href: 'https://demos.themeselection.com/materio-vuetify-vuejs-admin-template/demo-1/front-pages/help-center',
        target: '_blank',
      }"
    />
  </VerticalNavGroup> -->

  <!-- 👉 Apps & Pages -->
  <VerticalNavSectionTitle :item="{
    heading: 'Apps & Pages',
  }" />
  <!-- 👉 Phân hệ CRM B2B chuẩn theo Docs/tham-khao/tabCRM.md -->
  <VerticalNavGroup :item="{
    title: 'CRM',
    icon: 'ri-filter-3-line',
  }">
    <VerticalNavLink :item="{
      title: 'Khách hàng tiềm năng',
      icon: 'ri-user-search-line',
      to: '/crm/leads',
    }" />
    <VerticalNavLink :item="{
      title: 'Quy trình & Thương vụ',
      icon: 'ri-git-merge-line',
      to: '/crm/deals',
    }" />
    <VerticalNavLink :item="{
      title: 'Khách hàng tổ chức',
      icon: 'ri-building-2-line',
      to: '/crm/accounts',
    }" />
    <VerticalNavLink :item="{
      title: 'Danh mục sản phẩm',
      icon: 'ri-box-3-line',
      to: '/crm/products',
    }" />
    <VerticalNavLink :item="{
      title: 'Báo cáo kinh doanh',
      icon: 'ri-bar-chart-box-line',
      to: '/crm/reports',
    }" />
    <VerticalNavLink :item="{
      title: 'Cấu hình CRM',
      icon: 'ri-settings-4-line',
      to: '/crm/settings',
    }" />
  </VerticalNavGroup>
  <VerticalNavLink :item="{
    title: 'Trò Chuyện',
    icon: 'ri-wechat-line',
    to: '/chat',
    badgeContent: notifStore.chatUnreadTotal > 0 ? String(notifStore.chatUnreadTotal) : undefined,
    badgeClass: notifStore.chatUnreadTotal > 0 ? 'bg-error' : undefined,
  }" />
  <VerticalNavLink :item="{
    title: 'Lịch Công Việc',
    icon: 'ri-calendar-line',
    to: '/calendar',
  }" />

  <!-- 👉 Phân hệ Quản lý Bảo hành: chỉ hiển thị số thông báo thực tế khi có cảnh báo -->
  <VerticalNavGroup :item="{
    title: 'Quản lý Bảo hành',
    icon: 'ri-shield-check-line',
    badgeContent: notifStore.warrantyTotalCount > 0 ? String(notifStore.warrantyTotalCount) : undefined,
    badgeClass: notifStore.warrantyTotalCount > 0 ? 'bg-error' : undefined,
  }">
    <VerticalNavLink :item="{
      title: 'Phần mềm',
      icon: 'ri-apps-2-line',
      to: '/assets/software',
      badgeContent: notifStore.softwareCount > 0 ? String(notifStore.softwareCount) : undefined,
      badgeClass: notifStore.softwareCount > 0 ? 'bg-warning' : undefined,
    }" />
    <VerticalNavLink :item="{
      title: 'Phần cứng',
      icon: 'ri-computer-line',
      to: '/assets/hardware',
      badgeContent: notifStore.hardwareCount > 0 ? String(notifStore.hardwareCount) : undefined,
      badgeClass: notifStore.hardwareCount > 0 ? 'bg-error' : undefined,
    }" />
  </VerticalNavGroup>

  <!-- 👉 Quản lý Người Dùng: 2 tab Danh sách & Xem chi tiết chuẩn Materio tiếng Việt -->
  <VerticalNavGroup :item="{
    title: 'Người Dùng',
    icon: 'ri-user-settings-line',
  }">
    <VerticalNavLink :item="{
      title: 'Danh sách',
      icon: 'ri-list-check-2',
      to: '/apps/user/list',
    }" />
    <VerticalNavLink :item="{
      title: 'Xem chi tiết',
      icon: 'ri-user-search-line',
      to: '/apps/user/view',
    }" />
  </VerticalNavGroup>

  <VerticalNavLink :item="{
    title: 'Phân Quyền',
    icon: 'ri-shield-user-line',
    to: '/permissions',
  }" />

  <!-- <VerticalNavLink :item="{
    title: 'Login',
    icon: 'ri-login-box-line',
    to: '/login',
  }" />
  <VerticalNavLink :item="{
    title: 'Register',
    icon: 'ri-user-add-line',
    to: '/register',
  }" />
  <VerticalNavLink :item="{
    title: 'Error',
    icon: 'ri-information-line',
    to: '/no-existence',
  }" /> -->

  <!-- 👉 User Interface -->
  <!-- <VerticalNavSectionTitle :item="{
    heading: 'User Interface',
  }" />
  <VerticalNavLink :item="{
    title: 'Typography',
    icon: 'ri-text',
    to: '/typography',
  }" />
  <VerticalNavLink :item="{
    title: 'Icons',
    icon: 'ri-remixicon-line',
    to: '/icons',
  }" />
  <VerticalNavLink :item="{
    title: 'Cards',
    icon: 'ri-bar-chart-box-line',
    to: '/cards',
  }" /> -->

  <!-- 👉 Forms & Tables -->
  <!-- <VerticalNavSectionTitle :item="{
    heading: 'Forms & Tables',
  }" />
  <VerticalNavLink :item="{
    title: 'Form Layouts',
    icon: 'ri-layout-4-line',
    to: '/form-layouts',
  }" />
  <VerticalNavLink :item="{
    title: 'Form Validation',
    icon: 'ri-checkbox-multiple-line',
    href: 'https://demos.themeselection.com/materio-vuetify-vuejs-admin-template/demo-1/forms/form-validation',
    target: '_blank',
    badgeContent: 'Pro',
    badgeClass: 'bg-light-primary text-primary',
  }" />
  <VerticalNavLink :item="{
    title: 'Form Wizard',
    icon: 'ri-git-commit-line',
    href: 'https://demos.themeselection.com/materio-vuetify-vuejs-admin-template/demo-1/forms/form-wizard-numbered',
    target: '_blank',
    badgeContent: 'Pro',
    badgeClass: 'bg-light-primary text-primary',
  }" />
  <VerticalNavLink :item="{
    title: 'Tables',
    icon: 'ri-table-alt-line',
    to: '/tables',
  }" /> -->

  <!-- 👉 Others -->
  <!-- <VerticalNavSectionTitle :item="{
    heading: 'Others',
  }" />
  <VerticalNavLink :item="{
    title: 'Access Control',
    icon: 'ri-shield-line',
    href: 'https://demos.themeselection.com/materio-vuetify-vuejs-admin-template/demo-1/access-control',
    target: '_blank',
    badgeContent: 'Pro',
    badgeClass: 'bg-light-primary text-primary',
  }" />
  <VerticalNavLink :item="{
    title: 'Documentation',
    icon: 'ri-article-line',
    href: 'https://demos.themeselection.com/materio-vuetify-vuejs-admin-template/documentation/',
    target: '_blank',
  }" />
  <VerticalNavLink :item="{
    title: 'Raise Support',
    href: 'https://github.com/themeselection/materio-vuetify-vuejs-admin-template-free/issues',
    icon: 'ri-lifebuoy-line',
    target: '_blank',
  }" /> -->
</template>
