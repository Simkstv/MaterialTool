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
      class="pointer-events-auto flex w-full max-w-sm items-center justify-around gap-1.5 rounded-full border border-border/80 bg-background/90 p-2 shadow-lg backdrop-blur-md dark:bg-card/90"
    >
      <NuxtLink
        v-for="item in navItems"
        :key="item.url"
        :to="item.url"
        :aria-current="isActive(item.url) ? 'page' : undefined"
        :class="cn(
          'group flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-full py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        )"
      >
        <span
          :class="cn(
            'flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-200',
            isActive(item.url)
              ? 'bg-secondary text-foreground'
              : 'text-muted-foreground group-hover:text-foreground',
          )"
        >
          <Avatar
            v-if="item.isProfile"
            class="size-6 rounded-full"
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
            class="size-5 shrink-0"
          />
        </span>

        <span
          :class="cn(
            'max-w-full truncate text-[11px] leading-tight tracking-tight transition-colors',
            isActive(item.url)
              ? 'font-semibold text-foreground'
              : 'font-medium text-muted-foreground group-hover:text-foreground',
          )"
        >
          {{ item.label }}
        </span>
      </NuxtLink>
    </div>
  </nav>
</template>
