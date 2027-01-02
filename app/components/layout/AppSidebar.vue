<script setup lang="ts">
import type { SidebarProps } from '@/components/ui/sidebar'

import { useCurrentUser } from '@/composables/useCurrentUser'
import { useNavigation } from '@/composables/useNavigation'

import NavMain from '@/components/navigation/NavMain.vue'
import NavRecentActions from '@/components/navigation/NavRecentActions.vue'
import NavStammSwitcher from '@/components/navigation/NavStammSwitcher.vue'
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
// Die Liste nennt Aktionen der ausgewählten Organisation.
const { usable } = useTemporaryOrganization()
const { mainNavigation, adminNavigation } = useNavigation()
</script>

<template>
  <Sidebar v-bind="props">

    <!-- Stamm-Auswahl & Sidebar-Toggle -->
    <SidebarHeader class="p-2.5 pb-1.5 group-data-[collapsible=icon]:p-2">
      <NavStammSwitcher />
    </SidebarHeader>

    <!-- Navigation -->
    <SidebarContent class="gap-1 px-1 group-data-[collapsible=icon]:px-0">
      <NavMain :items="mainNavigation" />
      <NavRecentActions v-if="usable" />

      <div
        v-if="adminNavigation.length > 0"
        class="mt-auto pt-2"
      >
        <NavMain :items="adminNavigation" />
      </div>
    </SidebarContent>

    <!-- Benutzerprofil -->
    <SidebarFooter class="px-3 pb-2.5 pt-1 group-data-[collapsible=icon]:p-2">
      <NavUser :user="sidebarUser" />
    </SidebarFooter>

    <SidebarRail />

  </Sidebar>
</template>
