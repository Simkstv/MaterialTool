<script setup lang="ts">
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Loader2,
  QrCode,
  RefreshCw,
  RotateCcw,
  Trash2,
  Wrench,
} from '@lucide/vue'
import { computed, onMounted, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import PhotoPreviewDialog from '@/components/common/PhotoPreviewDialog.vue'
import MaterialIconWrapper from '@/components/material/MaterialIconWrapper.vue'
import MaterialStatusBadge from '@/components/material/MaterialStatusBadge.vue'
import { resolveMaterialIcon, type MaterialStatus } from '@/components/material/materialConfig'
import DamageIssueCard from '@/components/scanner/DamageIssueCard.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  RETURN_ISSUE_TAG_LABELS,
  useMaterialReturn,
  type MaterialReturnRecord,
} from '@/composables/useMaterialReturn'
import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { formatDateTimeShort } from '@/lib/format'
import {
  REPAIR_STATUS_LABELS,
  damagePhotoUrl,
  type LiveDamageReport,
  type RepairStatus,
} from '@/lib/scannerDamagesModel'

type DamageTab = 'all' | 'urgent' | 'repair' | 'check' | 'resolved'

const { isModuleEnabled } = useOrganizationModules()

const {
  frontendOnly,
  openIssues,
  damageReports,
  damagesState,
  damagesContext,
  isSubmitting,
  loadDamages,
  updateIssueStatus,
  updateDamageReportStatus,
  archiveDamageReport,
  canChangeDamageStatus,
  canDeleteDamageReport,
} = useMaterialReturn()

const activeTab = ref<DamageTab>('all')
const photoPreviewOpen = ref(false)
const previewState = ref<{
  src: string | null
  alt: string
  title: string
  meta?: string
  description?: string
}>({ src: null, alt: 'Schadensfoto', title: 'Schadensfoto' })

const damagesDisabled = computed(() => !frontendOnly && !isModuleEnabled('damages'))

function openPhotoPreview(record: MaterialReturnRecord) {
  if (!record.photoPreviewUrl) return
  previewState.value = {
    src: record.photoPreviewUrl,
    alt: record.photoName || `Schadensfoto zu ${record.materialName}`,
    title: record.photoName || record.materialName,
    meta: `${record.materialName} · ${record.status} · ${formatDateTimeShort(record.returnedAt)} · Von ${record.returnedBy}`,
    description: record.note || undefined,
  }
  photoPreviewOpen.value = true
}

function openLivePhotoPreview(report: LiveDamageReport, photoId: string, fileName: string) {
  previewState.value = {
    src: damagePhotoUrl(report.organizationId, photoId),
    alt: fileName || `Schadensfoto zu ${report.materialName}`,
    title: fileName || report.title,
    meta: `${report.materialName} · ${report.materialStatus} · ${formatDateTimeShort(report.createdAt)} · Von ${report.reportedByName}`,
    description: report.description || undefined,
  }
  photoPreviewOpen.value = true
}

const liveCounts = computed(() => {
  const open = damageReports.value.filter(r => r.repairStatus !== 'resolved')
  const urgent = open.filter(r => r.materialStatus === 'Beschädigt' || r.materialStatus === 'Defekt').length
  const repair = open.filter(r => r.repairStatus === 'in_repair').length
  const check = open.filter(r =>
    r.repairStatus === 'open'
    && (r.materialStatus === 'Überprüfen' || r.materialStatus === 'Leer' || r.materialStatus === 'Verbraucht'),
  ).length
  const resolved = damageReports.value.filter(r => r.repairStatus === 'resolved').length
  return { all: open.length, urgent, repair, check, resolved }
})

const demoCounts = computed(() => {
  const all = openIssues.value.length
  const urgent = openIssues.value.filter(
    entry => entry.material.status === 'Beschädigt' || entry.material.status === 'Defekt',
  ).length
  const repair = openIssues.value.filter(
    entry => entry.material.status === 'In Reparatur',
  ).length
  const check = openIssues.value.filter(
    entry =>
      entry.material.status === 'Überprüfen'
      || entry.material.status === 'Leer'
      || entry.material.status === 'Verbraucht',
  ).length
  return { all, urgent, repair, check, resolved: 0 }
})

const counts = computed(() => (frontendOnly ? demoCounts.value : liveCounts.value))

