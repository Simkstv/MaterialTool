<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { Lock } from '@lucide/vue'
import { NuxtLink } from '#components'

import { useActionJoin } from '@/composables/useActionJoin'
import { useActionStickers } from '@/composables/useActionStickers'
import { useActionTransition } from '@/composables/useActionTransition'
import { useCardTilt } from '@/composables/useCardTilt'
import { useCurrentUser } from '@/composables/useCurrentUser'
import type { DeviceTilt } from '@/composables/useDeviceTilt'
import {
  formatDateRange,
  formatDurationLabel,
  getActionCardClass,
  isActionInPlanning,
  type ActionItem,
} from '@/lib/actionsData'
import { getActionIconComponent, isSpecialActionColor } from '@/lib/actionAppearance'
import {
  getCardScratchMaskUrl,
  getStickerBitmapUrl,
  getStickerLabel,
  type ActionSticker,
} from '@/lib/actionStickers'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  action: ActionItem
  size?: 'default' | 'compact'
  disableTransition?: boolean
  /** Override stickers (e.g. live draft inside ActionStickerModal). When omitted, reads saved stickers. */
  stickers?: ActionSticker[]
  /** When false, renders as a static container instead of a NuxtLink (e.g. inside the sticker editor modal). */
  interactive?: boolean
  /** Enable Steam-like 3D tilt and subtle card-only sheen behind the matte stickers. */
  enableTilt?: boolean
  /** Gyroscope tilt from useDeviceTilt (e.g. inside the sticker editor on phones). */
  deviceTilt?: DeviceTilt | null
  /** Intensity of the subtle card sheen (0..1). */
  sheenStrength?: number
  /** Show stickers (default true). */
  showStickers?: boolean
  /** Allow stickers to peek slightly outside the card rounded border. */
  allowStickerOverflow?: boolean
  /** Highlight a specific sticker softly (e.g. while moving it in the editor). */
  selectedStickerId?: string | null
  /** Play a short slap-in animation on a newly stamped sticker. */
  justPlacedStickerId?: string | null
  /** Extra classes applied to the inner card surface. */
  surfaceClass?: string
  /** Always render a physical drop shadow (e.g. inside the sticker editor modal). */
  elevated?: boolean
}>(), {
  size: 'default',
  disableTransition: false,
  stickers: undefined,
  interactive: true,
  enableTilt: true,
  deviceTilt: null,
  sheenStrength: 1,
  showStickers: true,
  allowStickerOverflow: false,
  selectedStickerId: null,
  justPlacedStickerId: null,
  surfaceClass: '',
  elevated: false,
})

const {
  setTransitionActionId,
  getCardContainerTransitionStyle,
  getCardIconTransitionStyle,
  getCardTitleTransitionStyle,
} = useActionTransition()

const { frontendOnly } = useCurrentUser()
const { interceptLockedAction } = useActionJoin()
const { getStickers, getAppearance } = useActionStickers()

const isClient = ref(false)
const scratchMaskUrl = ref('')
const surfaceEl = ref<HTMLElement | null>(null)
const iconEl = ref<HTMLElement | null>(null)
const titleEl = ref<HTMLElement | null>(null)
const subtitleEl = ref<HTMLElement | null>(null)
const footerDateEl = ref<HTMLElement | null>(null)
const footerMetaEl = ref<HTMLElement | null>(null)

const stickerOverlap = reactive({
  icon: false,
  title: false,
  subtitle: false,
  footerDate: false,
  footerMeta: false,
})

let surfaceResizeObserver: ResizeObserver | null = null

function getElementRectInSurface(el: HTMLElement | null, surface: HTMLElement) {
  if (!el) return null
  let left = 0
  let top = 0
  let node: HTMLElement | null = el
  while (node && node !== surface) {
    left += node.offsetLeft
    top += node.offsetTop
    node = node.offsetParent as HTMLElement | null
  }
  return {
    left,
    top,
    right: left + el.offsetWidth,
    bottom: top + el.offsetHeight,
  }
}

function rectsIntersect(
  a: { left: number, top: number, right: number, bottom: number },
  b: { left: number, top: number, right: number, bottom: number },
): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
}

function updateStickerOverlaps() {
  const surface = surfaceEl.value
  const stickers = resolvedStickers.value
  if (!isClient.value || !surface || stickers.length === 0) {
    stickerOverlap.icon = false
    stickerOverlap.title = false
    stickerOverlap.subtitle = false
    stickerOverlap.footerDate = false
    stickerOverlap.footerMeta = false
    return
  }

  const surfaceW = surface.clientWidth
  const surfaceH = surface.clientHeight
  if (surfaceW <= 0 || surfaceH <= 0) return

  const stickerRects = stickers.map((sticker) => {
    const cx = (sticker.x / 100) * surfaceW
    const cy = (sticker.y / 100) * surfaceH
    const size = surfaceW * 0.19 * sticker.scale
    const rad = (sticker.rotate * Math.PI) / 180
    // Tight axis-aligned half-extent matching visible rounded die-cut bounds (avoid 1.41x diagonal blow-up at 45deg)
    const rotFactor = Math.min(1.1, Math.abs(Math.cos(rad)) + Math.abs(Math.sin(rad)))
    const half = (size / 2) * rotFactor * 0.84
    return {
      left: cx - half,
      top: cy - half,
      right: cx + half,
      bottom: cy + half,
    }
  })

  const check = (el: HTMLElement | null) => {
    const rect = getElementRectInSurface(el, surface)
    if (!rect) return false
    return stickerRects.some(stickerRect => rectsIntersect(rect, stickerRect))
  }

  stickerOverlap.icon = check(iconEl.value)
  stickerOverlap.title = check(titleEl.value)
  stickerOverlap.subtitle = check(subtitleEl.value)
  stickerOverlap.footerDate = check(footerDateEl.value)
  stickerOverlap.footerMeta = check(footerMetaEl.value)
}

