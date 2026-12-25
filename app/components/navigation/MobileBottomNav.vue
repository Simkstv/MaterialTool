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
    data-slot="mobile-bottom-nav"
    aria-label="Hauptnavigation"
    class="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] dark:bg-card"
  >
    <div class="mx-auto flex min-h-16 w-full max-w-lg items-stretch justify-around px-2">
      <NuxtLink
        v-for="item in navItems"
        :key="item.url"
        :to="item.url"
        :aria-current="isActive(item.url) ? 'page' : undefined"
        :aria-label="item.label"
        class="group flex min-w-0 flex-1 flex-col items-center justify-center gap-1 py-1.5 focus-visible:outline-none"
      >
        <span
          :class="cn(
            'relative flex h-8 w-14 shrink-0 items-center justify-center rounded-full transition-colors duration-200 group-focus-visible:ring-2 group-focus-visible:ring-ring',
            isActive(item.url)
              ? 'bg-secondary text-foreground'
              : 'text-muted-foreground group-hover:bg-muted/70 group-hover:text-foreground group-active:bg-secondary/70',
          )"
        >
          <Avatar
            v-if="item.isProfile"
            :class="cn(
              'size-6 shrink-0 rounded-full transition-shadow duration-200',
              isActive(item.url) ? 'ring-2 ring-foreground/20' : 'ring-1 ring-border',
            )"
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
            'max-w-full truncate text-xs leading-4 tracking-[0.01em] transition-colors duration-200',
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
