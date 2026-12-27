<script setup lang="ts">
import {
  AlertTriangle,
  QrCode,
  Wrench,
} from '@lucide/vue'
import { computed, ref } from 'vue'
import { toast } from 'vue-sonner'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import PhotoPreviewDialog from '@/components/common/PhotoPreviewDialog.vue'
import type { MaterialStatus } from '@/components/material/materialConfig'
import DamageIssueCard from '@/components/scanner/DamageIssueCard.vue'
import { Button } from '@/components/ui/button'
import {
  useMaterialReturn,
  type MaterialReturnRecord,
} from '@/composables/useMaterialReturn'
import { formatDateTimeShort } from '@/lib/format'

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
        <Button as-child size="sm" class="md:hidden">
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
      <DamageIssueCard
        v-for="{ material, latestRecord } in filteredIssues"
        :key="material.id"
        :material="material"
        :latest-record="latestRecord"
        @open-photo="openPhotoPreview"
        @change-status="nextStatus => handleStatusChange(material.id, material.name, nextStatus)"
      />
    </div>

    <PhotoPreviewDialog
      v-model:open="photoPreviewOpen"
      :src="previewRecord?.photoPreviewUrl ?? null"
      :alt="previewRecord?.photoName || (previewRecord ? `Schadensfoto zu ${previewRecord.materialName}` : 'Schadensfoto')"
      :title="previewRecord?.photoName || previewRecord?.materialName || 'Schadensfoto'"
      :meta="previewRecord ? `${previewRecord.materialName} · ${previewRecord.status} · ${formatDateTimeShort(previewRecord.returnedAt)} · Von ${previewRecord.returnedBy}` : undefined"
      :description="previewRecord?.note || undefined"
    />
  </div>
</template>
