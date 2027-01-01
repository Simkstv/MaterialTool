<script setup lang="ts">
import BrandLogo from '@/components/common/BrandLogo.vue'
import loginBackground from '~/assets/img/backgrounds/login-background.webp'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  maxWidthClass?: string
}>(), {
  maxWidthClass: 'max-w-sm',
})

const programData = useProgramData()

useSeoMeta({
  title: () => programData.value.name,
  description: () => programData.value.description || undefined,
})
</script>

<template>
  <div
    class="flex min-h-dvh w-full items-center justify-center bg-cover bg-center bg-no-repeat p-6"
    :style="{ backgroundImage: `url(${loginBackground})` }"
  >
    <div :class="cn('flex w-full flex-col gap-6', props.maxWidthClass)">
      <BrandLogo :name="programData.name" appearance="on-dark" />

      <slot />
    </div>
  </div>
</template>
