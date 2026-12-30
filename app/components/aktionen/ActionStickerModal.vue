<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Check, Trash2 } from '@lucide/vue'
import { toast } from 'vue-sonner'

import ActionCard from '@/components/aktionen/ActionCard.vue'
import AppModal from '@/components/common/AppModal.vue'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useActionStickers } from '@/composables/useActionStickers'
import { useCurrentUser } from '@/composables/useCurrentUser'
import {
  MAX_ACTION_STICKERS,
  normalizeActionStickersForApi,
  validateActionStickers,
} from '@/lib/actionsApiModel'
import type { ActionItem } from '@/lib/actionsData'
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

const open = defineModel<boolean>('open', { required: true })

const props = defineProps<{
  action: ActionItem | null
  saveStickers?: (actionId: string, stickers: ActionSticker[]) => Promise<{ status: 'success' | 'error' | 'stale', error?: string }>
}>()

const { frontendOnly } = useCurrentUser()
const { getStickers, setStickers } = useActionStickers()
const saving = ref(false)
const saveError = ref('')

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

// Local draft stickers (only saved when clicking "Speichern")
const draftStickers = ref<ActionSticker[]>([])
const selectedStickerId = ref<string | null>(null)
const hoveredStickerId = ref<string | null>(null)
const justPlacedStickerId = ref<string | null>(null)

// Stamp tool state
const activeStampEmoji = ref<string | null>(null)
const pendingStampAngle = ref(0)
const pendingStampScale = ref(1)
const isPointerOverCard = ref(false)
const isPointerOverStage = ref(false)
const pointerX = ref(0)
const pointerY = ref(0)
const stampCardX = ref(50)
const stampCardY = ref(50)
const isOverCheck = ref(false)
const isCheckAccepting = ref(false)

// Magnetic snap-circle state (opens smoothly around Trash/Check when cursor gets close)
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

// Drag state
const draggingStickerId = ref<string | null>(null)
const isOverTrash = ref(false)
const isDraggedOutsideCard = ref(false)

// Fly-into-trash animation state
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

watch(
  [open, () => props.action?.id],
  ([isOpen, actionId]) => {
    if (isOpen && actionId) {
      const source = frontendOnly ? getStickers(actionId) : (props.action?.stickers ?? [])
      draftStickers.value = source.map(s => ({ ...s }))
      saveError.value = ''
      selectedStickerId.value = null
      justPlacedStickerId.value = null
      activeStampEmoji.value = null
      draggingStickerId.value = null
      isOverTrash.value = false
      isDraggedOutsideCard.value = false
      isPointerOverCard.value = false
    }
    else if (!isOpen) {
      saveError.value = ''
      activeStampEmoji.value = null
      selectedStickerId.value = null
      draggingStickerId.value = null
      isOverTrash.value = false
      isDraggedOutsideCard.value = false
    }
  },
  { immediate: true },
)

watch(
  [open, activeStampEmoji],
  ([isOpen, emoji]) => {
    if (!import.meta.client) return
    document.body.classList.toggle('sticker-stamp-active', Boolean(isOpen && emoji))
  },
  { immediate: true },
)

const isDragging = computed(() => draggingStickerId.value !== null)
const willDeleteOnDrop = computed(() => isOverTrash.value || isDraggedOutsideCard.value)
const isTrashOpen = computed(() => isMagnetTrashActive.value || willDeleteOnDrop.value || isTrashSwallowing.value)
const isStampFinishingZone = computed(() =>
  Boolean(activeStampEmoji.value) && (isMagnetCheckActive.value || isOverCheck.value),
)
const draggedSticker = computed(() =>
  draggingStickerId.value
    ? draftStickers.value.find(s => s.id === draggingStickerId.value) ?? null
    : null,
)
const sortedDraftStickers = computed(() =>
  [...draftStickers.value].sort((a, b) => a.z - b.z),
)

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
  ...CUSTOM_STICKERS.map(custom => ({
    id: custom.id,
    label: custom.label,
  })),
  ...CURATED_STICKER_EMOJIS.map(emoji => ({
    id: emoji,
    label: emoji,
  })),
])

// Deterministic playful angles & tiny vertical offsets so the palette feels like a real sticker sheet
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