onMounted(() => {
  isClient.value = true
  scratchMaskUrl.value = getCardScratchMaskUrl()
  nextTick(() => {
    updateStickerOverlaps()
    if (surfaceEl.value && typeof ResizeObserver !== 'undefined') {
      surfaceResizeObserver = new ResizeObserver(() => {
        updateStickerOverlaps()
      })
      surfaceResizeObserver.observe(surfaceEl.value)
    }
  })
})

onBeforeUnmount(() => {
  surfaceResizeObserver?.disconnect()
  surfaceResizeObserver = null
})

const cardEl = ref<HTMLElement | null>(null)
const tiltEnabled = computed(() => props.enableTilt)
const {
  transformStyle: tiltTransform,
  sheenX,
  sheenY,
  sheenOpacity,
  onPointerEnter,
  onPointerMove,
  onPointerDown,
  onPointerUp,
  onPointerLeave,
} = useCardTilt(cardEl, {
  enabled: tiltEnabled,
  maxTilt: props.interactive ? 8 : 9,
  scale: 1,
  deviceTilt: computed(() => props.deviceTilt),
})

const isCompact = computed(() => props.size === 'compact')
const savedFrontendAppearance = computed(() =>
  frontendOnly && props.stickers === undefined ? getAppearance(props.action.id) : null,
)
const effectiveIcon = computed(() => savedFrontendAppearance.value?.icon ?? props.action.icon)
const effectiveColor = computed(() => savedFrontendAppearance.value?.color ?? props.action.color)
const isSpecialColor = computed(() => isSpecialActionColor(effectiveColor.value))
const isCosmos = computed(() => effectiveColor.value === 'cosmos')
const isEmber = computed(() => effectiveColor.value === 'ember')
const isHolo = computed(() => effectiveColor.value === 'holo')
const iconComponent = computed(() => getActionIconComponent(effectiveIcon.value))
const bannerClass = computed(() => getActionCardClass(effectiveColor.value))
const isLocked = computed(() => props.interactive && props.action.canAccess === false)
const inPlanning = computed(() => isActionInPlanning(props.action))
const dateRange = computed(() => formatDateRange(props.action))
const isPastAction = computed(() => {
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  return props.action.endDate < today
})
const hasVisibleLocation = computed(() => {
  const loc = props.action.location?.trim()
  return Boolean(loc && loc !== 'Ort offen')
})
const hasVisibleParticipants = computed(() => {
  const label = props.action.participantsLabel?.trim()
  return Boolean(label && label !== 'TN offen')
})
const subtitleLabel = computed(() => {
  const duration = formatDurationLabel(props.action)
  return hasVisibleLocation.value ? `${props.action.location.trim()} · ${duration}` : duration
})
const footerMetaLabel = computed(() => {
  return hasVisibleParticipants.value
    ? `${props.action.scope} · ${props.action.participantsLabel.trim()}`
    : props.action.scope
})
const effectiveSheenStrength = computed(() =>
  isPastAction.value ? props.sheenStrength * 0.45 : props.sheenStrength,
)

const resolvedStickers = computed(() => {
  if (!props.showStickers) return []
  const list = props.stickers !== undefined
    ? props.stickers
    : (frontendOnly ? getStickers(props.action.id) : (props.action.stickers ?? []))
  return [...list].sort((a, b) => a.z - b.z)
})

const scrimStyle = computed(() => {
  switch (effectiveColor.value) {
    case 'mint':
      return { '--card-scrim-top': 'var(--brand-mint)', '--card-scrim-bottom': 'var(--brand-mint)' }
    case 'amber':
      return { '--card-scrim-top': 'var(--brand-amber)', '--card-scrim-bottom': 'var(--brand-amber)' }
    case 'yellow':
      return { '--card-scrim-top': 'var(--status-repair)', '--card-scrim-bottom': 'var(--status-repair)' }
    case 'blue':
      return { '--card-scrim-top': 'var(--status-out)', '--card-scrim-bottom': 'var(--status-out)' }
    case 'rose':
      return { '--card-scrim-top': 'var(--status-empty)', '--card-scrim-bottom': 'var(--status-empty)' }
    case 'cosmos':
      return { '--card-scrim-top': '#121530', '--card-scrim-bottom': '#231f55' }
    case 'ember':
      return { '--card-scrim-top': '#1d1213', '--card-scrim-bottom': '#b54614' }
    case 'holo':
      return { '--card-scrim-top': 'var(--background)', '--card-scrim-bottom': 'var(--background)' }
    case 'indigo':
    default:
      return { '--card-scrim-top': 'var(--brand-indigo)', '--card-scrim-bottom': 'var(--brand-indigo)' }
  }
})

