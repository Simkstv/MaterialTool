<script setup lang="ts">
import type { SidebarProps } from '@/components/ui/sidebar'

import { useCurrentUser } from '@/composables/useCurrentUser'
import { useNavigation } from '@/composables/useNavigation'

import BrandLogo from '@/components/common/BrandLogo.vue'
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
const programData = useProgramData()
const { mainNavigation, adminNavigation } = useNavigation()
</script>

<template>
  <Sidebar v-bind="props">

    <!-- Stamm-Auswahl & Sidebar-Toggle -->
    <SidebarHeader class="p-2.5 pb-1.5 group-data-[collapsible=icon]:p-2">
      <BrandLogo :name="programData.name" collapse-in-sidebar />
      <NavStammSwitcher />
    </SidebarHeader>

    <!-- Navigation -->
    <SidebarContent class="gap-1 px-1 group-data-[collapsible=icon]:px-0">
      <NavMain :items="mainNavigation" />
      <NavRecentActions />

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
