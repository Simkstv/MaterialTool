<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { NuxtLink } from '#components'

import { useActionStickers } from '@/composables/useActionStickers'
import { useActionTransition } from '@/composables/useActionTransition'
import { useCardTilt } from '@/composables/useCardTilt'
import { useCurrentUser } from '@/composables/useCurrentUser'
import {
  formatDateRange,
  formatDurationLabel,
  getActionCardClass,
  isActionInPlanning,
  type ActionItem,
} from '@/lib/actionsData'
import { getActionIconComponent } from '@/lib/actionAppearance'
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
const { getStickers, getAppearance } = useActionStickers()

const isClient = ref(false)
const scratchMaskUrl = ref('')
onMounted(() => {
  isClient.value = true
  scratchMaskUrl.value = getCardScratchMaskUrl()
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
})

const isCompact = computed(() => props.size === 'compact')
const savedFrontendAppearance = computed(() =>
  frontendOnly && props.stickers === undefined ? getAppearance(props.action.id) : null,
)
const effectiveIcon = computed(() => savedFrontendAppearance.value?.icon ?? props.action.icon)
const effectiveColor = computed(() => savedFrontendAppearance.value?.color ?? props.action.color)
const iconComponent = computed(() => getActionIconComponent(effectiveIcon.value))
const bannerClass = computed(() => getActionCardClass(effectiveColor.value))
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

const rootStyle = computed(() => {
  const transitionStyle = props.disableTransition
    ? undefined
    : getCardContainerTransitionStyle(props.action.id)
  return {
    ...transitionStyle,
    transform: tiltTransform.value,
  }
})

const sheenStyle = computed(() => {
  // Map tilt/hover position onto a sweeping diagonal reflection band across the whole card
  const nx = Number.parseFloat(sheenX.value) || 50
  const ny = Number.parseFloat(sheenY.value) || 50
  const bandPos = Math.max(0, Math.min(100, (nx * 0.75 + ny * 0.25)))
  return {
    backgroundPosition: `${bandPos.toFixed(1)}% 50%`,
    opacity: sheenOpacity.value * effectiveSheenStrength.value,
  }
})

const foilStyle = computed(() => {
  const nx = Number.parseFloat(sheenX.value) || 50
  const ny = Number.parseFloat(sheenY.value) || 50
  const bandPos = Math.max(0, Math.min(100, (nx * 0.7 + ny * 0.3)))
  return {
    backgroundPosition: `${bandPos.toFixed(1)}% 50%`,
    opacity: sheenOpacity.value * effectiveSheenStrength.value * (isPastAction.value ? 0.12 : 0.32),
  }
})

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
  const bevel = 'inset 0 1px 0 rgb(255 255 255 / 45%), inset 1px 0 0 rgb(255 255 255 / 22%), inset 0 -1px 0 rgb(0 0 0 / 6%)'
  const showLiftShadow = props.elevated || (props.enableTilt && props.interactive && sheenOpacity.value > 0)
  return {
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: 'color-mix(in srgb, currentColor 8%, transparent)',
    boxShadow: showLiftShadow
      ? (props.elevated
          ? `${bevel}, 0 14px 28px -10px rgb(0 0 0 / 18%), 0 4px 10px -4px rgb(0 0 0 / 8%)`
          : `${bevel}, 0 10px 20px -10px rgb(0 0 0 / 12%), 0 3px 8px -3px rgb(0 0 0 / 6%)`)
      : bevel,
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
  if (props.interactive && !props.disableTransition) {
    setTransitionActionId(props.action.id, effectiveColor.value)
  }
}

function handleCardClick() {
  if (props.interactive && !props.disableTransition) {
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
    @click="handleCardClick"
  >
    <!-- Card Surface (clipped to rounded corners; container-query scaled typography/icons/padding) -->
    <div
      :class="cn(
        'action-card-surface relative flex h-full w-full flex-col justify-between overflow-hidden rounded-xl border transition-shadow duration-200',
        bannerClass,
        isPastAction && 'saturate-[0.82]',
        props.surfaceClass,
      )"
      :style="surfaceStyle"
    >
      <!-- Subtle collectible rainbow foil tint inside the diagonal reflection stripe -->
      <div
        v-if="props.enableTilt && props.sheenStrength > 0"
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

      <!-- Micro-scratch & satin grain specular layer (only glints where the moving light hits) -->
      <div
        v-if="isClient && props.enableTilt && props.sheenStrength > 0 && scratchMaskUrl"
        class="action-card-scratches pointer-events-none absolute inset-0 z-[1] rounded-xl transition-opacity duration-200"
        :style="scratchStyle"
        aria-hidden="true"
      />

      <!-- Card Content (fluidly scaled with cqi container queries) -->
      <div class="action-card-content relative z-[2] flex h-full flex-col justify-between">
        <!-- Top: Icon + large title & location -->
        <div class="action-card-top">
          <div class="flex items-start justify-between gap-2">
            <span
              class="action-card-emboss flex shrink-0 items-center justify-center"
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
            <h3
              class="action-card-title action-card-emboss line-clamp-2 font-semibold tracking-tight"
              :style="props.disableTransition ? undefined : getCardTitleTransitionStyle(props.action.id)"
            >
              {{ props.action.title }}
            </h3>
            <p class="action-card-subtitle truncate font-medium opacity-70">
              {{ subtitleLabel }}
            </p>
          </div>
        </div>

        <!-- Footer: Date left, scope & participants right -->
        <div class="action-card-footer flex items-center justify-between gap-2 font-semibold opacity-80 tabular-nums">
          <span class="truncate">{{ dateRange }}</span>
          <span class="shrink-0">{{ footerMetaLabel }}</span>
        </div>
      </div>

      <!-- Diagonal masking-tape "PLANUNG" ribbon taped across the top-right corner -->
      <div
        v-if="inPlanning"
        class="action-card-tape pointer-events-none absolute z-[12] flex items-center justify-center select-none"
        aria-label="In Planung"
      >
        <span>Planung</span>
      </div>
    </div>

    <!-- Crisp Die-Cut Sticker Layer (baked tight contact shadow on the same GPU plane — zero blur, zero floating) -->
    <div
      v-if="isClient && resolvedStickers.length > 0"
      :class="cn(
        'pointer-events-none absolute inset-0 z-10 rounded-xl',
        !props.allowStickerOverflow && 'overflow-hidden',
      )"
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
      class="pointer-events-none absolute inset-0 z-[11] overflow-hidden rounded-xl"
      aria-hidden="true"
    >
      <div
        class="action-card-sticker-sheen absolute inset-0 rounded-xl transition-opacity duration-200"
        :style="stickerUnifiedSheenStyle"
      />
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
  container-type: inline-size;
  padding: clamp(10px, 4.8cqi, 12px) clamp(12px, 5.7cqi, 14px);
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
</style>

<style>
/* Unscoped dark-mode overrides so Vue/LightningCSS never strips the descendant selector down to bare `.dark` */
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
</style>
