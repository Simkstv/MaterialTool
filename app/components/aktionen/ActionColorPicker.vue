<script setup lang="ts">
import { Check } from '@lucide/vue'

import { Separator } from '@/components/ui/separator'
import {
  SPECIAL_ACTION_COLOR_OPTIONS,
  STANDARD_ACTION_COLOR_OPTIONS,
  type ActionColorKey,
} from '@/lib/actionAppearance'
import { cn } from '@/lib/utils'

const SWATCH_CLASSES = {
  inline: 'size-7 rounded-md hover:scale-105',
  stacked: 'size-9 rounded-lg hover:scale-105 focus-visible:ring-offset-1 focus-visible:ring-offset-popover',
  touch: 'size-10 rounded-lg',
}

const color = defineModel<ActionColorKey>({ required: true })

const props = withDefaults(defineProps<{
  /** `touch` = eine Reihe mit 40-px-Feldern, vom Aufrufer horizontal scrollbar gemacht */
  layout?: 'inline' | 'stacked' | 'touch'
  ariaLabel?: string
}>(), {
  layout: 'inline',
  ariaLabel: 'Aktionsfarbe wählen',
})

function selectColor(nextColor: ActionColorKey) {
  color.value = nextColor
}
</script>

<template>
  <div
    role="radiogroup"
    :aria-label="props.ariaLabel"
    :class="cn(
      props.layout === 'stacked' && 'flex flex-col gap-1.5',
      props.layout === 'inline' && 'flex flex-wrap items-center gap-1.5',
      props.layout === 'touch' && 'flex w-max items-center gap-2.5',
    )"
  >
    <div :class="cn('flex items-center', props.layout === 'touch' ? 'gap-2.5' : 'gap-1.5')">
      <button
        v-for="option in STANDARD_ACTION_COLOR_OPTIONS"
        :key="option.key"
        type="button"
        role="radio"
        :aria-checked="color === option.key"
        :aria-label="option.label"
        :title="option.label"
        :class="cn(
          'flex shrink-0 items-center justify-center transition-[transform,box-shadow,opacity] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-95',
          SWATCH_CLASSES[props.layout],
          option.swatchClass ?? option.badgeClass,
          color === option.key && (props.layout !== 'inline' ? 'ring-2 ring-inset ring-current/45' : 'ring-2 ring-inset ring-current/55'),
        )"
        @click="selectColor(option.key)"
      >
        <Check
          v-if="color === option.key"
          :class="cn('shrink-0', props.layout !== 'inline' ? 'size-4' : 'size-3.5')"
          aria-hidden="true"
        />
      </button>
    </div>

    <Separator
      v-if="props.layout === 'inline'"
      orientation="vertical"
      class="mx-0.5 h-4 shrink-0"
    />

    <div :class="cn('flex items-center', props.layout === 'touch' ? 'gap-2.5' : 'gap-1.5')">
      <button
        v-for="option in SPECIAL_ACTION_COLOR_OPTIONS"
        :key="option.key"
        type="button"
        role="radio"
        :aria-checked="color === option.key"
        :aria-label="`${option.label} (Special)`"
        :title="option.label"
        :class="cn(
          'flex shrink-0 items-center justify-center transition-[transform,box-shadow,opacity] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-95',
          SWATCH_CLASSES[props.layout],
          option.swatchClass ?? option.badgeClass,
          color === option.key && (props.layout !== 'inline'
            ? 'ring-2 ring-foreground ring-offset-1 ring-offset-popover'
            : 'ring-2 ring-foreground ring-offset-1 ring-offset-background'),
        )"
        @click="selectColor(option.key)"
      >
        <Check
          v-if="color === option.key"
          :class="cn('shrink-0', props.layout !== 'inline' ? 'size-4' : 'size-3.5')"
          aria-hidden="true"
        />
      </button>
    </div>
  </div>
</template>
