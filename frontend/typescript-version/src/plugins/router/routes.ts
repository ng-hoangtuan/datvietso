export const routes = [
  { path: '/', redirect: '/dashboard' },
  {
    path: '/',
    component: () => import('@/layouts/default.vue'),
    children: [
      {
        path: 'dashboard',
        component: () => import('@/pages/dashboard.vue'),
      },
      {
        path: 'account-settings',
        component: () => import('@/pages/account-settings.vue'),
      },
      // {
      //   path: 'typography',
      //   component: () => import('@/pages/typography.vue'),
      // },
      // {
      //   path: 'icons',
      //   component: () => import('@/pages/icons.vue'),
      // },
      // {
      //   path: 'cards',
      //   component: () => import('@/pages/cards.vue'),
      // },
      // {
      //   path: 'tables',
      //   component: () => import('@/pages/tables.vue'),
      // },
      // {
      //   path: 'form-layouts',
      //   component: () => import('@/pages/form-layouts.vue'),
      // },
      {
        path: 'crm',
        component: () => import('@/pages/crm.vue'),
      },
      {
        path: 'crm/leads',
        component: () => import('@/pages/crm.vue'),
      },
      {
        path: 'crm/customers',
        component: () => import('@/pages/crm.vue'),
      },
      {
        path: 'crm/deals',
        component: () => import('@/pages/crm.vue'),
      },
      {
        path: 'crm/kanban',
        component: () => import('@/pages/crm.vue'),
      },
      {
        path: 'crm/activities',
        component: () => import('@/pages/crm.vue'),
      },
      {
        path: 'chat',
        component: () => import('@/pages/chat.vue'),
      },
      {
        path: 'kanban',
        component: () => import('@/pages/kanban.vue'),
      },
      {
        path: 'calendar',
        component: () => import('@/pages/calendar.vue'),
      },
      {
        path: 'assets',
        component: () => import('@/pages/assets.vue'),
      },
      {
        path: 'permissions',
        component: () => import('@/pages/permissions.vue'),
      },
      {
        path: 'users',
        component: () => import('@/pages/users.vue'),
      },
      {
        path: 'apps/user/list',
        component: () => import('@/pages/apps/user/list/index.vue'),
      },
    ],
  },
  {
    path: '/',
    component: () => import('@/layouts/blank.vue'),
    children: [
      {
        path: 'login',
        component: () => import('@/pages/login.vue'),
      },
      {
        path: 'register',
        component: () => import('@/pages/register.vue'),
      },
      {
        path: '/:pathMatch(.*)*',
        component: () => import('@/pages/[...error].vue'),
      },
    ],
  },
]
