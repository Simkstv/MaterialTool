<script setup lang="ts">
import { Loader2, RefreshCw } from '@lucide/vue'
import { useMediaQuery } from '@vueuse/core'
import { computed, onMounted, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import AppModal from '@/components/common/AppModal.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import MobileListItem from '@/components/common/MobileListItem.vue'
import MobileListWrapper from '@/components/common/MobileListWrapper.vue'
import MobileModal from '@/components/common/MobileModal.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import PhotoPreviewDialog from '@/components/common/PhotoPreviewDialog.vue'
import MaterialIconWrapper from '@/components/material/MaterialIconWrapper.vue'
import { resolveMaterialIcon } from '@/components/material/materialConfig'
import ScannerActionCard from '@/components/scanner/ScannerActionCard.vue'
import ScannerCamera from '@/components/scanner/ScannerCamera.vue'
import ScannerItemSheet, { type ScannerIssueInput } from '@/components/scanner/ScannerItemSheet.vue'
import ScannerOpenItemsSheet from '@/components/scanner/ScannerOpenItemsSheet.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { useCurrentUser } from '@/composables/useCurrentUser'
import {
  useMaterialReturn,
  type MaterialReturnRecord,
  type ReportedDamage,
  type ReturnStatusOption,
  type ReturnableMaterial,
} from '@/composables/useMaterialReturn'
import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { usePermissions } from '@/composables/usePermissions'
import { formatDateDe, formatDateTimeShort, formatTimeShort } from '@/lib/format'
import {
  ALLOWED_RETURN_STATUSES,
  extractCodeFromQrPayload,
  isBigIntId,
  isReturnUndoable,
  returnProgressText,
  type LiveScannerAction,
} from '@/lib/scannerDamagesModel'

const route = useRoute()
const { user, fullName } = useCurrentUser()
const { hasPermission } = usePermissions()
const { isModuleEnabled } = useOrganizationModules()

const {
  frontendOnly,
  materials,
  recentEntries,
  returnsState,
  actionsState,
  scannerActions,
  isSubmitting,
  isLookingUp,
  lastError,
  scannerContext,
  damagesContext,
  canReportDamage,
  openActionsFor,
  loadActions,
  loadOpenItems,
  loadReturns,
  loadDamages,
  lookupByCode,
  assignQrCode,
  submitReturn,
  reportDamage,
  correctReturn,
  undoReturn,
  undoDamage,
} = useMaterialReturn()

// Die Kamera startet von selbst und darf deshalb nur laufen, wo der Scanner auch sichtbar ist
const isMobile = useMediaQuery('(max-width: 767px)')
const accessible = useOrganizationAccessible()

/** Dauer der Schließanimation; vorher würde der Zurück-Schritt des alten Sheets das neue treffen */
const SHEET_CLOSE_MS = 250
/** Länger als üblich, damit „Rückgängig“ beim Einräumen noch erreichbar ist */
const UNDO_TOAST_MS = 6000

const itemSheetRef = ref<InstanceType<typeof ScannerItemSheet> | null>(null)
const itemSheetOpen = ref(false)
const selectedMaterial = ref<ReturnableMaterial | null>(null)
const selectedEntry = ref<MaterialReturnRecord | null>(null)
const selectedActionId = ref<string | null>(null)
const isLoadingEntry = ref(false)
let entryTicket = 0

const codeSheetOpen = ref(false)
const codeInput = ref('')
const codeError = ref('')

const openItemsSheetOpen = ref(false)
const openItemsActionId = ref<string | null>(null)

const photoPreviewOpen = ref(false)

const correctionModalOpen = ref(false)
const correctionTarget = ref<MaterialReturnRecord | null>(null)
const correctionReason = ref('')
const correctionStatus = ref<ReturnStatusOption>('Im Lager')
const correctionQuantity = ref('')
const correctionNote = ref('')

const qrModalOpen = ref(false)
const qrInput = ref('')

const scannerDisabled = computed(() => !frontendOnly && !isModuleEnabled('scanner'))
const canAssignQr = computed(() => !frontendOnly && hasPermission('QRCode.assign'))
const isPaused = computed(() =>
  itemSheetOpen.value || codeSheetOpen.value || correctionModalOpen.value
  || qrModalOpen.value || openItemsSheetOpen.value || photoPreviewOpen.value || isLookingUp.value,
)

const liveActionId = computed(() => {
  const param = route.query.actionId
  return typeof param === 'string' && isBigIntId(param) ? param : undefined
})

const sheetTitle = computed(() => selectedEntry.value?.materialName ?? selectedMaterial.value?.name ?? 'Material')
/** Ein Eintrag aus „Zuletzt“, der die Rückgabe schon zeigt */
const isReturnedEntry = computed(() => Boolean(selectedEntry.value && !selectedEntry.value.reportedOnly))
const actionOptions = computed(() =>
  selectedMaterial.value && !isReturnedEntry.value ? openActionsFor(selectedMaterial.value) : [],
)
const sheetAction = computed<LiveScannerAction | null>(() => {
  if (isReturnedEntry.value) {
    return scannerActions.value.find(action => action.id === selectedEntry.value?.actionId) ?? null
  }
  const preferredId = selectedActionId.value ?? liveActionId.value
  return actionOptions.value.find(action => action.id === preferredId) ?? actionOptions.value[0] ?? null
})
const openItemsAction = computed(() => scannerActions.value.find(action => action.id === openItemsActionId.value) ?? null)
const canReturn = computed(() =>
  !isReturnedEntry.value && (Boolean(sheetAction.value) || selectedMaterial.value?.status === 'Außer Haus'),
)
const canUndoEntry = computed(() => {
  const entry = selectedEntry.value
  return Boolean(entry && isOwnEntry(entry) && isReturnUndoable(entry))
})
/** Solange sich die Rückgabe zurücknehmen lässt, braucht es keine Korrektur */
const canCorrectEntry = computed(() => {
  const entry = selectedEntry.value
  if (canUndoEntry.value || frontendOnly || !entry || entry.reportedOnly || entry.correctedByReturnId || !entry.revision) return false
  return hasPermission('Material.edit') || isOwnEntry(entry)
})

const knownDamages = computed(() => (selectedMaterial.value?.knownDamages ?? []).map(damage => ({
  id: damage.id,
  status: damage.materialStatus,
  issueTags: damage.issueTags,
  note: damage.description,
})))

function isOwnEntry(entry: MaterialReturnRecord): boolean {
  return frontendOnly || Boolean(entry.returnedByUserId && entry.returnedByUserId === user.value.id)
}

function entryTime(entry: MaterialReturnRecord): string {
  const isToday = formatDateDe(entry.returnedAt) === formatDateDe(new Date())
  return isToday ? formatTimeShort(entry.returnedAt) : formatDateTimeShort(entry.returnedAt)
}

function entryMeta(entry: MaterialReturnRecord): string {
  return `${isOwnEntry(entry) ? 'Du' : entry.returnedBy} · ${entryTime(entry)}`
}

function entryDescription(entry: MaterialReturnRecord): string {
  const kind = entry.correctedByReturnId
    ? 'Korrigiert'
    : entry.reportedOnly
      ? 'Nur gemeldet'
      : entry.status !== 'Im Lager' ? 'Mangel' : ''
  return [isOwnEntry(entry) ? 'Du' : entry.returnedBy, kind, entryTime(entry)].filter(Boolean).join(' · ')
}

function waitForSheetClose() {
  return new Promise(resolve => setTimeout(resolve, SHEET_CLOSE_MS))
}

function openMaterial(material: ReturnableMaterial) {
  entryTicket += 1
  selectedEntry.value = null
  selectedMaterial.value = material
  selectedActionId.value = null
  isLoadingEntry.value = false
  itemSheetOpen.value = true
}

/** Liefert den Hinweis für einen Code, der zu keinem Material führt. */
function lookupErrorText(rawCode: string): string {
  return lastError.value || `„${extractCodeFromQrPayload(rawCode).slice(0, 40)}“ nicht gefunden`
}

async function handleScan(rawCode: string) {
  if (!rawCode.trim() || isPaused.value) return
  const found = await lookupByCode(rawCode)
  if (found) openMaterial(found)
  else toast.warning(lookupErrorText(rawCode))
}

function openCodeSheet() {
  codeInput.value = ''
  codeError.value = ''
  codeSheetOpen.value = true
}

async function submitCode() {
  const code = codeInput.value.trim()
  if (!code || isLookingUp.value) return
  codeError.value = ''
  const found = await lookupByCode(code)
  if (!codeSheetOpen.value) return
  if (!found) {
    codeError.value = lookupErrorText(code)
    return
  }
  codeSheetOpen.value = false
  await waitForSheetClose()
  openMaterial(found)
}

/** Der Eintrag kennt weder Lagerort noch aktuellen Zustand, beides kommt mit dem Material nach. */
async function openEntry(entry: MaterialReturnRecord) {
  const ticket = ++entryTicket
  selectedEntry.value = entry
  selectedMaterial.value = null
  selectedActionId.value = null
  itemSheetOpen.value = true

  if (frontendOnly) {
    selectedMaterial.value = materials.value.find(item => item.id === entry.materialId) ?? null
    return
  }
  const code = entry.qrCode || entry.inventoryNumber
  if (!code) return
  isLoadingEntry.value = true
  const found = await lookupByCode(code)
  if (ticket !== entryTicket) return
  // Ein Code kann inzwischen an einem anderen Material hängen
  selectedMaterial.value = found?.id === entry.materialId ? found : null
  isLoadingEntry.value = false
}

function openOpenItems(action: LiveScannerAction) {
  openItemsActionId.value = action.id
  openItemsSheetOpen.value = true
}

async function saveReturn(issue?: ScannerIssueInput) {
  const material = selectedMaterial.value
  if (!material || isSubmitting.value) return
  try {
    const { record, action } = await submitReturn({
      materialId: material.id,
      materialRevision: material.revision,
      actionId: sheetAction.value?.id,
      status: issue?.type.status ?? 'Im Lager',
      returnedQuantity: issue ? undefined : material.targetQuantity ?? material.quantity,
      issueTags: issue?.type.issueTags ?? [],
      note: issue?.note ?? '',
      photoFile: issue?.photoFile,
      photoPreviewUrl: issue?.photoPreviewUrl,
      returnedBy: fullName.value,
      clientTimestamp: new Date().toISOString(),
    })
    itemSheetRef.value?.releasePhoto()
    itemSheetOpen.value = false
    toast.success(issue ? 'Zurück und gemeldet' : `${material.name} ist zurück`, {
      description: returnProgressText(action),
      duration: UNDO_TOAST_MS,
      action: { label: 'Rückgängig', onClick: () => void revertReturn(record) },
    })
  }
  catch (error) {
    toast.error(error instanceof Error ? error.message : 'Rückgabe konnte nicht gespeichert werden.')
  }
}

async function saveReport(issue: ScannerIssueInput) {
  const material = selectedMaterial.value
  if (!material || isSubmitting.value) return
  try {
    const report = await reportDamage({
      material,
      actionId: sheetAction.value?.id,
      status: issue.type.status,
      issueTags: issue.type.issueTags,
      note: issue.note,
      photoFile: issue.photoFile,
      photoPreviewUrl: issue.photoPreviewUrl,
    })
    itemSheetRef.value?.releasePhoto()
    itemSheetOpen.value = false
    toast.success('Mangel gemeldet', {
      duration: UNDO_TOAST_MS,
      action: { label: 'Rückgängig', onClick: () => void revertReport(report) },
    })
  }
  catch (error) {
    toast.error(error instanceof Error ? error.message : 'Der Mangel konnte nicht gemeldet werden.')
  }
}

async function revertReturn(entry: MaterialReturnRecord) {
  if (isSubmitting.value) return
  try {
    const { isAway, action } = await undoReturn(entry)
    itemSheetOpen.value = false
    toast.success(isAway ? `${entry.materialName} ist wieder unterwegs` : 'Rückgabe zurückgenommen', {
      description: returnProgressText(action),
    })
  }
  catch (error) {
    toast.error(error instanceof Error ? error.message : 'Die Rückgabe konnte nicht rückgängig gemacht werden.')
  }
}

async function revertReport(report: ReportedDamage) {
  if (isSubmitting.value) return
  try {
    await undoDamage(report)
    toast.success('Meldung zurückgenommen')
  }
  catch (error) {
    toast.error(error instanceof Error ? error.message : 'Die Meldung konnte nicht zurückgenommen werden.')
  }
}

async function openCorrectionModal() {
  const entry = selectedEntry.value
  if (!entry) return
  correctionTarget.value = entry
  correctionReason.value = ''
  correctionStatus.value = entry.status
  correctionQuantity.value = entry.returnedQuantity !== undefined ? String(entry.returnedQuantity) : ''
  correctionNote.value = ''
  itemSheetOpen.value = false
  await waitForSheetClose()
  correctionModalOpen.value = true
}

async function submitCorrection() {
  const entry = correctionTarget.value
  if (!entry || !entry.revision || isSubmitting.value) return
  const reason = correctionReason.value.trim()
  if (!reason) {
    toast.error('Bitte gib einen Grund für die Korrektur an.')
    return
  }

  const parsedQty = String(correctionQuantity.value).trim()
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
    toast.success(`Rückgabe von ${entry.materialName} korrigiert`)
  }
  catch (error) {
    toast.error(error instanceof Error ? error.message : 'Korrektur konnte nicht gespeichert werden.')
  }
}

