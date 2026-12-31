<script setup lang="ts" generic="T extends string">
import type { Component } from 'vue'
import { cn } from '@/lib/utils'

export interface IconGridOption<K extends string = string> {
  key: K
  label: string
  icon: Component
}

const modelValue = defineModel<T>({ required: true })

const props = withDefaults(defineProps<{
  options: readonly IconGridOption<T>[]
  label?: string
  ariaLabel?: string
  activeClass?: string
  /** `touch` = 4 Spalten mit 48 px hohen Feldern für Mobile-Menüs */
  size?: 'default' | 'touch'
}>(), {
  label: 'Icon',
  ariaLabel: 'Icon wählen',
  activeClass: 'bg-secondary text-foreground',
  size: 'default',
})

function selectOption(key: T) {
  modelValue.value = key
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <span
      v-if="props.label"
      class="text-xs font-medium leading-4 text-muted-foreground"
    >
      {{ props.label }}
    </span>
    <div
      role="radiogroup"
      :aria-label="props.ariaLabel"
      :class="props.size === 'touch' ? 'grid grid-cols-4 gap-0.5' : 'grid grid-cols-6 gap-1.5'"
    >
      <button
        v-for="option in props.options"
        :key="option.key"
        type="button"
        role="radio"
        :aria-checked="modelValue === option.key"
        :aria-label="option.label"
        :title="option.label"
        :class="cn(
          'flex items-center justify-center rounded-lg transition-[color,background-color,box-shadow,transform] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-95',
          props.size === 'touch' ? 'h-12 w-full' : 'size-9',
          modelValue === option.key
            ? props.activeClass
            : 'text-muted-foreground hover:bg-muted hover:text-foreground',
        )"
        @click="selectOption(option.key)"
      >
        <component
          :is="option.icon"
          :class="cn('shrink-0', props.size === 'touch' ? 'size-5' : 'size-4')"
          aria-hidden="true"
        />
      </button>
    </div>
  </div>
</template>
