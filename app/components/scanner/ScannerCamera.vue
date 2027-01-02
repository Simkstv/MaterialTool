<script setup lang="ts">
import { CameraOff, Flashlight, FlashlightOff, ScanLine } from '@lucide/vue'
import jsQR from 'jsqr'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Button } from '@/components/ui/button'

type CameraState = 'starting' | 'active' | 'blocked' | 'missing' | 'unavailable' | 'failed'

const props = withDefaults(defineProps<{
  /** Bild läuft weiter, Codes werden aber nicht ausgewertet */
  paused?: boolean
}>(), {
  paused: false,
})

const emit = defineEmits<{
  scan: [value: string]
}>()

/** Derselbe Code zählt erst wieder, wenn er so lange nicht im Bild war */
const REPEAT_AFTER_MS = 1800
const SCAN_INTERVAL_MS = 120

const videoRef = ref<HTMLVideoElement | null>(null)
const state = ref<CameraState>('starting')
const torchSupported = ref(false)
const torchEnabled = ref(false)

let stream: MediaStream | null = null
let canvas: HTMLCanvasElement | null = null
let scanTimer: ReturnType<typeof setTimeout> | null = null
let startTicket = 0
let lastValue = ''
let lastSeenAt = 0

const messages: Record<Exclude<CameraState, 'active'>, { title: string; description: string; retry?: boolean }> = {
  starting: { title: 'Kamera startet …', description: 'Bitte erlaube den Zugriff.' },
  blocked: { title: 'Kamera blockiert', description: 'Erlaube die Kamera im Browser.', retry: true },
  missing: { title: 'Keine Kamera gefunden', description: 'Gib den Code von Hand ein.' },
  unavailable: { title: 'Kamera nicht verfügbar', description: 'Gib den Code von Hand ein.' },
  failed: { title: 'Kamera startet nicht', description: 'Gib den Code von Hand ein.', retry: true },
}
const message = computed(() => state.value === 'active' ? null : messages[state.value])

function stop() {
  startTicket += 1
  if (scanTimer !== null) clearTimeout(scanTimer)
  scanTimer = null
  stream?.getTracks().forEach(track => track.stop())
  stream = null
  torchSupported.value = false
  torchEnabled.value = false
  if (videoRef.value) videoRef.value.srcObject = null
}

function readCode(video: HTMLVideoElement): string | null {
  // Nur der sichtbare, quadratische Ausschnitt zählt
  const size = Math.min(video.videoWidth, video.videoHeight)
  if (size <= 0) return null
  canvas ??= document.createElement('canvas')
  if (canvas.width !== size) {
    canvas.width = size
    canvas.height = size
  }
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return null
  context.drawImage(
    video,
    (video.videoWidth - size) / 2, (video.videoHeight - size) / 2, size, size,
    0, 0, size, size,
  )
  const image = context.getImageData(0, 0, size, size)
  return jsQR(image.data, size, size, { inversionAttempts: 'dontInvert' })?.data || null
}

function scanFrame() {
  const video = videoRef.value
  if (!props.paused && video && video.readyState === video.HAVE_ENOUGH_DATA) {
    const value = readCode(video)
    if (value) {
      const now = Date.now()
      const isRepeat = value === lastValue && now - lastSeenAt < REPEAT_AFTER_MS
      lastValue = value
      lastSeenAt = now
      if (!isRepeat) emit('scan', value)
    }
  }
  scanTimer = setTimeout(scanFrame, SCAN_INTERVAL_MS)
}

