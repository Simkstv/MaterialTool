<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Check, ChevronDown, ChevronUp, Sparkles, Trash2 } from '@lucide/vue'
import { toast } from 'vue-sonner'

import ActionCard from '@/components/aktionen/ActionCard.vue'
import IconGridPicker from '@/components/common/IconGridPicker.vue'
import ResponsivePopover from '@/components/common/ResponsivePopover.vue'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { MAX_ACTION_STICKERS } from '@/lib/actionsApiModel'
import type { ActionItem } from '@/lib/actionsData'
import {
  ACTION_COLOR_OPTIONS,
  ACTION_ICON_OPTIONS,
  getActionColorConfig,
  getActionIconComponent,
  type ActionColorKey,
  type ActionIconKey,
} from '@/lib/actionAppearance'
import {
  clampStickerScale,
  createStickerId,
  CURATED_STICKER_EMOJIS,
  CUSTOM_STICKERS,
  getStickerBitmapUrl,
  getStickerLabel,
  randomStickerAngle,
  randomStickerScale,
  type ActionSticker,
} from '@/lib/actionStickers'
import { cn } from '@/lib/utils'

const icon = defineModel<ActionIconKey>('icon', { required: true })
const color = defineModel<ActionColorKey>('color', { required: true })
const stickers = defineModel<ActionSticker[]>('stickers', { required: true })
const stickersOpen = defineModel<boolean>('stickersOpen', { default: false })

const props = withDefaults(defineProps<{
  action: ActionItem
  mode?: 'collapsible' | 'standalone'
  saving?: boolean
  cardWidthClass?: string
  stickerGridColsClass?: string
  stickerListMaxHeightClass?: string
  active?: boolean
}>(), {
  mode: 'collapsible',
  saving: false,
  cardWidthClass: 'w-[300px] sm:w-[348px]',
  stickerGridColsClass: 'grid-cols-6',
  stickerListMaxHeightClass: 'max-h-[196px]',
  active: true,
})

const isStandalone = computed(() => props.mode === 'standalone')
const showStickerPanel = computed(() => isStandalone.value || stickersOpen.value)

const iconPopoverOpen = ref(false)
const activeColorConfig = computed(() => getActionColorConfig(color.value))
const activeIconComponent = computed(() => getActionIconComponent(icon.value))
const activeIconLabel = computed(
  () => ACTION_ICON_OPTIONS.find(option => option.key === icon.value)?.label ?? 'Icon',
)

const isClient = ref(false)
onMounted(() => {
  isClient.value = true
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('pointermove', onWindowPointerMove)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('pointermove', onWindowPointerMove)
  stopDragSmoothLoop()
  if (import.meta.client) {
    document.body.classList.remove('sticker-stamp-active')
  }
})

// Sticker interaction state (same engine as ActionStickerModal)
const selectedStickerId = ref<string | null>(null)
const hoveredStickerId = ref<string | null>(null)
const justPlacedStickerId = ref<string | null>(null)

const activeStampEmoji = ref<string | null>(null)
const pendingStampAngle = ref(0)
const pendingStampScale = ref(1)
const isPointerOverCard = ref(false)
const pointerX = ref(0)
const pointerY = ref(0)
const stampCardX = ref(50)
const stampCardY = ref(50)
const isOverCheck = ref(false)
const isCheckAccepting = ref(false)

const MAGNET_RADIUS_PX = 62
const isMagnetTrashActive = ref(false)
const isMagnetCheckActive = ref(false)
const trashCenter = ref<{ x: number, y: number } | null>(null)
const checkCenter = ref<{ x: number, y: number } | null>(null)
const dragPointerX = ref(0)
const dragPointerY = ref(0)
const dragVisualX = ref(0)
const dragVisualY = ref(0)
const dragVisualScale = ref(1)
let dragRafId: number | null = null
let dragCurrentScaleTarget = 1

const draggingStickerId = ref<string | null>(null)
const isOverTrash = ref(false)
const isDraggedOutsideCard = ref(false)

interface FlyingTrashSticker {
  id: string
  emoji: string
  left: number
  top: number
  rotate: number
  scale: number
  targetLeft: number
  targetTop: number
  launched: boolean
}
const flyingTrashSticker = ref<FlyingTrashSticker | null>(null)
const isTrashSwallowing = ref(false)

const cardStageRef = ref<HTMLElement | null>(null)
const trashZoneRef = ref<HTMLElement | null>(null)
const checkZoneRef = ref<HTMLElement | null>(null)

