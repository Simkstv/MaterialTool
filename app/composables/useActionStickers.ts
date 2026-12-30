import { onMounted } from 'vue'
import {
  isActionColorKey,
  isActionIconKey,
  type ActionAppearance,
} from '@/lib/actionAppearance'
import type { ActionSticker } from '@/lib/actionStickers'

const STORAGE_KEY = 'materialtool:action-stickers'
const APPEARANCE_STORAGE_KEY = 'materialtool:action-appearances'

// Demo-only persistence for frontendOnly mode.
// Live mode reads/writes stickers & appearance via the Actions API (`useActions().saveActionStickers`).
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

function readStoredAppearances(): Record<string, Partial<ActionAppearance>> {
  if (!import.meta.client) return {}
  try {
    const raw = window.localStorage.getItem(APPEARANCE_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return {}
    const result: Record<string, Partial<ActionAppearance>> = {}
    for (const [id, entry] of Object.entries(parsed)) {
      if (!entry || typeof entry !== 'object') continue
      const record = entry as { icon?: unknown, color?: unknown }
      const item: Partial<ActionAppearance> = {}
      if (isActionIconKey(record.icon)) item.icon = record.icon
      if (isActionColorKey(record.color)) item.color = record.color
      if (item.icon || item.color) result[id] = item
    }
    return result
  }
  catch {
    return {}
  }
}

function writeStoredAppearances(map: Record<string, Partial<ActionAppearance>>) {
  if (!import.meta.client) return
  try {
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(map))
  }
  catch {
    // ignore storage quota errors
  }
}

export function useActionStickers() {
  const stickerMap = useState<Record<string, ActionSticker[]>>('action-stickers', () => ({}))
  const appearanceMap = useState<Record<string, Partial<ActionAppearance>>>('action-appearances', () => ({}))
  const hydrated = useState<boolean>('action-stickers-hydrated', () => false)

  onMounted(() => {
    if (!hydrated.value) {
      stickerMap.value = readStoredStickers()
      appearanceMap.value = readStoredAppearances()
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

  function getAppearance(actionId: string): Partial<ActionAppearance> | null {
    return appearanceMap.value[actionId] ?? null
  }

  function setAppearance(actionId: string, appearance: Partial<ActionAppearance>) {
    const next = { ...appearanceMap.value }
    const cleaned: Partial<ActionAppearance> = {}
    if (appearance.icon) cleaned.icon = appearance.icon
    if (appearance.color) cleaned.color = appearance.color
    if (cleaned.icon || cleaned.color) {
      next[actionId] = cleaned
    }
    else {
      delete next[actionId]
    }
    appearanceMap.value = next
    writeStoredAppearances(next)
  }

  return {
    stickerMap,
    appearanceMap,
    getStickers,
    setStickers,
    getAppearance,
    setAppearance,
  }
}
