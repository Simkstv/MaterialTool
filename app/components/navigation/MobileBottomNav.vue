<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { Component } from 'vue'
import { CookingPot, ListTodo, ScanLine, Tent } from '@lucide/vue'
import { defaultAvatar } from '@/lib/profileImages'
import { getModulePath } from '@/lib/accessMap'
import { useActionTasks } from '@/composables/useActionTasks'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { handleActiveTabTap } from '@/composables/useMobileBottomNav'
import { usePermissions } from '@/composables/usePermissions'
import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { triggerHapticTap } from '@/lib/haptics'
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
    { label: 'Scannen', url: '/scanner', icon: ScanLine },
    { label: 'Kochbuch', url: '/cookbook', icon: CookingPot },
    { label: 'Profil', url: '/user', isProfile: true },
  ]

  return candidates.filter((item) => {
    if (item.isProfile) return true
    return canAccessRoute(item.url) && isNavigationEnabled(getModulePath(item.url))
  })
})

// Der angetippte Tab wird sofort aktiv, auch wenn die Seite noch lädt
const router = useRouter()
const pendingUrl = ref<string | null>(null)

function handleNavClick(url: string) {
  triggerHapticTap()
  if (route.path === url) {
    pendingUrl.value = null
    scrollToPageStart()
    return
  }
  pendingUrl.value = url
}

/** Tipp auf den bereits aktiven Tab: zurück an den Einstieg der Seite */
function scrollToPageStart() {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const behavior = reducedMotion ? 'instant' : 'smooth'
  if (handleActiveTabTap(behavior)) return
  document.querySelector('[data-slot="page-scroll"]')?.scrollTo({ top: 0, behavior })
}

watch(() => route.path, () => { pendingUrl.value = null })
const stopAfterEach = router.afterEach((_to, _from, failure) => {
  if (failure) pendingUrl.value = null
})
const stopOnError = router.onError(() => { pendingUrl.value = null })
onBeforeUnmount(() => {
  stopAfterEach()
  stopOnError()
})

function isActive(url: string): boolean {
  const path = pendingUrl.value ?? route.path
  return path === url || path.startsWith(`${url}/`)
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
        :to="route.path === item.url ? route.fullPath : item.url"
        :aria-current="isActive(item.url) ? 'page' : undefined"
        :aria-label="item.count ? `${item.label}, ${item.count} offen` : item.label"
        class="group flex min-w-0 flex-1 flex-col items-center justify-center gap-1 py-1.5 focus-visible:outline-none"
        @click="handleNavClick(item.url)"
      >
        <span
          :class="cn(
            'relative flex h-8 shrink-0 items-center justify-center rounded-full transition-colors duration-200 group-focus-visible:ring-2 group-focus-visible:ring-ring',
            item.isProfile ? 'w-8' : 'w-16',
            isActive(item.url)
              ? 'text-foreground'
              : 'text-muted-foreground group-hover:bg-muted/70 group-hover:text-foreground group-active:bg-secondary/70',
          )"
        >
          <!-- Aktive Pill wächst wie in Material 3 aus der Mitte auf, beim Profil als Kreis um das Bild -->
          <span
            :class="cn(
              'absolute inset-0 rounded-full bg-secondary transition-[scale,opacity] ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none',
              isActive(item.url) ? 'scale-100 opacity-100 duration-300' : 'opacity-0 duration-100',
              !isActive(item.url) && (item.isProfile ? 'scale-75' : 'scale-x-[0.4]'),
            )"
            aria-hidden="true"
          />

          <Avatar
            v-if="item.isProfile"
            :class="cn(
              'relative size-6 shrink-0 rounded-full transition-shadow duration-200',
              !isActive(item.url) && 'ring-1 ring-border',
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
            class="relative size-5 shrink-0"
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
