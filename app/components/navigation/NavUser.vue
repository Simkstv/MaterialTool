
<script setup lang="ts">
import { LogOut } from '@lucide/vue'
import { defaultAvatar } from '@/lib/profileImages'
import { Button } from '@/components/ui/button'

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@/components/ui/avatar'

import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar'

defineProps<{
  user: {
    name: string
    type: string
    role: string
    avatar: string
  }
}>()

const route = useRoute()
const { logout, frontendOnly } = useCurrentUser()
</script>

<template>
  <SidebarMenu>
    <SidebarMenuItem class="group-data-[collapsible=icon]:flex group-data-[collapsible=icon]:justify-center">
      <div
        class="flex w-full min-w-0 items-center gap-1 group-data-[collapsible=icon]:justify-center"
      >

        <SidebarMenuButton
          as-child
          size="lg"
          tooltip="Profil"
          :is-active="route.path === '/user' || route.path.startsWith('/user/')"
          class="relative h-12 min-w-0 flex-1 justify-start gap-2.5 rounded-lg bg-transparent px-2 text-sm font-medium text-muted-foreground before:pointer-events-none before:absolute before:inset-[1px] before:rounded-lg before:transition-colors before:content-[''] hover:bg-transparent hover:text-sidebar-foreground hover:before:bg-sidebar-accent/70 data-[active=true]:bg-transparent data-[active=true]:font-medium data-[active=true]:text-sidebar-foreground data-[active=true]:before:bg-background data-[active=true]:before:shadow-xs data-[active=true]:before:ring-1 data-[active=true]:before:ring-sidebar-border/60 group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:flex-none group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0 group-data-[collapsible=icon]:p-0! group-data-[collapsible=icon]:before:inset-[1px]"
        >
          <NuxtLink to="/user">
            <!-- Profilbild -->
            <Avatar class="relative z-10 size-8 shrink-0 rounded-lg">
              <AvatarImage
                :src="user.avatar || defaultAvatar"
                :alt="user.name"
              />

              <AvatarFallback>
                <img
                  :src="defaultAvatar"
                  alt="Standardprofilbild"
                  class="h-full w-full object-contain"
                />
              </AvatarFallback>
            </Avatar>

            <!-- Benutzerinformationen -->
            <div
              class="relative z-10 grid min-w-0 flex-1 text-left leading-none
                     group-data-[collapsible=icon]:hidden"
            >
              <span class="truncate text-sm font-medium leading-4 text-sidebar-foreground">
                {{ user.name }}
              </span>

              <span class="truncate text-xs leading-4 text-muted-foreground">
                {{ user.type }}
                <span class="mx-1">·</span>
                {{ user.role }}
              </span>
            </div>

            <!-- Frontend Development Badge -->
            <span
              v-if="frontendOnly"
              class="relative z-10 shrink-0 rounded-md bg-brand-amber
                     px-2 py-1 text-[10px] font-semibold
                     text-brand-amber-foreground
                     group-data-[collapsible=icon]:hidden"
              title="Frontend Development Mode"
            >
              DEV
            </span>
          </NuxtLink>
        </SidebarMenuButton>

        <!-- Logout -->
        <Button
          v-if="!frontendOnly"
          variant="ghost"
          size="icon-sm"
          class="shrink-0 hover:bg-destructive/10
                 hover:text-destructive
                 group-data-[collapsible=icon]:hidden"
          aria-label="Abmelden"
          title="Abmelden"
          @click="logout"
        >
          <LogOut class="size-4" />
        </Button>

      </div>
    </SidebarMenuItem>
  </SidebarMenu>
</template>
