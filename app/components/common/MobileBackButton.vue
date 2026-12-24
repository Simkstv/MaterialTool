<script setup lang="ts">
import { ChevronLeft } from '@lucide/vue'
import { Button, type ButtonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  variant?: ButtonVariants['variant']
  ariaLabel?: string
  disabled?: boolean
  class?: string
}>(), {
  variant: 'ghost',
  ariaLabel: 'Zurück',
  disabled: false,
  class: '',
})

const emit = defineEmits<{
  click: [event: MouseEvent]
}>()
</script>

<template>
  <Button
    type="button"
    :variant="props.variant"
    size="icon-sm"
    :aria-label="props.ariaLabel"
    :disabled="props.disabled"
    :class="cn('shrink-0 md:hidden', props.class)"
    @click="emit('click', $event)"
  >
    <ChevronLeft class="size-5" />
  </Button>
</template>
