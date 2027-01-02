<script setup lang="ts">
import {
  getActionColorConfig,
  getActionIconComponent,
  type ActionColorKey,
  type ActionIconKey,
} from '@/lib/actionAppearance'
import { cn } from '@/lib/utils'

/** Icon einer Aktion in ihrer Farbe, im Maß der Listenzeilen */
const props = defineProps<{
  icon: string
  color: string
}>()
</script>

<template>
  <span
    :class="cn(
      'flex size-9 shrink-0 items-center justify-center rounded-md',
      getActionColorConfig(props.color as ActionColorKey).badgeClass,
    )"
    aria-hidden="true"
  >
    <component :is="getActionIconComponent(props.icon as ActionIconKey)" class="size-[18px]" />
  </span>
</template>