async function start() {
  stop()
  const ticket = startTicket
  if (!navigator.mediaDevices?.getUserMedia) {
    state.value = 'unavailable'
    return
  }
  state.value = 'starting'
  try {
    const nextStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    })
    const video = videoRef.value
    if (ticket !== startTicket || !video) {
      nextStream.getTracks().forEach(track => track.stop())
      return
    }
    stream = nextStream
    const capabilities = nextStream.getVideoTracks()[0]?.getCapabilities?.() as
      (MediaTrackCapabilities & { torch?: boolean }) | undefined
    torchSupported.value = Boolean(capabilities?.torch)
    video.srcObject = nextStream
    await video.play()
    if (ticket !== startTicket) return
    state.value = 'active'
    scanFrame()
  }
  catch (error) {
    if (ticket !== startTicket) return
    stop()
    const name = error instanceof DOMException ? error.name : ''
    if (name === 'NotAllowedError') state.value = 'blocked'
    else if (name === 'NotFoundError' || name === 'OverconstrainedError') state.value = 'missing'
    else state.value = 'failed'
  }
}

async function toggleTorch() {
  const track = stream?.getVideoTracks()[0]
  if (!track) return
  const next = !torchEnabled.value
  try {
    await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] })
    torchEnabled.value = next
  }
  catch {
    // Nicht jede Kamera lässt sich trotz Angabe umschalten
  }
}

/** Nach App-Wechsel oder Fotoaufnahme beendet das System den Kamerastream */
function handleVisibilityChange() {
  if (document.visibilityState !== 'visible' || state.value !== 'active') return
  if (stream?.getVideoTracks()[0]?.readyState === 'ended') void start()
  else void videoRef.value?.play().catch(() => {})
}

watch(() => props.paused, (paused) => {
  if (!paused) lastSeenAt = Date.now()
})

onMounted(() => {
  document.addEventListener('visibilitychange', handleVisibilityChange)
  void start()
})

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  stop()
})
</script>

<template>
  <div class="relative aspect-square w-full shrink-0 overflow-hidden rounded-4xl bg-secondary">
    <video
      v-show="state === 'active'"
      ref="videoRef"
      playsinline
      muted
      aria-label="Kamerabild"
      class="size-full object-cover"
    />

    <template v-if="state === 'active'">
      <svg
        viewBox="0 0 200 200"
        fill="none"
        stroke="currentColor"
        stroke-width="4"
        stroke-linecap="round"
        class="pointer-events-none absolute top-1/2 left-1/2 w-[56%] -translate-1/2 text-white"
        aria-hidden="true"
      >
        <path d="M2 40V26A24 24 0 0 1 26 2H40M160 2H174A24 24 0 0 1 198 26V40M198 160V174A24 24 0 0 1 174 198H160M40 198H26A24 24 0 0 1 2 174V160" />
      </svg>

      <span class="pointer-events-none absolute bottom-3 left-3 rounded-full bg-background px-3 py-1.5 text-xs leading-4 text-foreground">
        {{ props.paused ? 'Pausiert …' : 'Code in den Rahmen halten' }}
      </span>

      <Button
        v-if="torchSupported && !props.paused"
        type="button"
        variant="secondary"
        size="icon"
        class="absolute right-3 bottom-3"
        :aria-label="torchEnabled ? 'Taschenlampe ausschalten' : 'Taschenlampe einschalten'"
        :aria-pressed="torchEnabled"
        @click="toggleTorch"
      >
        <FlashlightOff v-if="torchEnabled" class="size-5" />
        <Flashlight v-else class="size-5" />
      </Button>
    </template>

    <div
      v-else-if="message"
      role="status"
      class="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center"
    >
      <span
        class="flex size-12 items-center justify-center rounded-full bg-background text-foreground"
        aria-hidden="true"
      >
        <ScanLine v-if="state === 'starting'" class="size-6" />
        <CameraOff v-else class="size-6" />
      </span>
      <div class="flex max-w-56 flex-col gap-1">
        <p class="text-sm font-medium leading-5 text-foreground">
          {{ message.title }}
        </p>
        <p class="text-xs leading-4 text-muted-foreground">
          {{ message.description }}
        </p>
      </div>
      <Button
        v-if="message.retry"
        type="button"
        variant="outline"
        size="sm"
        @click="start"
      >
        Erneut versuchen
      </Button>
    </div>
  </div>
</template>
