<script setup lang="ts">
import { computed } from 'vue'
import type { Component } from 'vue'
import { CookingPot, ListTodo, Tent } from '@lucide/vue'
import { defaultAvatar } from '@/lib/profileImages'
import { getModulePath } from '@/lib/accessMap'
import { useActionTasks } from '@/composables/useActionTasks'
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
  /** Offene Einträge; 0 blendet den Zähler aus */
  count?: number
}

const route = useRoute()
const { sidebarUser } = useCurrentUser()
const { canAccessRoute } = usePermissions()
const { isNavigationEnabled } = useOrganizationModules()

const { dueNowCount } = useActionTasks()

const navItems = computed<BottomNavItem[]>(() => {
  const candidates: BottomNavItem[] = [
    { label: 'Aktionen', url: '/actions', icon: Tent },
    { label: 'Aufgaben', url: '/tasks', icon: ListTodo, count: dueNowCount.value },
    { label: 'Kochbuch', url: '/cookbook', icon: CookingPot },
    { label: 'Profil', url: '/user', isProfile: true },
  ]

  return candidates.filter((item) => {
    if (item.isProfile) return true
    return canAccessRoute(item.url) && isNavigationEnabled(getModulePath(item.url))
  })
})

function isActive(url: string): boolean {
  return route.path === url || route.path.startsWith(`${url}/`)
}
</script>

<template>
  <nav
    data-slot="mobile-bottom-nav"
    aria-label="Hauptnavigation"
    class="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background pb-[env(safe-area-inset-bottom)]"
  >
    <div class="mx-auto flex min-h-16 w-full max-w-lg items-stretch justify-around px-2">
      <NuxtLink
        v-for="item in navItems"
        :key="item.url"
        :to="item.url"
        :aria-current="isActive(item.url) ? 'page' : undefined"
        :aria-label="item.count ? `${item.label}, ${item.count} offen` : item.label"
        class="group flex min-w-0 flex-1 flex-col items-center justify-center gap-1 py-1.5 focus-visible:outline-none"
      >
        <span
          :class="cn(
            'relative flex h-8 w-16 shrink-0 items-center justify-center rounded-full transition-colors duration-200 group-focus-visible:ring-2 group-focus-visible:ring-ring',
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

          <span
            v-if="item.count"
            class="absolute -top-px left-9 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-foreground px-1 text-[11px] font-semibold leading-3.5 tabular-nums text-background"
            aria-hidden="true"
          >
            {{ item.count > 99 ? '99+' : item.count }}
          </span>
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
