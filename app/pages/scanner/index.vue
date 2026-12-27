<script setup lang="ts">
import {
  CheckCircle2,
  ClipboardCheck,
  QrCode,
  RotateCcw,
  Search,
  Undo2,
} from '@lucide/vue'
import { computed, onMounted, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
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
import { Progress } from '@/components/ui/progress'
import {
  useMaterialReturn,
  type MaterialReturnPayload,
  type MaterialReturnRecord,
  type ReturnMode,
  type ReturnableMaterial,
} from '@/composables/useMaterialReturn'
import { formatTimeShort } from '@/lib/format'

const route = useRoute()

const {
  materials,
  records,
  activeAction,
  actionItems,
  actionProgress,
  isSubmitting,
  lookupByCode,
  submitReturn,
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

function openPhotoPreview(record: MaterialReturnRecord) {
  if (!record.photoPreviewUrl) return
  previewRecord.value = record
  photoPreviewOpen.value = true
}

const headerTabs = computed(() => [
  { label: 'Einzel-Scan', value: 'single', icon: QrCode },
  {
    label: 'Aktions-Rückgabe',
    value: 'action',
    icon: ClipboardCheck,
    badge: `${actionProgress.value.returned}/${actionProgress.value.total}`,
  },
])

function openMaterialDrawer(material: ReturnableMaterial) {
  lookupError.value = null
  selectedMaterial.value = material
  drawerOpen.value = true
}

async function handleLookup(rawCode?: string) {
  const query = (rawCode ?? codeInput.value).trim()
  if (!query) return

  const found = await lookupByCode(query)
  if (!found) {
    lookupError.value = `Kein Material für „${query}“ gefunden.`
    return
  }

  codeInput.value = ''
  openMaterialDrawer(found)
}

async function simulateScanNext() {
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

async function handleReturnSubmit(payload: MaterialReturnPayload) {
  try {
    const record = await submitReturn(payload)
    drawerOpen.value = false

    const summary = record.status === 'Im Lager'
      ? `${record.materialName} → Im Lager`
      : `${record.materialName} als „${record.status}“ gemeldet`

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
  catch (error) {
    toast.error(error instanceof Error ? error.message : 'Fehler beim Speichern.')
  }
}

onMounted(async () => {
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
</script>

<template>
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
      meta="Prototyp mit Mock-Daten"
      :tabs="headerTabs"
    >
      <template #actions>
        <Button
          v-if="records.length > 0"
          variant="outline"
          size="sm"
          @click="resetDemo"
        >
          <RotateCcw class="size-3.5" />
          Demo zurücksetzen
        </Button>
      </template>
    </PageHeader>

    <!-- Scanner-Kopf (Live-Kamera + Simulation) -->
    <Card variant="tonal">
      <CardContent class="flex flex-col gap-4 pt-5">
        <QrCameraScanner
          :paused="drawerOpen"
          @scan="handleLookup"
          @simulate="simulateScanNext"
        />

        <form
          class="flex items-center gap-2"
          @submit.prevent="handleLookup()"
        >
          <div class="relative flex-1">
            <Search class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              v-model="codeInput"
              class="pl-9"
              placeholder="Code oder Name eingeben (z. B. KOT-001, KIS-001)"
              aria-label="Material-Code oder Name"
            />
          </div>
          <Button type="submit" variant="secondary">
            Öffnen
          </Button>
        </form>

        <p v-if="lookupError" class="text-xs text-destructive">
          {{ lookupError }}
        </p>
      </CardContent>
    </Card>

    <!-- Modus: Einzel-Scan -->
    <section v-if="activeMode === 'single'" class="flex flex-col gap-3">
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
    <section v-else class="flex flex-col gap-3">
      <Card variant="tonal">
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

      <div class="flex flex-col gap-2">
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

    <!-- Protokoll der aktuellen Session -->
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
        v-if="records.length === 0"
        title="Noch keine Rückgaben erfasst"
        description="Tippe auf ein Demo-Material oder simuliere einen Scan, um den Flow auszuprobieren."
      />

      <div v-else class="flex flex-col gap-2">
        <div
          v-for="entry in records"
          :key="entry.id"
          class="flex items-start gap-3 rounded-lg border border-border/10 bg-muted/60 p-3"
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
              <span class="text-xs text-muted-foreground tabular-nums">
                {{ formatTimeShort(entry.returnedAt) }}
              </span>
            </div>
            <p v-if="entry.note" class="mt-1 text-xs text-muted-foreground">
              {{ entry.note }}
            </p>
            <p class="mt-1 text-xs text-muted-foreground">
              Von {{ entry.returnedBy }}
            </p>
          </div>

          <Button
            variant="ghost"
            size="sm"
            aria-label="Rückgabe rückgängig machen"
            @click="handleUndo(entry.id)"
          >
            <Undo2 class="size-4" />
            <span class="hidden sm:inline">Rückgängig</span>
          </Button>
        </div>
      </div>
    </section>

    <MaterialReturnDrawer
      v-model:open="drawerOpen"
      :material="selectedMaterial"
      :action-id="activeMode === 'action' ? activeAction.id : undefined"
      :is-submitting="isSubmitting"
      @submit="handleReturnSubmit"
    />

    <PhotoPreviewDialog
      v-model:open="photoPreviewOpen"
      :src="previewRecord?.photoPreviewUrl ?? null"
      :alt="previewRecord?.photoName || (previewRecord ? `Angehängtes Foto zu ${previewRecord.materialName}` : 'Angehängtes Foto')"
      :title="previewRecord?.photoName || previewRecord?.materialName || 'Angehängtes Foto'"
      :meta="previewRecord ? `${previewRecord.materialName} · ${previewRecord.status} · ${formatTimeShort(previewRecord.returnedAt)} · Von ${previewRecord.returnedBy}` : undefined"
      :description="previewRecord?.note || undefined"
    />
  </div>
</template>