function resetTransientState() {
  activeStampEmoji.value = null
  selectedStickerId.value = null
  draggingStickerId.value = null
  isOverTrash.value = false
  isDraggedOutsideCard.value = false
  isPointerOverCard.value = false
  isMagnetTrashActive.value = false
  isMagnetCheckActive.value = false
}

watch(
  () => props.active,
  (isActive) => {
    if (!isActive) resetTransientState()
  },
)

watch(
  [() => props.active, activeStampEmoji],
  ([isActive, emoji]) => {
    if (!import.meta.client) return
    document.body.classList.toggle('sticker-stamp-active', Boolean(isActive && emoji))
  },
  { immediate: true },
)

watch(showStickerPanel, (visible) => {
  if (!visible && activeStampEmoji.value) {
    activeStampEmoji.value = null
  }
})

function startDragSmoothLoop() {
  if (dragRafId !== null || typeof window === 'undefined') return
  const tick = () => {
    if (!draggingStickerId.value) {
      dragRafId = null
      return
    }
    const targetX = isMagnetTrashActive.value && trashCenter.value ? trashCenter.value.x : dragPointerX.value
    const targetY = isMagnetTrashActive.value && trashCenter.value ? trashCenter.value.y : dragPointerY.value
    const targetScale = isMagnetTrashActive.value ? 0.56 : dragCurrentScaleTarget

    const dx = targetX - dragVisualX.value
    const dy = targetY - dragVisualY.value
    const ds = targetScale - dragVisualScale.value
    const factor = isMagnetTrashActive.value ? 0.24 : 0.34

    if (Math.abs(dx) < 0.6 && Math.abs(dy) < 0.6 && Math.abs(ds) < 0.005) {
      dragVisualX.value = targetX
      dragVisualY.value = targetY
      dragVisualScale.value = targetScale
    }
    else {
      dragVisualX.value += dx * factor
      dragVisualY.value += dy * factor
      dragVisualScale.value += ds * factor
    }
    dragRafId = requestAnimationFrame(tick)
  }
  dragRafId = requestAnimationFrame(tick)
}

function stopDragSmoothLoop() {
  if (dragRafId !== null) {
    cancelAnimationFrame(dragRafId)
    dragRafId = null
  }
}

const isDragging = computed(() => draggingStickerId.value !== null)
const willDeleteOnDrop = computed(() => isOverTrash.value || isDraggedOutsideCard.value)
const isTrashOpen = computed(() => isMagnetTrashActive.value || willDeleteOnDrop.value || isTrashSwallowing.value)
const isStampFinishingZone = computed(() =>
  Boolean(activeStampEmoji.value) && (isMagnetCheckActive.value || isOverCheck.value),
)
const draggedSticker = computed(() =>
  draggingStickerId.value
    ? stickers.value.find(s => s.id === draggingStickerId.value) ?? null
    : null,
)
const sortedStickers = computed(() =>
  [...stickers.value].sort((a, b) => a.z - b.z),
)
const previewAction = computed<ActionItem>(() => ({
  ...props.action,
  icon: icon.value,
  color: color.value,
  stickers: stickers.value,
}))

const stampGhostUrl = computed(() => {
  if (!isClient.value || !activeStampEmoji.value) return ''
  return getStickerBitmapUrl(activeStampEmoji.value)
})

const stampGhostStyle = computed(() => {
  if (isMagnetCheckActive.value && checkCenter.value) {
    return {
      left: `${checkCenter.value.x}px`,
      top: `${checkCenter.value.y}px`,
      transform: `translate(-50%, -50%) rotate(${pendingStampAngle.value}deg) scale(0.48)`,
      transition: 'left 180ms cubic-bezier(0.22, 1, 0.36, 1), top 180ms cubic-bezier(0.22, 1, 0.36, 1), transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
    }
  }
  return {
    left: `${pointerX.value}px`,
    top: `${pointerY.value}px`,
    transform: `translate(-50%, -50%) rotate(${pendingStampAngle.value}deg) scale(${pendingStampScale.value})`,
  }
})

const stickerBoardItems = computed(() => [
  ...CUSTOM_STICKERS.map(custom => ({ id: custom.id, label: custom.label })),
  ...CURATED_STICKER_EMOJIS.map(emoji => ({ id: emoji, label: emoji })),
])

