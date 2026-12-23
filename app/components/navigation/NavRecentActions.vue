<script setup lang="ts">
import { computed } from 'vue'
import { Tent } from '@lucide/vue'

import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { usePermissions } from '@/composables/usePermissions'
import { useRecentActions } from '@/composables/useRecentActions'

import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar'

const route = useRoute()
const { recentActions } = useRecentActions()
const { canAccessRoute } = usePermissions()
const { isModuleEnabled } = useOrganizationModules()

const isVisible = computed(() =>
  recentActions.value.length > 0 &&
  canAccessRoute('/actions') &&
  isModuleEnabled('actions'),
)
</script>

<template>
  <SidebarGroup
    v-if="isVisible"
    class="group-data-[collapsible=icon]:hidden"
  >
    <SidebarGroupLabel>
      Zuletzt geöffnet
    </SidebarGroupLabel>

    <SidebarGroupContent>
      <SidebarMenu>
        <SidebarMenuItem
          v-for="item in recentActions"
          :key="item.id"
        >
          <SidebarMenuButton
            as-child
            :tooltip="item.dateRange ? `${item.title} (${item.dateRange})` : item.title"
            :is-active="route.path === item.url"
            class="h-9 gap-3 text-muted-foreground hover:text-sidebar-foreground data-[active=true]:font-medium data-[active=true]:text-sidebar-foreground"
          >
            <NuxtLink :to="item.url">
              <Tent class="shrink-0" />
              <span class="truncate">{{ item.title }}</span>
            </NuxtLink>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarGroupContent>
  </SidebarGroup>
</template>
