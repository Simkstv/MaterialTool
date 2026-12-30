<script setup lang="ts">
import { Tent } from '@lucide/vue'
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
      <div class="flex items-center justify-center gap-2 text-white">
        <div class="flex size-6 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Tent class="size-4" />
        </div>
        <span class="text-sm font-medium">
          {{ programData.name }}
        </span>
      </div>

      <slot />
    </div>
  </div>
</template>
