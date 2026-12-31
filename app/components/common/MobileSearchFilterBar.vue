<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { ListFilter, Search, X } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { useBackGestureClose } from '@/composables/useBackGestureClose'
import { useKeyboardInset } from '@/composables/useKeyboardInset'
import { useMobileBottomNav } from '@/composables/useMobileBottomNav'
import { cn } from '@/lib/utils'

const modelValue = defineModel<string>({ default: '' })
const focused = defineModel<boolean>('focused', { default: false })

const props = withDefaults(defineProps<{
  placeholder?: string
  ariaLabel?: string
  filterCount?: number
  hideFilterWhenFocused?: boolean
}>(), {
  placeholder: 'Rezepte suchen…',
  ariaLabel: 'Rezepte suchen',
  filterCount: 0,
  hideFilterWhenFocused: true,
})

const emit = defineEmits<{
  'filter-click': []
}>()

const inputRef = ref<HTMLInputElement | null>(null)
const isFilterHidden = computed(() => props.hideFilterWhenFocused && focused.value)

function handleFocus() {
  focused.value = true
}

function handleBlur() {
  focused.value = false
}

function closeSearch() {
  inputRef.value?.blur()
  focused.value = false
}

async function handleClear() {
  modelValue.value = ''
  await nextTick()
  inputRef.value?.focus({ preventScroll: true })
}

useBackGestureClose(closeSearch, focused)

// Beim Suchen weicht die Bottom-Navigation; das Feld sitzt 12 px über der Tastatur
const { hidden: bottomNavHidden } = useMobileBottomNav()
const keyboardInset = useKeyboardInset(focused)

watch(focused, (isFocused) => {
  bottomNavHidden.value = isFocused
}, { immediate: true })

onBeforeUnmount(() => {
  bottomNavHidden.value = false
})
</script>

<template>
  <div
    :class="cn(
      'fixed inset-x-0 z-40 flex items-center px-4 transition-[bottom] duration-200 ease-out motion-reduce:transition-none md:hidden',
      focused
        ? 'bottom-[max(0.75rem,env(safe-area-inset-bottom))]'
        : 'bottom-[calc(max(0.875rem,env(safe-area-inset-bottom))+4.5rem)]',
    )"
    :style="keyboardInset > 0 ? { bottom: `${keyboardInset + 12}px` } : undefined"
  >
    <!-- Tonal Search Input (radius-xl = 14px, zero outline, soft elevation) -->
    <div
      role="search"
      class="flex h-14 min-w-0 flex-1 items-center gap-2.5 rounded-xl bg-secondary px-4 shadow-[0_6px_18px_rgb(0_0_0/0.12),0_2px_6px_rgb(0_0_0/0.06)] transition-shadow duration-200 has-[input:focus-visible]:field-focus dark:shadow-[0_8px_22px_rgb(0_0_0/0.45)]"
    >
      <Search
        :class="cn(
          'size-5 shrink-0 transition-colors',
          focused || modelValue.trim().length > 0 ? 'text-foreground' : 'text-muted-foreground',
        )"
        aria-hidden="true"
      />

      <input
        ref="inputRef"
        v-model="modelValue"
        type="search"
        enterkeyhint="search"
        :placeholder="props.placeholder"
        :aria-label="props.ariaLabel"
        class="h-full min-w-0 flex-1 bg-transparent text-[15px] leading-5 text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
        @focus="handleFocus"
        @blur="handleBlur"
        @keydown.esc.prevent="closeSearch"
      >

      <button
        v-if="modelValue.length > 0"
        type="button"
        class="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-background/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label="Suche leeren"
        @mousedown.prevent
        @click="handleClear"
      >
        <X class="size-4" />
      </button>
    </div>

    <!-- Separate Filter FAB (56×56, radius-xl = 14px, shrinks smoothly without mask/clipping) -->
    <div
      :aria-hidden="isFilterHidden"
      :class="cn(
        'flex shrink-0 items-center justify-center transition-[width,margin] duration-300 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none',
        isFilterHidden ? 'pointer-events-none ml-0 w-0' : 'ml-3 w-14',
      )"
    >
      <Button
        type="button"
        size="icon-lg"
        :tabindex="isFilterHidden ? -1 : 0"
        :class="cn(
          'relative size-14 shrink-0 origin-center rounded-xl shadow-[0_6px_18px_rgb(0_0_0/0.12),0_2px_6px_rgb(0_0_0/0.06)] transition-[scale,transform,opacity] duration-300 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none dark:shadow-[0_8px_22px_rgb(0_0_0/0.45)]',
          isFilterHidden ? 'scale-0 opacity-0' : 'scale-100 opacity-100',
        )"
        :aria-label="props.filterCount > 0 ? `Filter öffnen (${props.filterCount} aktiv)` : 'Filter öffnen'"
        @click="emit('filter-click')"
      >
        <ListFilter class="size-5 shrink-0" />
        <span
          v-if="props.filterCount > 0"
          class="absolute -top-1 -right-1 flex min-w-5 items-center justify-center rounded-full bg-background px-1 text-[11px] font-semibold leading-5 text-foreground shadow-sm ring-1 ring-border tabular-nums"
          aria-hidden="true"
        >
          {{ props.filterCount }}
        </span>
      </Button>
    </div>
  </div>
</template>
