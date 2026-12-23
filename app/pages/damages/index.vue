<script setup lang="ts">
import {
  AlertTriangle,
  Check,
  QrCode,
  Wrench,
} from '@lucide/vue'
import { computed, ref } from 'vue'
import { toast } from 'vue-sonner'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import PhotoPreviewDialog from '@/components/common/PhotoPreviewDialog.vue'
import MaterialIconWrapper from '@/components/material/MaterialIconWrapper.vue'
import MaterialStatusBadge from '@/components/material/MaterialStatusBadge.vue'
import { resolveMaterialIcon, type MaterialStatus } from '@/components/material/materialConfig'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  RETURN_ISSUE_TAG_LABELS,
  useMaterialReturn,
  type MaterialReturnRecord,
} from '@/composables/useMaterialReturn'

type DamageTab = 'all' | 'urgent' | 'repair' | 'check'

const { openIssues, updateIssueStatus } = useMaterialReturn()

const activeTab = ref<DamageTab>('all')
const photoPreviewOpen = ref(false)
const previewRecord = ref<MaterialReturnRecord | null>(null)

function openPhotoPreview(record: MaterialReturnRecord) {
  if (!record.photoPreviewUrl) return
  previewRecord.value = record
  photoPreviewOpen.value = true
}

const counts = computed(() => {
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
  return { all, urgent, repair, check }
})

const headerTabs = computed(() => [
  { label: 'Alle offenen', value: 'all', badge: counts.value.all },
  { label: 'Schäden', value: 'urgent', icon: AlertTriangle, badge: counts.value.urgent },
  { label: 'In Reparatur', value: 'repair', icon: Wrench, badge: counts.value.repair },
  { label: 'Prüfen / Leer', value: 'check', badge: counts.value.check },
])

const filteredIssues = computed(() => {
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

async function handleStatusChange(
  materialId: number,
  materialName: string,
  nextStatus: Extract<MaterialStatus, 'Im Lager' | 'In Reparatur'>,
) {
  const ok = await updateIssueStatus(materialId, nextStatus)
  if (!ok) return

  toast.success(
    nextStatus === 'Im Lager'
      ? `${materialName} wieder im Lager`
      : `${materialName} auf „In Reparatur“ gesetzt`,
  )
}

function formatTime(isoString?: string): string {
  if (!isoString) return ''
  try {
    return new Date(isoString).toLocaleString('de-DE', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  }
  catch {
    return ''
  }
}
</script>

<template>
  <div class="mx-auto flex w-full max-w-4xl flex-col gap-5">
    <PageHeader
      v-model="activeTab"
      title="Schäden & offene Probleme"
      meta="Aus QR-Rückgabe & Lager"
      :tabs="headerTabs"
    >
      <template #actions>
        <Button as-child size="sm">
          <NuxtLink to="/scanner">
            <QrCode class="size-4" />
            Zur QR-Rückgabe
          </NuxtLink>
        </Button>
      </template>
    </PageHeader>

    <EmptyState
      v-if="filteredIssues.length === 0"
      title="Keine offenen Probleme"
      description="Sobald bei der QR-Rückgabe etwas als beschädigt, defekt, fehlend oder leer gemeldet wird, erscheint es direkt hier."
    />

    <div v-else class="flex flex-col gap-3">
      <div
        v-for="{ material, latestRecord } in filteredIssues"
        :key="material.id"
        class="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-start"
      >
        <div class="flex min-w-0 flex-1 items-start gap-3">
          <button
            v-if="latestRecord?.photoPreviewUrl"
            type="button"
            class="shrink-0 cursor-pointer overflow-hidden rounded-lg transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :aria-label="`Schadensfoto zu ${material.name} vergrößern`"
            @click="openPhotoPreview(latestRecord)"
          >
            <img
              :src="latestRecord.photoPreviewUrl"
              :alt="latestRecord.photoName || `Schadensfoto zu ${material.name}`"
              class="size-14 object-cover"
            >
          </button>
          <MaterialIconWrapper
            v-else
            :icon="resolveMaterialIcon(material)"
            class="size-11"
          />

          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <p class="text-sm font-semibold text-foreground">
                {{ material.name }}
              </p>
              <MaterialStatusBadge :status="material.status" />
            </div>

            <p class="mt-0.5 text-xs text-muted-foreground">
              <span v-if="material.inventoryNumber" class="font-mono">{{ material.inventoryNumber }} · </span>
              {{ material.location }}
              <template v-if="latestRecord?.returnedBy">
                · Gemeldet von {{ latestRecord.returnedBy }} ({{ formatTime(latestRecord.returnedAt) }})
              </template>
            </p>

            <p
              v-if="material.lastReturnNote || latestRecord?.note"
              class="mt-2 rounded-md bg-muted/60 px-2.5 py-1.5 text-sm text-foreground"
            >
              {{ material.lastReturnNote || latestRecord?.note }}
            </p>

            <div
              v-if="latestRecord?.issueTags?.length"
              class="mt-2 flex flex-wrap gap-1.5"
            >
              <Badge
                v-for="tag in latestRecord.issueTags"
                :key="tag"
                variant="outline"
              >
                {{ RETURN_ISSUE_TAG_LABELS[tag] }}
              </Badge>
            </div>
          </div>
        </div>

        <div class="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-stretch">
          <Button
            v-if="material.status !== 'In Reparatur'"
            variant="outline"
            size="sm"
            @click="handleStatusChange(material.id, material.name, 'In Reparatur')"
          >
            <Wrench class="size-3.5" />
            In Reparatur
          </Button>
          <Button
            size="sm"
            @click="handleStatusChange(material.id, material.name, 'Im Lager')"
          >
            <Check class="size-3.5" />
            Wieder okay
          </Button>
        </div>
      </div>
    </div>

    <PhotoPreviewDialog
      v-model:open="photoPreviewOpen"
      :src="previewRecord?.photoPreviewUrl ?? null"
      :alt="previewRecord?.photoName || (previewRecord ? `Schadensfoto zu ${previewRecord.materialName}` : 'Schadensfoto')"
      :title="previewRecord?.photoName || previewRecord?.materialName || 'Schadensfoto'"
      :meta="previewRecord ? `${previewRecord.materialName} · ${previewRecord.status} · ${formatTime(previewRecord.returnedAt)} · Von ${previewRecord.returnedBy}` : undefined"
      :description="previewRecord?.note || undefined"
    />
  </div>
</template>