const headerTabs = computed(() => {
  const tabs = [
    { label: 'Alle offenen', value: 'all', badge: counts.value.all },
    { label: 'Schäden', value: 'urgent', icon: AlertTriangle, badge: counts.value.urgent },
    { label: 'In Reparatur', value: 'repair', icon: Wrench, badge: counts.value.repair },
    { label: 'Prüfen / Leer', value: 'check', badge: counts.value.check },
  ]
  if (!frontendOnly) {
    tabs.push({ label: 'Behoben', value: 'resolved', icon: CheckCircle2, badge: counts.value.resolved })
  }
  return tabs
})

const filteredDemoIssues = computed(() => {
  if (activeTab.value === 'urgent') {
    return openIssues.value.filter(
      entry => entry.material.status === 'Beschädigt' || entry.material.status === 'Defekt',
    )
  }
  if (activeTab.value === 'repair') {
    return openIssues.value.filter(entry => entry.material.status === 'In Reparatur')
  }
  if (activeTab.value === 'check') {
    return openIssues.value.filter(
      entry =>
        entry.material.status === 'Überprüfen'
        || entry.material.status === 'Leer'
        || entry.material.status === 'Verbraucht',
    )
  }
  return openIssues.value
})

const filteredLiveReports = computed(() => {
  if (activeTab.value === 'resolved') {
    return damageReports.value.filter(r => r.repairStatus === 'resolved')
  }
  const open = damageReports.value.filter(r => r.repairStatus !== 'resolved')
  if (activeTab.value === 'urgent') {
    return open.filter(r => r.materialStatus === 'Beschädigt' || r.materialStatus === 'Defekt')
  }
  if (activeTab.value === 'repair') {
    return open.filter(r => r.repairStatus === 'in_repair')
  }
  if (activeTab.value === 'check') {
    return open.filter(r =>
      r.repairStatus === 'open'
      && (r.materialStatus === 'Überprüfen' || r.materialStatus === 'Leer' || r.materialStatus === 'Verbraucht'),
    )
  }
  return open
})

async function handleStatusChange(
  materialId: number,
  materialName: string,
  nextStatus: Extract<MaterialStatus, 'Im Lager' | 'In Reparatur'>,
) {
  try {
    const ok = await updateIssueStatus(materialId, nextStatus)
    if (!ok) return

    toast.success(
      nextStatus === 'Im Lager'
        ? `${materialName} wieder im Lager`
        : `${materialName} auf „In Reparatur“ gesetzt`,
    )
  }
  catch (error) {
    toast.error(error instanceof Error ? error.message : 'Status konnte nicht gespeichert werden.')
  }
}

async function handleLiveStatusChange(
  report: LiveDamageReport,
  nextRepairStatus: RepairStatus,
) {
  const nextMaterialStatus: MaterialStatus = nextRepairStatus === 'resolved'
    ? 'Im Lager'
    : nextRepairStatus === 'in_repair'
      ? 'In Reparatur'
      : report.materialStatus

  try {
    await updateDamageReportStatus(report.id, report.revision, nextRepairStatus, {
      updateMaterialStatus: true,
      materialStatus: nextMaterialStatus,
    })

    const label = nextRepairStatus === 'resolved'
      ? `${report.materialName} als behoben markiert`
      : nextRepairStatus === 'in_repair'
        ? `Schadensmeldung zu ${report.materialName} auf „In Reparatur“ gesetzt`
        : `${report.materialName} erneut geöffnet`
    toast.success(label)
  }
  catch (error) {
    toast.error(error instanceof Error ? error.message : 'Reparaturstatus konnte nicht gespeichert werden.')
  }
}

async function handleDeleteReport(report: LiveDamageReport) {
  try {
    await archiveDamageReport(report.id, report.revision)
    toast.success(`Schadensmeldung „${report.title}“ gelöscht.`)
  }
  catch (error) {
    toast.error(error instanceof Error ? error.message : 'Schadensmeldung konnte nicht gelöscht werden.')
  }
}

watch(
  () => damagesContext.value?.organizationId,
  async () => {
    if (!frontendOnly && damagesContext.value) {
      await loadDamages()
    }
  },
)

onMounted(async () => {
  if (!frontendOnly && damagesContext.value) {
    await loadDamages()
  }
})
</script>

