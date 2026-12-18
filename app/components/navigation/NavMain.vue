<script setup lang="ts">
import type { Component } from 'vue'

import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarGroupContent,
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
    }[]
  }[]
}>()

const route = useRoute()
</script>

<template>
  <div class="flex flex-col gap-2">
    <SidebarGroup
      v-for="group in items"
      :key="group.label"
    >
      <SidebarGroupLabel v-if="group.label">
        {{ group.label }}
      </SidebarGroupLabel>

      <SidebarGroupContent>
        <SidebarMenu>
          <SidebarMenuItem
            v-for="item in group.items"
            :key="item.title"
          >
            <SidebarMenuButton
              as-child
              :tooltip="item.title"
              :is-active="route.path === item.url"
              class="h-10 gap-3 text-muted-foreground hover:text-sidebar-foreground data-[active=true]:font-medium data-[active=true]:text-sidebar-foreground"
            >
              <NuxtLink :to="item.url">
                <component :is="item.icon" />
                <span>{{ item.title }}</span>
              </NuxtLink>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  </div>
</template>