watch(
  () => [
    resolvedStickers.value.map(s => `${s.id}:${s.x}:${s.y}:${s.scale}:${s.rotate}`).join('|'),
    props.action.title,
    subtitleLabel.value,
    dateRange.value,
    footerMetaLabel.value,
  ],
  () => {
    nextTick(() => updateStickerOverlaps())
  },
)

const rootStyle = computed(() => {
  const transitionStyle = props.disableTransition
    ? undefined
    : getCardContainerTransitionStyle(props.action.id)
  return {
    ...transitionStyle,
    transform: tiltTransform.value,
  }
})

const stripeBandPos = computed(() => {
  const nx = Number.parseFloat(sheenX.value) || 50
  const ny = Number.parseFloat(sheenY.value) || 50
  return Math.max(0, Math.min(100, (nx * 0.78 + ny * 0.22)))
})

const sheenStyle = computed(() => ({
  backgroundPosition: `${stripeBandPos.value.toFixed(1)}% 50%`,
  opacity: sheenOpacity.value * effectiveSheenStrength.value,
}))

const foilStyle = computed(() => ({
  backgroundPosition: `${stripeBandPos.value.toFixed(1)}% 50%`,
  opacity: sheenOpacity.value * effectiveSheenStrength.value * (isPastAction.value ? 0.12 : 0.32),
}))

const specialBandStyle = computed(() => ({
  backgroundPosition: `${stripeBandPos.value.toFixed(1)}% 50%`,
  opacity: props.enableTilt ? sheenOpacity.value * effectiveSheenStrength.value : 0,
}))

const specialMaskBandStyle = computed(() => ({
  maskPosition: `${stripeBandPos.value.toFixed(1)}% 50%`,
  WebkitMaskPosition: `${stripeBandPos.value.toFixed(1)}% 50%`,
  opacity: props.enableTilt ? sheenOpacity.value * effectiveSheenStrength.value : 0,
}))

const scratchStyle = computed(() => {
  if (!scratchMaskUrl.value) return { opacity: 0 }
  const nx = Number.parseFloat(sheenX.value) || 50
  const ny = Number.parseFloat(sheenY.value) || 50
  const bandPos = Math.max(0, Math.min(100, (nx * 0.75 + ny * 0.25)))
  return {
    backgroundPosition: `${bandPos.toFixed(1)}% 50%`,
    // Keep faint tactile card texture perceptible, flaring bright inside the sweeping stripe
    opacity: (0.2 + sheenOpacity.value * 0.8) * effectiveSheenStrength.value,
    maskImage: `url(${scratchMaskUrl.value})`,
    WebkitMaskImage: `url(${scratchMaskUrl.value})`,
    maskSize: '220px 220px',
    WebkitMaskSize: '220px 220px',
  }
})

/** Single card-wide matte light sheen uniting stickers in the same light environment (zero per-sticker masks, zero stamp lag) */
const stickerUnifiedSheenStyle = computed(() => {
  const nx = Number.parseFloat(sheenX.value) || 50
  const ny = Number.parseFloat(sheenY.value) || 50
  const bandPos = Math.max(0, Math.min(100, (nx * 0.75 + ny * 0.25)))
  return {
    backgroundPosition: `${bandPos.toFixed(1)}% 50%`,
    opacity: props.enableTilt ? sheenOpacity.value * effectiveSheenStrength.value : 0,
  }
})

const surfaceStyle = computed(() => {
  const bevel = isSpecialColor.value
    ? 'inset 0 1px 0 rgb(255 255 255 / 18%), inset 0 -1px 0 rgb(0 0 0 / 18%)'
    : 'inset 0 1px 0 rgb(255 255 255 / 45%), inset 1px 0 0 rgb(255 255 255 / 22%), inset 0 -1px 0 rgb(0 0 0 / 6%)'
  const showLiftShadow = props.elevated || (props.enableTilt && props.interactive && sheenOpacity.value > 0)
  return {
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: isCosmos.value
      ? 'rgb(165 180 252 / 24%)'
      : isEmber.value
        ? 'rgb(251 146 60 / 28%)'
        : isHolo.value
          ? 'rgb(124 58 237 / 18%)'
          : 'color-mix(in srgb, currentColor 8%, transparent)',
    boxShadow: showLiftShadow
      ? (props.elevated
          ? `${bevel}, 0 14px 28px -10px rgb(0 0 0 / 22%), 0 4px 10px -4px rgb(0 0 0 / 10%)`
          : `${bevel}, 0 10px 20px -10px rgb(0 0 0 / 16%), 0 3px 8px -3px rgb(0 0 0 / 8%)`)
      : `${bevel}, var(--action-card-rest-shadow)`,
  }
})

function getStickerImgUrl(sticker: ActionSticker): string {
  if (!isClient.value) return ''
  return getStickerBitmapUrl(sticker.emoji, { seed: sticker.id })
}

