<script setup lang="ts">
import {
  Camera,
  CameraOff,
  CheckCircle2,
  ClipboardCheck,
  Flashlight,
  FlashlightOff,
  Loader2,
  PencilLine,
  QrCode,
  RefreshCw,
  RotateCcw,
  ScanLine,
  Search,
  Undo2,
} from '@lucide/vue'
import jsQR from 'jsqr'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import AppModal from '@/components/common/AppModal.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import PhotoPreviewDialog from '@/components/common/PhotoPreviewDialog.vue'
import MaterialIconWrapper from '@/components/material/MaterialIconWrapper.vue'
import MaterialStatusBadge from '@/components/material/MaterialStatusBadge.vue'
import { resolveMaterialIcon } from '@/components/material/materialConfig'
import MaterialReturnDrawer from '@/components/scanner/MaterialReturnDrawer.vue'
import QrCameraScanner from '@/components/scanner/QrCameraScanner.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useCurrentUser } from '@/composables/useCurrentUser'
import {
  useMaterialReturn,
  type MaterialReturnPayload,
  type MaterialReturnRecord,
  type ReturnMode,
  type ReturnStatusOption,
  type ReturnableMaterial,
} from '@/composables/useMaterialReturn'
import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { usePermissions } from '@/composables/usePermissions'
import { formatTimeShort } from '@/lib/format'
import { ALLOWED_RETURN_STATUSES, isBigIntId } from '@/lib/scannerDamagesModel'

const route = useRoute()
const { user } = useCurrentUser()
const { hasPermission } = usePermissions()
const { isModuleEnabled } = useOrganizationModules()

const {
  frontendOnly,
  materials,
  records,
  returnsState,
  activeAction,
  actionItems,
  actionProgress,
  isSubmitting,
  isLookingUp,
  lastError,
  scannerContext,
  loadReturns,
  lookupByCode,
  assignQrCode,
  submitReturn,
  correctReturn,
  undoReturn,
  resetDemo,
} = useMaterialReturn()

const activeMode = ref<ReturnMode>('single')
const codeInput = ref('')
const lookupError = ref<string | null>(null)
const drawerOpen = ref(false)
const selectedMaterial = ref<ReturnableMaterial | null>(null)
const photoPreviewOpen = ref(false)
const previewRecord = ref<MaterialReturnRecord | null>(null)

// Live QR camera state (no simulation controls in production mode)
const videoRef = ref<HTMLVideoElement | null>(null)
const canvasRef = ref<HTMLCanvasElement | null>(null)
const cameraActive = ref(false)
const cameraStarting = ref(false)
const cameraError = ref<string | null>(null)
const torchSupported = ref(false)
const torchEnabled = ref(false)
let mediaStream: MediaStream | null = null
let videoTrack: MediaStreamTrack | null = null
let rafId: number | null = null
let lastDetectedValue = ''
let lastDetectedAt = 0
const SCAN_COOLDOWN_MS = 1800

// Correction modal state (live mode)
const correctionModalOpen = ref(false)
const correctionTarget = ref<MaterialReturnRecord | null>(null)
const correctionReason = ref('')
const correctionStatus = ref<ReturnStatusOption>('Im Lager')
const correctionQuantity = ref<string>('')
const correctionNote = ref('')

// QR assignment modal state (live mode)
const qrModalOpen = ref(false)
const qrInput = ref('')

const canAssignQr = computed(() => !frontendOnly && hasPermission('QRCode.assign'))
const scannerDisabled = computed(() => !frontendOnly && !isModuleEnabled('scanner'))
const liveActionId = computed(() => {
  const param = route.query.actionId
  return typeof param === 'string' && isBigIntId(param) ? param : undefined
})

const effectiveActionId = computed(() => {
  if (activeMode.value !== 'action') return undefined
  return frontendOnly ? activeAction.value.id : liveActionId.value
})

const headerTabs = computed(() => [
  { label: 'Einzel-Scan', value: 'single', icon: QrCode },
  {
    label: 'Aktions-Rückgabe',
    value: 'action',
    icon: ClipboardCheck,
    badge: frontendOnly
      ? `${actionProgress.value.returned}/${actionProgress.value.total}`
      : (actionProgress.value.returned > 0 ? String(actionProgress.value.returned) : undefined),
  },
])

