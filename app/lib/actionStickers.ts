import { ref } from 'vue'
import donBoscoPfadfinderUrl from '@/assets/img/stickers/don-bosco-pfadfinder.png'
import jupfiKopfUrl from '@/assets/img/stickers/jupfi-kopf.png'
import pfadiHandUrl from '@/assets/img/stickers/pfadi-hand.png'
import regenbogenLilieUrl from '@/assets/img/stickers/regenbogen-lilie.svg'
import roverLogoUrl from '@/assets/img/stickers/rover-logo.png'
import woelfiKopfUrl from '@/assets/img/stickers/woelfi-kopf.png'

export interface ActionSticker {
  id: string
  /** Either an emoji string (e.g. '🔥') or a custom sticker id (e.g. 'custom:epic') */
  emoji: string
  /** Position in % relative to card width */
  x: number
  /** Position in % relative to card height */
  y: number
  /** Rotation angle in degrees */
  rotate: number
  /** Scale factor (e.g. 0.6..1.85 via scroll wheel, 0.90..1.14 random default when stamped) */
  scale: number
  /** Layer order (higher renders on top) */
  z: number
}

export interface CustomStickerDef {
  id: string
  label: string
  /** Optional raster image asset URL (e.g. official transparent PNG stickers) */
  imageUrl?: string
  /** Draws the sticker shape (without white border — border & shadow are added automatically) */
  draw?: (ctx: CanvasRenderingContext2D, size: number) => void
}

/** Fixed white die-cut border width (in logical px, scaled cleanly inside the bitmap) */
export const STICKER_BORDER_PX = 4

