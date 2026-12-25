<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { ArrowLeft, Search, X } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  placeholder?: string
  ariaLabel?: string
  openAriaLabel?: string
  closeAriaLabel?: string
  clearAriaLabel?: string
}>(), {
  placeholder: 'Suchen…',
  ariaLabel: 'Suchen',
  openAriaLabel: 'Suche öffnen',
  closeAriaLabel: 'Suche schließen',
  clearAriaLabel: 'Suche leeren',
})

const modelValue = defineModel<string>({ default: '' })
const open = defineModel<boolean>('open', { default: false })

const inputRef = ref<HTMLInputElement | null>(null)
const hasValue = () => modelValue.value.trim().length > 0

async function openSearch() {
  open.value = true
  await nextTick()
  inputRef.value?.focus({ preventScroll: true })
}

function closeSearch() {
  inputRef.value?.blur()
  open.value = false
}

async function handleClear() {
  modelValue.value = ''
  await nextTick()
  inputRef.value?.focus({ preventScroll: true })
}

watch(open, async (next, prev) => {
  if (next && !prev) {
    await nextTick()
    inputRef.value?.focus({ preventScroll: true })
  }
  else if (!next && prev) {
    inputRef.value?.blur()
  }
})
</script>

<template>
  <!--
    Inline mobile header search designed to live inside PageHeader's #actions slot.
    - Occupies a 44x44px slot in normal flow so sibling buttons (e.g. Filter) stay aligned.
    - Expands across the sticky titleRow (absolute inset-0) — zero scroll drift!
    - Always mounted with ONE <Search> icon (GPU transform + clip-path + opacity, zero flicker).
  -->
  <div class="size-12 shrink-0 md:hidden">
    <div
      role="search"
      :class="cn(
        'absolute inset-0 z-10 flex items-center gap-2 px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-3',
        open ? 'pointer-events-auto' : 'pointer-events-none',
      )"
    >
      <!-- Backdrop covers header row when open -->
      <div
        aria-hidden="true"
        :class="cn(
          'pointer-events-none absolute inset-0 bg-background transition-opacity duration-240 ease-out motion-reduce:transition-none dark:bg-card',
          open ? 'opacity-100' : 'opacity-0',
        )"
      />

      <!-- Back button softly fades & slides in on the left -->
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        :tabindex="open ? 0 : -1"
        :aria-hidden="!open"
        :class="cn(
          'relative z-10 shrink-0 transition-[opacity,transform] duration-220 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
          open
            ? 'pointer-events-auto translate-x-0 opacity-100'
            : 'pointer-events-none -translate-x-2 opacity-0',
        )"
        :aria-label="props.closeAriaLabel"
        @click="closeSearch"
      >
        <ArrowLeft class="size-4" />
      </Button>

      <!-- Container-queried track: pill clips open from right, single Search icon glides via transform -->
      <div class="@container relative z-10 flex h-12 min-w-0 flex-1 items-center">
        <!-- Expanding bordered pill (GPU clip-path + opacity, zero layout shift) -->
        <div
          aria-hidden="true"
          :class="cn(
            'pointer-events-none absolute inset-0 rounded-xl border border-foreground/40 bg-background transition-[clip-path,opacity] duration-280 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none dark:bg-input/30',
            open
              ? '[clip-path:inset(0_0_0_0_round_0.75rem)] opacity-100'
              : '[clip-path:inset(0_0_0_calc(100%-3rem)_round_0.75rem)] opacity-0',
          )"
        />

        <!-- The ONE magnifying glass icon (glides smoothly between right trigger and left input position) -->
        <span
          aria-hidden="true"
          :class="cn(
            'pointer-events-none absolute top-0 left-0 z-20 flex size-12 items-center justify-center text-foreground transition-transform duration-280 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
            open
              ? 'translate-x-0'
              : 'translate-x-[calc(100cqw-3rem)]',
          )"
        >
          <Search class="size-4" />
        </span>

        <!-- Hit-target button when closed (sits cleanly over the right-aligned Search icon) -->
        <button
          v-if="!open"
          type="button"
          class="pointer-events-auto absolute top-0 right-0 z-30 flex size-12 items-center justify-center rounded-xl transition-colors active:bg-accent/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          :aria-label="hasValue() ? `${props.openAriaLabel} (aktiv)` : props.openAriaLabel"
          @click="openSearch"
        >
          <span
            v-if="hasValue()"
            class="absolute top-2 right-2 size-2 rounded-full bg-primary"
            aria-hidden="true"
          />
        </button>

        <!-- Real search input (always mounted, zero flicker) -->
        <input
          ref="inputRef"
          v-model="modelValue"
          type="search"
          enterkeyhint="search"
          :tabindex="open ? 0 : -1"
          :placeholder="props.placeholder"
          :aria-label="props.ariaLabel"
          :class="cn(
            'relative z-10 h-full w-full min-w-0 bg-transparent pr-10 pl-10 text-base text-foreground outline-none placeholder:text-muted-foreground transition-opacity duration-180 ease-out motion-reduce:transition-none [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden',
            open
              ? 'pointer-events-auto opacity-100 delay-75'
              : 'pointer-events-none opacity-0',
          )"
          @keydown.esc.prevent="closeSearch"
        >

        <!-- Clear button inside field -->
        <button
          type="button"
          :tabindex="open && modelValue.length > 0 ? 0 : -1"
          :class="cn(
            'absolute right-1.5 z-20 inline-flex size-8 items-center justify-center rounded-full text-muted-foreground transition-[opacity,transform,color,background-color] duration-150 ease-out before:absolute before:-inset-2 before:content-[\'\'] hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 motion-reduce:transition-none',
            open && modelValue.length > 0
              ? 'pointer-events-auto scale-100 opacity-100'
              : 'pointer-events-none scale-75 opacity-0',
          )"
          :aria-label="props.clearAriaLabel"
          @click="handleClear"
        >
          <X class="size-4" />
        </button>
      </div>
    </div>
  </div>
</template>