function getSheetStickerTransform(idx: number, isActive: boolean): string {
  const angles = [-9, 7, -5, 11, -12, 6, -8, 10, 8, -11, 5, -7, 12, -6, 9, -10, -8, 6, -12, 8, 5, -9, 11, -6]
  const offsetsY = [-2, 2, -1, 3, -2, 1, 2, -3, 1, -2, 3, -1, -2, 2, -3, 1, 2, -1, 3, -2, -1, 2, -2, 1]
  const angle = angles[idx % angles.length] ?? 0
  const y = offsetsY[idx % offsetsY.length] ?? 0
  const scale = isActive ? 0.92 : 1
  return `translateY(${y}px) rotate(${angle}deg) scale(${scale})`
}

function getPaletteUrl(emoji: string): string {
  if (!isClient.value) return ''
  return getStickerBitmapUrl(emoji)
}

function selectColor(nextColor: ActionColorKey) {
  color.value = nextColor
}

function toggleStickersPanel() {
  stickersOpen.value = !stickersOpen.value
}

function onStageWheel(event: WheelEvent) {
  const delta = event.deltaY < 0 ? 0.08 : -0.08
  if (activeStampEmoji.value) {
    event.preventDefault()
    pendingStampScale.value = clampStickerScale(pendingStampScale.value + delta)
    return
  }
  const targetId = draggingStickerId.value ?? hoveredStickerId.value ?? selectedStickerId.value
  if (!targetId) return
  const sticker = stickers.value.find(s => s.id === targetId)
  if (!sticker) return
  event.preventDefault()
  sticker.scale = clampStickerScale(sticker.scale + delta)
  if (draggingStickerId.value === targetId) {
    dragCurrentScaleTarget = sticker.scale
    dragVisualScale.value = sticker.scale
  }
}

function getStickerHitStyle(sticker: ActionSticker, idx: number) {
  return {
    left: `${sticker.x}%`,
    top: `${sticker.y}%`,
    width: '19%',
    aspectRatio: '1 / 1',
    zIndex: 20 + idx,
    transform: `translate(-50%, -50%) rotate(${sticker.rotate}deg) scale(${sticker.scale})`,
  }
}

function selectStamp(emoji: string, event?: MouseEvent) {
  if (activeStampEmoji.value === emoji) {
    activeStampEmoji.value = null
    return
  }
  if (event) {
    if (event.clientX !== 0 || event.clientY !== 0) {
      pointerX.value = event.clientX
      pointerY.value = event.clientY
    }
    else if (event.currentTarget instanceof HTMLElement) {
      const rect = event.currentTarget.getBoundingClientRect()
      pointerX.value = rect.left + rect.width / 2
      pointerY.value = rect.top + rect.height / 2
    }
  }
  activeStampEmoji.value = emoji
  pendingStampAngle.value = randomStickerAngle()
  pendingStampScale.value = randomStickerScale()
  selectedStickerId.value = null
  isMagnetCheckActive.value = false
  isOverCheck.value = false
}

function onKeyDown(event: KeyboardEvent) {
  if (!props.active) return
  if (event.key === 'Escape' && activeStampEmoji.value) {
    event.stopPropagation()
    event.preventDefault()
    activeStampEmoji.value = null
  }
}

function onWindowPointerMove(event: PointerEvent) {
  if (activeStampEmoji.value) {
    pointerX.value = event.clientX
    pointerY.value = event.clientY
    const rect = getCardRect()
    if (rect && rect.width && rect.height) {
      stampCardX.value = ((event.clientX - rect.left) / rect.width) * 100
      stampCardY.value = ((event.clientY - rect.top) / rect.height) * 100
    }
    const cRect = checkZoneRef.value?.getBoundingClientRect()
    if (cRect) {
      const cx = cRect.left + cRect.width / 2
      const cy = cRect.top + cRect.height / 2
      checkCenter.value = { x: cx, y: cy }
      isMagnetCheckActive.value = Math.hypot(event.clientX - cx, event.clientY - cy) <= MAGNET_RADIUS_PX
    }
    else {
      isMagnetCheckActive.value = false
    }
  }
  else {
    isMagnetCheckActive.value = false
  }
}

