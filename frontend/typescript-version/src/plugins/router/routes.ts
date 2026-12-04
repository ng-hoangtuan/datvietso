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
        redirect: '/crm/deals',
      },
      {
        path: 'crm/leads',
        component: () => import('@/pages/crm.vue'),
      },
      {
        path: 'crm/deals',
        component: () => import('@/pages/crm.vue'),
      },
      {
        path: 'crm/accounts',
        component: () => import('@/pages/crm.vue'),
      },
      {
        path: 'crm/products',
        component: () => import('@/pages/crm.vue'),
      },
      {
        path: 'crm/reports',
        component: () => import('@/pages/crm.vue'),
      },
      {
        path: 'crm/settings',
        component: () => import('@/pages/crm.vue'),
      },
      {
        path: 'chat',
        component: () => import('@/pages/chat.vue'),
      },
      {
        path: 'calendar',
        component: () => import('@/pages/calendar.vue'),
      },
      {
        path: 'assets',
        redirect: '/assets/software',
      },
      {
        path: 'assets/software',
        component: () => import('@/pages/assets.vue'),
      },
      {
        path: 'assets/hardware',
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
      {
        path: 'apps/user/view',
        component: () => import('@/pages/apps/user/view/[id].vue'),
      },
      {
        path: 'apps/user/view/:id',
        component: () => import('@/pages/apps/user/view/[id].vue'),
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
