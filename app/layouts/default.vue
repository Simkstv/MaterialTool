<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppSidebar from '@/components/layout/AppSidebar.vue'
import MobileBottomNav from '@/components/navigation/MobileBottomNav.vue'
import OrganizationAccessModal from '@/components/administration/OrganizationAccessModal.vue'
import TemporaryOrganizationGate from '@/components/administration/TemporaryOrganizationGate.vue'
import PasswordConfirmationModal from '@/components/auth/PasswordConfirmationModal.vue'
import UserSettingsModal from '@/components/user/UserSettingsModal.vue'
import { HOME_ROUTE } from '@/lib/homePath'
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
const { user, activeOrganizationId, fetchUser, frontendOnly } = useCurrentUser()
const lifecycleTarget = computed(() => !frontendOnly && activeOrganizationId.value
  ? { organizationId: activeOrganizationId.value } : null)

let refreshingOrganization = false
async function refreshOrganizationContext() {
  if (refreshingOrganization || !user.value.id) return
  refreshingOrganization = true
  const previous = activeOrganizationId.value
  try {
    if (!await fetchUser()) return
    if (previous && !user.value.organizations.some(org => org.id === previous)) {
      // Leave the feature view of an organization that is no longer available.
      await navigateTo(HOME_ROUTE)
    }
  } catch {
    // The existing authentication middleware handles expired sessions.
  } finally {
    refreshingOrganization = false
  }
}

useRealtimeEvents({
  target: lifecycleTarget,
  ignoreSelf: true,
  onEvent(event) {
    if (event.type === 'organization.status.changed' || event.type === 'organization.details.changed') {
      void refreshOrganizationContext()
    }
  },
  onReconnect() { void refreshOrganizationContext() },
})
const { hidden: bottomNavHidden } = useMobileBottomNav()
const showMobileBottomNav = computed(() => !route.meta.hideMobileBottomNav)
/** Beim Seitenwechsel wandert die Leiste mit der Seite, für die Suche fährt sie nach unten weg */
const bottomNavTransition = ref<'mobile-nav-page' | 'mobile-nav-search'>('mobile-nav-page')
watch(showMobileBottomNav, () => { bottomNavTransition.value = 'mobile-nav-page' }, { flush: 'sync' })
watch(bottomNavHidden, () => { bottomNavTransition.value = 'mobile-nav-search' }, { flush: 'sync' })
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
      <TemporaryOrganizationGate>
      <div
        data-slot="page-scroll"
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
      </TemporaryOrganizationGate>
    </SidebarInset>

    <Transition :name="bottomNavTransition">
      <MobileBottomNav
        v-show="showMobileBottomNav && !bottomNavHidden"
        class="md:hidden"
      />
    </Transition>

    <UserSettingsModal />
    <OrganizationAccessModal />
    <PasswordConfirmationModal />
  </SidebarProvider>
</template>