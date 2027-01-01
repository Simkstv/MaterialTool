<script lang="ts">
export type InboxVariant = 'desktop' | 'mobile'
</script>

<script setup lang="ts">
import { ChevronRight } from '@lucide/vue'
import { NuxtLink } from '#components'
import MobileListItem from '@/components/common/MobileListItem.vue'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  variant: InboxVariant
  label: string
  description?: string
  /** Kurzer Hinweis am rechten Rand */
  value?: string
  to?: string
  /** Titel zurücknehmen, z. B. bei Erledigtem */
  muted?: boolean
}>(), {
  description: undefined,
  value: undefined,
  to: undefined,
  muted: false,
})

const emit = defineEmits<{
  /** Ein Eintrag mit Ziel wurde angeklickt */
  navigate: []
}>()
</script>

<template>
  <MobileListItem
    v-if="props.variant === 'mobile'"
    detailed
    :label="props.label"
    :description="props.description"
    :value="props.value"
    :to="props.to"
    :muted="props.muted"
    @click="emit('navigate')"
  >
    <template #leading>
      <slot name="leading" />
    </template>
  </MobileListItem>

  <component
    :is="props.to ? NuxtLink : 'div'"
    v-else
    :to="props.to"
    :class="cn(
      'flex items-center gap-3 p-3',
      props.to && 'transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
    )"
    @click="props.to && emit('navigate')"
  >
    <slot name="leading" />
    <span class="flex min-w-0 flex-1 flex-col">
      <span
        :class="cn(
          'truncate text-sm font-medium leading-5',
          props.muted ? 'text-muted-foreground' : 'text-foreground',
        )"
      >{{ props.label }}</span>
      <span v-if="props.description" class="truncate text-xs leading-4 text-muted-foreground">{{ props.description }}</span>
    </span>
    <span v-if="props.value" class="shrink-0 text-xs leading-4 tabular-nums text-muted-foreground">{{ props.value }}</span>
    <ChevronRight v-if="props.to" class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
  </component>
</template>
