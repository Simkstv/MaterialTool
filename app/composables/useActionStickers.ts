import { onMounted } from 'vue'
import type { ActionSticker } from '@/lib/actionStickers'

const STORAGE_KEY = 'materialtool:action-stickers'

// Demo-only persistence for frontendOnly mode.
// Live mode reads/writes stickers via the Actions API (`useActions().saveActionStickers`).
function readStoredStickers(): Record<string, ActionSticker[]> {
  if (!import.meta.client) return {}
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  }
  catch {
    return {}
  }
}

function writeStoredStickers(map: Record<string, ActionSticker[]>) {
  if (!import.meta.client) return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map))
  }
  catch {
    // ignore storage quota errors
  }
}

export function useActionStickers() {
  const stickerMap = useState<Record<string, ActionSticker[]>>('action-stickers', () => ({}))
  const hydrated = useState<boolean>('action-stickers-hydrated', () => false)

  onMounted(() => {
    if (!hydrated.value) {
      stickerMap.value = readStoredStickers()
      hydrated.value = true
    }
  })

  function getStickers(actionId: string): ActionSticker[] {
    return stickerMap.value[actionId] ?? []
  }

  function setStickers(actionId: string, stickers: ActionSticker[]) {
    const next = { ...stickerMap.value }
    if (stickers.length > 0) {
      next[actionId] = stickers.map(s => ({ ...s }))
    }
    else {
      delete next[actionId]
    }
    stickerMap.value = next
    writeStoredStickers(next)
  }

  return {
    stickerMap,
    getStickers,
    setStickers,
  }
}
