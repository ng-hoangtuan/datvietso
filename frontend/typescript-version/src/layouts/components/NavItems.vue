<script lang="ts" setup>
import VerticalNavSectionTitle from '@/@layouts/components/VerticalNavSectionTitle.vue'
import VerticalNavGroup from '@layouts/components/VerticalNavGroup.vue'
import VerticalNavLink from '@layouts/components/VerticalNavLink.vue'
</script>

<template>
  <!-- 👉 Dashboards -->
  <VerticalNavGroup :item="{
    title: 'Dashboards',
    badgeContent: '5',
    badgeClass: 'bg-error',
    icon: 'ri-home-smile-line',
  }">
    <VerticalNavLink :item="{
      title: 'Analytics',
      to: '/dashboard',
    }" />
    <VerticalNavLink :item="{
      title: 'CRM',
      to: '/crm/customers',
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
  <!-- <VerticalNavLink
    :item="{
      title: 'Email',
      icon: 'ri-mail-line',
      href: 'https://demos.themeselection.com/materio-vuetify-vuejs-admin-template/demo-1/apps/email',
      target: '_blank',
      badgeContent: 'Pro',
      badgeClass: 'bg-light-primary text-primary',
    }"
  /> -->
  <!-- 👉 Phân hệ CRM & Kanban (Dropdown giống nhóm Dashboards) -->
  <VerticalNavGroup :item="{
    title: 'CRM',
    badgeContent: '4',
    badgeClass: 'bg-primary',
    icon: 'ri-customer-service-2-line',
  }">
    <VerticalNavLink :item="{
      title: 'Tiềm năng (Leads)',
      to: '/crm/leads',
    }" />
    <VerticalNavLink :item="{
      title: 'Khách hàng',
      to: '/crm/customers',
    }" />
    <VerticalNavLink :item="{
      title: 'Cơ hội (Deals)',
      to: '/crm/deals',
    }" />
    <VerticalNavLink :item="{
      title: 'Kanban',
      to: '/crm/kanban',
    }" />
  </VerticalNavGroup>
  <VerticalNavLink :item="{
    title: 'Trò Chuyện',
    icon: 'ri-wechat-line',
    to: '/chat',
  }" />
  <VerticalNavLink :item="{
    title: 'Lịch Công Việc',
    icon: 'ri-calendar-line',
    to: '/calendar',
  }" />

  <VerticalNavLink :item="{
    title: 'Quản lý Tài sản',
    icon: 'ri-archive-line',
    to: '/assets',
  }" />

  <!-- 👉 Quản lý Người Dùng (apps/user/list) -->
  <VerticalNavGroup :item="{
    title: 'Người Dùng',
    icon: 'ri-user-settings-line',
  }">
    <VerticalNavLink :item="{
      title: 'Danh sách',
      to: '/apps/user/list',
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
