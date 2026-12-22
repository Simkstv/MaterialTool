<script setup lang="ts">
import { computed } from 'vue'
import type { Component } from 'vue'
import { CookingPot, LayoutGrid, Tent } from '@lucide/vue'
import { defaultAvatar } from '@/lib/profileImages'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { usePermissions } from '@/composables/usePermissions'
import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { cn } from '@/lib/utils'

interface BottomNavItem {
  label: string
  url: string
  icon?: Component
  isProfile?: boolean
}

const route = useRoute()
const { sidebarUser } = useCurrentUser()
const { canAccessRoute } = usePermissions()
const { isNavigationEnabled } = useOrganizationModules()

const navItems = computed<BottomNavItem[]>(() => {
  const candidates: BottomNavItem[] = [
    { label: 'Übersicht', url: '/dashboard', icon: LayoutGrid },
    { label: 'Aktionen', url: '/actions', icon: Tent },
    { label: 'Kochbuch', url: '/cookbook', icon: CookingPot },
    { label: 'Profil', url: '/user', isProfile: true },
  ]

  return candidates.filter((item) => {
    if (item.isProfile) return true
    return canAccessRoute(item.url) && isNavigationEnabled(item.url)
  })
})

function isActive(url: string): boolean {
  if (url === '/dashboard') {
    return route.path === '/' || route.path === '/dashboard' || route.path.startsWith('/dashboard/')
  }
  return route.path === url || route.path.startsWith(`${url}/`)
}
</script>

<template>
  <nav
    aria-label="Hauptnavigation"
    class="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
  >
    <div
      class="pointer-events-auto flex w-full max-w-md items-center justify-between rounded-full border border-border bg-background p-1.5 shadow-lg dark:bg-card"
    >
      <NuxtLink
        v-for="item in navItems"
        :key="item.url"
        :to="item.url"
        :aria-current="isActive(item.url) ? 'page' : undefined"
        :aria-label="item.label"
        :class="cn(
          'flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full text-[13px] whitespace-nowrap transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          isActive(item.url)
            ? 'bg-secondary px-3 font-semibold text-foreground'
            : 'px-2 font-medium text-muted-foreground hover:text-foreground active:bg-secondary/80 active:text-foreground',
        )"
      >
        <template v-if="isActive(item.url)">
          <Avatar
            v-if="item.isProfile"
            class="size-4.5 shrink-0 rounded-full"
          >
            <AvatarImage
              :src="sidebarUser.avatar || defaultAvatar"
              :alt="sidebarUser.name || 'Profil'"
            />
            <AvatarFallback>
              <img
                :src="defaultAvatar"
                alt="Standardprofilbild"
                class="h-full w-full object-contain"
              >
            </AvatarFallback>
          </Avatar>

          <component
            :is="item.icon"
            v-else
            class="size-4 shrink-0"
          />
        </template>

        <span class="leading-none tracking-tight">
          {{ item.label }}
        </span>
      </NuxtLink>
    </div>
  </nav>
</template>
