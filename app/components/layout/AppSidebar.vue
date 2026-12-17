<script setup lang="ts">
import type { SidebarProps } from '@/components/ui/sidebar'

import { programData } from '@/lib/commonVariables'

import { useCurrentUser } from '@/composables/useCurrentUser'
import { useNavigation } from '@/composables/useNavigation'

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
const { navigation } = useNavigation()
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
      <NavMain :items="navigation" />
    </SidebarContent>

    <!-- Benutzerprofil -->
    <SidebarFooter>
      <NavUser :user="sidebarUser" />
    </SidebarFooter>

    <SidebarRail />

  </Sidebar>
</template>