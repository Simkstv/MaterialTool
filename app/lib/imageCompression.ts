export interface ImageCompressionOptions {
  /** Maximale Breite oder Höhe in Pixeln (Seitenverhältnis bleibt erhalten). */
  maxDimension?: number
  /** WebP-Qualität zwischen 0 und 1. */
  quality?: number
}

export const IMAGE_COMPRESSION_PRESETS = {
  recipe: { maxDimension: 1600, quality: 0.82 },
  damage: { maxDimension: 1600, quality: 0.8 },
  attachment: { maxDimension: 1920, quality: 0.82 },
} as const satisfies Record<string, ImageCompressionOptions>

const SKIPPED_MIME_TYPES = new Set([
  'image/svg+xml',
  'image/gif',
])

export function isCompressibleImage(file: File): boolean {
  return file.type.startsWith('image/') && !SKIPPED_MIME_TYPES.has(file.type)
}

function replaceExtensionWithWebp(filename: string): string {
  const dotIndex = filename.lastIndexOf('.')
  if (dotIndex <= 0) return `${filename}.webp`
  return `${filename.slice(0, dotIndex)}.webp`
}

function calculateTargetSize(width: number, height: number, maxDimension: number) {
  const largest = Math.max(width, height)
  if (largest <= maxDimension) {
    return { width, height, resized: false }
  }
  const scale = maxDimension / largest
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    resized: true,
  }
}

async function decodeImage(file: File): Promise<{
  source: CanvasImageSource
  width: number
  height: number
  cleanup: () => void
}> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file)
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => bitmap.close(),
    }
  }

  return await new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth,
        height: img.naturalHeight,
        cleanup: () => URL.revokeObjectURL(url),
      })
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Bild konnte nicht dekodiert werden.'))
    }
    img.src = url
  })
}

function canvasToWebpBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(blob => resolve(blob), 'image/webp', quality)
  })
}

/**
 * Skaliert und konvertiert hochgeladene Rasterbilder clientseitig nach WebP.
 * SVGs, GIFs und Nicht-Bilder werden unverändert zurückgegeben.
 * Bei Dekodierfehlern oder fehlender WebP-Unterstützung wird das Original zurückgegeben.
 */
export async function compressImageToWebP(
  file: File,
  options: ImageCompressionOptions = {},
): Promise<File> {
  if (typeof window === 'undefined' || !isCompressibleImage(file)) {
    return file
  }

  const maxDimension = options.maxDimension ?? 1600
  const quality = options.quality ?? 0.82

  let decoded: Awaited<ReturnType<typeof decodeImage>> | null = null
  try {
    decoded = await decodeImage(file)
    const { width, height, resized } = calculateTargetSize(
      decoded.width,
      decoded.height,
      maxDimension,
    )

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) return file

    ctx.drawImage(decoded.source, 0, 0, width, height)
    const blob = await canvasToWebpBlob(canvas, quality)
    if (!blob || blob.type !== 'image/webp') {
      return file
    }

    // Bereits optimierte WebP-Dateien nicht unnötig vergrößern
    if (file.type === 'image/webp' && !resized && blob.size >= file.size) {
      return file
    }

    return new File([blob], replaceExtensionWithWebp(file.name), {
      type: 'image/webp',
      lastModified: file.lastModified,
    })
  }
  catch {
    return file
  }
  finally {
    decoded?.cleanup()
  }
}
