<script setup lang="ts">
import { useColorMode } from '@vueuse/core'

useColorMode({
  emitAuto: true,
})
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>