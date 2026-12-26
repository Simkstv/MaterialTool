<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronDown, Plus } from '@lucide/vue'

import {
  getActionColorConfig,
  getActionIconComponent,
} from '@/lib/actionAppearance'
import { cn } from '@/lib/utils'

import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { usePermissions } from '@/composables/usePermissions'
import { useRecentActions } from '@/composables/useRecentActions'

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'

import {
  SidebarGroup,
  SidebarGroupAction,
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

const isExpanded = ref(true)

const isVisible = computed(() =>
  recentActions.value.length > 0 &&
  canAccessRoute('/actions') &&
  isModuleEnabled('actions'),
)
</script>

<template>
  <Collapsible
    v-if="isVisible"
    v-model:open="isExpanded"
    as-child
    class="group/collapsible"
  >
    <SidebarGroup
      class="overflow-hidden py-1.5 transition-[height,opacity] duration-200 ease-out group-data-[collapsible=icon]:pointer-events-none group-data-[collapsible=icon]:select-none group-data-[collapsible=icon]:opacity-0"
    >
      <div class="relative flex items-center">
        <SidebarGroupLabel
          as-child
          class="flex-1 overflow-hidden whitespace-nowrap px-1.5 pr-8 transition-[height,opacity] duration-200 ease-out group-data-[collapsible=icon]:mt-0! group-data-[collapsible=icon]:h-0! group-data-[collapsible=icon]:opacity-0"
        >
          <CollapsibleTrigger
            class="flex w-full items-center gap-1.5 rounded-md py-1 text-left text-xs font-medium text-muted-foreground transition-colors hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
          >
            <ChevronDown
              class="size-3.5 shrink-0 transition-transform duration-200 -rotate-90 group-data-[state=open]/collapsible:rotate-0"
            />
            <span class="truncate">Letzte Aktionen</span>
          </CollapsibleTrigger>
        </SidebarGroupLabel>

        <SidebarGroupAction
          as-child
          title="Alle Aktionen anzeigen"
          aria-label="Alle Aktionen anzeigen"
          class="top-1.5 right-1.5 text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground"
        >
          <NuxtLink to="/actions">
            <Plus class="size-4" />
          </NuxtLink>
        </SidebarGroupAction>
      </div>

      <CollapsibleContent>
        <SidebarGroupContent>
          <SidebarMenu class="gap-0 pt-0.5">
            <SidebarMenuItem
              v-for="item in recentActions"
              :key="item.id"
            >
              <SidebarMenuButton
                as-child
                :tooltip="item.dateRange ? `${item.title} (${item.dateRange})` : item.title"
                :is-active="route.path === item.url"
                class="relative h-[38px] gap-2.5 rounded-lg bg-transparent px-2 text-sm font-medium text-muted-foreground before:pointer-events-none before:absolute before:inset-x-0 before:inset-y-[1px] before:rounded-lg before:transition-colors before:content-[''] hover:bg-transparent hover:text-sidebar-foreground hover:before:bg-sidebar-accent/70 data-[active=true]:bg-transparent data-[active=true]:font-medium data-[active=true]:text-sidebar-foreground data-[active=true]:before:bg-background data-[active=true]:before:shadow-xs data-[active=true]:before:ring-1 data-[active=true]:before:ring-sidebar-border/60"
              >
                <NuxtLink :to="item.url">
                  <span
                    :class="cn(
                      'relative z-10 flex size-6 shrink-0 items-center justify-center rounded-md',
                      getActionColorConfig(item.color).badgeClass,
                    )"
                  >
                    <component
                      :is="getActionIconComponent(item.icon)"
                      class="size-3.5 shrink-0"
                    />
                  </span>
                  <span class="relative z-10 truncate">{{ item.title }}</span>
                </NuxtLink>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </CollapsibleContent>
    </SidebarGroup>
  </Collapsible>
</template>