function finishStampWithAnimation(fromEvent?: MouseEvent) {
  if (!activeStampEmoji.value) return
  const emoji = activeStampEmoji.value
  const checkRect = checkZoneRef.value?.getBoundingClientRect()
  const startLeft = fromEvent ? fromEvent.clientX : pointerX.value
  const startTop = fromEvent ? fromEvent.clientY : pointerY.value
  const targetLeft = checkRect ? checkRect.left + checkRect.width / 2 : startLeft
  const targetTop = checkRect ? checkRect.top + checkRect.height / 2 : startTop
  const id = createStickerId()

  isCheckAccepting.value = true
  flyingTrashSticker.value = {
    id,
    emoji,
    left: startLeft,
    top: startTop,
    rotate: pendingStampAngle.value,
    scale: pendingStampScale.value,
    targetLeft,
    targetTop,
    launched: false,
  }
  activeStampEmoji.value = null
  isOverCheck.value = false
  isMagnetCheckActive.value = false
  isPointerOverCard.value = false

  requestAnimationFrame(() => {
    if (flyingTrashSticker.value?.id === id) {
      flyingTrashSticker.value.launched = true
    }
  })
  setTimeout(() => {
    if (flyingTrashSticker.value?.id === id) {
      flyingTrashSticker.value = null
      isCheckAccepting.value = false
    }
  }, 360)
}

function getCardRect(): DOMRect | null {
  return cardStageRef.value?.getBoundingClientRect() ?? null
}

function onOverlayClick(event: MouseEvent) {
  if (props.saving) return
  if (activeStampEmoji.value) {
    if (stickers.value.length >= MAX_ACTION_STICKERS) {
      toast.warning(`Maximal ${MAX_ACTION_STICKERS} Sticker pro Aktion sind erlaubt.`)
      return
    }
    const rect = getCardRect()
    if (!rect || !rect.width || !rect.height) return

    const x = Math.max(-6, Math.min(106, ((event.clientX - rect.left) / rect.width) * 100))
    const y = Math.max(-8, Math.min(108, ((event.clientY - rect.top) / rect.height) * 100))
    const maxZ = stickers.value.reduce((m, s) => Math.max(m, s.z), 0)
    const id = createStickerId()

    stickers.value.push({
      id,
      emoji: activeStampEmoji.value,
      x,
      y,
      rotate: pendingStampAngle.value || randomStickerAngle(),
      scale: pendingStampScale.value || randomStickerScale(),
      z: maxZ + 1,
    })

    justPlacedStickerId.value = id
    pendingStampAngle.value = randomStickerAngle()
    pendingStampScale.value = randomStickerScale()

    setTimeout(() => {
      if (justPlacedStickerId.value === id) justPlacedStickerId.value = null
    }, 240)
    return
  }
  selectedStickerId.value = null
}

function onStageBackgroundClick(event: MouseEvent) {
  if (activeStampEmoji.value) {
    finishStampWithAnimation(event)
    return
  }
  selectedStickerId.value = null
}