async function openQrModal() {
  if (!selectedMaterial.value) return
  qrInput.value = selectedMaterial.value.qrCode
  itemSheetOpen.value = false
  await waitForSheetClose()
  qrModalOpen.value = true
}

async function submitQrAssignment() {
  const material = selectedMaterial.value
  if (!material?.revision || isSubmitting.value) return
  try {
    const code = qrInput.value.trim()
    await assignQrCode(material.id, code || null, material.revision)
    qrModalOpen.value = false
    toast.success(code ? 'QR-Code zugeordnet' : 'QR-Code entfernt')
  }
  catch (error) {
    toast.error(error instanceof Error ? error.message : 'QR-Code konnte nicht gespeichert werden.')
  }
}

// Beim schnellen Weiterscannen läge der letzte Hinweis sonst über den Buttons des Sheets
watch([itemSheetOpen, codeSheetOpen, openItemsSheetOpen], (states) => {
  if (states.some(Boolean)) toast.dismiss()
})

async function loadHistory() {
  if (frontendOnly) return
  await Promise.all([
    scannerContext.value ? loadReturns(liveActionId.value) : undefined,
    scannerContext.value ? loadActions() : undefined,
    damagesContext.value ? loadDamages() : undefined,
  ])
}

watch(
  [() => scannerContext.value?.organizationId, () => damagesContext.value?.organizationId, liveActionId],
  () => { void loadHistory() },
)

