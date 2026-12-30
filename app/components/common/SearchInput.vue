<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { CornerDownLeft, Search, X } from '@lucide/vue'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  placeholder?: string
  ariaLabel?: string
  variant?: 'default' | 'subtle'
  size?: 'default' | 'sm'
  type?: 'text' | 'search'
  enterkeyhint?: 'search' | 'enter' | 'done' | 'go' | 'next' | 'previous' | 'send'
  clearable?: boolean
  completionSuffix?: string
  showEnterHint?: boolean
  wrapperClass?: string
  inputClass?: string
  disabled?: boolean
}>(), {
  placeholder: 'Suchen …',
  ariaLabel: 'Suchen',
  variant: 'default',
  size: 'default',
  type: 'text',
  enterkeyhint: undefined,
  clearable: false,
  completionSuffix: '',
  showEnterHint: false,
  wrapperClass: '',
  inputClass: '',
  disabled: false,
})

const modelValue = defineModel<string>({ default: '' })

const emit = defineEmits<{
  keydown: [event: KeyboardEvent]
  focus: [event: FocusEvent]
  blur: [event: FocusEvent]
  clear: []
}>()

const rootRef = ref<HTMLElement | null>(null)

function focusInput() {
  const inputEl = rootRef.value?.querySelector('input')
  inputEl?.focus({ preventScroll: true })
}

function blurInput() {
  const inputEl = rootRef.value?.querySelector('input')
  inputEl?.blur()
}

async function handleClear() {
  modelValue.value = ''
  emit('clear')
  await nextTick()
  focusInput()
}

defineExpose({
  focus: focusInput,
  blur: blurInput,
})
</script>

<template>
  <div
    v-if="props.variant === 'subtle'"
    ref="rootRef"
    :class="cn('flex items-center gap-2 px-2 py-1.5', props.wrapperClass)"
  >
    <Search class="size-3.5 shrink-0 text-muted-foreground" />
    <div class="relative min-w-0 flex-1">
      <div
        v-if="props.completionSuffix"
        aria-hidden="true"
        class="pointer-events-none absolute inset-0 flex items-center overflow-hidden text-sm whitespace-pre"
      >
        <span class="invisible">{{ modelValue }}</span>
        <span class="text-muted-foreground">{{ props.completionSuffix }}</span>
      </div>
      <input
        v-model="modelValue"
        :type="props.type"
        :enterkeyhint="props.enterkeyhint"
        :placeholder="props.placeholder"
        :aria-label="props.ariaLabel"
        :disabled="props.disabled"
        :class="cn(
          'relative w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50',
          props.clearable && '[&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden',
          props.inputClass,
        )"
        @keydown="emit('keydown', $event)"
        @focus="emit('focus', $event)"
        @blur="emit('blur', $event)"
      >
    </div>
    <CornerDownLeft
      v-if="props.showEnterHint"
      aria-hidden="true"
      class="size-3.5 shrink-0 text-muted-foreground"
    />
    <Transition
      enter-active-class="transition-[opacity,transform] duration-150 ease-out"
      enter-from-class="scale-75 opacity-0"
      enter-to-class="scale-100 opacity-100"
      leave-active-class="transition-[opacity,transform] duration-100 ease-in"
      leave-from-class="scale-100 opacity-100"
      leave-to-class="scale-75 opacity-0"
    >
      <button
        v-if="props.clearable && modelValue.length > 0 && !props.disabled"
        type="button"
        class="relative inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors before:absolute before:-inset-3.5 before:content-[''] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 md:before:hidden"
        aria-label="Suche leeren"
        @click="handleClear"
      >
        <X class="size-3.5" />
      </button>
    </Transition>
  </div>
  <div
    v-else
    ref="rootRef"
    :class="cn('relative', props.wrapperClass)"
  >
    <Search class="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
    <Input
      v-model="modelValue"
      :type="props.type"
      :enterkeyhint="props.enterkeyhint"
      :placeholder="props.placeholder"
      :aria-label="props.ariaLabel"
      :disabled="props.disabled"
      :class="cn(
        'pl-8',
        props.size === 'sm' && 'h-8 text-sm',
        props.clearable && 'pr-10 [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden',
        props.inputClass,
      )"
      @keydown="emit('keydown', $event)"
      @focus="emit('focus', $event)"
      @blur="emit('blur', $event)"
    />
    <Transition
      enter-active-class="transition-[opacity,transform] duration-150 ease-out"
      enter-from-class="scale-75 opacity-0"
      enter-to-class="scale-100 opacity-100"
      leave-active-class="transition-[opacity,transform] duration-100 ease-in"
      leave-from-class="scale-100 opacity-100"
      leave-to-class="scale-75 opacity-0"
    >
      <button
        v-if="props.clearable && modelValue.length > 0 && !props.disabled"
        type="button"
        class="absolute top-1/2 right-1.5 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors before:absolute before:-inset-2 before:content-[''] hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 md:before:hidden"
        aria-label="Suche leeren"
        @click="handleClear"
      >
        <X class="size-4" />
      </button>
    </Transition>
  </div>
</template>
