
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

const { logout, frontendOnly } = useCurrentUser()
</script>

<template>
  <SidebarMenu>
    <SidebarMenuItem>
      <div
        class="flex w-full min-w-0 items-center gap-1 p-1
               group-data-[collapsible=icon]:justify-center
               group-data-[collapsible=icon]:gap-0
               group-data-[collapsible=icon]:p-0"
      >

        <SidebarMenuButton
          as-child
          size="lg"
          tooltip="Profil"
          class="min-w-0 flex-1 group-data-[collapsible=icon]:flex-none"
        >
          <NuxtLink to="/user">
            <!-- Profilbild -->
            <Avatar class="size-8 shrink-0 rounded-lg">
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
              class="grid min-w-0 flex-1 text-left text-sm leading-tight
                     group-data-[collapsible=icon]:hidden"
            >
              <span class="truncate font-medium">
                {{ user.name }}
              </span>

              <span class="truncate text-xs">
                {{ user.type }}
                <span class="mx-1">·</span>
                {{ user.role }}
              </span>
            </div>
          </NuxtLink>
        </SidebarMenuButton>

        <!-- Frontend Development Badge -->
        <span
          v-if="frontendOnly"
          class="shrink-0 rounded-md bg-brand-amber
                 px-2 py-1 text-[10px] font-semibold
                 text-brand-amber-foreground
                 group-data-[collapsible=icon]:hidden"
          title="Frontend Development Mode"
        >
          DEV
        </span>

        <!-- Logout -->
        <Button
          v-else
          variant="ghost"
          size="icon-sm"
          class="hover:bg-destructive/10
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
