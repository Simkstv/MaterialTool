<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { useColorMode } from '@vueuse/core'
import 'vue-sonner/style.css'
import { Toaster } from '@/components/ui/sonner'

useColorMode({
  emitAuto: true,
})

// Enable CSS :active pseudo-class on touch taps in iOS Safari
const noopTouchStart = () => {}

onMounted(() => {
  document.addEventListener('touchstart', noopTouchStart, { passive: true })
})

onBeforeUnmount(() => {
  document.removeEventListener('touchstart', noopTouchStart)
})
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
  <Toaster position="bottom-left" />
</template>