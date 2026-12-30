<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { X } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  label?: string
  hidden?: boolean
  class?: HTMLAttributes['class']
}>(), {
  label: 'Zeile entfernen',
  hidden: false,
})

const emit = defineEmits<{
  click: [event: MouseEvent]
}>()
</script>

<template>
  <span :class="cn('inline-flex', props.hidden && 'pointer-events-none', props.class)">
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      :aria-label="props.label"
      :tabindex="props.hidden ? -1 : undefined"
      :class="cn(
        'text-muted-foreground transition-opacity hover:text-foreground active:not-aria-[haspopup]:translate-y-0',
        props.hidden
          ? 'pointer-events-none opacity-0'
          : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100',
      )"
      @click="emit('click', $event)"
    >
      <X class="size-3.5" />
    </Button>
  </span>
</template>
