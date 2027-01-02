<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { Trash2 } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import type { AggregatedIngredient } from '@/lib/shoppingList'
import { cn } from '@/lib/utils'
import { triggerHapticTap } from '@/lib/haptics'

const props = withDefaults(defineProps<{
  item: AggregatedIngredient
  checked: boolean
  showRecipeCount?: boolean
  highlighted?: boolean
  /** Nur ansehen: weder abhaken noch entfernen */
  readonly?: boolean
}>(), {
  showRecipeCount: false,
  highlighted: false,
  readonly: false,
})

const emit = defineEmits<{
  toggle: [checked?: boolean]
  remove: []
}>()

const ACTION_WIDTH = 76
const FULL_DELETE_THRESHOLD = 128

const rowRef = ref<HTMLElement | null>(null)
const swipeOffset = ref(0)
const isDragging = ref(false)
const isDeleting = ref(false)
const isThresholdArmed = ref(false)
let touchStartX = 0
let touchStartY = 0
let startOffset = 0
let swipeAxis: 'horizontal' | 'vertical' | null = null
let suppressClick = false
let deleteTimer: ReturnType<typeof setTimeout> | null = null

const swipeDirection = computed<'left' | 'right' | null>(() => {
  if (swipeOffset.value < 0) return 'left'
  if (swipeOffset.value > 0) return 'right'
  return null
})

const absOffset = computed(() => Math.abs(swipeOffset.value))

const isPastDeleteThreshold = computed(() =>
  isDeleting.value || absOffset.value >= FULL_DELETE_THRESHOLD,
)

/**
 * Breite der roten Fläche: beim normalen Ziehen folgt sie exakt der Wischstrecke,
 * ab dem Lösch-Schwellenwert füllt sie die gesamte Zeile (100%).
 */
const redRevealStyle = computed(() => {
  if (!swipeDirection.value) return { width: '0px' }
  if (isPastDeleteThreshold.value) return { width: '100%' }
  return { width: `${Math.max(ACTION_WIDTH, absOffset.value + 16)}px` }
})

const foregroundStyle = computed(() => {
  if (isDeleting.value) {
    const dir = swipeOffset.value >= 0 ? 1 : -1
    return { transform: `translateX(${dir * 105}%)` }
  }
  if (swipeOffset.value !== 0) {
    return { transform: `translateX(${swipeOffset.value}px)` }
  }
  return undefined
})

function handleCheckboxUpdate(value: boolean | 'indeterminate') {
  emit('toggle', typeof value === 'boolean' ? value : undefined)
}

function triggerRemoveAnimated(direction: 'left' | 'right' = 'left') {
  if (isDeleting.value) return
  isDeleting.value = true
  isDragging.value = false
  swipeOffset.value = direction === 'left' ? -FULL_DELETE_THRESHOLD - 40 : FULL_DELETE_THRESHOLD + 40
  if (deleteTimer) clearTimeout(deleteTimer)
  deleteTimer = setTimeout(() => {
    deleteTimer = null
    emit('remove')
  }, 290)
}

function handleTouchStart(event: TouchEvent) {
  if (props.readonly || isDeleting.value) return
  const touch = event.touches[0]
  if (!touch) return
  touchStartX = touch.clientX
  touchStartY = touch.clientY
  startOffset = swipeOffset.value
  swipeAxis = null
  isDragging.value = true
  suppressClick = false
}

function handleTouchMove(event: TouchEvent) {
  if (!isDragging.value || isDeleting.value) return
  const touch = event.touches[0]
  if (!touch) return
  const dx = touch.clientX - touchStartX
  const dy = touch.clientY - touchStartY

  if (!swipeAxis) {
    if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return
    swipeAxis = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical'
  }
  if (swipeAxis === 'vertical') return

  suppressClick = true
  const raw = startOffset + dx
  const sign = raw >= 0 ? 1 : -1
  const mag = Math.abs(raw)

  // Leichter elastischer Widerstand hinter der Action-Breite
  const nextMag = mag <= ACTION_WIDTH
    ? mag
    : ACTION_WIDTH + (mag - ACTION_WIDTH) * 0.72

  swipeOffset.value = sign * nextMag

  const armedNow = nextMag >= FULL_DELETE_THRESHOLD
  if (armedNow !== isThresholdArmed.value) {
    isThresholdArmed.value = armedNow
    if (armedNow) triggerHapticTap()
  }
}

function handleTouchEnd() {
  if (!isDragging.value || isDeleting.value) return
  isDragging.value = false

  if (swipeAxis === 'horizontal') {
    const dir = swipeOffset.value < 0 ? 'left' : 'right'
    if (absOffset.value >= FULL_DELETE_THRESHOLD) {
      triggerRemoveAnimated(dir)
      return
    }
    if (absOffset.value >= ACTION_WIDTH * 0.5) {
      swipeOffset.value = dir === 'left' ? -ACTION_WIDTH : ACTION_WIDTH
      isThresholdArmed.value = false
      return
    }
    swipeOffset.value = 0
    isThresholdArmed.value = false
  }
}

function handleRowClick() {
  if (props.readonly || isDeleting.value) return
  if (suppressClick) {
    suppressClick = false
    return
  }
  if (swipeOffset.value !== 0) {
    swipeOffset.value = 0
    isThresholdArmed.value = false
    return
  }
  emit('toggle')
}