<template>
  <div class="mx-auto flex w-full max-w-4xl flex-col gap-5">
    <PageHeader
      v-model="activeTab"
      title="Schäden & offene Probleme"
      :meta="frontendOnly ? 'Prototyp mit Mock-Daten' : 'Organisationsweite Schadensmeldungen'"
      :tabs="headerTabs"
    >
      <template #actions>
        <Button
          v-if="!frontendOnly && damagesContext"
          variant="outline"
          size="sm"
          :disabled="damagesState.status === 'loading'"
          @click="loadDamages"
        >
          <RefreshCw class="size-3.5" :class="damagesState.status === 'loading' ? 'animate-spin' : ''" />
          Aktualisieren
        </Button>
        <Button as-child size="sm" class="md:hidden">
          <NuxtLink to="/scanner">
            <QrCode class="size-4" />
            Zur QR-Rückgabe
          </NuxtLink>
        </Button>
      </template>
    </PageHeader>

    <EmptyState
      v-if="damagesDisabled"
      title="Schadensmodul deaktiviert"
      description="Das Modul „Schäden“ ist für deine aktive Organisation derzeit nicht aktiviert."
    />

    <EmptyState
      v-else-if="!frontendOnly && !damagesContext"
      title="Kein Zugriff auf Schadensmeldungen"
      description="Du benötigst eine aktive Organisation sowie die Berechtigung Damage.view."
    />

    <!-- Live-Modus -->
    <template v-else-if="!frontendOnly">
      <EmptyState
        v-if="damagesState.status === 'error'"
        title="Schadensmeldungen konnten nicht geladen werden"
        :description="damagesState.error"
      >
        <Button variant="outline" size="sm" @click="loadDamages">
          <RefreshCw class="size-3.5" />
          Erneut laden
        </Button>
      </EmptyState>

      <div
        v-else-if="damagesState.status === 'loading' && damageReports.length === 0"
        class="flex items-center justify-center gap-2 rounded-xl border border-border/10 bg-muted/40 py-12 text-sm text-muted-foreground"
      >
        <Loader2 class="size-4 animate-spin" />
        Schadensmeldungen werden geladen …
      </div>

      <EmptyState
        v-else-if="filteredLiveReports.length === 0"
        :title="activeTab === 'resolved' ? 'Keine behobenen Meldungen' : 'Keine offenen Probleme'"
        :description="activeTab === 'resolved'
          ? 'Behobene Schadensmeldungen erscheinen hier.'
          : 'Sobald bei der QR-Rückgabe oder im Lager ein Schaden gemeldet wird, erscheint er direkt hier.'"
      />

      <div v-else class="flex flex-col gap-3">
        <div
          v-for="report in filteredLiveReports"
          :key="report.id"
          class="flex flex-col gap-3 rounded-xl border border-border/10 bg-muted/60 p-4 sm:flex-row sm:items-start"
        >
          <div class="flex min-w-0 flex-1 items-start gap-3">
            <button
              v-if="report.photos.length > 0"
              type="button"
              class="shrink-0 cursor-pointer overflow-hidden rounded-lg transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              :aria-label="`Schadensfoto zu ${report.materialName} vergrößern`"
              @click="openLivePhotoPreview(report, report.photos[0]!.id, report.photos[0]!.fileName)"
            >
              <img
                :src="damagePhotoUrl(report.organizationId, report.photos[0]!.id)"
                :alt="report.photos[0]!.fileName"
                class="size-14 object-cover"
              >
            </button>
            <MaterialIconWrapper
              v-else
              :icon="resolveMaterialIcon({ id: report.materialId, name: report.materialName, category: report.materialCategory, quantity: report.materialQuantity, location: report.materialLocation, status: report.materialCurrentStatus })"
              class="size-11"
            />

            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <p class="text-sm font-semibold text-foreground">
                  {{ report.materialName }}
                </p>
                <MaterialStatusBadge :status="report.materialCurrentStatus" />
                <Badge variant="outline">
                  {{ REPAIR_STATUS_LABELS[report.repairStatus] }}
                </Badge>
              </div>

              <p class="mt-0.5 text-xs text-muted-foreground">
                <span v-if="report.inventoryNumber" class="font-mono">{{ report.inventoryNumber }} · </span>
                {{ report.materialLocation }} · Gemeldet von {{ report.reportedByName }} ({{ formatDateTimeShort(report.createdAt) }})
                <template v-if="report.actionId">
                  · Aktion #{{ report.actionId }}
                </template>
              </p>

              <p class="mt-1.5 text-sm font-medium text-foreground">
                {{ report.title }}
              </p>
              <p
                v-if="report.description"
                class="mt-1 rounded-md bg-background/70 px-2.5 py-1.5 text-sm text-foreground"
              >
                {{ report.description }}
              </p>

              <p
                v-if="report.repairStatus === 'resolved' && report.resolvedAt"
                class="mt-1.5 text-xs text-muted-foreground"
              >
                Behoben am {{ formatDateTimeShort(report.resolvedAt) }}
                <template v-if="report.resolvedByName">
                  von {{ report.resolvedByName }}
                </template>
              </p>

              <div v-if="report.issueTags.length > 0" class="mt-2 flex flex-wrap gap-1.5">
                <Badge
                  v-for="tag in report.issueTags"
                  :key="tag"
                  variant="outline"
                >
                  {{ RETURN_ISSUE_TAG_LABELS[tag] }}
                </Badge>
              </div>

              <div v-if="report.photos.length > 1" class="mt-2 flex flex-wrap gap-2">
                <button
                  v-for="photo in report.photos.slice(1)"
                  :key="photo.id"
                  type="button"
                  class="cursor-pointer overflow-hidden rounded-md border border-border/20 transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  :aria-label="`Foto ${photo.fileName} vergrößern`"
                  @click="openLivePhotoPreview(report, photo.id, photo.fileName)"
                >
                  <img
                    :src="damagePhotoUrl(report.organizationId, photo.id)"
                    :alt="photo.fileName"
                    class="size-10 object-cover"
                  >
                </button>
              </div>
            </div>
          </div>

          <div class="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-stretch">
            <Button
              v-if="report.repairStatus === 'open' && canChangeDamageStatus(report, 'in_repair')"
              variant="outline"
              size="sm"
              :disabled="isSubmitting"
              @click="handleLiveStatusChange(report, 'in_repair')"
            >
              <Wrench class="size-3.5" />
              In Reparatur
            </Button>
            <Button
              v-if="report.repairStatus !== 'resolved' && canChangeDamageStatus(report, 'resolved')"
              size="sm"
              :disabled="isSubmitting"
              @click="handleLiveStatusChange(report, 'resolved')"
            >
              <Check class="size-3.5" />
              Wieder okay
            </Button>
            <Button
              v-if="report.repairStatus === 'resolved' && canChangeDamageStatus(report, 'open')"
              variant="outline"
              size="sm"
              :disabled="isSubmitting"
              @click="handleLiveStatusChange(report, 'open')"
            >
              <RotateCcw class="size-3.5" />
              Erneut öffnen
            </Button>
            <Button
              v-if="canDeleteDamageReport(report)"
              variant="ghost"
              size="sm"
              :disabled="isSubmitting"
              :aria-label="`Schadensmeldung ${report.title} löschen`"
              @click="handleDeleteReport(report)"
            >
              <Trash2 class="size-3.5" />
              Löschen
            </Button>
          </div>
        </div>
      </div>
    </template>

    <!-- Demo-Modus (frontendOnly) -->
    <template v-else>
      <EmptyState
        v-if="filteredDemoIssues.length === 0"
        title="Keine offenen Probleme"
        description="Sobald bei der QR-Rückgabe etwas als beschädigt, defekt, fehlend oder leer gemeldet wird, erscheint es direkt hier."
      />

      <div v-else class="flex flex-col gap-3">
        <DamageIssueCard
          v-for="{ material, latestRecord } in filteredDemoIssues"
          :key="material.id"
          :material="material"
          :latest-record="latestRecord ?? undefined"
          @open-photo="openPhotoPreview"
          @change-status="nextStatus => handleStatusChange(material.id, material.name, nextStatus)"
        />
      </div>
    </template>

    <PhotoPreviewDialog
      v-model:open="photoPreviewOpen"
      :src="previewState.src"
      :alt="previewState.alt"
      :title="previewState.title"
      :meta="previewState.meta"
      :description="previewState.description"
    />
  </div>
</template>