function onStageWheel(event: WheelEvent) {
  const delta = event.deltaY < 0 ? 0.08 : -0.08
  if (activeStampEmoji.value) {
    event.preventDefault()
    pendingStampScale.value = clampStickerScale(pendingStampScale.value + delta)
    return
  }
  const targetId = draggingStickerId.value ?? hoveredStickerId.value ?? selectedStickerId.value
  if (!targetId) return
  const sticker = draftStickers.value.find(s => s.id === targetId)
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

function selectStamp(emoji: string) {
  if (activeStampEmoji.value === emoji) {
    activeStampEmoji.value = null
    return
  }
  activeStampEmoji.value = emoji
  pendingStampAngle.value = randomStickerAngle()
  pendingStampScale.value = randomStickerScale()
  selectedStickerId.value = null
}

function onKeyDown(event: KeyboardEvent) {
  if (!open.value) return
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
      const dist = Math.hypot(event.clientX - cx, event.clientY - cy)
      isMagnetCheckActive.value = dist <= MAGNET_RADIUS_PX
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

function onCardPointerEnter() {
  isPointerOverCard.value = true
}

function onCardPointerLeave() {
  isPointerOverCard.value = false
}

function getCardRect(): DOMRect | null {
  return cardStageRef.value?.getBoundingClientRect() ?? null
}

function onOverlayClick(event: MouseEvent) {
  if (saving.value) return
  if (activeStampEmoji.value) {
    if (draftStickers.value.length >= MAX_ACTION_STICKERS) {
      toast.warning(`Maximal ${MAX_ACTION_STICKERS} Sticker pro Aktion sind erlaubt.`)
      return
    }
    const rect = getCardRect()
    if (!rect || !rect.width || !rect.height) return

    const x = Math.max(-6, Math.min(106, ((event.clientX - rect.left) / rect.width) * 100))
    const y = Math.max(-8, Math.min(108, ((event.clientY - rect.top) / rect.height) * 100))
    const maxZ = draftStickers.value.reduce((m, s) => Math.max(m, s.z), 0)
    const id = createStickerId()

    draftStickers.value.push({
      id,
      emoji: activeStampEmoji.value,
      x,
      y,
      rotate: pendingStampAngle.value || randomStickerAngle(),
      scale: pendingStampScale.value || randomStickerScale(),
      z: maxZ + 1,
    })

    justPlacedStickerId.value = id
    // Fresh angle & subtle scale variation for the next stamp
    pendingStampAngle.value = randomStickerAngle()
    pendingStampScale.value = randomStickerScale()

    setTimeout(() => {
      if (justPlacedStickerId.value === id) {
        justPlacedStickerId.value = null
      }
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
  if (activeStampEmoji.value || saving.value) return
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

  // Bring moved sticker gently to front
  const maxZ = draftStickers.value.reduce((m, s) => Math.max(m, s.z), 0)
  if (sticker.z < maxZ) {
    sticker.z = maxZ + 1
  }

  const grabRect = getCardRect()
  if (!grabRect || !grabRect.width || !grabRect.height) return

  // Compute exact grab offset from sticker center so it stays locked to the cursor (even when un-tilting)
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

    // Check magnetic snap proximity to trash icon
    const trashRect = trashZoneRef.value?.getBoundingClientRect()
    if (trashRect) {
      const cx = trashRect.left + trashRect.width / 2
      const cy = trashRect.top + trashRect.height / 2
      trashCenter.value = { x: cx, y: cy }
      const dist = Math.hypot(me.clientX - cx, me.clientY - cy)
      const nextActive = dist <= MAGNET_RADIUS_PX
      isMagnetTrashActive.value = nextActive
      isOverTrash.value = nextActive
    }
    else {
      isMagnetTrashActive.value = false
      isOverTrash.value = false
    }

    // Check if dragged clearly off the card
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

      // Remove from card immediately so it doesn't linger
      draftStickers.value = draftStickers.value.filter(s => s.id !== sticker.id)
      if (selectedStickerId.value === sticker.id) {
        selectedStickerId.value = null
      }

      // Animate sticker flying right into the open trash bin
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
          if (flyingTrashSticker.value?.id === sticker.id) {
            flyingTrashSticker.value.launched = true
          }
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
  draftStickers.value = []
  selectedStickerId.value = null
}

async function handleSave() {
  if (!props.action || saving.value) return
  saveError.value = ''
  const normalized = normalizeActionStickersForApi(draftStickers.value)
  const validationError = validateActionStickers(normalized)
  if (validationError) {
    saveError.value = validationError
    toast.error(validationError)
    return
  }

  if (frontendOnly || !props.saveStickers) {
    setStickers(props.action.id, normalized)
    open.value = false
    return
  }

  saving.value = true
  try {
    const result = await props.saveStickers(props.action.id, normalized)
    if (result.status === 'success') {
      toast.success('Sticker gespeichert.')
      open.value = false
    }
    else if (result.status === 'error') {
      saveError.value = result.error || 'Die Sticker konnten nicht gespeichert werden.'
      toast.error(saveError.value)
    }
    else {
      open.value = false
    }
  }
  finally {
    saving.value = false
  }
}

function handleCancel() {
  if (saving.value) return
  open.value = false
}
</script>

<template>
  <AppModal
    v-model:open="open"
    title="Sticker gestalten"
    :show-header-separator="false"
    size="lg"
    save-label="Speichern"
    cancel-label="Abbrechen"
    :loading="saving"
    :prevent-close="saving"
    content-class="relative flex flex-col gap-0 p-0 md:p-0 overflow-hidden bg-background"
    @save="handleSave"
    @cancel="handleCancel"
  >
    <p
      v-if="saveError"
      role="alert"
      class="px-6 pt-2 text-center text-sm text-destructive"
    >
      {{ saveError }}
    </p>
    <!-- Top Stage -->
    <div
      class="relative z-10 flex min-h-[270px] shrink-0 flex-col items-center justify-center bg-transparent px-6 pt-6 pb-8 sm:min-h-[300px]"
      @pointerenter="isPointerOverStage = true"
      @pointerleave="isPointerOverStage = false"
      @wheel="onStageWheel"
      @click="onStageBackgroundClick"
    >
      <div
        v-if="props.action"
        ref="cardStageRef"
        :class="cn(
          'relative z-10 w-[300px] origin-center transition-transform duration-200 ease-out sm:w-[340px]',
          'scale-[1.04] sm:scale-[1.18]',
          activeStampEmoji && 'cursor-none',
        )"
        @pointerenter="onCardPointerEnter"
        @pointerleave="onCardPointerLeave"
      >
        <ActionCard
          :action="props.action"
          size="default"
          :interactive="false"
          :disable-transition="true"
          :stickers="draftStickers"
          :enable-tilt="!activeStampEmoji && !isDragging"
          :selected-sticker-id="selectedStickerId"
          :just-placed-sticker-id="justPlacedStickerId"
          :elevated="true"
        >
          <template #overlay>
            <!-- Clipped solid stamp preview inside the card boundary -->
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

            <!-- Stamp / deselect click surface -->
            <div
              class="absolute inset-0 z-[15] rounded-xl"
              :class="activeStampEmoji ? 'cursor-none' : 'cursor-default'"
              @click.stop="onOverlayClick"
            />

            <!-- Sticker drag hit targets (only active when no stamp is in hand) -->
            <template v-if="!activeStampEmoji">
              <button
                v-for="(sticker, idx) in sortedDraftStickers"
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

        <!-- Unclipped translucent stamp preview directly aligned with the card
             so parts extending past the rounded edge show the exact cut line -->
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

        <!-- Unclipped drag preview directly aligned with the card (hides once dragged completely off the card where the fixed gliding preview takes over) -->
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

      <!-- Minimal Borderless Check Button (bottom-right in stamp mode; larger circle, icon hides when sticker sits inside) -->
      <button
        v-if="activeStampEmoji || isCheckAccepting"
        ref="checkZoneRef"
        type="button"
        aria-label="Stempel-Modus beenden"
        class="absolute right-5 bottom-4 z-20 flex size-10 items-center justify-center rounded-full bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        @pointerenter="isOverCheck = true"
        @pointerleave="isOverCheck = false"
        @click.stop="finishStampWithAnimation($event)"
      >
        <!-- Expanding soft magnetic circle (never overlaps sticker area below) -->
        <span
          :class="cn(
            'pointer-events-none absolute size-[72px] rounded-full bg-brand-mint transition-all duration-200 ease-out',
            isStampFinishingZone || isCheckAccepting
              ? 'scale-100 opacity-100'
              : 'scale-0 opacity-0',
          )"
          aria-hidden="true"
        />
        <Check
          :class="cn(
            'relative z-10 size-5 transition-all duration-200 ease-out',
            isMagnetCheckActive && !isCheckAccepting
              ? 'scale-75 opacity-0'
              : 'scale-100 opacity-100',
            isStampFinishingZone || isCheckAccepting
              ? 'text-brand-mint-foreground'
              : 'text-muted-foreground hover:text-foreground',
          )"
        />
      </button>

      <!-- Minimal Borderless Trash Icon (bottom-right; larger circle, icon hides when sticker sits inside) -->
      <div
        v-else
        ref="trashZoneRef"
        :class="cn(
          'pointer-events-none absolute right-5 bottom-4 flex size-10 items-center justify-center transition-all duration-200 ease-out',
          isDragging || isTrashSwallowing
            ? 'translate-y-0 opacity-100'
            : 'translate-y-1 opacity-0',
          isTrashOpen ? 'text-destructive' : 'text-muted-foreground',
        )"
        aria-hidden="true"
      >
        <!-- Expanding soft magnetic circle (never overlaps sticker area below) -->
        <span
          :class="cn(
            'pointer-events-none absolute size-[72px] rounded-full bg-destructive/12 transition-all duration-200 ease-out',
            isMagnetTrashActive || isTrashSwallowing
              ? 'scale-100 opacity-100'
              : 'scale-0 opacity-0',
          )"
          aria-hidden="true"
        />
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
          :class="cn(
            'relative z-10 overflow-visible transition-all duration-200 ease-out',
            isMagnetTrashActive && !isTrashSwallowing
              ? 'scale-75 opacity-0'
              : 'scale-100 opacity-100',
          )"
        >
          <!-- Animated lid (hinged at left side) -->
          <g
            :style="{
              transformOrigin: '4px 6px',
              transform: isTrashOpen ? 'translateY(-1px) rotate(-32deg)' : 'translateY(0px) rotate(0deg)',
              transition: 'transform 200ms cubic-bezier(0.32, 0.72, 0, 1)',
            }"
          >
            <path d="M3 6h18" />
            <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
          </g>
          <!-- Bin body -->
          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
          <line x1="10" x2="10" y1="11" y2="17" />
          <line x1="14" x2="14" y1="11" y2="17" />
        </svg>
      </div>
    </div>

    <!-- Bottom Sticker Stamp Board (ScrollArea flush to right edge, clipped directly at modal footer) -->
    <div class="relative z-10 flex min-h-0 flex-1 flex-col">
      <div
        class="pointer-events-none absolute inset-x-0 top-0 z-10 h-4 bg-linear-to-b from-background to-transparent"
        aria-hidden="true"
      />
      <ScrollArea class="max-h-[250px] min-h-0 flex-1 overflow-hidden">
        <div class="grid grid-cols-6 gap-x-1.5 gap-y-2.5 px-6 pt-3 pb-4 sm:grid-cols-8">
          <button
            v-for="(item, idx) in stickerBoardItems"
            :key="item.id"
            type="button"
            :aria-pressed="activeStampEmoji === item.id"
            :aria-label="activeStampEmoji === item.id ? `Stempel ${item.label} beenden` : `Sticker ${item.label} auswählen`"
            :class="cn(
              'group/st flex aspect-square w-full items-center justify-center rounded-xl bg-transparent p-0.5 transition-[opacity,transform] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              activeStampEmoji === item.id
                ? 'opacity-35 scale-95'
                : 'opacity-100 hover:-translate-y-1 hover:scale-110',
            )"
            @click="selectStamp(item.id)"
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
    </div>

    <template #footer>
      <div class="flex w-full items-center justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          class="rounded-lg px-2.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          :disabled="draftStickers.length === 0"
          @click="clearAllStickers"
        >
          <Trash2 class="size-4" />
          Alle entfernen
        </Button>

        <div class="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            class="rounded-lg px-2.5"
            @click="handleCancel"
          >
            Abbrechen
          </Button>
          <Button
            type="button"
            class="rounded-lg px-2.5"
            @click="handleSave"
          >
            Speichern
          </Button>
        </div>
      </div>
    </template>

    <!-- Flying Stamp Cursor Preview (only when outside the card; over the card uses aligned dual-layer cut preview) -->
    <Teleport to="body">
      <!-- Flying Stamp Cursor Preview (snaps magnetically into the Check circle when near) -->
      <div
        v-if="open && activeStampEmoji && !isPointerOverCard && stampGhostUrl"
        class="pointer-events-none fixed z-[1000] size-[72px] opacity-90 transition-opacity duration-75"
        :style="stampGhostStyle"
        aria-hidden="true"
      >
        <img
          :src="stampGhostUrl"
          :alt="activeStampEmoji"
          class="block h-full w-full select-none object-contain"
          draggable="false"
        >
      </div>

      <!-- GPU-smoothed Dragged-Sticker Preview (rAF lerp: butter-smooth in/out of trash circle, zero CSS transition restarts) -->
      <div
        v-if="isClient && draggedSticker && isDraggedOutsideCard"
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

      <!-- Flying Sticker into Trash Animation -->
      <div
        v-if="isClient && flyingTrashSticker"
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
  </AppModal>
</template>

<style>
body.sticker-stamp-active,
body.sticker-stamp-active * {
  cursor: none !important;
}
</style>