function stopLiveCamera() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId)
    rafId = null
  }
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
  cameraActive.value = false
  cameraStarting.value = false
}

function scanLiveFrame() {
  if (!cameraActive.value) return
  const video = videoRef.value
  const canvas = canvasRef.value
  if (!drawerOpen.value && !correctionModalOpen.value && !qrModalOpen.value
    && video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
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
            void handleLookup(result.data)
          }
        }
      }
    }
  }
  rafId = requestAnimationFrame(scanLiveFrame)
}

async function startLiveCamera() {
  cameraError.value = null
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    cameraError.value = 'Kamera-API nicht verfügbar (auf dem Handy wird dafür HTTPS benötigt).'
    return
  }
  cameraStarting.value = true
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
      stopLiveCamera()
      return
    }
    video.srcObject = stream
    await video.play()
    cameraActive.value = true
    cameraStarting.value = false
    scanLiveFrame()
  }
  catch (error) {
    stopLiveCamera()
    const name = error instanceof DOMException ? error.name : ''
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      cameraError.value = 'Kamera-Zugriff wurde blockiert. Bitte im Browser erlauben.'
    }
    else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      cameraError.value = 'Keine Kamera gefunden. Bitte gib den Code manuell ein.'
    }
    else {
      cameraError.value = 'Kamera konnte nicht gestartet werden.'
    }
  }
}