/** Custom handcrafted vector stickers inspired by playful die-cut sticker sheets */
export const CUSTOM_STICKERS: readonly CustomStickerDef[] = [
  {
    id: 'custom:epic',
    label: 'EPIC!',
    draw(ctx, size) {
      const c = size / 2
      const spikes = 13
      const outer = 62
      const inner = 38
      ctx.save()
      ctx.translate(c, c)
      ctx.beginPath()
      for (let i = 0; i < spikes * 2; i++) {
        const r = i % 2 === 0 ? outer : inner
        const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2
        const x = Math.cos(a) * r
        const y = Math.sin(a) * r
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.closePath()
      ctx.fillStyle = '#ff8ed4'
      ctx.fill()
      ctx.rotate(-0.14)
      ctx.fillStyle = '#18181b'
      ctx.font = '900 28px "Inter", system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('EPIC!', 0, 2)
      ctx.restore()
    },
  },
  {
    id: 'custom:crew',
    label: 'CREW',
    draw(ctx, size) {
      const c = size / 2
      ctx.save()
      ctx.translate(c, c + 2)
      ctx.beginPath()
      ctx.moveTo(0, 46)
      ctx.bezierCurveTo(-58, 12, -62, -46, -24, -46)
      ctx.bezierCurveTo(-8, -46, 0, -32, 0, -24)
      ctx.bezierCurveTo(0, -32, 8, -46, 24, -46)
      ctx.bezierCurveTo(62, -46, 58, 12, 0, 46)
      ctx.closePath()
      ctx.fillStyle = '#ddf247'
      ctx.fill()
      ctx.rotate(-0.1)
      ctx.fillStyle = '#18181b'
      ctx.font = '900 24px "Inter", system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('CREW', 0, -4)
      ctx.restore()
    },
  },
  {
    id: 'custom:top',
    label: 'TOP!',
    draw(ctx, size) {
      const c = size / 2
      const spikes = 9
      ctx.save()
      ctx.translate(c, c)
      ctx.beginPath()
      for (let i = 0; i < spikes * 2; i++) {
        const r = i % 2 === 0 ? 60 : 42
        const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2
        const x = Math.cos(a) * r
        const y = Math.sin(a) * r
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.closePath()
      ctx.fillStyle = '#e85d22'
      ctx.fill()
      ctx.rotate(0.12)
      ctx.fillStyle = '#ffffff'
      ctx.font = '900 27px "Inter", system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('TOP!', 0, 2)
      ctx.restore()
    },
  },
  {
    id: 'custom:lager',
    label: 'LAGER',
    draw(ctx, size) {
      const c = size / 2
      ctx.save()
      ctx.translate(c, c + 4)
      ctx.beginPath()
      ctx.moveTo(-48, 36)
      ctx.lineTo(-48, -6)
      ctx.arc(0, -6, 48, Math.PI, 0, false)
      ctx.lineTo(48, 36)
      ctx.closePath()
      ctx.fillStyle = '#5c3bf5'
      ctx.fill()
      ctx.fillStyle = '#ddf247'
      ctx.font = '900 22px "Inter", system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('LAGER', 0, 12)
      ctx.fillStyle = '#ffffff'
      ctx.font = '800 13px "Inter", system-ui, sans-serif'
      ctx.fillText('★ ★ ★', 0, -14)
      ctx.restore()
    },
  },
  {
    id: 'custom:powerstufe',
    label: 'Blaue Stufe Powerstufe',
    draw(ctx, size) {
      const c = size / 2
      ctx.save()
      ctx.translate(c, c)
      ctx.rotate(-0.08)

      // Crisp rounded rectangular badge
      const w = 128
      const h = 72
      const r = 16
      ctx.beginPath()
      ctx.roundRect(-w / 2, -h / 2, w, h, r)
      ctx.fillStyle = '#2563eb'
      ctx.fill()

      // Subtle inner highlight ring
      ctx.beginPath()
      ctx.roundRect(-w / 2 + 5, -h / 2 + 5, w - 10, h - 10, r - 4)
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)'
      ctx.lineWidth = 2
      ctx.stroke()

      // Top line: BLAUE STUFE
      ctx.fillStyle = '#ffffff'
      ctx.font = '800 14px "Inter", system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('BLAUE STUFE', 0, -12)

      // Bottom line: POWERSTUFE
      ctx.fillStyle = '#fde047'
      ctx.font = '900 17px "Inter", system-ui, sans-serif'
      ctx.fillText('POWERSTUFE', 0, 11)

      ctx.restore()
    },
  },
  {
    id: 'custom:tour',
    label: 'Regenbogen',
    draw(ctx, size) {
      const c = size / 2
      const colors = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#8b5cf6']
      const outerR = 60
      const bandW = 6.5

      ctx.save()
      ctx.translate(c, c + 14)

      for (let i = 0; i < colors.length; i++) {
        const r = outerR - i * bandW
        const innerR = r - bandW
        ctx.beginPath()
        ctx.arc(0, 12, r, Math.PI, 0, false)
        ctx.arc(0, 12, Math.max(0, innerR), 0, Math.PI, true)
        ctx.closePath()
        ctx.fillStyle = colors[i]!
        ctx.fill()
      }

      ctx.restore()
    },
  },
  {
    id: 'custom:jupfi-kopf',
    label: 'Jupfi-Kopf',
    imageUrl: jupfiKopfUrl,
  },
  {
    id: 'custom:woelfi-kopf',
    label: 'Wölfi-Kopf',
    imageUrl: woelfiKopfUrl,
  },
  {
    id: 'custom:regenbogen-lilie',
    label: 'Regenbogen-Lilie',
    imageUrl: regenbogenLilieUrl,
  },
  {
    id: 'custom:rover-logo',
    label: 'Rover-Logo',
    imageUrl: roverLogoUrl,
  },
  {
    id: 'custom:pfadi-hand',
    label: 'Pfadi-Hand',
    imageUrl: pfadiHandUrl,
  },
  {
    id: 'custom:don-bosco-pfadfinder',
    label: 'Don Bosco Pfadfinder',
    imageUrl: donBoscoPfadfinderUrl,
  },
]

const CUSTOM_STICKER_MAP = new Map<string, CustomStickerDef>(
  CUSTOM_STICKERS.map(def => [def.id, def]),
)

export function getStickerLabel(emojiOrId: string): string {
  return CUSTOM_STICKER_MAP.get(emojiOrId)?.label ?? emojiOrId
}

/** Curated emoji palette with strong contrast on both light/dark cards and a 4px white border */
export const CURATED_STICKER_EMOJIS: readonly string[] = [
  '🏕️',
  '🔥',
  '🌲',
  '🪵',
  '🛶',
  '🧭',
  '🎒',
  '🗺️',
  '☀️',
  '🌙',
  '🌧️',
  '⚡',
  '⭐',
  '✨',
  '❤️',
  '🚩',
  '🏆',
  '🎉',
  '🎸',
  '🎶',
  '🌭',
  '☕',
  '🎃',
  '👻',
]

export function randomStickerAngle(): number {
  const sign = Math.random() < 0.5 ? -1 : 1
  return sign * Math.round(7 + Math.random() * 21)
}

export function randomStickerScale(): number {
  // Subtle ±12% variation (0.90x to 1.14x) so repeated stamps look organic
  return Math.round((0.9 + Math.random() * 0.24) * 100) / 100
}

export function clampStickerScale(scale: number): number {
  return Math.round(Math.max(0.55, Math.min(1.9, scale)) * 100) / 100
}

export function createStickerId(): string {
  return `st_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
}

// ---------------------------------------------------------------------------
// Cached offscreen-canvas die-cut bitmap generator
// Works uniformly for both emojis and custom handcrafted SVG-style stickers!
// ---------------------------------------------------------------------------
const bitmapCache = new Map<string, string>()

function hashString(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return Math.abs(h)
}

/** Balanced, subtle baked crease/ripple/curl (never too harsh, never disappears) */
function drawStickerCrease(ctx: CanvasRenderingContext2D, size: number, impKey: number) {
  const center = size / 2
  ctx.save()
  ctx.globalCompositeOperation = 'source-atop'

  if (impKey === 1) {
    ctx.translate(center + 14, center - 6)
    ctx.rotate(-0.62)
    const grad = ctx.createLinearGradient(-14, 0, 14, 0)
    grad.addColorStop(0, 'rgba(0,0,0,0)')
    grad.addColorStop(0.36, 'rgba(0,0,0,0.06)')
    grad.addColorStop(0.5, 'rgba(255,255,255,0.2)')
    grad.addColorStop(0.66, 'rgba(0,0,0,0.04)')
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = grad
    ctx.fillRect(-16, -90, 32, 180)
  }
  else if (impKey === 2) {
    ctx.translate(center - 10, center + 16)
    ctx.rotate(0.32)
    const grad = ctx.createLinearGradient(0, -14, 0, 14)
    grad.addColorStop(0, 'rgba(0,0,0,0)')
    grad.addColorStop(0.35, 'rgba(255,255,255,0.18)')
    grad.addColorStop(0.58, 'rgba(0,0,0,0.065)')
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = grad
    ctx.fillRect(-90, -16, 180, 32)
  }
  else if (impKey === 3) {
    const grad = ctx.createRadialGradient(center + 38, center + 36, 4, center + 38, center + 36, 54)
    grad.addColorStop(0, 'rgba(255,255,255,0.18)')
    grad.addColorStop(0.45, 'rgba(0,0,0,0.055)')
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
  }
  else if (impKey === 4) {
    ctx.translate(center - 16, center - 12)
    ctx.rotate(0.72)
    const grad = ctx.createLinearGradient(-12, 0, 12, 0)
    grad.addColorStop(0, 'rgba(0,0,0,0)')
    grad.addColorStop(0.42, 'rgba(255,255,255,0.15)')
    grad.addColorStop(0.62, 'rgba(0,0,0,0.045)')
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = grad
    ctx.fillRect(-14, -90, 28, 180)
  }

  ctx.restore()
}

const stickerAssetsVersion = ref(0)
const imageCache = new Map<string, HTMLImageElement>()

function getLoadedCustomImage(url: string): HTMLImageElement | null {
  if (!import.meta.client) return null
  const existing = imageCache.get(url)
  if (existing) {
    return existing.complete && existing.naturalWidth > 0 ? existing : null
  }
  const img = new Image()
  img.onload = () => {
    stickerAssetsVersion.value++
  }
  img.src = url
  imageCache.set(url, img)
  return img.complete && img.naturalWidth > 0 ? img : null
}

/** Shared helper: builds the exact die-cut sticker artwork & solid white silhouette */
function buildStickerLayers(emojiOrId: string, borderPx: number) {
  const size = 192
  const center = size / 2
  const radius = Math.max(0, borderPx * 2.5)

  const artCanvas = document.createElement('canvas')
  artCanvas.width = size
  artCanvas.height = size
  const actx = artCanvas.getContext('2d')
  if (!actx) return null

  const customDef = CUSTOM_STICKER_MAP.get(emojiOrId)
  if (customDef?.imageUrl) {
    const img = getLoadedCustomImage(customDef.imageUrl)
    if (!img) return null
    const pad = 22
    const maxDrawSize = size - pad * 2
    const naturalW = img.naturalWidth || maxDrawSize
    const naturalH = img.naturalHeight || maxDrawSize
    const scale = Math.min(maxDrawSize / naturalW, maxDrawSize / naturalH)
    const drawW = naturalW * scale
    const drawH = naturalH * scale
    actx.drawImage(img, (size - drawW) / 2, (size - drawH) / 2, drawW, drawH)
  }
  else if (customDef?.draw) {
    customDef.draw(actx, size)
  }
  else {
    actx.textAlign = 'center'
    actx.textBaseline = 'middle'
    actx.font = '112px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif'
    actx.fillText(emojiOrId, center, center + 6)
  }

  const outlineCanvas = document.createElement('canvas')
  outlineCanvas.width = size
  outlineCanvas.height = size
  const octx = outlineCanvas.getContext('2d')
  if (!octx) return null

  if (radius > 0) {
    const rings = [radius, radius * 0.55]
    const steps = 28
    for (const r of rings) {
      for (let i = 0; i < steps; i++) {
        const angle = (i / steps) * Math.PI * 2
        octx.drawImage(artCanvas, Math.cos(angle) * r, Math.sin(angle) * r)
      }
    }
    octx.globalCompositeOperation = 'source-in'
    octx.fillStyle = '#ffffff'
    octx.fillRect(0, 0, size, size)
  }
  else {
    octx.drawImage(artCanvas, 0, 0)
    octx.globalCompositeOperation = 'source-in'
    octx.fillStyle = '#ffffff'
    octx.fillRect(0, 0, size, size)
  }

  return { size, radius, artCanvas, outlineCanvas }
}

export function getStickerBitmapUrl(
  emojiOrId: string,
  options?: { seed?: string, borderPx?: number, imperfections?: boolean },
): string {
  if (!import.meta.client) return ''
  // Track reactive version so image-backed stickers re-render automatically once decoded
  void stickerAssetsVersion.value

  const borderPx = options?.borderPx ?? STICKER_BORDER_PX
  const withImperfections = options?.imperfections ?? true
  const seed = options?.seed ?? ''
  const impKey = withImperfections && seed ? (hashString(seed) % 5) : 0
  const key = `${emojiOrId}|${borderPx}|${impKey}`

  const cached = bitmapCache.get(key)
  if (cached) return cached

  const layers = buildStickerLayers(emojiOrId, borderPx)
  if (!layers) return ''
  const { size, radius, artCanvas, outlineCanvas } = layers

  // 2b. Razor-thin paper edge rim (subtle physical thickness without making it look thick/floating)
  const rimCanvas = document.createElement('canvas')
  rimCanvas.width = size
  rimCanvas.height = size
  const rctx = rimCanvas.getContext('2d')
  if (rctx && radius > 0) {
    rctx.drawImage(outlineCanvas, 0, 0)
    rctx.globalCompositeOperation = 'source-in'
    rctx.fillStyle = '#e6e4de'
    rctx.fillRect(0, 0, size, size)
  }

  // 3. Compose sticker face (crisp white border + vibrant artwork)
  const faceCanvas = document.createElement('canvas')
  faceCanvas.width = size
  faceCanvas.height = size
  const fctx = faceCanvas.getContext('2d')
  if (!fctx) return ''

  fctx.drawImage(outlineCanvas, 0, 0)
  fctx.drawImage(artCanvas, 0, 0)

  // Subtle balanced crease/ripple/curl baked cleanly into the single sticker PNG
  if (impKey >= 1 && impKey <= 4) {
    drawStickerCrease(fctx, size, impKey)
  }

  // 4. Final output: tight glued-down contact shadow + thin edge rim + crisp sticker face
  // Single cached PNG keeps 3D card tilt razor-sharp and eliminates stamp lag
  const outCanvas = document.createElement('canvas')
  outCanvas.width = size
  outCanvas.height = size
  const ctx = outCanvas.getContext('2d')
  if (!ctx) return ''

  ctx.save()
  ctx.shadowColor = impKey === 3 ? 'rgba(0, 0, 0, 0.2)' : 'rgba(0, 0, 0, 0.16)'
  ctx.shadowBlur = impKey === 3 ? 3.5 : 2.6
  ctx.shadowOffsetX = 0
  ctx.shadowOffsetY = impKey === 3 ? 1.8 : 1.2
  ctx.drawImage(outlineCanvas, 0, 0)
  ctx.restore()

  if (rctx && radius > 0) {
    ctx.drawImage(rimCanvas, 0, 0.8)
  }
  ctx.drawImage(faceCanvas, 0, 0)

  const url = outCanvas.toDataURL('image/png')
  bitmapCache.set(key, url)
  return url
}

// ---------------------------------------------------------------------------
// Cached satin grain & micro-scratch mask (catches sweeping diagonal sheen)
// ---------------------------------------------------------------------------
let scratchMaskCache: string | null = null

export function getCardScratchMaskUrl(): string {
  if (!import.meta.client) return ''
  // Track reactive version so image-backed stickers re-render automatically once decoded
  void stickerAssetsVersion.value
  if (scratchMaskCache) return scratchMaskCache

  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''

  let seed = 133742
  const rand = () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }

  // Tactile satin grain
  for (let i = 0; i < 2600; i++) {
    const x = rand() * size
    const y = rand() * size
    const alpha = 0.16 + rand() * 0.28
    ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`
    ctx.fillRect(x, y, 1, 1)
  }

  // Hairline micro-scratches catching the sweeping light stripe
  ctx.lineCap = 'round'
  for (let i = 0; i < 58; i++) {
    const x = rand() * size
    const y = rand() * size
    const len = 16 + rand() * 56
    const angle = (rand() - 0.5) * Math.PI
    const curve = (rand() - 0.5) * 8
    const ex = x + Math.cos(angle) * len
    const ey = y + Math.sin(angle) * len
    const cx = (x + ex) / 2 - Math.sin(angle) * curve
    const cy = (y + ey) / 2 + Math.cos(angle) * curve

    const alpha = 0.48 + rand() * 0.48
    ctx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`
    ctx.lineWidth = rand() > 0.65 ? 1.2 : 0.75

    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.quadraticCurveTo(cx, cy, ex, ey)
    ctx.stroke()
  }

  scratchMaskCache = canvas.toDataURL('image/png')
  return scratchMaskCache
}
