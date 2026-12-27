<script setup lang="ts">
import type { Component } from 'vue'
import { cn } from '@/lib/utils'

import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar'

defineProps<{
  items: {
    label: string
    items: {
      title: string
      url: string
      icon: Component
      mobileOnly?: boolean
    }[]
  }[]
}>()

const route = useRoute()

function isItemActive(url: string): boolean {
  if (url === '/toolverwaltung') {
    return route.path === url || route.path.startsWith(`${url}/`)
  }
  return route.path === url
}
</script>

<template>
  <div class="flex flex-col gap-1">
    <SidebarGroup
      v-for="group in items"
      :key="group.label"
      class="overflow-hidden py-1.5"
    >
      <SidebarGroupLabel
        v-if="group.label"
        class="overflow-hidden whitespace-nowrap px-2.5 text-xs font-medium text-muted-foreground transition-[height,opacity] duration-200 ease-out group-data-[collapsible=icon]:mt-0! group-data-[collapsible=icon]:h-0! group-data-[collapsible=icon]:opacity-0"
      >
        {{ group.label }}
      </SidebarGroupLabel>

      <SidebarGroupContent>
        <SidebarMenu class="gap-0">
          <SidebarMenuItem
            v-for="item in group.items"
            :key="item.url"
            :class="cn(
              item.mobileOnly
                ? 'md:hidden'
                : 'group-data-[collapsible=icon]:flex group-data-[collapsible=icon]:justify-center',
            )"
          >
            <SidebarMenuButton
              as-child
              :tooltip="item.title"
              :is-active="isItemActive(item.url)"
              class="relative h-[38px] gap-2.5 rounded-lg bg-transparent px-2.5 text-sm font-medium text-muted-foreground before:pointer-events-none before:absolute before:inset-[1px] before:rounded-lg before:transition-colors before:content-[''] hover:bg-transparent hover:text-sidebar-foreground hover:before:bg-sidebar-accent/70 data-[active=true]:bg-transparent data-[active=true]:font-medium data-[active=true]:text-sidebar-foreground data-[active=true]:before:bg-background data-[active=true]:before:shadow-xs data-[active=true]:before:ring-1 data-[active=true]:before:ring-sidebar-border/60 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0 group-data-[collapsible=icon]:before:inset-[1px]"
            >
              <NuxtLink :to="item.url">
                <component :is="item.icon" class="relative z-10 size-4 shrink-0" />
                <span class="relative z-10 truncate group-data-[collapsible=icon]:hidden">{{ item.title }}</span>
              </NuxtLink>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  </div>
</template>
