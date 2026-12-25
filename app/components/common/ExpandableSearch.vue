<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { ArrowLeft, Search, X } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { useBackGestureClose } from '@/composables/useBackGestureClose'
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

useBackGestureClose(closeSearch, open)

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
    - Occupies a 48x48px slot in normal flow so sibling buttons (e.g. Filter) stay aligned.
    - Expands across the sticky titleRow (absolute inset-0) — zero scroll drift, zero page reflow.
    - 100% GPU compositor animation (transform + opacity only — zero width/layout/paint per frame):
      3-part pill (fixed 24px Left Cap + scaleX Middle Strip + fixed 24px Right Cap).
      24px + 0px + 24px = exact 48px closed square; 24px + (100% - 48px) + 24px = exact full pill.
      Border-radius and 1.5px stroke stay geometrically crisp at every single frame.
  -->
  <div class="size-12 shrink-0 md:hidden">
    <div
      role="search"
      :class="cn(
        'absolute inset-0 z-10 flex items-center gap-1 px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-3',
        open ? 'pointer-events-auto' : 'pointer-events-none',
      )"
    >
      <!-- Backdrop smoothly cross-fades the header title & sibling buttons -->
      <div
        aria-hidden="true"
        :class="cn(
          'pointer-events-none absolute inset-0 bg-background transition-opacity motion-reduce:transition-none dark:bg-card',
          open
            ? 'opacity-100 duration-220 ease-[cubic-bezier(0.32,0.72,0,1)]'
            : 'opacity-0 duration-220 ease-[cubic-bezier(0.32,0.72,0,1)] delay-50',
        )"
      />

      <!-- Back button fades & settles in sync with the expanding pill -->
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        :tabindex="open ? 0 : -1"
        :aria-hidden="!open"
        :class="cn(
          'relative z-10 -ml-3 shrink-0 transition-[opacity,transform] motion-reduce:transition-none',
          open
            ? 'pointer-events-auto translate-x-0 opacity-100 duration-260 ease-[cubic-bezier(0.32,0.72,0,1)] delay-40'
            : 'pointer-events-none -translate-x-2 opacity-0 duration-160 ease-out',
        )"
        :aria-label="props.closeAriaLabel"
        @click="closeSearch"
      >
        <ArrowLeft class="size-4" />
      </Button>

      <!-- Container-queried full-width track (layout NEVER changes during animation!) -->
      <div class="@container relative z-10 flex h-11 min-w-0 flex-1 items-center">
        <!--
          GPU-only 3-part expanding pill (opaque bg-muted / dark:bg-secondary so zero alpha seam).
          Uses only transform + opacity so the browser never runs Layout or Paint per frame.
        -->
        <div
          aria-hidden="true"
          :class="cn(
            'pointer-events-none absolute inset-0 transition-opacity motion-reduce:transition-none',
            open
              ? 'opacity-100 duration-160 ease-out'
              : 'opacity-0 duration-160 ease-in',
          )"
        >
          <!-- Left rounded cap (fixed 24px, slides strictly on GPU translateX) -->
          <div
            :class="cn(
              'absolute inset-y-0 left-0 w-6 rounded-l-xl border-y-[1.5px] border-l-[1.5px] border-foreground/30 bg-background will-change-transform transition-transform motion-reduce:transition-none dark:bg-card',
              open
                ? 'translate-x-0 duration-280 ease-[cubic-bezier(0.32,0.72,0,1)]'
                : 'translate-x-[calc(100cqw-3rem)] duration-240 ease-[cubic-bezier(0.32,0.72,0,1)]',
            )"
          />
          <!-- Middle straight strip (top+bottom borders only: scaleX never distorts corners or stroke width) -->
          <div
            :class="cn(
              'absolute inset-y-0 right-6 left-6 origin-right border-y-[1.5px] border-foreground/30 bg-background will-change-transform transition-transform motion-reduce:transition-none dark:bg-card',
              open
                ? 'scale-x-100 duration-280 ease-[cubic-bezier(0.32,0.72,0,1)]'
                : 'scale-x-0 duration-240 ease-[cubic-bezier(0.32,0.72,0,1)]',
            )"
          />
          <!-- Right rounded cap (fixed 24px, stationary) -->
          <div class="absolute inset-y-0 right-0 w-6 rounded-r-xl border-y-[1.5px] border-r-[1.5px] border-foreground/30 bg-background dark:bg-card" />
        </div>

        <!-- Single Search icon (exact same translateX as Left Cap — rides pixel-locked on GPU) -->
        <span
          aria-hidden="true"
          :class="cn(
            'pointer-events-none absolute inset-y-0 left-0 z-20 flex w-12 items-center justify-center will-change-transform transition-[translate,transform,color] motion-reduce:transition-none',
            open
              ? 'translate-x-0 text-muted-foreground duration-280 ease-[cubic-bezier(0.32,0.72,0,1)]'
              : 'translate-x-[calc(100cqw-3rem)] text-foreground duration-240 ease-[cubic-bezier(0.32,0.72,0,1)]',
          )"
        >
          <Search class="size-4" />
        </span>

        <!-- Hit-target button when closed (exact 48x48 alignment over Search icon) -->
        <button
          v-if="!open"
          type="button"
          class="pointer-events-auto absolute inset-y-0 right-0 z-30 flex w-12 items-center justify-center rounded-xl transition-colors active:bg-accent/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          :aria-label="hasValue() ? `${props.openAriaLabel} (aktiv)` : props.openAriaLabel"
          @click="openSearch"
        >
          <span
            v-if="hasValue()"
            class="absolute top-1.5 right-2 size-2 rounded-full bg-primary"
            aria-hidden="true"
          />
        </button>

        <!-- Real search input (always mounted at final width, fades in on compositor) -->
        <input
          ref="inputRef"
          v-model="modelValue"
          type="search"
          enterkeyhint="search"
          :tabindex="open ? 0 : -1"
          :placeholder="props.placeholder"
          :aria-label="props.ariaLabel"
          :class="cn(
            'relative z-10 h-full w-full min-w-0 bg-transparent pr-10 pl-11 text-base text-foreground outline-none placeholder:text-muted-foreground transition-opacity motion-reduce:transition-none [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden',
            open
              ? 'pointer-events-auto opacity-100 duration-180 ease-out delay-80'
              : 'pointer-events-none opacity-0 duration-100 ease-in',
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
