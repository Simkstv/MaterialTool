
<script setup lang="ts">
import type { SidebarProps } from '@/components/ui/sidebar'
import siteLogo from '~/assets/img/logo/logo.svg?url'
import { defaultAvatar } from '@/lib/profileImages'

import {
  LayoutGrid,
  Tent,
  CookingPot,
  Package,
  ScanLine,
  TriangleAlert,
  ListTodo,
  UserRoundCog,
  Database,
} from '@lucide/vue'

import NavMain from '@/components/NavMain.vue'
import NavUser from '@/components/NavUser.vue'

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from '@/components/ui/sidebar'

const props = withDefaults(defineProps<SidebarProps>(), {
  collapsible: 'icon',
})

const data = {
  user: {
    name: 'Simon Ocker',
    type: 'Materialwart',
    role: 'Administrator',
    avatar: defaultAvatar,
  },

  navMain: [
    {
      label: '',
      items: [
        {
          title: 'Übersicht',
          url: '/dashboard',
          icon: LayoutGrid,
        },
      ],
    },
    {
      label: 'Planung',
      items: [
        {
          title: 'Aktionen',
          url: '/actions',
          icon: Tent,
        },
        {
          title: 'Kochbuch',
          url: '/cookbook',
          icon: CookingPot,
        },
      ],
    },
    {
      label: 'Material & Lager',
      items: [
        {
          title: 'Material',
          url: '/material',
          icon: Package,
        },
        {
          title: 'QR-Scanner',
          url: '/scanner',
          icon: ScanLine,
        },
      ],
    },
    {
      label: 'Verwaltung',
      items: [
        {
          title: 'Schäden',
          url: '/damages',
          icon: TriangleAlert,
        },
        {
          title: 'Inventur',
          url: '/inventur',
          icon: ListTodo,
        },
        {
          title: 'Stammdaten',
          url: '/masterdata',
          icon: Database,
        },
        {
          title: 'Admin',
          url: '/admin',
          icon: UserRoundCog,
        },
      ],
    },
  ],
}
</script>

<template>
  <Sidebar v-bind="props">

    <!-- Logo -->
    <SidebarHeader
      class="p-4 group-data-[collapsible=icon]:p-2"
    >
      <NuxtLink
        to="/dashboard"
        class="flex w-full items-center justify-center
               rounded-xl bg-white p-4
               group-data-[collapsible=icon]:rounded-md
               group-data-[collapsible=icon]:p-1"
      >
        <img
          :src="siteLogo"
          alt="Don Bosco Pfadfinder"
          class="h-auto w-full object-contain"
        />
      </NuxtLink>
    </SidebarHeader>

    <!-- Navigation -->
    <SidebarContent>
      <NavMain :items="data.navMain" />
    </SidebarContent>

    <!-- User profile -->
    <SidebarFooter>
      <NavUser :user="data.user" />
    </SidebarFooter>

    <SidebarRail />

  </Sidebar>
</template>
