<script lang="ts">
type PdfJsModule = typeof import('pdfjs-dist')

let pdfJsPromise: Promise<PdfJsModule> | null = null
const thumbnailCache = new Map<string, string>()

function loadPdfJs(): Promise<PdfJsModule> {
  if (!pdfJsPromise) {
    pdfJsPromise = Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]).then(([pdfjs, workerMod]) => {
      pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default
      return pdfjs
    })
  }
  return pdfJsPromise
}
</script>

<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { Skeleton } from '@/components/ui/skeleton'

const props = withDefaults(defineProps<{
  src: string
  alt?: string
  maxWidth?: number
}>(), {
  alt: 'PDF-Vorschau',
  maxWidth: 640,
})

const emit = defineEmits<{
  error: []
}>()

const dataUrl = ref<string | null>(null)
const isLoading = ref(true)
let activeRunId = 0
let activeLoadingTask: { destroy: () => Promise<void> } | null = null
let activeRenderTask: { cancel: () => void } | null = null

function cleanupActiveTasks() {
  if (activeRenderTask) {
    try {
      activeRenderTask.cancel()
    }
    catch {
      // Ignore cancellation errors
    }
    activeRenderTask = null
  }
  if (activeLoadingTask) {
    activeLoadingTask.destroy().catch(() => {})
    activeLoadingTask = null
  }
}

async function renderThumbnail(src: string) {
  if (!import.meta.client) return

  cleanupActiveTasks()
  const runId = ++activeRunId

  const cached = thumbnailCache.get(src)
  if (cached) {
    dataUrl.value = cached
    isLoading.value = false
    return
  }

  dataUrl.value = null
  isLoading.value = true

  try {
    const pdfjs = await loadPdfJs()
    if (runId !== activeRunId) return

    const needsCredentials = !src.startsWith('blob:') && !src.startsWith('data:')
    const loadingTask = pdfjs.getDocument({ url: src, withCredentials: needsCredentials })
    activeLoadingTask = loadingTask
    const pdf = await loadingTask.promise
    if (runId !== activeRunId) {
      await loadingTask.destroy().catch(() => {})
      return
    }

    const page = await pdf.getPage(1)
    if (runId !== activeRunId) {
      await loadingTask.destroy().catch(() => {})
      return
    }

    const baseViewport = page.getViewport({ scale: 1 })
    const scale = props.maxWidth / baseViewport.width
    const viewport = page.getViewport({ scale })

    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.floor(viewport.width))
    canvas.height = Math.max(1, Math.floor(viewport.height))

    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D context unavailable')

    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    const renderTask = page.render({ canvas, viewport })
    activeRenderTask = renderTask
    await renderTask.promise
    activeRenderTask = null

    if (runId !== activeRunId) {
      await loadingTask.destroy().catch(() => {})
      return
    }

    const rendered = canvas.toDataURL('image/png')
    thumbnailCache.set(src, rendered)
    dataUrl.value = rendered
    isLoading.value = false

    page.cleanup()
    await loadingTask.destroy().catch(() => {})
    if (activeLoadingTask === loadingTask) {
      activeLoadingTask = null
    }
  }
  catch (err: unknown) {
    if (runId !== activeRunId) return
    const name = err instanceof Error ? err.name : ''
    if (name === 'RenderingCancelledException') return
    isLoading.value = false
    dataUrl.value = null
    emit('error')
  }
}

watch(() => props.src, (newSrc) => {
  if (newSrc) {
    renderThumbnail(newSrc)
  }
}, { immediate: true })

onBeforeUnmount(() => {
  activeRunId++
  cleanupActiveTasks()
})
</script>

<template>
  <img
    v-if="dataUrl"
    :src="dataUrl"
    :alt="alt"
    class="size-full object-cover object-top"
  >
  <Skeleton
    v-else-if="isLoading"
    class="size-full rounded-none"
  />
</template>