function getStickerStyle(sticker: ActionSticker, idx: number) {
  return {
    left: `${sticker.x}%`,
    top: `${sticker.y}%`,
    width: '19%',
    aspectRatio: '1 / 1',
    zIndex: 10 + idx,
    transform: `translate(-50%, -50%) rotate(${sticker.rotate}deg) scale(${sticker.scale})`,
  }
}

function handleCardPointerDown() {
  onPointerDown()
  if (props.interactive && !props.disableTransition && !isLocked.value) {
    setTransitionActionId(props.action.id, effectiveColor.value)
  }
}

function handleCardClick() {
  if (props.interactive && !props.disableTransition && !isLocked.value) {
    setTransitionActionId(props.action.id, effectiveColor.value)
  }
}
</script>

<template>
  <component
    :is="props.interactive ? NuxtLink : 'div'"
    ref="cardEl"
    :to="props.interactive ? `/actions/${props.action.id}` : undefined"
    :class="cn(
      'action-card-root group relative block rounded-xl backface-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      isCompact ? 'h-full w-full' : 'min-h-[168px] sm:aspect-[1.68/1]',
    )"
    :style="rootStyle"
    @pointerenter="onPointerEnter"
    @pointermove="onPointerMove"
    @pointerdown="handleCardPointerDown"
    @pointerup="onPointerUp"
    @pointerleave="onPointerLeave"
    @click.capture="interceptLockedAction($event, props.action)"
    @click="handleCardClick"
  >
    <!-- Card Surface (clipped to rounded corners; container-query scaled typography/icons/padding) -->
    <div
      ref="surfaceEl"
      :class="cn(
        'action-card-surface relative flex h-full w-full flex-col justify-between overflow-hidden rounded-xl border transition-shadow duration-200',
        bannerClass,
        isPastAction && 'saturate-[0.82]',
        props.surfaceClass,
      )"
      :style="surfaceStyle"
    >
      <!-- Special Theme Layers (subtle at rest, flared inside the diagonal tilt stripe) -->
      <template v-if="isCosmos">
        <div
          class="action-card-cosmos-rest pointer-events-none absolute inset-0 z-[1] rounded-xl"
          :class="isCompact && 'opacity-40'"
          aria-hidden="true"
        />
        <div
          v-if="props.enableTilt && props.sheenStrength > 0"
          class="action-card-cosmos-sweep pointer-events-none absolute inset-0 z-[1] rounded-xl transition-opacity duration-200"
          :style="specialMaskBandStyle"
          aria-hidden="true"
        />
      </template>

      <template v-else-if="isEmber">
        <div
          class="action-card-ember-rest pointer-events-none absolute inset-0 z-[1] rounded-xl"
          :class="isCompact && 'opacity-40'"
          aria-hidden="true"
        />
        <div
          v-if="props.enableTilt && props.sheenStrength > 0"
          class="action-card-ember-sweep pointer-events-none absolute inset-0 z-[1] rounded-xl transition-opacity duration-200"
          :style="specialMaskBandStyle"
          aria-hidden="true"
        />
      </template>

      <template v-else-if="isHolo">
        <div
          class="action-card-holo-base pointer-events-none absolute inset-0 z-[1] rounded-xl"
          aria-hidden="true"
        />
        <div
          v-if="props.enableTilt && props.sheenStrength > 0"
          class="action-card-holo-sweep pointer-events-none absolute inset-0 z-[1] rounded-xl transition-opacity duration-200"
          :style="specialBandStyle"
          aria-hidden="true"
        />
      </template>

      <!-- Subtle collectible rainbow foil tint inside the diagonal reflection stripe (standard colors) -->
      <div
        v-else-if="props.enableTilt && props.sheenStrength > 0"
        class="action-card-foil pointer-events-none absolute inset-0 z-[1] rounded-xl transition-opacity duration-200"
        :style="foilStyle"
        aria-hidden="true"
      />

      <!-- Subtle diagonal sheen strictly on the card surface (BEHIND matte stickers) -->
      <div
        v-if="props.enableTilt && props.sheenStrength > 0"
        class="action-card-sheen pointer-events-none absolute inset-0 z-[1] rounded-xl transition-opacity duration-200"
        :style="sheenStyle"
        aria-hidden="true"
      />

      <!-- Micro-scratch & satin grain specular layer (standard cards only) -->
      <div
        v-if="!isSpecialColor && isClient && props.enableTilt && props.sheenStrength > 0 && scratchMaskUrl"
        class="action-card-scratches pointer-events-none absolute inset-0 z-[1] rounded-xl transition-opacity duration-200"
        :style="scratchStyle"
        aria-hidden="true"
      />

      <!-- Crisp Die-Cut Sticker Layer (always behind text & tape) -->
      <div
        v-if="isClient && resolvedStickers.length > 0"
        class="pointer-events-none absolute inset-0 z-[2] overflow-hidden rounded-xl"
      >
        <div
          v-for="(sticker, idx) in resolvedStickers"
          :key="sticker.id"
          :class="cn(
            'pointer-events-none absolute flex items-center justify-center',
            sticker.id === props.selectedStickerId && 'sticker-soft-active',
            sticker.id === props.justPlacedStickerId && 'sticker-slap-in',
          )"
          :style="getStickerStyle(sticker, idx)"
        >
          <img
            :src="getStickerImgUrl(sticker)"
            :alt="getStickerLabel(sticker.emoji)"
            class="block h-full w-full select-none object-contain"
            draggable="false"
          >
        </div>
      </div>

      <!-- Single card-wide matte light sheen over stickers (1 GPU pass total, zero grain, zero stamp lag) -->
      <div
        v-if="isClient && resolvedStickers.length > 0 && props.enableTilt && props.sheenStrength > 0"
        class="pointer-events-none absolute inset-0 z-[3] overflow-hidden rounded-xl"
        aria-hidden="true"
      >
        <div
          class="action-card-sticker-sheen absolute inset-0 rounded-xl transition-opacity duration-200"
          :style="stickerUnifiedSheenStyle"
        />
      </div>

      <!-- Card Content (fluidly scaled with cqi container queries; always above stickers) -->
      <div
        class="action-card-content relative z-[4] isolate flex h-full flex-col justify-between"
        :style="scrimStyle"
      >
        <!-- Top: Icon + large title & location -->
        <div class="action-card-top">
          <div class="flex items-start justify-between gap-2">
            <span
              ref="iconEl"
              :class="cn(
                'action-card-emboss relative flex shrink-0 items-center justify-center',
                stickerOverlap.icon && 'action-card-scrim-chip action-card-scrim-chip-top action-card-scrim-chip-icon',
              )"
              :style="props.disableTransition ? undefined : getCardIconTransitionStyle(props.action.id)"
              aria-hidden="true"
            >
              <component
                :is="iconComponent"
                class="action-card-icon shrink-0 opacity-80"
              />
            </span>
          </div>

          <div class="space-y-0.5">
            <div
              ref="titleEl"
              :class="cn(
                'relative w-fit max-w-full',
                stickerOverlap.title && 'action-card-scrim-chip action-card-scrim-chip-top action-card-scrim-chip-title',
              )"
            >
              <h3
                class="action-card-title action-card-emboss line-clamp-2 font-semibold tracking-tight"
                :style="props.disableTransition ? undefined : getCardTitleTransitionStyle(props.action.id)"
              >
                {{ props.action.title }}
              </h3>
            </div>
            <div
              ref="subtitleEl"
              :class="cn(
                'relative w-fit max-w-full',
                stickerOverlap.subtitle && 'action-card-scrim-chip action-card-scrim-chip-top',
              )"
            >
              <p class="action-card-subtitle truncate font-medium opacity-70">
                {{ subtitleLabel }}
              </p>
            </div>
          </div>
        </div>

        <!-- Footer: Date left, scope & participants right -->
        <div class="action-card-footer flex items-center justify-between gap-2 font-semibold tabular-nums">
          <div
            ref="footerDateEl"
            :class="cn(
              'relative min-w-0',
              stickerOverlap.footerDate && 'action-card-scrim-chip action-card-scrim-chip-bottom',
            )"
          >
            <span class="flex min-w-0 items-center gap-1 opacity-80">
              <Lock v-if="isLocked" class="size-3 shrink-0" aria-hidden="true" />
              <span v-if="isLocked" class="sr-only">Zugang nur mit Code</span>
              <span class="truncate">{{ dateRange }}</span>
            </span>
          </div>
          <div
            ref="footerMetaEl"
            :class="cn(
              'relative shrink-0',
              stickerOverlap.footerMeta && 'action-card-scrim-chip action-card-scrim-chip-bottom',
            )"
          >
            <span class="block opacity-80">{{ footerMetaLabel }}</span>
          </div>
        </div>
      </div>

      <!-- Diagonal masking-tape "PLANUNG" ribbon taped across the top-right corner -->
      <div
        v-if="inPlanning"
        class="action-card-tape pointer-events-none absolute z-[5] flex items-center justify-center select-none"
        aria-label="In Planung"
      >
        <span>Planung</span>
      </div>
    </div>

    <!-- Optional interactive overlay slot (used by ActionStickerModal for stamp/drag hit targets) -->
    <slot name="overlay" />
  </component>
