<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import type { RouteLocationNormalized } from 'vue-router'
import { useColorMode } from '@vueuse/core'
import 'vue-sonner/style.css'
import { Toaster } from '@/components/ui/sonner'
import { useActionTransition } from '@/composables/useActionTransition'
import { useOpenActionMonth } from '@/composables/useOpenActionMonth'
import { useRealtimeEvents } from '@/composables/useRealtimeEvents'
import { isValidRealtimeId } from '@/lib/realtimeEvents'
import defaultIcon from '~/assets/img/logo/vatiplani-icon.svg?url'
import { brandingImageUrl, defaultBranding, type PlatformBranding } from '@/services/platformBrandingApi'

const { state: resolvedColorMode } = useColorMode({
  emitAuto: true,
})

// Statusleiste der installierten App: entspricht --background (Light/Dark) in tailwind.css
useHead({
  meta: [
    {
      name: 'theme-color',
      content: () => resolvedColorMode.value === 'dark' ? '#0a0a0a' : '#ffffff',
    },
  ],
})

const { user, activeOrganization, authenticated, frontendOnly, fetchUser } = useCurrentUser()
const brandingFetch = useRequestFetch()
const { data: branding } = useAsyncData<PlatformBranding>('platform-branding', () =>
  frontendOnly ? Promise.resolve(defaultBranding) : brandingFetch<PlatformBranding>('/api/public/branding', { cache: 'no-store', retry: 0, timeout: 5000 }).catch(() => defaultBranding),
)
useHead(() => ({
  link: [{ key: 'platform-favicon', rel: 'icon', type: 'image/svg+xml', href: brandingImageUrl(branding.value, 'favicon') || defaultIcon }],
}))
const featureContextKey = computed(() => JSON.stringify([user.value.id, activeOrganization.value?.id ?? null]))

const orgRealtimeTarget = computed(() => {
  const orgId = activeOrganization.value?.id
  if (frontendOnly || !authenticated.value || !isValidRealtimeId(orgId)) return null
  return { organizationId: orgId }
})

useRealtimeEvents({
  target: orgRealtimeTarget,
  ignoreSelf: false,
  onEvent(event) {
    if (event.type === 'organization.modules.changed' || event.type === 'organization.logo.changed'
      || event.type === 'organization.details.changed' || event.type === 'organization.status.changed'
      || event.type === 'role.permissions.changed'
      || (event.type === 'user.changed' && event.entityId === user.value.id)) {
      void fetchUser().catch(() => {})
    }
  },
  onReconnect() {
    void fetchUser().catch(() => {})
  },
  onDisconnect() {
    void fetchUser().catch(() => {})
  },
})
const router = useRouter()
const route = useRoute()
const { transitionActionColor, setTransitionActionId, clearTransitionActionId } = useActionTransition()
const openActionMonth = useOpenActionMonth()

type TransitionName =
  | 'page-push'
  | 'page-pop'
  | 'page-fade'
  | 'action-depth-in'
  | 'action-depth-out'
  | ''

const transitionName = ref<TransitionName>('')

function isActionsIndex(path: string): boolean {
  return path === '/actions' || path === '/actions/'
}

function isActionDetail(path: string): boolean {
  return path.startsWith('/actions/') && path !== '/actions/'
}

/** Ebene in der mobilen Navigation: 0 = Seite mit Bottom-Navigation, darüber liegende Seiten schieben sich davor */
function getMobileDepth(route: RouteLocationNormalized): number {
  if (!route.meta.hideMobileBottomNav) return 0
  return isActionDetail(route.path) ? 2 : 1
}

function getMobileTransition(to: RouteLocationNormalized, from: RouteLocationNormalized): TransitionName {
  // Wechselt das Layout (z. B. Login), baut sich die ganze Seite neu auf
  if (to.meta.layout !== from.meta.layout) return ''
  const difference = getMobileDepth(to) - getMobileDepth(from)
  if (difference > 0) return 'page-push'
  if (difference < 0) return 'page-pop'
  return 'page-fade'
}

// Hat der Browser die Wischgeste zurück schon selbst animiert, darf die Seite nicht ein zweites Mal einfahren
let browserAnimatedPath: string | null = null
function handlePopState(event: PopStateEvent) {
  browserAnimatedPath = event.hasUAVisualTransition
    ? window.location.pathname + window.location.search + window.location.hash
    : null
}

/** Art des laufenden Seitenwechsels für die schwebenden Buttons (siehe tailwind.css) */
let clearPageMotionTimer: ReturnType<typeof setTimeout> | undefined
function setPageMotion(name: TransitionName, keepsSearchBar: boolean) {
  clearTimeout(clearPageMotionTimer)
  const { dataset } = document.documentElement
  if (name) dataset.pageMotion = name === 'page-fade' && keepsSearchBar ? 'hold' : name
  else delete dataset.pageMotion
}

useNuxtApp().hook('page:finish', () => {
  clearTimeout(clearPageMotionTimer)
  clearPageMotionTimer = setTimeout(() => {
    delete document.documentElement.dataset.pageMotion
  }, 600)
})

function resetPageScroll() {
  if (transitionName.value !== 'page-fade') return
  document.querySelector('[data-slot="page-scroll"]')?.scrollTo({ top: 0, behavior: 'instant' })
}

function extractActionId(path: string): string | null {
  const match = path.match(/^\/actions\/([^/]+)/)
  return match?.[1] ? decodeURIComponent(match[1]) : null
}

let removeBeforeEach: (() => void) | null = null
let removeBeforeResolve: (() => void) | null = null
let removeAfterEach: (() => void) | null = null
let resolveViewUpdate: (() => void) | null = null