watch(() => route.query.code, (code) => {
  if (typeof code === 'string') void handleScan(code)
})

onMounted(async () => {
  await loadHistory()
  if (typeof route.query.code === 'string') await handleScan(route.query.code)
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

    <div class="md:hidden">
      <PageHeader title="Scannen" mobile-variant="tonal">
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

        <div v-else class="-mx-1 flex flex-col gap-6 pb-4">
          <div class="flex flex-col gap-3">
            <ScannerCamera v-if="isMobile && accessible" :paused="isPaused" @scan="handleScan" />
            <Button type="button" variant="secondary" class="w-full" @click="openCodeSheet">
              Code eingeben
            </Button>
          </div>

          <section
            v-if="scannerActions.length || actionsState.status === 'error'"
            class="flex flex-col gap-2"
            aria-label="Offene Aktionen"
          >
            <div v-if="actionsState.status === 'error'" class="rounded-xl bg-secondary">
              <EmptyState compact title="Aktionen nicht geladen" :description="actionsState.error">
                <template #actions>
                  <Button variant="outline" size="sm" @click="loadActions">
                    <RefreshCw />
                    Erneut laden
                  </Button>
                </template>
              </EmptyState>
            </div>
            <ScannerActionCard
              v-for="action in scannerActions"
              :key="action.id"
              :action="action"
              @click="openOpenItems(action)"
            />
          </section>

          <section class="flex flex-col gap-2" aria-labelledby="scanner-recent-title">
            <div class="flex items-center justify-between gap-2">
              <h2 id="scanner-recent-title" class="text-sm font-medium leading-5 text-foreground">
                Zuletzt
              </h2>
              <span v-if="recentEntries.length" class="text-xs leading-4 tabular-nums text-muted-foreground">
                {{ recentEntries.length }}
              </span>
            </div>

            <div v-if="returnsState.status === 'error'" class="rounded-xl bg-secondary">
              <EmptyState compact title="Verlauf nicht geladen" :description="returnsState.error">
                <template #actions>
                  <Button variant="outline" size="sm" @click="loadHistory">
                    <RefreshCw />
                    Erneut laden
                  </Button>
                </template>
              </EmptyState>
            </div>

            <MobileListWrapper
              v-else-if="returnsState.status === 'loading' && !recentEntries.length"
              role="status"
              aria-label="Verlauf wird geladen"
            >
              <div v-for="index in 3" :key="index" class="flex h-15 items-center gap-3 bg-secondary p-3">
                <Skeleton class="size-9" />
                <Skeleton class="h-4 w-32" />
              </div>
            </MobileListWrapper>

            <MobileListWrapper v-else-if="recentEntries.length">
              <MobileListItem
                v-for="entry in recentEntries"
                :key="`${entry.reportedOnly ? 'damage' : 'return'}-${entry.id}`"
                type="chevron"
                :label="entry.materialName"
                :description="entryDescription(entry)"
                :muted="Boolean(entry.correctedByReturnId)"
                @click="openEntry(entry)"
              >
                <template #leading>
                  <MaterialIconWrapper
                    :icon="resolveMaterialIcon({ name: entry.materialName, category: 'sonstiges' })"
                    class="size-9 bg-background"
                  />
                </template>
              </MobileListItem>
            </MobileListWrapper>

            <div v-else class="rounded-xl bg-secondary">
              <EmptyState compact title="Noch nichts gescannt" description="Rückgaben erscheinen hier." />
            </div>
          </section>
        </div>
      </PageHeader>

      <MobileModal
        v-model:open="codeSheetOpen"
        title="Code eingeben"
        description="QR-Code oder Inventarnummer von Hand eingeben"
      >
        <form class="flex flex-col gap-3" @submit.prevent="submitCode">
          <div class="flex flex-col gap-1.5">
            <Input
              v-model="codeInput"
              placeholder="Code oder Inventarnummer"
              aria-label="Code oder Inventarnummer"
              autocomplete="off"
              autocapitalize="characters"
              enterkeyhint="go"
              :aria-invalid="Boolean(codeError) || undefined"
              :aria-describedby="codeError ? 'scanner-code-error' : undefined"
              @update:model-value="codeError = ''"
            />
            <p v-if="codeError" id="scanner-code-error" role="alert" class="text-xs leading-4 text-destructive">
              {{ codeError }}
            </p>
          </div>
          <Button type="submit" class="w-full" :disabled="isLookingUp || !codeInput.trim()">
            <Loader2 v-if="isLookingUp" class="animate-spin" />
            Öffnen
          </Button>
        </form>
      </MobileModal>

      <ScannerItemSheet
        ref="itemSheetRef"
        v-model:open="itemSheetOpen"
        :title="sheetTitle"
        :material="selectedMaterial"
        :entry="selectedEntry"
        :entry-meta="selectedEntry ? entryMeta(selectedEntry) : ''"
        :action="sheetAction"
        :action-options="actionOptions"
        :known-damages="knownDamages"
        :loading="isLoadingEntry"
        :submitting="isSubmitting"
        :can-return="canReturn"
        :can-report="canReportDamage"
        :can-assign-qr="canAssignQr"
        :can-correct="canCorrectEntry"
        :can-undo="canUndoEntry"
        @return="saveReturn()"
        @report="saveReport"
        @report-and-return="saveReturn"
        @view-photo="photoPreviewOpen = true"
        @assign-qr="openQrModal"
        @correct="openCorrectionModal"
        @undo="selectedEntry && revertReturn(selectedEntry)"
        @select-action="selectedActionId = $event"
      />

      <ScannerOpenItemsSheet
        v-model:open="openItemsSheetOpen"
        :action="openItemsAction"
        :load="loadOpenItems"
      />

      <AppModal
        v-model:open="correctionModalOpen"
        title="Rückgabe korrigieren"
        save-label="Speichern"
        :loading="isSubmitting"
        :disabled="!correctionReason.trim()"
        @save="submitCorrection"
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
        </form>
      </AppModal>

      <AppModal
        v-model:open="qrModalOpen"
        title="QR-Code zuordnen"
        save-label="Speichern"
        :loading="isSubmitting"
        @save="submitQrAssignment"
      >
        <form class="flex flex-col gap-1.5" @submit.prevent="submitQrAssignment">
          <Label for="assign-qr-code">QR-Code</Label>
          <Input
            id="assign-qr-code"
            v-model="qrInput"
            maxlength="100"
            placeholder="Leer lassen zum Entfernen"
          />
        </form>
      </AppModal>

      <PhotoPreviewDialog
        v-model:open="photoPreviewOpen"
        :src="selectedEntry?.photoPreviewUrl ?? null"
        :alt="`Angehängtes Foto zu ${sheetTitle}`"
        :title="selectedEntry?.photoName || sheetTitle"
        :meta="selectedEntry ? `${sheetTitle} · ${entryMeta(selectedEntry)}` : undefined"
        :description="selectedEntry?.note || undefined"
      />
    </div>
  </div>
</template>