async function toggleLiveTorch() {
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

function openPhotoPreview(record: MaterialReturnRecord) {
  if (!record.photoPreviewUrl) return
  previewRecord.value = record
  photoPreviewOpen.value = true
}

function openMaterialDrawer(material: ReturnableMaterial) {
  lookupError.value = null
  selectedMaterial.value = material
  drawerOpen.value = true
}

async function handleLookup(rawCode?: string) {
  const query = (rawCode ?? codeInput.value).trim()
  if (!query) return

  lookupError.value = null
  const found = await lookupByCode(query)
  if (!found) {
    lookupError.value = lastError.value || `Kein Material für „${query}“ gefunden.`
    return
  }

  codeInput.value = ''
  openMaterialDrawer(found)
}

async function simulateScanNext() {
  if (!frontendOnly) return
  const nextOpenItem = activeMode.value === 'action'
    ? actionItems.value.find(item => !item.returnedAt)
    : materials.value.find(item => item.status === 'Außer Haus')

  const fallback = nextOpenItem ?? materials.value[0]
  if (fallback) {
    openMaterialDrawer(fallback)
  }
}

async function handleUndo(recordId: string) {
  const ok = await undoReturn(recordId)
  if (ok) {
    toast('Rückgabe rückgängig gemacht.')
  }
}

function canCorrectRecord(entry: MaterialReturnRecord): boolean {
  if (frontendOnly || entry.correctedByReturnId || !entry.revision) return false
  const isOwner = Boolean(entry.returnedByUserId && user.value.id && entry.returnedByUserId === user.value.id)
  return hasPermission('Material.edit') || isOwner
}

function openCorrectionModal(entry: MaterialReturnRecord) {
  correctionTarget.value = entry
  correctionReason.value = ''
  correctionStatus.value = entry.status
  correctionQuantity.value = entry.returnedQuantity !== undefined ? String(entry.returnedQuantity) : ''
  correctionNote.value = ''
  correctionModalOpen.value = true
}

async function submitCorrection() {
  const entry = correctionTarget.value
  if (!entry || !entry.revision) return
  const reason = correctionReason.value.trim()
  if (!reason) {
    toast.error('Bitte gib einen Grund für die Korrektur an.')
    return
  }

  const parsedQty = correctionQuantity.value.trim()
  const returnedQuantity = parsedQty === '' ? null : Number(parsedQty)
  if (returnedQuantity !== null && (!Number.isInteger(returnedQuantity) || returnedQuantity < 0)) {
    toast.error('Bitte gib eine gültige Menge ein.')
    return
  }

  try {
    await correctReturn(entry.id, {
      expectedRevision: entry.revision,
      reason,
      status: correctionStatus.value,
      returnedQuantity,
      issueTags: entry.issueTags,
      note: correctionNote.value.trim(),
    })
    correctionModalOpen.value = false
    toast.success(`Rückgabe von ${entry.materialName} korrigiert.`)
  }
  catch (error) {
    toast.error(error instanceof Error ? error.message : 'Korrektur konnte nicht gespeichert werden.')
  }
}

function openQrModal() {
  if (!selectedMaterial.value) return
  qrInput.value = selectedMaterial.value.qrCode || ''
  qrModalOpen.value = true
}

async function submitQrAssignment() {
  const material = selectedMaterial.value
  if (!material || !material.revision) return
  try {
    const updated = await assignQrCode(material.id, qrInput.value.trim() || null, material.revision)
    selectedMaterial.value = updated
    qrModalOpen.value = false
    toast.success(updated.qrCode ? `QR-Code „${updated.qrCode}“ zugeordnet.` : 'QR-Code entfernt.')
  }
  catch (error) {
    toast.error(error instanceof Error ? error.message : 'QR-Code konnte nicht gespeichert werden.')
  }
}

async function handleReturnSubmit(payload: MaterialReturnPayload) {
  try {
    const record = await submitReturn({
      ...payload,
      materialRevision: selectedMaterial.value?.revision,
    })
    drawerOpen.value = false

    const summary = record.status === 'Im Lager'
      ? `${record.materialName} → Im Lager`
      : `${record.materialName} als „${record.status}“ gemeldet`

    if (frontendOnly) {
      toast.success(summary, {
        description: record.note || undefined,
        action: {
          label: 'Rückgängig',
          onClick: () => {
            void handleUndo(record.id)
          },
        },
      })
    }
    else {
      toast.success(summary, {
        description: record.note || undefined,
      })
    }
  }
  catch (error) {
    toast.error(error instanceof Error ? error.message : 'Fehler beim Speichern.')
  }
}

watch(
  [() => scannerContext.value?.organizationId, () => activeMode.value, liveActionId],
  async () => {
    if (frontendOnly) return
    if (scannerContext.value) {
      await loadReturns(activeMode.value === 'action' ? liveActionId.value : undefined)
    }
  },
)

onMounted(async () => {
  if (liveActionId.value) {
    activeMode.value = 'action'
  }
  if (!frontendOnly && scannerContext.value) {
    await loadReturns(activeMode.value === 'action' ? liveActionId.value : undefined)
  }
  const codeParam = route.query.code
  if (typeof codeParam === 'string' && codeParam.trim()) {
    await handleLookup(codeParam)
  }
})

watch(
  () => route.query.code,
  async (newCode) => {
    if (typeof newCode === 'string' && newCode.trim()) {
      await handleLookup(newCode)
    }
  },
)

watch(
  () => drawerOpen.value || correctionModalOpen.value || qrModalOpen.value,
  (isPaused) => {
    if (!isPaused) lastDetectedAt = Date.now()
  },
)

onBeforeUnmount(() => {
  stopLiveCamera()
})
</script>

<template>
  <div class="w-full min-w-0">
    <div class="hidden min-h-[60vh] flex-col items-center justify-center md:flex">
      <EmptyState
        title="QR-Scanner nur mobil verfügbar"
        description="Bitte öffne den QR-Scanner auf deinem Smartphone oder Tablet, um Material per Kamera zu scannen."
      />
    </div>

    <div class="mx-auto flex w-full max-w-3xl flex-col gap-5 md:hidden">
      <PageHeader
        v-model="activeMode"
        title="QR-Rückgabe"
        :meta="frontendOnly ? 'Prototyp mit Mock-Daten' : (liveActionId ? `Aktion #${liveActionId}` : 'Live-Inventar')"
        :tabs="headerTabs"
      >
        <template #actions>
          <Button
            v-if="frontendOnly && records.length > 0"
            variant="outline"
            size="sm"
            @click="resetDemo"
          >
            <RotateCcw class="size-3.5" />
            Demo zurücksetzen
          </Button>
          <Button
            v-else-if="!frontendOnly && scannerContext"
            variant="outline"
            size="sm"
            :disabled="returnsState.status === 'loading'"
            @click="loadReturns(activeMode === 'action' ? liveActionId : undefined)"
          >
            <RefreshCw class="size-3.5" :class="returnsState.status === 'loading' ? 'animate-spin' : ''" />
            Aktualisieren
          </Button>
        </template>
      </PageHeader>

      <EmptyState
        v-if="scannerDisabled"
        title="QR-Scanner deaktiviert"
        description="Das Modul „QR-Scanner“ ist für deine aktive Organisation derzeit nicht aktiviert."
      />

      <EmptyState
        v-else-if="!frontendOnly && !scannerContext"
        title="Kein Zugriff auf den QR-Scanner"
        description="Du benötigst eine aktive Organisation sowie die Berechtigungen Material.view und QRCode.scan."
      />

      <template v-else>
        <!-- Scanner-Kopf -->
        <Card variant="tonal">
          <CardContent class="flex flex-col gap-4 pt-5">
            <QrCameraScanner
              v-if="frontendOnly"
              :paused="drawerOpen"
              @scan="handleLookup"
              @simulate="simulateScanNext"
            />

            <!-- Produktive Kamera-Ansicht ohne Simulationsfunktion -->
            <div v-else class="flex flex-col gap-3">
              <div
                class="relative overflow-hidden rounded-xl border border-dashed border-border bg-muted/40"
                :class="cameraActive ? 'aspect-[4/3] border-solid bg-black sm:aspect-video' : 'px-4 py-6'"
              >
                <video
                  ref="videoRef"
                  playsinline
                  muted
                  class="h-full w-full object-cover"
                  :class="cameraActive ? 'block' : 'hidden'"
                />
                <canvas ref="canvasRef" class="hidden" />

                <template v-if="cameraActive">
                  <div class="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div class="size-48 rounded-2xl border-2 border-primary-foreground/85 shadow-sm sm:size-56" />
                  </div>

                  <div class="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
                    <span class="rounded-full bg-background/85 px-3 py-1 text-xs font-medium text-foreground backdrop-blur-sm">
                      {{ drawerOpen || correctionModalOpen || qrModalOpen ? 'Pausiert …' : 'QR-Code in den Rahmen halten' }}
                    </span>

                    <div class="flex items-center gap-1.5">
                      <Button
                        v-if="torchSupported"
                        type="button"
                        variant="secondary"
                        size="icon"
                        class="size-8"
                        :aria-label="torchEnabled ? 'Taschenlampe ausschalten' : 'Taschenlampe einschalten'"
                        @click="toggleLiveTorch"
                      >
                        <FlashlightOff v-if="torchEnabled" class="size-4" />
                        <Flashlight v-else class="size-4" />
                      </Button>

                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        @click="stopLiveCamera"
                      >
                        <CameraOff class="size-4" />
                        Stopp
                      </Button>
                    </div>
                  </div>
                </template>

                <div v-else class="flex flex-col items-center justify-center gap-3 text-center">
                  <div class="flex size-12 items-center justify-center rounded-full bg-background shadow-xs">
                    <ScanLine class="size-6 text-primary" />
                  </div>
                  <div class="flex flex-col gap-1">
                    <p class="text-sm font-medium text-foreground">
                      QR-Code am Material scannen
                    </p>
                    <p class="max-w-sm text-xs text-muted-foreground">
                      Erkennt zugewiesene QR-Codes und Inventarnummern automatisch.
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    :disabled="cameraStarting"
                    @click="startLiveCamera"
                  >
                    <Camera class="size-4" />
                    {{ cameraStarting ? 'Startet …' : 'Kamera starten' }}
                  </Button>
                </div>
              </div>

              <p v-if="cameraError" class="text-xs text-destructive">
                {{ cameraError }}
              </p>
            </div>

            <form
              class="flex items-center gap-2"
              @submit.prevent="handleLookup()"
            >
              <div class="relative flex-1">
                <Search class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  v-model="codeInput"
                  class="pl-9"
                  :placeholder="frontendOnly ? 'Code oder Name eingeben (z. B. KOT-001, KIS-001)' : 'QR-Code oder Inventarnummer eingeben'"
                  aria-label="Material-Code oder Inventarnummer"
                />
              </div>
              <Button type="submit" variant="secondary" :disabled="isLookingUp || !codeInput.trim()">
                <Loader2 v-if="isLookingUp" class="size-4 animate-spin" />
                <span v-else>Öffnen</span>
              </Button>
            </form>

            <p v-if="lookupError" class="text-xs text-destructive">
              {{ lookupError }}
            </p>

            <div
              v-if="canAssignQr && selectedMaterial"
              class="flex items-center justify-between gap-2 rounded-lg border border-border/20 bg-background/60 px-3 py-2 text-xs"
            >
              <span class="truncate text-muted-foreground">
                Zuletzt geöffnet: <span class="font-medium text-foreground">{{ selectedMaterial.name }}</span>
                <template v-if="selectedMaterial.qrCode">
                  (<span class="font-mono">{{ selectedMaterial.qrCode }}</span>)
                </template>
              </span>
              <Button type="button" variant="outline" size="sm" @click="openQrModal">
                <QrCode class="size-3.5" />
                QR-Code zuordnen
              </Button>
            </div>
          </CardContent>
        </Card>

        <!-- Demo-Auswahl nur im Frontend-Only-Modus -->
        <section v-if="frontendOnly && activeMode === 'single'" class="flex flex-col gap-3">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-sm font-semibold text-foreground">
              Demo-Materialien antippen
            </h2>
            <span class="text-xs text-muted-foreground">
              {{ materials.length }} Teile
            </span>
          </div>

          <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              v-for="item in materials"
              :key="item.id"
              type="button"
              class="flex cursor-pointer items-center gap-3 rounded-lg border border-border/10 bg-muted/60 p-3 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              @click="openMaterialDrawer(item)"
            >
              <MaterialIconWrapper :icon="resolveMaterialIcon(item)" class="size-10" />
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-2">
                  <p class="truncate text-sm font-medium text-foreground">
                    {{ item.name }}
                  </p>
                  <Badge v-if="item.isContainer" variant="secondary">
                    Kiste
                  </Badge>
                </div>
                <p class="mt-0.5 truncate text-xs text-muted-foreground">
                  <span class="font-mono">{{ item.inventoryNumber }}</span>
                  · {{ item.location }}
                </p>
              </div>
              <MaterialStatusBadge :status="item.status" />
            </button>
          </div>
        </section>

        <!-- Modus: Aktions-Rückgabe -->
        <section v-else-if="activeMode === 'action'" class="flex flex-col gap-3">
          <Card v-if="frontendOnly" variant="tonal">
            <CardHeader class="pb-3">
              <div class="flex items-start justify-between gap-3">
                <div>
                  <CardTitle class="text-base">
                    {{ activeAction.actionName }}
                  </CardTitle>
                  <CardDescription>
                    {{ activeAction.dateRange }}
                  </CardDescription>
                </div>
                <Badge variant="outline">
                  {{ actionProgress.returned }} / {{ actionProgress.total }} zurück
                </Badge>
              </div>
            </CardHeader>
            <CardContent class="flex flex-col gap-2">
              <Progress :model-value="actionProgress.percent" />
              <div class="flex items-center justify-between text-xs text-muted-foreground">
                <span>{{ actionProgress.percent }} % abgeschlossen</span>
                <span v-if="actionProgress.issues > 0" class="text-foreground">
                  {{ actionProgress.issues }} mit Hinweis / Problem
                </span>
              </div>
            </CardContent>
          </Card>

          <Card v-else variant="tonal">
            <CardHeader class="pb-3">
              <div class="flex items-start justify-between gap-3">
                <div>
                  <CardTitle class="text-base">
                    {{ liveActionId ? `Aktions-Rückgabe #${liveActionId}` : 'Aktionsbezogene Rückgabe' }}
                  </CardTitle>
                  <CardDescription>
                    {{ liveActionId
                      ? 'Gescannte Rückgaben werden dieser Aktion direkt zugeordnet.'
                      : 'Öffne den Scanner über eine Aktion (/scanner?actionId=...), um Rückgaben direkt zuzuordnen.' }}
                  </CardDescription>
                </div>
                <Badge v-if="liveActionId" variant="outline">
                  {{ actionProgress.returned }} zurück
                </Badge>
              </div>
            </CardHeader>
          </Card>

          <div v-if="frontendOnly" class="flex flex-col gap-2">
            <button
              v-for="item in actionItems"
              :key="item.id"
              type="button"
              class="flex cursor-pointer items-center gap-3 rounded-lg border border-border/10 bg-muted/60 p-3 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              @click="openMaterialDrawer(item)"
            >
              <CheckCircle2
                v-if="item.returnedAt && item.returnOutcome === 'Im Lager'"
                class="size-5 shrink-0 text-primary"
              />
              <MaterialIconWrapper
                v-else
                :icon="resolveMaterialIcon(item)"
                class="size-9"
              />
              <div class="min-w-0 flex-1">
                <p class="truncate text-sm font-medium text-foreground">
                  {{ item.name }}
                </p>
                <p class="truncate text-xs text-muted-foreground">
                  <template v-if="item.lastReturnNote">
                    {{ item.lastReturnNote }}
                  </template>
                  <template v-else>
                    <span class="font-mono">{{ item.inventoryNumber }}</span> · {{ item.location }}
                  </template>
                </p>
              </div>
              <MaterialStatusBadge :status="item.status" />
            </button>
          </div>
        </section>

        <!-- Rückgabeverlauf -->
        <section class="flex flex-col gap-3">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-sm font-semibold text-foreground">
              Zuletzt zurückgegeben
            </h2>
            <span class="text-xs text-muted-foreground">
              {{ records.length }} Einträge
            </span>
          </div>

          <EmptyState
            v-if="!frontendOnly && returnsState.status === 'error'"
            title="Rückgabeverlauf konnte nicht geladen werden"
            :description="returnsState.error"
          >
            <Button variant="outline" size="sm" @click="loadReturns(activeMode === 'action' ? liveActionId : undefined)">
              <RefreshCw class="size-3.5" />
              Erneut laden
            </Button>
          </EmptyState>

          <div
            v-else-if="!frontendOnly && returnsState.status === 'loading' && records.length === 0"
            class="flex items-center justify-center gap-2 rounded-lg border border-border/10 bg-muted/40 py-8 text-sm text-muted-foreground"
          >
            <Loader2 class="size-4 animate-spin" />
            Rückgabeverlauf wird geladen …
          </div>

          <EmptyState
            v-else-if="records.length === 0"
            title="Noch keine Rückgaben erfasst"
            :description="frontendOnly
              ? 'Tippe auf ein Demo-Material oder simuliere einen Scan, um den Flow auszuprobieren.'
              : 'Scanne einen QR-Code oder gib eine Inventarnummer ein, um eine Rückgabe dauerhaft zu erfassen.'"
          />

          <div v-else class="flex flex-col gap-2">
            <div
              v-for="entry in records"
              :key="entry.id"
              class="flex items-start gap-3 rounded-lg border border-border/10 bg-muted/60 p-3"
              :class="entry.correctedByReturnId ? 'opacity-65' : ''"
            >
              <button
                v-if="entry.photoPreviewUrl"
                type="button"
                class="shrink-0 cursor-pointer overflow-hidden rounded-md transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                :aria-label="`Foto zu ${entry.materialName} vergrößern`"
                @click="openPhotoPreview(entry)"
              >
                <img
                  :src="entry.photoPreviewUrl"
                  :alt="entry.photoName || `Angehängtes Foto zu ${entry.materialName}`"
                  class="size-11 object-cover"
                >
              </button>
              <div
                v-else
                class="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"
              >
                <CheckCircle2 class="size-4" />
              </div>

              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-2">
                  <p class="text-sm font-medium text-foreground">
                    {{ entry.materialName }}
                  </p>
                  <MaterialStatusBadge :status="entry.status" />
                  <Badge v-if="entry.correctedByReturnId" variant="outline">
                    Korrigiert
                  </Badge>
                  <span class="text-xs text-muted-foreground tabular-nums">
                    {{ formatTimeShort(entry.returnedAt) }}
                  </span>
                </div>
                <p v-if="entry.note" class="mt-1 text-xs text-muted-foreground">
                  {{ entry.note }}
                </p>
                <p v-if="entry.correctionReason" class="mt-1 text-xs text-foreground">
                  Korrekturgrund: {{ entry.correctionReason }}
                </p>
                <p class="mt-1 text-xs text-muted-foreground">
                  Von {{ entry.returnedBy }}
                  <template v-if="entry.inventoryNumber">
                    · <span class="font-mono">{{ entry.inventoryNumber }}</span>
                  </template>
                </p>
              </div>

              <Button
                v-if="frontendOnly"
                variant="ghost"
                size="sm"
                aria-label="Rückgabe rückgängig machen"
                @click="handleUndo(entry.id)"
              >
                <Undo2 class="size-4" />
                <span class="hidden sm:inline">Rückgängig</span>
              </Button>
              <Button
                v-else-if="canCorrectRecord(entry)"
                variant="ghost"
                size="sm"
                aria-label="Rückgabe korrigieren"
                @click="openCorrectionModal(entry)"
              >
                <PencilLine class="size-4" />
                <span class="hidden sm:inline">Korrigieren</span>
              </Button>
            </div>
          </div>
        </section>

        <MaterialReturnDrawer
          v-model:open="drawerOpen"
          :material="selectedMaterial"
          :action-id="effectiveActionId"
          :is-submitting="isSubmitting"
          @submit="handleReturnSubmit"
        />

        <AppModal
          v-model:open="correctionModalOpen"
          title="Rückgabe korrigieren"
          :description="correctionTarget ? `Korrektur für ${correctionTarget.materialName}` : undefined"
        >
          <form class="flex flex-col gap-4" @submit.prevent="submitCorrection">
            <div class="flex flex-col gap-1.5">
              <Label for="correction-status">Neuer Status</Label>
              <Select v-model="correctionStatus">
                <SelectTrigger id="correction-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem v-for="option in ALLOWED_RETURN_STATUSES" :key="option" :value="option">
                    {{ option }}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div class="flex flex-col gap-1.5">
              <Label for="correction-qty">Menge (optional)</Label>
              <Input
                id="correction-qty"
                v-model="correctionQuantity"
                type="number"
                min="0"
                placeholder="Unverändert"
              />
            </div>

            <div class="flex flex-col gap-1.5">
              <Label for="correction-reason">Korrekturgrund</Label>
              <Input
                id="correction-reason"
                v-model="correctionReason"
                maxlength="500"
                placeholder="z. B. Falscher Status ausgewählt"
                required
              />
            </div>

            <div class="flex flex-col gap-1.5">
              <Label for="correction-note">Notiz (optional)</Label>
              <Textarea
                id="correction-note"
                v-model="correctionNote"
                rows="3"
                maxlength="2000"
                placeholder="Ergänzende Hinweise"
              />
            </div>

            <div class="flex justify-end gap-2">
              <Button type="button" variant="outline" @click="correctionModalOpen = false">
                Abbrechen
              </Button>
              <Button type="submit" :disabled="isSubmitting || !correctionReason.trim()">
                <Loader2 v-if="isSubmitting" class="size-4 animate-spin" />
                Speichern
              </Button>
            </div>
          </form>
        </AppModal>

        <AppModal
          v-model:open="qrModalOpen"
          title="QR-Code zuordnen"
          :description="selectedMaterial ? `Eindeutiger Code für ${selectedMaterial.name}` : undefined"
        >
          <form class="flex flex-col gap-4" @submit.prevent="submitQrAssignment">
            <div class="flex flex-col gap-1.5">
              <Label for="assign-qr-code">QR-Code</Label>
              <Input
                id="assign-qr-code"
                v-model="qrInput"
                maxlength="100"
                placeholder="Leer lassen, um die Zuordnung zu entfernen"
              />
            </div>
            <div class="flex justify-end gap-2">
              <Button type="button" variant="outline" @click="qrModalOpen = false">
                Abbrechen
              </Button>
              <Button type="submit" :disabled="isSubmitting">
                <Loader2 v-if="isSubmitting" class="size-4 animate-spin" />
                Speichern
              </Button>
            </div>
          </form>
        </AppModal>

        <PhotoPreviewDialog
          v-model:open="photoPreviewOpen"
          :src="previewRecord?.photoPreviewUrl ?? null"
          :alt="previewRecord?.photoName || (previewRecord ? `Angehängtes Foto zu ${previewRecord.materialName}` : 'Angehängtes Foto')"
          :title="previewRecord?.photoName || previewRecord?.materialName || 'Angehängtes Foto'"
          :meta="previewRecord ? `${previewRecord.materialName} · ${previewRecord.status} · ${formatTimeShort(previewRecord.returnedAt)} · Von ${previewRecord.returnedBy}` : undefined"
          :description="previewRecord?.note || undefined"
        />
      </template>
    </div>
  </div>
</template>
