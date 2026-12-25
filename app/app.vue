<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useColorMode } from '@vueuse/core'
import 'vue-sonner/style.css'
import { Toaster } from '@/components/ui/sonner'

useColorMode({
  emitAuto: true,
})

const router = useRouter()
const transitionName = ref<'action-drawer-in' | 'action-drawer-out' | ''>('')

function isActionsIndex(path: string): boolean {
  return path === '/actions' || path === '/actions/'
}

function isActionDetail(path: string): boolean {
  return path.startsWith('/actions/') && path !== '/actions/'
}

let removeBeforeEach: (() => void) | null = null

// Enable CSS :active pseudo-class on touch taps in iOS Safari
const noopTouchStart = () => {}

onMounted(() => {
  document.addEventListener('touchstart', noopTouchStart, { passive: true })

  removeBeforeEach = router.beforeEach((to, from) => {
    if (!window.matchMedia('(max-width: 767px)').matches) {
      transitionName.value = ''
      return
    }

    if (isActionsIndex(from.path) && isActionDetail(to.path)) {
      transitionName.value = 'action-drawer-in'
      return
    }

    if (isActionDetail(from.path) && isActionsIndex(to.path)) {
      transitionName.value = 'action-drawer-out'
      return
    }

    transitionName.value = ''
  })
})

onBeforeUnmount(() => {
  document.removeEventListener('touchstart', noopTouchStart)
  removeBeforeEach?.()
  removeBeforeEach = null
})

const pageTransition = computed(() => ({
  name: transitionName.value || 'no-transition',
  mode: 'default' as const,
}))
</script>

<template>
  <NuxtLayout>
    <NuxtPage :transition="pageTransition" />
  </NuxtLayout>
  <Toaster position="bottom-left" />
</template>