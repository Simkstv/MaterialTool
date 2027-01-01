<script setup lang="ts">
import { Check } from '@lucide/vue'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  label: string
  count?: number
  /** Farbpunkt vor dem Label, z. B. für Status */
  dotClass?: string
  selected?: boolean
  disabled?: boolean
}>(), {
  count: undefined,
  dotClass: undefined,
  selected: false,
  disabled: false,
})

const emit = defineEmits<{
  click: [event: MouseEvent]
}>()
</script>

<template>
  <button
    type="button"
    role="checkbox"
    :aria-checked="props.selected"
    :aria-label="props.count === undefined ? props.label : `${props.label}, ${props.count} Treffer`"
    :disabled="props.disabled"
    class="flex min-h-11 w-full items-center gap-3 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
    @click="emit('click', $event)"
  >
    <span
      :class="cn(
        'flex size-5 shrink-0 items-center justify-center rounded-sm border transition-colors',
        props.selected
          ? 'border-primary bg-primary text-primary-foreground'
          : 'border-border bg-background',
      )"
      aria-hidden="true"
    >
      <Check
        v-if="props.selected"
        class="size-4"
      />
    </span>
    <span
      v-if="props.dotClass"
      :class="cn('size-2 shrink-0 rounded-full', props.dotClass)"
      aria-hidden="true"
    />
    <span class="min-w-0 flex-1 truncate text-[15px] font-medium leading-5 text-foreground">
      {{ props.label }}
    </span>
    <span
      v-if="props.count !== undefined"
      class="shrink-0 text-sm leading-5 tabular-nums text-muted-foreground"
    >
      {{ props.count }}
    </span>
  </button>
</template>