// Enable CSS :active pseudo-class on touch taps in iOS Safari
const noopTouchStart = () => {}

onMounted(() => {
  document.addEventListener('touchstart', noopTouchStart, { passive: true })
  window.addEventListener('popstate', handlePopState, { capture: true })

  removeBeforeEach = router.beforeEach((to, from) => {
    const isMobile = window.matchMedia('(max-width: 767px)').matches
    const goingIn = isActionsIndex(from.path) && isActionDetail(to.path)
    const goingOut = isActionDetail(from.path) && isActionsIndex(to.path)

    if (isMobile && to.path !== from.path) {
      transitionName.value = browserAnimatedPath === to.fullPath ? '' : getMobileTransition(to, from)
      browserAnimatedPath = null
      setPageMotion(transitionName.value, Boolean(to.meta.mobileSearchBar && from.meta.mobileSearchBar))
    }
    else {
      transitionName.value = ''
    }

    // Nur direkt zurück aus der Aktion steht der aufgeklappte Monat wieder offen
    if (to.path !== from.path && !goingIn && !goingOut) openActionMonth.value = null

    if (!goingIn && !goingOut) return

    if (goingIn) {
      const targetId = extractActionId(to.path)
      setTransitionActionId(targetId, transitionActionColor.value ?? null)
    }
    else if (goingOut) {
      const sourceId = extractActionId(from.path)
      setTransitionActionId(sourceId, transitionActionColor.value ?? null)
    }

    if (isMobile) return

    // Desktop: if View Transitions API is available, beforeResolve handles the animation
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!reducedMotion && typeof document.startViewTransition === 'function') {
      transitionName.value = ''
      return
    }

    transitionName.value = goingIn ? 'action-depth-in' : 'action-depth-out'
  })

  removeBeforeResolve = router.beforeResolve((to, from) => {
    if (window.matchMedia('(max-width: 767px)').matches) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    if (typeof document.startViewTransition !== 'function') return

    const goingIn = isActionsIndex(from.path) && isActionDetail(to.path)
    const goingOut = isActionDetail(from.path) && isActionsIndex(to.path)
    if (!goingIn && !goingOut) return

    if (resolveViewUpdate) {
      resolveViewUpdate()
      resolveViewUpdate = null
    }

    const direction = goingIn ? 'in' : 'out'
    document.documentElement.dataset.actionTransition = direction

    return new Promise<void>((resolve) => {
      try {
        const transition = document.startViewTransition(() => {
          return new Promise<void>((done) => {
            resolveViewUpdate = done
            setTimeout(() => {
              if (resolveViewUpdate === done) {
                done()
                resolveViewUpdate = null
              }
            }, 600)
            resolve()
          })
        })

        // Prevent unhandled rejections when rapid navigation aborts an in-flight View Transition
        transition.updateCallbackDone?.catch(() => {})
        transition.ready?.catch(() => {})
        transition.finished
          ?.catch(() => {})
          .finally(() => {
            delete document.documentElement.dataset.actionTransition
            if (direction === 'out') {
              requestAnimationFrame(() => clearTransitionActionId())
            }
          })
      }
      catch {
        delete document.documentElement.dataset.actionTransition
        resolve()
      }
    })
  })

  removeAfterEach = router.afterEach((to, from) => {
    if (resolveViewUpdate) {
      const done = resolveViewUpdate
      resolveViewUpdate = null
      // Wait for child onMounted + nextTick on /actions (e.g. ActionAgendaView scrollToYear)
      // before letting View Transitions capture the new snapshot.
      const wait = isActionsIndex(to.path)
        ? nextTick().then(() => nextTick())
        : nextTick()
      wait.then(() => done())
    }
    else if (isActionDetail(from.path) && isActionsIndex(to.path)) {
      // Fallback cleanup when View Transitions API wasn't used
      setTimeout(() => {
        if (isActionsIndex(router.currentRoute.value.path)) {
          clearTransitionActionId()
        }
      }, 400)
    }
  })
})

onBeforeUnmount(() => {
  document.removeEventListener('touchstart', noopTouchStart)
  window.removeEventListener('popstate', handlePopState, { capture: true })
  clearTimeout(clearPageMotionTimer)
  removeBeforeEach?.()
  removeBeforeResolve?.()
  removeAfterEach?.()
  removeBeforeEach = null
  removeBeforeResolve = null
  removeAfterEach = null
  resolveViewUpdate = null
})

/** Auf Mobile stehen Hinweise über der Bottom-Navigation statt darauf */
const toastMobileOffset = computed(() => ({
  bottom: route.meta.hideMobileBottomNav || route.meta.layout !== undefined
    ? 'calc(env(safe-area-inset-bottom) + 1rem)'
    : 'calc(env(safe-area-inset-bottom) + 4rem + 0.75rem)',
}))

const pageTransition = computed(() => {
  // Nie `false`: beim Umschalten würde Nuxt die alte Seite vor dem Wechsel einmal neu aufbauen
  if (!transitionName.value) return { css: false }
  return {
    name: transitionName.value,
    mode: transitionName.value.startsWith('action-depth-') || transitionName.value === 'page-fade'
      ? ('out-in' as const)
      : ('default' as const),
    onBeforeEnter: resetPageScroll,
  }
})
</script>

<template>
  <NuxtLayout :key="featureContextKey">
    <NuxtPage :transition="pageTransition" :page-key="route => route.path" />
  </NuxtLayout>
  <Toaster position="bottom-center" :mobile-offset="toastMobileOffset" />
</template>