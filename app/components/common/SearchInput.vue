<script setup lang="ts">
import { Search } from '@lucide/vue'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  placeholder?: string
  ariaLabel?: string
  variant?: 'default' | 'subtle'
  wrapperClass?: string
  inputClass?: string
  disabled?: boolean
}>(), {
  placeholder: 'Suchen …',
  ariaLabel: 'Suchen',
  variant: 'default',
  wrapperClass: '',
  inputClass: '',
  disabled: false,
})

const modelValue = defineModel<string>({ default: '' })

const emit = defineEmits<{
  keydown: [event: KeyboardEvent]
  focus: [event: FocusEvent]
  blur: [event: FocusEvent]
}>()
</script>

<template>
  <div
    v-if="props.variant === 'subtle'"
    :class="cn('flex items-center gap-2 rounded-sm bg-muted/60 px-2 py-1.5', props.wrapperClass)"
  >
    <Search class="size-3.5 shrink-0 text-muted-foreground" />
    <input
      v-model="modelValue"
      type="text"
      :placeholder="props.placeholder"
      :aria-label="props.ariaLabel"
      :disabled="props.disabled"
      :class="cn('w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50', props.inputClass)"
      @keydown="emit('keydown', $event)"
      @focus="emit('focus', $event)"
      @blur="emit('blur', $event)"
    >
  </div>
  <div
    v-else
    :class="cn('relative', props.wrapperClass)"
  >
    <Search class="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
    <Input
      v-model="modelValue"
      type="text"
      :placeholder="props.placeholder"
      :aria-label="props.ariaLabel"
      :disabled="props.disabled"
      :class="cn('pl-8', props.inputClass)"
      @keydown="emit('keydown', $event)"
      @focus="emit('focus', $event)"
      @blur="emit('blur', $event)"
    />
  </div>
</template>
