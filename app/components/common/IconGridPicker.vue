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
}>(), {
  label: 'Icon',
  ariaLabel: 'Icon wählen',
  activeClass: 'bg-secondary text-foreground',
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
      class="grid grid-cols-6 gap-1.5"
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
          'flex size-9 items-center justify-center rounded-lg transition-[color,background-color,box-shadow,transform] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-95',
          modelValue === option.key
            ? cn(props.activeClass, 'ring-1 ring-inset ring-current/20')
            : 'text-muted-foreground hover:bg-muted hover:text-foreground',
        )"
        @click="selectOption(option.key)"
      >
        <component
          :is="option.icon"
          class="size-4 shrink-0"
          aria-hidden="true"
        />
      </button>
    </div>
  </div>
</template>
