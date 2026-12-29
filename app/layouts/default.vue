<script setup lang="ts">
import { computed } from 'vue'
import AppSidebar from '@/components/layout/AppSidebar.vue'
import MobileBottomNav from '@/components/navigation/MobileBottomNav.vue'
import UserSettingsModal from '@/components/user/UserSettingsModal.vue'
import { cn } from '@/lib/utils'

import {
  SidebarInset,
  SidebarProvider,
} from '@/components/ui/sidebar'
import {
  SIDEBAR_COOKIE_MAX_AGE,
  SIDEBAR_COOKIE_NAME,
} from '@/components/ui/sidebar/utils'

const route = useRoute()
const showMobileBottomNav = computed(() => !route.meta.hideMobileBottomNav)
const isFixedMobileLayout = computed(() => Boolean(route.meta.fixedMobileLayout))
const sidebarOpen = useCookie<boolean>(SIDEBAR_COOKIE_NAME, {
  default: () => true,
  maxAge: SIDEBAR_COOKIE_MAX_AGE,
  path: '/',
})
</script>

<template>
  <SidebarProvider
    v-model:open="sidebarOpen"
    class="h-svh overflow-hidden"
  >
    <AppSidebar />

    <SidebarInset class="min-h-0 min-w-0 overflow-hidden">
      <div
        :class="cn(
          'min-h-0 min-w-0 flex-1 overflow-x-hidden overscroll-y-none scrollbar-subtle px-5 pt-5 md:flex md:flex-col md:gap-4 md:overflow-y-auto md:p-4',
          isFixedMobileLayout
            ? 'flex flex-col overflow-y-hidden pb-0 md:pb-[calc(env(safe-area-inset-bottom)+1rem)]'
            : 'block overflow-y-auto',
          !isFixedMobileLayout && (
            showMobileBottomNav
              ? 'pb-[calc(env(safe-area-inset-bottom)+5.25rem)]'
              : 'pb-[env(safe-area-inset-bottom)]'
          ),
        )"
      >
        <slot />
        <!-- ! Platz für den Inhalt -->
      </div>
    </SidebarInset>

    <MobileBottomNav
      v-if="showMobileBottomNav"
      class="md:hidden"
    />

    <UserSettingsModal />
  </SidebarProvider>
</template>