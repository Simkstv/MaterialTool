export interface AnchoredZoomOptions {
  stage: HTMLElement | null
  content: HTMLElement | null
  oldScale: number
  newScale: number
  clientX?: number
  clientY?: number
  applyScale: (scale: number) => void
  afterTick: () => Promise<void>
}

/**
 * Updates zoom scale while keeping the point under the cursor (or viewport center)
 * stationary, avoiding the "zooms toward top-left" drift caused by `origin-top-left`.
 */
export async function applyAnchoredZoom(options: AnchoredZoomOptions): Promise<void> {
  const { stage, content, oldScale, newScale, applyScale, afterTick } = options
  if (!stage || !content || oldScale === newScale) {
    applyScale(newScale)
    return
  }

  const stageRect = stage.getBoundingClientRect()
  const anchorX = options.clientX ?? (stageRect.left + stage.clientWidth / 2)
  const anchorY = options.clientY ?? (stageRect.top + stage.clientHeight / 2)

  const contentRect = content.getBoundingClientRect()
  const relX = (anchorX - contentRect.left) / oldScale
  const relY = (anchorY - contentRect.top) / oldScale

  applyScale(newScale)
  await afterTick()

  const nextContentRect = content.getBoundingClientRect()
  const nextAnchorScreenX = nextContentRect.left + relX * newScale
  const nextAnchorScreenY = nextContentRect.top + relY * newScale

  stage.scrollLeft += nextAnchorScreenX - anchorX
  stage.scrollTop += nextAnchorScreenY - anchorY
}

export interface PrintSheetsOptions {
  sheetElements: HTMLElement[]
  title: string
  extraStyles?: string
}

/**
 * Prints one or more `.recipe-print-sheet` elements inside an isolated hidden iframe
 * so parent modals, focus scopes and z-index layers remain untouched.
 */
export async function printSheetsInIframe(
  options: PrintSheetsOptions,
  registerCleanup?: (cleanup: () => void) => void,
): Promise<boolean> {
  if (!import.meta.client || options.sheetElements.length === 0) {
    return false
  }

  const iframe = document.createElement('iframe')
  iframe.setAttribute('aria-hidden', 'true')
  iframe.style.position = 'fixed'
  iframe.style.left = '-10000px'
  iframe.style.top = '0'
  iframe.style.width = '210mm'
  iframe.style.height = '297mm'
  iframe.style.border = '0'
  iframe.style.opacity = '0'
  iframe.style.pointerEvents = 'none'
  document.body.appendChild(iframe)

  let cleaned = false
  const previousTitle = document.title

  const restoreTitle = () => {
    if (document.title === options.title) {
      document.title = previousTitle
    }
  }

  const cleanup = () => {
    if (cleaned) return
    cleaned = true
    restoreTitle()
    iframe.remove()
  }

  registerCleanup?.(cleanup)

  const iframeDoc = iframe.contentDocument
  const iframeWin = iframe.contentWindow
  if (!iframeDoc || !iframeWin) {
    cleanup()
    return false
  }

  // Copy stylesheets and inline styles from the current document so print output matches 1:1
  const headStyles = Array.from(document.head.querySelectorAll('link[rel="stylesheet"], style'))
    .map(node => node.outerHTML)
    .join('\n')

  const safeTitle = options.title.replace(/[<>&"]/g, '')
  const bodyMarkup = options.sheetElements.map(el => el.outerHTML).join('\n')

  iframeDoc.open()
  iframeDoc.write(`<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <base href="${window.location.origin}/">
  <title>${safeTitle}</title>
  ${headStyles}
  <style>
    @page {
      size: A4;
      margin: 0;
    }
    html, body {
      margin: 0 !important;
      padding: 0 !important;
      background: #ffffff !important;
      color: #171717 !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .recipe-print-sheet {
      max-width: none !important;
      height: 296.5mm !important;
      overflow: hidden !important;
      border: 0 !important;
      border-radius: 0 !important;
      box-shadow: none !important;
      margin: 0 !important;
      background: #ffffff !important;
      box-sizing: border-box !important;
    }
    .recipe-print-sheet[data-overflows="true"] {
      height: auto !important;
      min-height: 296.5mm !important;
      overflow: visible !important;
    }
    .recipe-print-sheet:not(:last-child) {
      break-after: page;
      page-break-after: always;
    }
    ${options.extraStyles ?? ''}
  </style>
</head>
<body>
  ${bodyMarkup}
</body>
</html>`)
  iframeDoc.close()

  // Wait for stylesheets and images in the isolated iframe before opening the print dialog
  const waitForImages = Array.from(iframeDoc.images).map((img) => {
    if (img.complete) return Promise.resolve()
    return new Promise<void>((resolve) => {
      img.addEventListener('load', () => resolve(), { once: true })
      img.addEventListener('error', () => resolve(), { once: true })
    })
  })

  await new Promise<void>((resolve) => {
    if (iframeDoc.readyState === 'complete') {
      resolve()
      return
    }
    iframe.addEventListener('load', () => resolve(), { once: true })
    window.setTimeout(resolve, 400)
  })
  await Promise.all(waitForImages)
  if ('fonts' in iframeDoc && iframeDoc.fonts?.ready) {
    await Promise.race([
      iframeDoc.fonts.ready,
      new Promise<void>(resolve => window.setTimeout(resolve, 1000)),
    ])
  }

  // Temporarily set parent document title so "Save as PDF" uses the desired filename
  document.title = options.title

  iframeWin.addEventListener('afterprint', () => {
    window.setTimeout(cleanup, 150)
  }, { once: true })

  try {
    iframeWin.focus()
    iframeWin.print()
  }
  finally {
    // Fallback cleanup in case afterprint does not fire in a given browser
    window.setTimeout(cleanup, 60_000)
  }

  return true
}
