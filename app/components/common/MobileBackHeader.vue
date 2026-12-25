<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import MobileBackButton from '@/components/common/MobileBackButton.vue'
import type { ButtonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  backLabel?: string
  backVariant?: ButtonVariants['variant']
  backDisabled?: boolean
  backButtonClass?: HTMLAttributes['class']
  contentClass?: HTMLAttributes['class']
  actionsClass?: HTMLAttributes['class']
  class?: HTMLAttributes['class']
}>(), {
  backLabel: 'Zurück',
  backVariant: 'ghost',
  backDisabled: false,
  backButtonClass: undefined,
  contentClass: undefined,
  actionsClass: undefined,
  class: undefined,
})

const emit = defineEmits<{
  back: [event: MouseEvent]
}>()
</script>

<template>
  <div
    :class="cn(
      'grid w-full grid-cols-[2rem_1fr_minmax(2rem,auto)] items-center gap-2 md:flex md:items-center md:justify-between md:gap-3',
      props.class,
    )"
  >
    <MobileBackButton
      :variant="props.backVariant"
      :aria-label="props.backLabel"
      :disabled="props.backDisabled"
      :class="cn(props.backButtonClass)"
      @click="emit('back', $event)"
    />

    <div :class="cn('min-w-0 flex-1 text-center md:text-left', props.contentClass)">
      <slot />
    </div>

    <div :class="cn('flex min-w-8 shrink-0 items-center justify-end gap-2 md:min-w-0', props.actionsClass)">
      <slot name="actions" />
    </div>
  </div>
</template>
