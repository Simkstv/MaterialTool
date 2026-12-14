
<script setup lang="ts">
import type { SidebarProps } from '@/components/ui/sidebar'
import { programData, profileImages, defaultAvatar } from '@/lib/commonVariables'

import { computed } from 'vue'
import { usePermissions } from '@/composables/usePermissions'
import { useCurrentUser } from '@/composables/useCurrentUser'
const { isNavigationEnabled } = useOrganizationModules()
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
  ShieldKeyhole,
  ShieldBan,
  BrickWallShield,
} from '@lucide/vue'

import NavMain from '@/components/navigation/NavMain.vue'
import NavUser from '@/components/navigation/NavUser.vue'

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

const { sidebarUser } = useCurrentUser()

const data = {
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
          url: '/stammdata',
          icon: Database,
        },
        {
          title: 'Admin',
          url: '/admin',
          icon: UserRoundCog,
        },
      ],
    },
    {
      label: 'Tool Verwaltung',
      items: [
        {
          title: 'Tool-Administration',
          url: '/toolverwaltung/ToolAdministration',
          icon: BrickWallShield
        },
        {
          title: 'Stamm-Administration',
          url: '/toolverwaltung/StammAdministration',
          icon: ShieldKeyhole
        },
        {
          title: 'User-Administration',
          url: '/toolverwaltung/UserAdministration',
          icon: ShieldBan
        },
      ], 
    }
  ],
}
const { canAccessRoute } = usePermissions()

const filteredNavMain = computed(() => {
  return data.navMain
    .map(section => ({
      ...section,

      items: section.items.filter(item =>
        canAccessRoute(item.url) &&
        isNavigationEnabled(item.url),
      ),
    }))
    .filter(section => section.items.length > 0)
})
</script>

<template>
  <Sidebar v-bind="props">

    <!-- Logo -->
    <SidebarHeader
      class="p-4 group-data-[collapsible=icon]:p-2"
    >
      <NuxtLink
        to="/dashboard"
        class="flex w-full items-center justify-center rounded-xl bg-white p-4 group-data-[collapsible=icon]:rounded-md group-data-[collapsible=icon]:p-1"
      >
        <img
          :src="programData.programLogo"
          alt="Logo"
          class="h-auto w-full object-contain"
        />
      </NuxtLink>
    </SidebarHeader>

    <!-- Navigation -->
    <SidebarContent>
      <NavMain :items="filteredNavMain" />
    </SidebarContent>

    <!-- User profile -->
    <SidebarFooter>
      <NavUser :user="sidebarUser" />
    </SidebarFooter>

    <SidebarRail />

  </Sidebar>
</template>