function onStickerPointerDown(event: PointerEvent, sticker: ActionSticker) {
  if (activeStampEmoji.value || props.saving) return
  event.stopPropagation()
  event.preventDefault()

  selectedStickerId.value = sticker.id
  draggingStickerId.value = sticker.id
  isOverTrash.value = false
  isDraggedOutsideCard.value = false
  dragPointerX.value = event.clientX
  dragPointerY.value = event.clientY
  dragVisualX.value = event.clientX
  dragVisualY.value = event.clientY
  dragVisualScale.value = sticker.scale
  dragCurrentScaleTarget = sticker.scale
  startDragSmoothLoop()

  const maxZ = stickers.value.reduce((m, s) => Math.max(m, s.z), 0)
  if (sticker.z < maxZ) sticker.z = maxZ + 1

  const grabRect = getCardRect()
  if (!grabRect || !grabRect.width || !grabRect.height) return

  const stickerCenterX = grabRect.left + (sticker.x / 100) * grabRect.width
  const stickerCenterY = grabRect.top + (sticker.y / 100) * grabRect.height
  const offsetX = event.clientX - stickerCenterX
  const offsetY = event.clientY - stickerCenterY

  const onMove = (me: PointerEvent) => {
    dragPointerX.value = me.clientX
    dragPointerY.value = me.clientY
    const rect = getCardRect()
    if (!rect || !rect.width || !rect.height) return
    sticker.x = ((me.clientX - offsetX - rect.left) / rect.width) * 100
    sticker.y = ((me.clientY - offsetY - rect.top) / rect.height) * 100

    const trashRect = trashZoneRef.value?.getBoundingClientRect()
    if (trashRect) {
      const cx = trashRect.left + trashRect.width / 2
      const cy = trashRect.top + trashRect.height / 2
      trashCenter.value = { x: cx, y: cy }
      const nextActive = Math.hypot(me.clientX - cx, me.clientY - cy) <= MAGNET_RADIUS_PX
      isMagnetTrashActive.value = nextActive
      isOverTrash.value = nextActive
    }
    else {
      isMagnetTrashActive.value = false
      isOverTrash.value = false
    }

    const outsideMargin = 18
    isDraggedOutsideCard.value = me.clientX < rect.left - outsideMargin
      || me.clientX > rect.right + outsideMargin
      || me.clientY < rect.top - outsideMargin
      || me.clientY > rect.bottom + outsideMargin
  }

  const onUp = () => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)

    if (isOverTrash.value || isDraggedOutsideCard.value) {
      const currentRect = getCardRect()
      const trashRect = trashZoneRef.value?.getBoundingClientRect()
      const startLeft = isDraggedOutsideCard.value
        ? dragVisualX.value
        : (currentRect ? currentRect.left + (sticker.x / 100) * currentRect.width : 0)
      const startTop = isDraggedOutsideCard.value
        ? dragVisualY.value
        : (currentRect ? currentRect.top + (sticker.y / 100) * currentRect.height : 0)
      const targetLeft = trashRect ? trashRect.left + trashRect.width / 2 : startLeft
      const targetTop = trashRect ? trashRect.top + trashRect.height / 2 : startTop

      stickers.value = stickers.value.filter(s => s.id !== sticker.id)
      if (selectedStickerId.value === sticker.id) selectedStickerId.value = null

      if (currentRect && trashRect) {
        isTrashSwallowing.value = true
        flyingTrashSticker.value = {
          id: sticker.id,
          emoji: sticker.emoji,
          left: startLeft,
          top: startTop,
          rotate: sticker.rotate,
          scale: isMagnetTrashActive.value ? 0.5 : sticker.scale,
          targetLeft,
          targetTop,
          launched: false,
        }
        requestAnimationFrame(() => {
          if (flyingTrashSticker.value?.id === sticker.id) flyingTrashSticker.value.launched = true
        })
        setTimeout(() => {
          if (flyingTrashSticker.value?.id === sticker.id) {
            flyingTrashSticker.value = null
            isTrashSwallowing.value = false
          }
        }, 360)
      }
    }

    stopDragSmoothLoop()
    draggingStickerId.value = null
    isOverTrash.value = false
    isMagnetTrashActive.value = false
    isDraggedOutsideCard.value = false
  }

  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
}

function clearAllStickers() {
  stickers.value = []
  selectedStickerId.value = null
}

defineExpose({ resetTransientState })
</script>

