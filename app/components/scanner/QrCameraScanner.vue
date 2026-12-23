<script setup lang="ts">
import {
  Camera,
  CameraOff,
  Flashlight,
  FlashlightOff,
  QrCode,
  ScanLine,
} from '@lucide/vue'
import jsQR from 'jsqr'
import { onBeforeUnmount, ref, watch } from 'vue'
import { Button } from '@/components/ui/button'

const props = withDefaults(defineProps<{
  paused?: boolean
}>(), {
  paused: false,
})

const emit = defineEmits<{
  scan: [rawValue: string]
  simulate: []
}>()

const videoRef = ref<HTMLVideoElement | null>(null)
const canvasRef = ref<HTMLCanvasElement | null>(null)

const isActive = ref(false)
const isStarting = ref(false)
const errorMessage = ref<string | null>(null)
const torchSupported = ref(false)
const torchEnabled = ref(false)

let mediaStream: MediaStream | null = null
let videoTrack: MediaStreamTrack | null = null
let rafId: number | null = null
let lastDetectedValue = ''
let lastDetectedAt = 0

const SCAN_COOLDOWN_MS = 1800

function stopLoop() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId)
    rafId = null
  }
}

function stopCamera() {
  stopLoop()
  torchEnabled.value = false
  torchSupported.value = false

  if (mediaStream) {
    mediaStream.getTracks().forEach(track => track.stop())
    mediaStream = null
  }
  videoTrack = null

  if (videoRef.value) {
    videoRef.value.srcObject = null
  }

  isActive.value = false
  isStarting.value = false
}

function scanFrame() {
  if (!isActive.value) return

  const video = videoRef.value
  const canvas = canvasRef.value

  if (!props.paused && video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
    const width = video.videoWidth
    const height = video.videoHeight

    if (width > 0 && height > 0) {
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
      }

      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (ctx) {
        ctx.drawImage(video, 0, 0, width, height)
        const imageData = ctx.getImageData(0, 0, width, height)
        const result = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'dontInvert',
        })

        if (result?.data) {
          const now = Date.now()
          const isDuplicate = result.data === lastDetectedValue && now - lastDetectedAt < SCAN_COOLDOWN_MS
          if (!isDuplicate) {
            lastDetectedValue = result.data
            lastDetectedAt = now
            emit('scan', result.data)
          }
        }
      }
    }
  }

  rafId = requestAnimationFrame(scanFrame)
}

async function startCamera() {
  errorMessage.value = null

  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    errorMessage.value = 'Kamera-API nicht verfügbar (auf dem Handy wird dafür HTTPS benötigt).'
    return
  }

  isStarting.value = true

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    })

    mediaStream = stream
    videoTrack = stream.getVideoTracks()[0] ?? null

    if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
      const capabilities = videoTrack.getCapabilities() as MediaTrackCapabilities & { torch?: boolean }
      torchSupported.value = Boolean(capabilities.torch)
    }

    const video = videoRef.value
    if (!video) {
      stopCamera()
      return
    }

    video.srcObject = stream
    await video.play()

    isActive.value = true
    isStarting.value = false
    scanFrame()
  }
  catch (error) {
    stopCamera()
    const name = error instanceof DOMException ? error.name : ''
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      errorMessage.value = 'Kamera-Zugriff wurde blockiert. Bitte im Browser erlauben.'
    }
    else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      errorMessage.value = 'Keine Kamera gefunden. Du kannst stattdessen den Code eingeben oder simulieren.'
    }
    else {
      errorMessage.value = 'Kamera konnte nicht gestartet werden.'
    }
  }
}

async function toggleTorch() {
  if (!videoTrack || !torchSupported.value) return
  const next = !torchEnabled.value
  try {
    await videoTrack.applyConstraints({
      advanced: [{ torch: next } as MediaTrackConstraintSet],
    })
    torchEnabled.value = next
  }
  catch {
    // Torch wird nicht von allen Treibern unterstützt
  }
}

watch(
  () => props.paused,
  (isPaused) => {
    if (!isPaused) {
      lastDetectedAt = Date.now()
    }
  },
)

onBeforeUnmount(() => {
  stopCamera()
})
</script>

<template>
  <div class="flex flex-col gap-3">
    <div
      class="relative overflow-hidden rounded-xl border border-dashed border-border bg-muted/40"
      :class="isActive ? 'aspect-[4/3] border-solid bg-black sm:aspect-video' : 'px-4 py-6'"
    >
      <video
        ref="videoRef"
        playsinline
        muted
        class="h-full w-full object-cover"
        :class="isActive ? 'block' : 'hidden'"
      />
      <canvas ref="canvasRef" class="hidden" />

      <!-- Live-Overlay -->
      <template v-if="isActive">
        <div class="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div class="size-48 rounded-2xl border-2 border-primary-foreground/85 shadow-sm sm:size-56" />
        </div>

        <div class="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
          <span class="rounded-full bg-background/85 px-3 py-1 text-xs font-medium text-foreground backdrop-blur-sm">
            {{ props.paused ? 'Pausiert …' : 'QR-Code in den Rahmen halten' }}
          </span>

          <div class="flex items-center gap-1.5">
            <Button
              v-if="torchSupported"
              type="button"
              variant="secondary"
              size="icon"
              class="size-8"
              :aria-label="torchEnabled ? 'Taschenlampe ausschalten' : 'Taschenlampe einschalten'"
              @click="toggleTorch"
            >
              <FlashlightOff v-if="torchEnabled" class="size-4" />
              <Flashlight v-else class="size-4" />
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              @click="stopCamera"
            >
              <CameraOff class="size-4" />
              Stopp
            </Button>
          </div>
        </div>
      </template>

      <!-- Inaktiver Zustand -->
      <div v-else class="flex flex-col items-center justify-center gap-3 text-center">
        <div class="flex size-12 items-center justify-center rounded-full bg-background shadow-xs">
          <ScanLine class="size-6 text-primary" />
        </div>
        <div class="flex flex-col gap-1">
          <p class="text-sm font-medium text-foreground">
            QR-Code am Material scannen
          </p>
          <p class="max-w-sm text-xs text-muted-foreground">
            Erkennt Codes (z. B. <span class="font-mono text-foreground">KOT-001</span>) und
            Deep-Links (<span class="font-mono text-foreground">/scanner?code=KOT-001</span>) automatisch.
          </p>
        </div>
        <div class="flex flex-wrap items-center justify-center gap-2">
          <Button
            type="button"
            size="sm"
            :disabled="isStarting"
            @click="startCamera"
          >
            <Camera class="size-4" />
            {{ isStarting ? 'Startet …' : 'Kamera starten' }}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            @click="emit('simulate')"
          >
            <QrCode class="size-4" />
            Scan simulieren
          </Button>
        </div>
      </div>
    </div>

    <p v-if="errorMessage" class="text-xs text-destructive">
      {{ errorMessage }}
    </p>
  </div>
</template>
