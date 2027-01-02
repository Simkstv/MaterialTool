<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { ListFilter, Search, X } from '@lucide/vue'
import MobileFab from '@/components/common/MobileFab.vue'
import { useBackGestureClose } from '@/composables/useBackGestureClose'
import { useKeyboardInset } from '@/composables/useKeyboardInset'
import { useMobileBottomNav } from '@/composables/useMobileBottomNav'
import { useAccessibleClass } from '@/composables/useOrganizationAccessGate'
import { cn } from '@/lib/utils'

const modelValue = defineModel<string>({ default: '' })
const focused = defineModel<boolean>('focused', { default: false })

const props = withDefaults(defineProps<{
  placeholder?: string
  ariaLabel?: string
  filterCount?: number
  /** Suche und Filter als zwei kompakte Buttons; die Suche klappt beim Antippen zur Leiste auf */
  collapsible?: boolean
}>(), {
  placeholder: 'Rezepte suchen…',
  ariaLabel: 'Rezepte suchen',
  filterCount: 0,
  collapsible: false,
})

const emit = defineEmits<{
  'filter-click': []
}>()

const slots = defineSlots<{
  /** Zusätzliche Aktion rechts, nur bei `collapsible` und geschlossener Suche */
  trailing?: () => unknown
}>()

// Die Leiste hängt am `body` und verschwindet nicht mit der Seite.
const accessibleClass = useAccessibleClass()
const barRef = ref<HTMLElement | null>(null)
const inputRef = ref<HTMLInputElement | null>(null)
const isSearchOpen = computed(() =>
  !props.collapsible || focused.value || modelValue.value.trim().length > 0,
)

function handleFocus() {
  focused.value = true
}

function handleBlur() {
  focused.value = false
}

// Synchron fokussieren, sonst öffnet iOS die Tastatur nicht
function openSearch() {
  focused.value = true
  inputRef.value?.focus({ preventScroll: true })
}

function closeSearch() {
  inputRef.value?.blur()
  focused.value = false
}

async function handleClear() {
  modelValue.value = ''
  if (props.collapsible) {
    closeSearch()
    return
  }
  await nextTick()
  inputRef.value?.focus({ preventScroll: true })
}

// Erst beim Klick schließen: ein Fokusverlust beim Antippen würde die Leiste unter dem Finger verschieben
function handleFilterClick() {
  closeSearch()
  emit('filter-click')
}

useBackGestureClose(closeSearch, focused)

// Beim Suchen weicht die Bottom-Navigation; das Feld sitzt 12 px über der Tastatur
const { hidden: bottomNavHidden } = useMobileBottomNav()
const keyboardInset = useKeyboardInset(focused)

watch(focused, (isFocused) => {
  bottomNavHidden.value = isFocused
}, { immediate: true })

/**
 * Vue überspringt die Leave-Animation, wenn die Transition selbst entfernt wird (Seitenwechsel, `v-if`).
 * Deshalb blendet eine Kopie der Leiste mit denselben Klassen aus.
 */
function animateOut() {
  const bar = barRef.value
  if (!bar || getComputedStyle(bar).display === 'none') return
  const ghost = bar.cloneNode(true) as HTMLElement
  ghost.inert = true
  const ghostInput = ghost.querySelector('input')
  if (ghostInput) ghostInput.value = modelValue.value
  ghost.classList.add('mobile-fab-bar-leave-active')
  document.body.append(ghost)
  ghost.getBoundingClientRect()
  ghost.classList.add('mobile-fab-bar-leave-to')
  void Promise.allSettled(ghost.getAnimations({ subtree: true }).map(animation => animation.finished))
    .then(() => ghost.remove())
}

onBeforeUnmount(() => {
  animateOut()
  bottomNavHidden.value = false
  focused.value = false
})
</script>

<template>
  <!-- Am body, damit die Buttons beim Seitenwechsel nicht mit der Seite ausgeblendet werden -->
  <ClientOnly>
    <Teleport to="body">
      <Transition name="mobile-fab-bar" appear>
        <div
          ref="barRef"
          :class="cn(
            'pointer-events-none fixed inset-x-0 z-30 flex items-center px-4 transition-[bottom] duration-200 ease-out *:pointer-events-auto motion-reduce:transition-none md:hidden',
            !slots.trailing && 'justify-end',
            focused
              ? 'bottom-[max(0.75rem,env(safe-area-inset-bottom))]'
              : 'bottom-[calc(max(0.875rem,env(safe-area-inset-bottom))+4.5rem)]',
            accessibleClass,
          )"
          :style="keyboardInset > 0 ? { bottom: `${keyboardInset + 12}px` } : undefined"
        >
          <!-- Tonal Search Input (radius-xl = 14px, zero outline, soft elevation) -->
          <div
            role="search"
            :class="cn(
              'relative h-14 min-w-0 shrink basis-14 rounded-xl transition-[flex-grow] duration-300 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none',
              isSearchOpen ? 'grow' : 'grow-0',
            )"
          >
            <div
              :class="cn(
                'flex h-full items-center gap-2.5 overflow-hidden rounded-xl bg-secondary px-4 shadow-[0_6px_18px_rgb(0_0_0/0.12),0_2px_6px_rgb(0_0_0/0.06)] transition-shadow duration-200 has-[input:focus-visible]:field-focus dark:shadow-[0_8px_22px_rgb(0_0_0/0.45)]',
                !isSearchOpen && 'opacity-0',
              )"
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
                :tabindex="isSearchOpen ? undefined : -1"
                :placeholder="props.placeholder"
                :aria-label="props.ariaLabel"
                class="h-full min-w-0 flex-1 bg-transparent text-[15px] leading-5 text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
                @focus="handleFocus"
                @blur="handleBlur"
                @keydown.esc.prevent="closeSearch"
              >

              <button
                v-if="modelValue.length > 0 || (props.collapsible && isSearchOpen)"
                type="button"
                class="relative -mr-1.5 inline-flex size-8 before:absolute before:-inset-1.5 before:content-[''] shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-background/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                :aria-label="props.collapsible ? 'Suche schließen' : 'Suche leeren'"
                @mousedown.prevent
                @click="handleClear"
              >
                <X :class="props.collapsible ? 'size-5' : 'size-4'" />
              </button>
            </div>

            <MobileFab
              v-if="!isSearchOpen"
              variant="tonal"
              :label="props.ariaLabel"
              class="absolute inset-0"
              @click="openSearch"
            >
              <Search />
            </MobileFab>
          </div>

          <MobileFab
            :variant="props.collapsible ? 'tonal' : 'primary'"
            label="Filter öffnen"
            :count="props.filterCount"
            class="ml-3"
            @mousedown.prevent
            @click="handleFilterClick"
          >
            <ListFilter />
          </MobileFab>

          <Transition name="mobile-fab">
            <div
              v-if="slots.trailing && props.collapsible && !isSearchOpen"
              class="ml-auto pl-3"
            >
              <slot name="trailing" />
            </div>
          </Transition>
        </div>
      </Transition>
    </Teleport>
  </ClientOnly>
</template>