<template>
  <div class="flex h-full min-h-0 flex-col bg-muted/40 p-4">
    <!-- Top Centered Card Stage -->
    <div
      class="relative flex min-h-[250px] flex-1 flex-col items-center justify-center px-4 py-6"
      @wheel="onStageWheel"
      @click="onStageBackgroundClick"
    >
      <div
        ref="cardStageRef"
        :class="cn(
          'relative z-10 origin-center transition-transform duration-200 ease-out',
          props.cardWidthClass,
          activeStampEmoji && 'cursor-none',
        )"
        @pointerenter="isPointerOverCard = true"
        @pointerleave="isPointerOverCard = false"
      >
        <ActionCard
          :action="previewAction"
          size="default"
          :interactive="false"
          :disable-transition="true"
          :stickers="stickers"
          :enable-tilt="!activeStampEmoji && !isDragging"
          :selected-sticker-id="selectedStickerId"
          :just-placed-sticker-id="justPlacedStickerId"
          :elevated="true"
        >
          <template #overlay>
            <div
              v-if="isClient && activeStampEmoji && isPointerOverCard && stampGhostUrl"
              class="pointer-events-none absolute inset-0 z-[12] overflow-hidden rounded-xl"
              aria-hidden="true"
            >
              <div
                class="absolute flex items-center justify-center"
                :style="{
                  left: `${stampCardX}%`,
                  top: `${stampCardY}%`,
                  width: '19%',
                  aspectRatio: '1 / 1',
                  transform: `translate(-50%, -50%) rotate(${pendingStampAngle}deg) scale(${pendingStampScale})`,
                  opacity: 0.94,
                }"
              >
                <img
                  :src="stampGhostUrl"
                  :alt="activeStampEmoji"
                  class="block h-full w-full select-none object-contain"
                  draggable="false"
                >
              </div>
            </div>

            <div
              class="absolute inset-0 z-[15] rounded-xl"
              :class="activeStampEmoji ? 'cursor-none' : 'cursor-default'"
              @click.stop="onOverlayClick"
            />

            <template v-if="!activeStampEmoji">
              <button
                v-for="(sticker, idx) in sortedStickers"
                :key="sticker.id"
                type="button"
                class="absolute cursor-grab touch-none rounded-xl bg-transparent p-0 focus-visible:outline-none active:cursor-grabbing"
                :style="getStickerHitStyle(sticker, idx)"
                :aria-label="`Sticker ${getStickerLabel(sticker.emoji)} verschieben`"
                @pointerenter="hoveredStickerId = sticker.id"
                @pointerleave="hoveredStickerId = hoveredStickerId === sticker.id ? null : hoveredStickerId"
                @pointerdown="onStickerPointerDown($event, sticker)"
                @click.stop
              />
            </template>
          </template>
        </ActionCard>

        <!-- Unclipped stamp preview over card edge -->
        <div
          v-if="isClient && activeStampEmoji && isPointerOverCard && stampGhostUrl"
          class="pointer-events-none absolute z-30 flex items-center justify-center"
          :style="{
            left: `${stampCardX}%`,
            top: `${stampCardY}%`,
            width: '19%',
            aspectRatio: '1 / 1',
            transform: `translate(-50%, -50%) rotate(${pendingStampAngle}deg) scale(${pendingStampScale})`,
            opacity: 0.32,
          }"
          aria-hidden="true"
        >
          <img
            :src="stampGhostUrl"
            :alt="activeStampEmoji"
            class="block h-full w-full select-none object-contain"
            draggable="false"
          >
        </div>

        <!-- Unclipped drag preview -->
        <div
          v-if="isClient && draggedSticker && !isDraggedOutsideCard"
          class="pointer-events-none absolute z-30 flex items-center justify-center transition-opacity duration-100"
          :style="{
            left: `${draggedSticker.x}%`,
            top: `${draggedSticker.y}%`,
            width: '19%',
            aspectRatio: '1 / 1',
            transform: `translate(-50%, -50%) rotate(${draggedSticker.rotate}deg) scale(${draggedSticker.scale})`,
            opacity: willDeleteOnDrop ? 1 : 0.32,
          }"
          aria-hidden="true"
        >
          <img
            :src="getStickerBitmapUrl(draggedSticker.emoji, { seed: draggedSticker.id })"
            :alt="draggedSticker.emoji"
            class="block h-full w-full select-none object-contain"
            draggable="false"
          >
        </div>
      </div>

      <!-- Check button (stamp mode) -->
      <button
        v-if="activeStampEmoji || isCheckAccepting"
        ref="checkZoneRef"
        type="button"
        aria-label="Stempel-Modus beenden"
        class="absolute right-5 bottom-6 z-20 flex size-10 items-center justify-center rounded-full bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        @pointerenter="isOverCheck = true"
        @pointerleave="isOverCheck = false"
        @click.stop="finishStampWithAnimation($event)"
      >
        <span
          :class="cn(
            'pointer-events-none absolute size-[60px] rounded-full bg-brand-mint transition-all duration-200 ease-out',
            isStampFinishingZone || isCheckAccepting ? 'scale-100 opacity-100' : 'scale-0 opacity-0',
          )"
          aria-hidden="true"
        />
        <Check
          :class="cn(
            'relative z-10 size-5 transition-all duration-200 ease-out',
            isMagnetCheckActive && !isCheckAccepting ? 'scale-75 opacity-0' : 'scale-100 opacity-100',
            isStampFinishingZone || isCheckAccepting ? 'text-brand-mint-foreground' : 'text-muted-foreground hover:text-foreground',
          )"
        />
      </button>

      <!-- Magnetic Trash Zone (drag mode) -->
      <div
        v-else
        ref="trashZoneRef"
        :class="cn(
          'pointer-events-none absolute right-5 bottom-6 flex size-10 items-center justify-center transition-all duration-200 ease-out',
          isDragging || isTrashSwallowing ? 'translate-y-0 opacity-100' : 'translate-y-1 opacity-0',
          isTrashOpen ? 'text-destructive' : 'text-muted-foreground',
        )"
        aria-hidden="true"
      >
        <span
          :class="cn(
            'pointer-events-none absolute size-[60px] rounded-full bg-destructive/12 transition-all duration-200 ease-out',
            isMagnetTrashActive || isTrashSwallowing ? 'scale-100 opacity-100' : 'scale-0 opacity-0',
          )"
          aria-hidden="true"
        />
        <Trash2
          :class="cn(
            'relative z-10 size-5 transition-all duration-200 ease-out',
            isMagnetTrashActive && !isTrashSwallowing ? 'scale-75 opacity-0' : 'scale-100 opacity-100',
          )"
        />
      </div>
    </div>

    <!-- Bottom-Docked Floating Customizer Panel (exact order: Icon | Colors | space | Sticker?) -->
    <div class="shrink-0 overflow-hidden rounded-xl border border-border bg-background shadow-xs">
      <div class="flex items-center justify-between gap-2 p-2">
        <div class="flex items-center gap-2.5">
          <!-- Icon Dropdown -->
          <ResponsivePopover
            v-model:open="iconPopoverOpen"
            title="Icon wählen"
            description="Wähle ein Icon für die Aktion."
            align="start"
            :side-offset="6"
            content-class="w-[264px] rounded-xl p-3"
          >
            <template #trigger>
              <button
                type="button"
                :aria-label="`Icon ändern (${activeIconLabel})`"
                class="flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-background px-2 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <component :is="activeIconComponent" class="size-4 shrink-0 text-foreground" aria-hidden="true" />
                <ChevronDown class="size-3.5 text-muted-foreground" aria-hidden="true" />
              </button>
            </template>

            <IconGridPicker
              v-model="icon"
              :options="ACTION_ICON_OPTIONS"
              :active-class="activeColorConfig.badgeClass"
              aria-label="Aktions-Icon wählen"
              @update:model-value="iconPopoverOpen = false"
            />
          </ResponsivePopover>

          <Separator orientation="vertical" class="h-5 shrink-0" />

          <!-- All 5 Color Swatches -->
          <div
            role="radiogroup"
            aria-label="Aktionsfarbe wählen"
            class="flex items-center gap-1.5"
          >
            <button
              v-for="option in ACTION_COLOR_OPTIONS"
              :key="option.key"
              type="button"
              role="radio"
              :aria-checked="color === option.key"
              :aria-label="option.label"
              :title="option.label"
              :class="cn(
                'flex size-6 items-center justify-center rounded-full transition-[transform,box-shadow] duration-150 ease-out hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-95',
                option.badgeClass,
                color === option.key && 'ring-2 ring-inset ring-current/55',
              )"
              @click="selectColor(option.key)"
            >
              <Check v-if="color === option.key" class="size-3 shrink-0" aria-hidden="true" />
            </button>
          </div>
        </div>

        <!-- Sticker Inline Toggle (ghost when closed, only subtle bg when active) -->
        <button
          v-if="!isStandalone"
          type="button"
          :aria-expanded="stickersOpen"
          :class="cn(
            'flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            stickersOpen
              ? 'bg-muted hover:bg-muted/80'
              : 'bg-transparent hover:bg-muted',
          )"
          @click="toggleStickersPanel"
        >
          <Sparkles class="size-3.5" aria-hidden="true" />
          <span>{{ stickers.length > 0 ? `Sticker (${stickers.length})` : 'Sticker' }}</span>
          <ChevronUp v-if="stickersOpen" class="size-3.5" aria-hidden="true" />
          <ChevronDown v-else class="size-3.5 text-muted-foreground" aria-hidden="true" />
        </button>
      </div>

      <!-- Inline Expandable / Standalone Scrollable Sticker Grid (smooth height transition) -->
      <div
        :class="cn(
          'grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]',
          showStickerPanel ? 'grid-rows-[1fr] opacity-100' : 'pointer-events-none grid-rows-[0fr] opacity-0',
        )"
        :aria-hidden="!showStickerPanel"
      >
        <div class="min-h-0 overflow-hidden">
          <Separator />
          <ScrollArea :class="cn('w-full', props.stickerListMaxHeightClass)">
            <div :class="cn('grid gap-x-1.5 gap-y-2.5 px-3 py-3', props.stickerGridColsClass)">
              <button
                v-for="(item, idx) in stickerBoardItems"
                :key="item.id"
                type="button"
                :tabindex="showStickerPanel ? 0 : -1"
                :aria-pressed="activeStampEmoji === item.id"
                :aria-label="activeStampEmoji === item.id ? `Stempel ${item.label} beenden` : `Sticker ${item.label} auswählen`"
                :class="cn(
                  'flex aspect-square w-full items-center justify-center rounded-xl bg-transparent p-0.5 transition-[opacity,transform] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  activeStampEmoji === item.id
                    ? 'scale-95 opacity-35'
                    : 'opacity-100 hover:-translate-y-0.5 hover:scale-110',
                )"
                @click="selectStamp(item.id, $event)"
              >
                <img
                  v-if="isClient"
                  :src="getPaletteUrl(item.id)"
                  :alt="item.label"
                  :style="{ transform: getSheetStickerTransform(idx, activeStampEmoji === item.id) }"
                  class="pointer-events-none block h-full w-full select-none object-contain"
                  draggable="false"
                >
              </button>
            </div>
          </ScrollArea>

          <!-- Option A: Fixed-height Sticker Panel Footer (always rendered to prevent layout shift) -->
          <Separator />
          <div class="flex h-9 items-center justify-between bg-muted/40 px-3.5 text-xs text-muted-foreground">
            <span>
              {{ stickers.length === 0
                ? 'Keine Sticker auf der Karte'
                : (stickers.length === 1 ? '1 Sticker auf der Karte' : `${stickers.length} Sticker auf der Karte`) }}
            </span>
            <button
              type="button"
              :disabled="stickers.length === 0"
              :tabindex="showStickerPanel && stickers.length > 0 ? 0 : -1"
              class="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40"
              @click="clearAllStickers"
            >
              <Trash2 class="size-3.5" aria-hidden="true" />
              Alle entfernen
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Flying Stamp / Drag / Trash Previews -->
    <Teleport to="body">
      <div
        v-if="props.active && activeStampEmoji && !isPointerOverCard && stampGhostUrl"
        class="pointer-events-none fixed z-[1000] size-[72px] opacity-90 transition-opacity duration-75"
        :style="stampGhostStyle"
        aria-hidden="true"
      >
        <img :src="stampGhostUrl" :alt="activeStampEmoji" class="block h-full w-full select-none object-contain" draggable="false">
      </div>

      <div
        v-if="isClient && props.active && draggedSticker && isDraggedOutsideCard"
        class="pointer-events-none fixed top-0 left-0 z-[1000] size-[72px] will-change-transform"
        :style="{
          transform: `translate3d(${dragVisualX}px, ${dragVisualY}px, 0) translate(-50%, -50%) rotate(${draggedSticker.rotate}deg) scale(${dragVisualScale})`,
        }"
        aria-hidden="true"
      >
        <img
          :src="getStickerBitmapUrl(draggedSticker.emoji, { seed: draggedSticker.id })"
          :alt="draggedSticker.emoji"
          class="block h-full w-full select-none object-contain"
          draggable="false"
        >
      </div>

      <div
        v-if="isClient && props.active && flyingTrashSticker"
        class="pointer-events-none fixed z-[1001] size-[72px]"
        :style="{
          left: `${flyingTrashSticker.launched ? flyingTrashSticker.targetLeft : flyingTrashSticker.left}px`,
          top: `${flyingTrashSticker.launched ? flyingTrashSticker.targetTop : flyingTrashSticker.top}px`,
          transform: flyingTrashSticker.launched
            ? `translate(-50%, -50%) rotate(${flyingTrashSticker.rotate + 95}deg) scale(0.14)`
            : `translate(-50%, -50%) rotate(${flyingTrashSticker.rotate}deg) scale(${flyingTrashSticker.scale})`,
          opacity: flyingTrashSticker.launched ? 0 : 1,
          transition: 'left 300ms cubic-bezier(0.32, 0.72, 0, 1), top 300ms cubic-bezier(0.32, 0.72, 0, 1), transform 300ms cubic-bezier(0.32, 0.72, 0, 1), opacity 280ms ease-in',
        }"
        aria-hidden="true"
      >
        <img
          :src="getStickerBitmapUrl(flyingTrashSticker.emoji, { seed: flyingTrashSticker.id })"
          :alt="flyingTrashSticker.emoji"
          class="block h-full w-full select-none object-contain"
          draggable="false"
        >
      </div>
    </Teleport>
  </div>
</template>

<style>
body.sticker-stamp-active,
body.sticker-stamp-active * {
  cursor: none !important;
}
</style>