</template>

<style scoped>
.action-card-root {
  will-change: transform;
  -webkit-backface-visibility: hidden;
  backface-visibility: hidden;
}

.action-card-surface {
  --action-card-rest-shadow: 0 0 transparent;
  container-type: inline-size;
  padding: clamp(10px, 4.8cqi, 12px) clamp(12px, 5.7cqi, 14px);
}

/* Phones have no hover lift, so cards rest on the same soft shadow */
@media (max-width: 767px) {
  .action-card-surface {
    --action-card-rest-shadow: 0 10px 20px -10px rgb(0 0 0 / 16%), 0 3px 8px -3px rgb(0 0 0 / 8%);
  }
}

.action-card-content {
  gap: clamp(8px, 4cqi, 16px);
}

.action-card-top {
  display: flex;
  flex-direction: column;
  gap: clamp(6px, 2.8cqi, 12px);
}

.action-card-icon {
  width: clamp(15px, 5.8cqi, 22px);
  height: clamp(15px, 5.8cqi, 22px);
}

.action-card-title {
  font-size: clamp(13px, 6.2cqi, 24px);
  line-height: 1.24;
}

.action-card-subtitle,
.action-card-footer {
  font-size: clamp(10px, 3.6cqi, 13px);
  line-height: 1.35;
}

