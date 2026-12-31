<script setup lang="ts">
import { onMounted, ref } from 'vue'

import {
  CURATED_STICKER_EMOJIS,
  CUSTOM_STICKERS,
  getStickerBitmapUrl,
} from '@/lib/actionStickers'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  activeSticker?: string | null
  /** Wie der gewählte Sticker markiert wird: ausgegraut oder mit umrandeter Kachel (Touch) */
  highlight?: 'fade' | 'tile'
  focusable?: boolean
}>(), {
  activeSticker: null,
  highlight: 'fade',
  focusable: true,
})

const emit = defineEmits<{
  select: [id: string, event: MouseEvent]
}>()

const isClient = ref(false)
onMounted(() => {
  isClient.value = true
})

const stickerBoardItems = [
  ...CUSTOM_STICKERS.map(custom => ({ id: custom.id, label: custom.label })),
  ...CURATED_STICKER_EMOJIS.map(emoji => ({ id: emoji, label: emoji })),
]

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
</script>

<template>
  <div class="grid">
    <button
      v-for="(item, idx) in stickerBoardItems"
      :key="item.id"
      type="button"
      :tabindex="props.focusable ? 0 : -1"
      :aria-pressed="props.activeSticker === item.id"
      :aria-label="props.activeSticker === item.id ? `Stempel ${item.label} beenden` : `Sticker ${item.label} auswählen`"
      :class="cn(
        'flex aspect-square w-full items-center justify-center rounded-xl bg-transparent p-0.5 transition-[opacity,transform] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        props.activeSticker !== item.id && 'opacity-100 hover:-translate-y-0.5 hover:scale-110',
        props.activeSticker === item.id && (props.highlight === 'tile'
          ? 'bg-secondary ring-2 ring-inset ring-foreground'
          : 'scale-95 opacity-35'),
      )"
      @click="emit('select', item.id, $event)"
    >
      <img
        v-if="isClient"
        :src="getPaletteUrl(item.id)"
        :alt="item.label"
        :style="{ transform: getSheetStickerTransform(idx, props.activeSticker === item.id) }"
        class="pointer-events-none block h-full w-full select-none object-contain"
        draggable="false"
      >
    </button>
  </div>
</template>