function handleRowKey() {
  if (!props.readonly) emit('toggle')
}

onBeforeUnmount(() => {
  if (deleteTimer) {
    clearTimeout(deleteTimer)
    deleteTimer = null
  }
})
</script>

<template>
  <li
    ref="rowRef"
    :data-ingredient-key="props.item.key"
    :class="cn(
      'group/row grid overflow-hidden transition-[grid-template-rows,opacity] duration-[280ms] ease-[cubic-bezier(0.2,0,0,1)]',
      isDeleting ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100',
    )"
  >
    <div class="relative min-h-0 overflow-hidden">
      <!-- Hintergrund-Aktion (beide Richtungen, füllt sich beim Weiterziehen komplett rot) -->
      <div
        v-if="swipeDirection || isDeleting"
        :class="cn(
          'absolute inset-y-0 flex items-center bg-destructive text-white transition-[width] ease-[cubic-bezier(0.2,0,0,1)]',
          swipeDirection === 'left' ? 'right-0 justify-end' : 'left-0 justify-start',
          isDragging && !isPastDeleteThreshold ? 'duration-0' : 'duration-[260ms]',
        )"
        :style="redRevealStyle"
      >
        <button
          type="button"
          class="flex h-full w-[76px] cursor-pointer items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/80"
          :tabindex="swipeOffset !== 0 ? 0 : -1"
          :aria-label="`${props.item.name} löschen`"
          @click.stop="triggerRemoveAnimated(swipeDirection ?? 'left')"
        >
          <Trash2
            :class="cn(
              'size-4 transition-transform duration-[260ms] ease-[cubic-bezier(0.34,1.56,0.64,1)]',
              isPastDeleteThreshold ? 'scale-125' : 'scale-100',
            )"
          />
        </button>
      </div>

      <!-- Vordergrund-Zeile (gleiche Höhe & Spaltenausrichtung, Expressive Bounce beim Zurückschnappen) -->
      <div
        :role="props.readonly ? undefined : 'checkbox'"
        :aria-checked="props.readonly ? undefined : props.checked"
        :tabindex="props.readonly ? undefined : 0"
        :style="foregroundStyle"
        :class="cn(
          'relative flex min-h-14 items-center justify-between gap-3 bg-background px-4 py-2.5 touch-pan-y select-none md:px-6',
          !props.readonly && 'cursor-pointer active:bg-accent/60 hover:bg-muted/35',
          isDragging
            ? 'transition-colors duration-500'
            : isDeleting
              ? 'transition-[transform,background-color] duration-[220ms] ease-[cubic-bezier(0.4,0,1,1)]'
              : 'transition-[transform,background-color] duration-[420ms] ease-[cubic-bezier(0.34,1.32,0.64,1)]',
          props.highlighted && 'bg-brand-mint duration-500 hover:bg-brand-mint',
        )"
        @touchstart.passive="handleTouchStart"
        @touchmove.passive="handleTouchMove"
        @touchend="handleTouchEnd"
        @touchcancel="handleTouchEnd"
        @click="handleRowClick"
        @keydown.enter.prevent="handleRowKey"
        @keydown.space.prevent="handleRowKey"
      >
        <div class="flex min-w-0 items-center gap-3.5">
          <Checkbox
            :model-value="props.checked"
            :disabled="props.readonly"
            :aria-label="props.checked ? `${props.item.name} wieder öffnen` : `${props.item.name} abhaken`"
            class="size-5 rounded-md"
            @click.stop
            @update:model-value="handleCheckboxUpdate"
          />
          <div class="flex min-w-0 flex-col">
            <div class="flex min-w-0 items-center gap-1.5">
              <span
                :class="cn(
                  'truncate text-sm leading-5 font-medium transition-colors',
                  props.checked ? 'text-muted-foreground line-through' : 'text-foreground',
                )"
              >
                {{ props.item.name }}
              </span>
              <Button
                v-if="!props.readonly"
                type="button"
                variant="ghost"
                size="icon-xs"
                class="hidden shrink-0 text-muted-foreground opacity-0 transition-opacity hover:text-destructive focus-visible:opacity-100 md:inline-flex md:group-hover/row:opacity-100"
                :aria-label="`${props.item.name} entfernen`"
                @click.stop="triggerRemoveAnimated('left')"
              >
                <Trash2 class="size-3.5" />
              </Button>
            </div>
            <span
              v-if="props.showRecipeCount && props.item.recipeCount > 1"
              class="text-xs text-muted-foreground tabular-nums"
            >
              Für {{ props.item.recipeCount }} Rezepte
            </span>
          </div>
        </div>

        <div
          v-if="props.item.amountLabel"
          class="flex shrink-0 flex-col items-end"
        >
          <span
            :class="cn(
              'rounded-md px-2 py-1 text-right text-sm font-semibold tabular-nums leading-5 transition-colors',
              props.checked
                ? 'bg-secondary/60 text-muted-foreground line-through'
                : 'bg-secondary text-foreground',
            )"
          >
            {{ props.item.amountLabel }}
          </span>
          <span
            v-if="props.item.amountHint"
            class="mt-0.5 text-xs text-muted-foreground tabular-nums"
          >
            {{ props.item.amountHint }}
          </span>
        </div>
      </div>
    </div>
  </li>
</template>