.action-card-emboss {
  text-shadow: 0 1px 0 rgb(255 255 255 / 38%);
}

.action-card-tape {
  top: clamp(13px, 5.8cqi, 22px);
  right: clamp(-42px, -14.5cqi, -32px);
  width: clamp(118px, 46cqi, 158px);
  padding: clamp(2.5px, 0.9cqi, 4.5px) 0;
  transform: rotate(38deg);
  font-size: clamp(8.5px, 2.7cqi, 10.5px);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--foreground);
  background: color-mix(in oklch, var(--background) 88%, transparent);
  border-top: 1px solid color-mix(in oklch, var(--foreground) 10%, transparent);
  border-bottom: 1px solid color-mix(in oklch, var(--foreground) 10%, transparent);
  box-shadow: 0 1px 2px rgb(0 0 0 / 6%);
  backdrop-filter: blur(2px);
}

.action-card-foil {
  background: linear-gradient(
    115deg,
    rgb(255 255 255 / 0%) 16%,
    rgb(255 120 200 / 35%) 32%,
    rgb(255 230 110 / 32%) 42%,
    rgb(110 245 200 / 34%) 52%,
    rgb(120 175 255 / 35%) 62%,
    rgb(210 130 255 / 30%) 72%,
    rgb(255 255 255 / 0%) 86%
  );
  background-size: 260% 100%;
  background-repeat: no-repeat;
  mix-blend-mode: color-dodge;
}

.action-card-sheen {
  background: linear-gradient(
    115deg,
    rgb(255 255 255 / 0%) 18%,
    rgb(255 255 255 / 22%) 38%,
    rgb(255 255 255 / 64%) 48%,
    rgb(255 255 255 / 86%) 50%,
    rgb(255 255 255 / 34%) 54%,
    rgb(255 255 255 / 0%) 74%
  );
  background-size: 260% 100%;
  background-repeat: no-repeat;
  mix-blend-mode: soft-light;
}

.action-card-scratches {
  background: linear-gradient(
    115deg,
    rgb(255 255 255 / 10%) 0%,
    rgb(255 255 255 / 26%) 36%,
    rgb(255 255 255 / 95%) 50%,
    rgb(255 255 255 / 26%) 64%,
    rgb(255 255 255 / 10%) 100%
  );
  background-size: 260% 100%;
  background-repeat: no-repeat;
  mix-blend-mode: overlay;
}

.action-card-sticker-sheen {
  background: linear-gradient(
    115deg,
    rgb(255 255 255 / 0%) 0%,
    rgb(255 255 255 / 6%) 32%,
    rgb(255 255 255 / 11%) 50%,
    rgb(255 255 255 / 6%) 68%,
    rgb(255 255 255 / 0%) 100%
  );
  background-size: 260% 100%;
  background-repeat: no-repeat;
  mix-blend-mode: soft-light;
}

.sticker-soft-active img {
  filter:
    drop-shadow(1.5px 0 0 color-mix(in oklch, var(--primary) 55%, transparent))
    drop-shadow(-1.5px 0 0 color-mix(in oklch, var(--primary) 55%, transparent))
    drop-shadow(0 1.5px 0 color-mix(in oklch, var(--primary) 55%, transparent))
    drop-shadow(0 -1.5px 0 color-mix(in oklch, var(--primary) 55%, transparent))
    drop-shadow(0 4px 10px rgb(0 0 0 / 18%));
}

@keyframes sticker-slap {
  0% {
    opacity: 0;
    filter: brightness(1.06);
  }
  55% {
    opacity: 1;
    filter: brightness(1);
  }
  100% {
    opacity: 1;
    filter: none;
  }
}

