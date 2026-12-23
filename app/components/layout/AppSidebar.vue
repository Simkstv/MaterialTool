<script setup lang="ts">
import { PanelLeftClose, PanelLeftOpen } from '@lucide/vue'
import type { SidebarProps } from '@/components/ui/sidebar'

import { programData } from '@/lib/commonVariables'

import { useCurrentUser } from '@/composables/useCurrentUser'
import { useNavigation } from '@/composables/useNavigation'

import NavMain from '@/components/navigation/NavMain.vue'
import NavRecentActions from '@/components/navigation/NavRecentActions.vue'
import NavUser from '@/components/navigation/NavUser.vue'

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar'

const props = withDefaults(defineProps<SidebarProps>(), {
  collapsible: 'icon',
})

const { sidebarUser } = useCurrentUser()
const { navigation } = useNavigation()
const { isMobile, open } = useSidebar()
</script>

<template>
  <Sidebar v-bind="props">

    <!-- Logo & Sidebar-Toggle -->
    <SidebarHeader
      class="flex-row items-center justify-between gap-2 px-3 py-2.5 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-2"
    >
      <NuxtLink
        to="/dashboard"
        class="flex min-w-0 items-center rounded-md bg-white px-2 py-1 group-data-[collapsible=icon]:hidden"
      >
        <img
          :src="programData.programLogo"
          :alt="programData.programName"
          class="h-7 w-auto object-contain"
        />
      </NuxtLink>

      <SidebarTrigger class="shrink-0 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground">
        <PanelLeftClose v-if="isMobile || open" class="size-4" />
        <PanelLeftOpen v-else class="size-4" />
      </SidebarTrigger>
    </SidebarHeader>

    <!-- Navigation -->
    <SidebarContent>
      <NavMain :items="navigation" />
      <NavRecentActions />
    </SidebarContent>

    <!-- Benutzerprofil -->
    <SidebarFooter>
      <NavUser :user="sidebarUser" />
    </SidebarFooter>

    <SidebarRail />

  </Sidebar>
</template>