.sticker-slap-in img {
  animation: sticker-slap 200ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

/* ============================================================================
   Special Cards: Stripe-Only Tilt Layers (Cosmos, Lagerfeuer, Rainbow)
   Stars & sparks stay strictly outside text zones (title/subtitle & footer).
   ============================================================================ */
.action-card-cosmos-rest {
  background-image:
    radial-gradient(circle at 74% 16%, rgb(255 255 255 / 85%) 0 1px, transparent 1.9px),
    radial-gradient(circle at 88% 26%, rgb(233 213 255 / 85%) 0 1.1px, transparent 2px),
    radial-gradient(circle at 93% 48%, rgb(255 255 255 / 78%) 0 0.95px, transparent 1.8px),
    radial-gradient(circle at 78% 60%, rgb(186 230 253 / 82%) 0 1.05px, transparent 1.9px),
    radial-gradient(circle at 60% 62%, rgb(255 255 255 / 72%) 0 0.9px, transparent 1.7px),
    radial-gradient(circle at 42% 68%, rgb(254 240 138 / 74%) 0 0.95px, transparent 1.8px),
    radial-gradient(circle at 22% 64%, rgb(191 219 254 / 78%) 0 1px, transparent 1.9px),
    radial-gradient(circle at 12% 58%, rgb(255 255 255 / 72%) 0 0.9px, transparent 1.7px),
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='130' viewBox='0 0 220 130'%3E%3Cg fill='%23ffffff'%3E%3Cpath d='M196 24l1.1 3 3 1.1-3 1.1-1.1 3-1.1-3-3-1.1 3-1.1z' opacity='0.8'/%3E%3Cpath d='M168 88l0.95 2.5 2.5 0.95-2.5 0.95-0.95 2.5-0.95-2.5-2.5-0.95 2.5-0.95z' opacity='0.7'/%3E%3Cpath d='M36 86l1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1z' opacity='0.65'/%3E%3C/g%3E%3C/svg%3E");
  background-size: 100% 100%;
  opacity: 0.56;
}

.action-card-cosmos-sweep {
  /* Additional stars at distinct safe positions (outside title/footer zones) */
  background-image:
    radial-gradient(circle at 82% 14%, #ffffff 0 1px, transparent 1.9px),
    radial-gradient(circle at 92% 34%, #bae6fd 0 1.05px, transparent 2px),
    radial-gradient(circle at 72% 36%, #fbcfe8 0 0.95px, transparent 1.8px),
    radial-gradient(circle at 86% 54%, #ffffff 0 1.05px, transparent 1.9px),
    radial-gradient(circle at 70% 72%, #e9d5ff 0 1px, transparent 1.9px),
    radial-gradient(circle at 52% 58%, #ffffff 0 1px, transparent 1.9px),
    radial-gradient(circle at 34% 62%, #fef08a 0 0.95px, transparent 1.8px),
    radial-gradient(circle at 18% 72%, #ffffff 0 1px, transparent 1.9px),
    radial-gradient(circle at 8% 66%, #bae6fd 0 0.9px, transparent 1.7px),
    radial-gradient(circle at 48% 74%, #ffffff 0 0.95px, transparent 1.8px),
    radial-gradient(circle at 64% 48%, #ffffff 0 0.95px, transparent 1.8px),
    radial-gradient(circle at 95% 68%, #ffffff 0 0.95px, transparent 1.8px),
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='130' viewBox='0 0 220 130'%3E%3Cg fill='%23ffffff'%3E%3Cpath d='M180 48l1 2.7 2.7 1-2.7 1-1 2.7-1-2.7-2.7-1 2.7-1z' opacity='0.95'/%3E%3Cpath d='M118 84l1.05 2.8 2.8 1.05-2.8 1.05-1.05 2.8-1.05-2.8-2.8-1.05 2.8-1.05z' opacity='0.9'/%3E%3Cpath d='M62 78l0.95 2.5 2.5 0.95-2.5 0.95-0.95 2.5-0.95-2.5-2.5-0.95 2.5-0.95z' opacity='0.9'/%3E%3Cpath d='M206 72l0.9 2.4 2.4 0.9-2.4 0.9-0.9 2.4-0.9-2.4-2.4-0.9 2.4-0.9z' opacity='0.85'/%3E%3C/g%3E%3C/svg%3E");
  background-size: 100% 100%;
  filter: drop-shadow(0 0 2px rgb(255 255 255 / 75%));
  mask-image: linear-gradient(115deg, transparent 26%, #000 50%, transparent 74%);
  -webkit-mask-image: linear-gradient(115deg, transparent 26%, #000 50%, transparent 74%);
  mask-size: 240% 100%;
  -webkit-mask-size: 240% 100%;
}

.action-card-ember-rest {
  /* Sparks placed strictly outside title/subtitle & footer zones */
  background-image:
    radial-gradient(circle at 74% 18%, rgb(254 215 170 / 68%) 0 0.95px, transparent 1.9px),
    radial-gradient(circle at 86% 32%, rgb(251 146 60 / 74%) 0 1px, transparent 2px),
    radial-gradient(circle at 92% 52%, rgb(253 224 71 / 82%) 0 1.1px, transparent 2.2px),
    radial-gradient(circle at 78% 66%, rgb(253 186 116 / 80%) 0 1.1px, transparent 2.2px),
    radial-gradient(circle at 60% 68%, rgb(251 146 60 / 78%) 0 1.1px, transparent 2.1px),
    radial-gradient(circle at 42% 72%, rgb(253 224 71 / 82%) 0 1.1px, transparent 2.2px),
    radial-gradient(circle at 24% 66%, rgb(254 215 170 / 80%) 0 1.1px, transparent 2.2px),
    radial-gradient(circle at 12% 72%, rgb(251 146 60 / 76%) 0 1px, transparent 2px);
  opacity: 0.58;
}

.action-card-ember-sweep {
  /* Additional embers at distinct safe positions with matching delicate size */
  background-image:
    radial-gradient(circle at 80% 14%, #fed7aa 0 1px, transparent 2px),
    radial-gradient(circle at 90% 24%, #fde047 0 1px, transparent 2px),
    radial-gradient(circle at 72% 42%, #fb923c 0 1.05px, transparent 2.1px),
    radial-gradient(circle at 84% 58%, #fef08a 0 1.15px, transparent 2.3px),
    radial-gradient(circle at 68% 74%, #fed7aa 0 1.1px, transparent 2.2px),
    radial-gradient(circle at 50% 62%, #fde047 0 1.05px, transparent 2.1px),
    radial-gradient(circle at 32% 70%, #fdba74 0 1.1px, transparent 2.2px),
    radial-gradient(circle at 18% 60%, #fb923c 0 1px, transparent 2px),
    radial-gradient(circle at 94% 68%, #fef08a 0 1.05px, transparent 2.1px),
    radial-gradient(circle at 54% 74%, #fed7aa 0 1px, transparent 2px);
  filter: drop-shadow(0 0 2.5px rgb(249 115 22 / 85%));
  mask-image: linear-gradient(115deg, transparent 26%, #000 50%, transparent 74%);
  -webkit-mask-image: linear-gradient(115deg, transparent 26%, #000 50%, transparent 74%);
  mask-size: 240% 100%;
  -webkit-mask-size: 240% 100%;
}

.action-card-holo-base {
  background: linear-gradient(
    115deg,
    rgb(244 114 182 / 42%) 0%,
    rgb(251 191 36 / 40%) 24%,
    rgb(45 212 191 / 42%) 48%,
    rgb(96 165 250 / 46%) 72%,
    rgb(167 139 250 / 44%) 100%
  );
  background-size: 240% 100%;
  background-position: 50% 50%;
  mix-blend-mode: multiply;
  opacity: 0.48;
}

.action-card-holo-sweep {
  background: linear-gradient(
    115deg,
    rgb(255 255 255 / 0%) 28%,
    rgb(255 100 180 / 55%) 40%,
    rgb(255 220 90 / 55%) 46%,
    rgb(90 240 200 / 58%) 52%,
    rgb(100 180 255 / 58%) 58%,
    rgb(255 255 255 / 0%) 70%
  );
  background-size: 250% 100%;
  background-repeat: no-repeat;
  mix-blend-mode: overlay;
}
</style>

<style>
/* Unscoped dark-mode overrides so Vue/LightningCSS never strips the descendant selector down to bare `.dark` */
.action-card-scrim-chip-top {
  --card-scrim-color: var(--card-scrim-top);
}

.action-card-scrim-chip-bottom {
  --card-scrim-color: var(--card-scrim-bottom);
}

.action-card-scrim-chip::before {
  content: '';
  position: absolute;
  inset: -0.52em -0.95em;
  z-index: -1;
  pointer-events: none;
  border-radius: 0.55em;
  background: color-mix(in srgb, var(--card-scrim-color) 96%, transparent);
  filter: blur(7.5px);
}

.action-card-scrim-chip-title::before {
  inset: -0.42em -0.78em;
  border-radius: 0.45em;
  filter: blur(8.5px);
}

.action-card-scrim-chip-icon::before {
  inset: -0.55em;
  border-radius: 0.5em;
  filter: blur(7.5px);
}

/* Dark mode: composite translucent tint tokens over --background so stickers cleanly fade out */
.dark .action-card-scrim-chip::before {
  background:
    linear-gradient(var(--card-scrim-color), var(--card-scrim-color)),
    var(--background);
}

.dark .action-card-emboss {
  text-shadow: 0 1px 2px rgb(0 0 0 / 28%);
}

.dark .action-card-foil {
  background: linear-gradient(
    115deg,
    rgb(255 255 255 / 0%) 20%,
    rgb(255 140 205 / 9%) 36%,
    rgb(255 228 130 / 7%) 46%,
    rgb(120 235 195 / 8%) 54%,
    rgb(135 185 255 / 9%) 64%,
    rgb(210 145 255 / 7%) 74%,
    rgb(255 255 255 / 0%) 86%
  );
  background-size: 260% 100%;
  background-repeat: no-repeat;
  mix-blend-mode: soft-light;
}

.dark .action-card-sheen {
  background: linear-gradient(
    115deg,
    rgb(255 255 255 / 0%) 20%,
    rgb(255 255 255 / 3%) 40%,
    rgb(255 255 255 / 7%) 50%,
    rgb(255 255 255 / 3%) 60%,
    rgb(255 255 255 / 0%) 80%
  );
  background-size: 260% 100%;
  background-repeat: no-repeat;
  mix-blend-mode: soft-light;
}

.dark .action-card-scratches {
  background: linear-gradient(
    115deg,
    rgb(255 255 255 / 0%) 0%,
    rgb(255 255 255 / 2%) 36%,
    rgb(255 255 255 / 8%) 50%,
    rgb(255 255 255 / 2%) 64%,
    rgb(255 255 255 / 0%) 100%
  );
  background-size: 260% 100%;
  background-repeat: no-repeat;
  mix-blend-mode: soft-light;
}

.dark .action-card-sticker-sheen {
  background: none;
  opacity: 0 !important;
}

.dark .action-card-holo-base {
  mix-blend-mode: screen;
  opacity: 0.28;
}
</style>
