<script setup lang="ts">
import type { Component } from 'vue'
import { Camera, CircleCheck, Loader2, MapPin, QrCode, X } from '@lucide/vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import MobileListItem from '@/components/common/MobileListItem.vue'
import MobileListWrapper from '@/components/common/MobileListWrapper.vue'
import MobileModal from '@/components/common/MobileModal.vue'
import MaterialIconWrapper from '@/components/material/MaterialIconWrapper.vue'
import { resolveMaterialIcon } from '@/components/material/materialConfig'
import ScannerActionIcon from '@/components/scanner/ScannerActionIcon.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import {
  RETURN_ISSUE_TAG_LABELS,
  type MaterialReturnRecord,
  type ReturnableMaterial,
} from '@/composables/useMaterialReturn'
import { compressImageToWebP, IMAGE_COMPRESSION_PRESETS } from '@/lib/imageCompression'
import { openItemsText, type LiveScannerAction, type ReturnIssueTag } from '@/lib/scannerDamagesModel'
import { getIssueDisplay, SCANNER_ISSUE_TYPES, type ScannerIssueType } from '@/lib/scannerIssues'

export interface ScannerIssueInput {
  type: ScannerIssueType
  note: string
  photoFile: File | null
  photoPreviewUrl: string | null
}

export interface ScannerKnownDamage {
  id: string
  status: string
  issueTags: ReturnIssueTag[]
  note: string
}

interface DetailRow {
  key: string
  icon?: Component
  action?: LiveScannerAction
  label: string
  description: string
  onClick?: () => void
}

const props = withDefaults(defineProps<{
  title: string
  /** `null`, solange das Material zu einem Eintrag noch geladen wird */
  material: ReturnableMaterial | null
  /** Gesetzt, wenn das Sheet aus „Zuletzt“ geöffnet wurde */
  entry?: MaterialReturnRecord | null
  /** Wer und wann, z. B. „Du · 14:32“ */
  entryMeta?: string
  /** Aktion, für die zurückgegeben wird oder wurde */
  action?: LiveScannerAction | null
  /** Ab zwei Aktionen lässt sich die Aktion ändern */
  actionOptions?: LiveScannerAction[]
  knownDamages?: ScannerKnownDamage[]
  loading?: boolean
  submitting?: boolean
  canReturn?: boolean
  canReport?: boolean
  canAssignQr?: boolean
  canCorrect?: boolean
  canUndo?: boolean
}>(), {
  entry: null,
  entryMeta: '',
  action: null,
  actionOptions: () => [],
  knownDamages: () => [],
  loading: false,
  submitting: false,
  canReturn: false,
  canReport: false,
  canAssignQr: false,
  canCorrect: false,
  canUndo: false,
})

const emit = defineEmits<{
  'return': []
  'report': [issue: ScannerIssueInput]
  'report-and-return': [issue: ScannerIssueInput]
  'view-photo': []
  'assign-qr': []
  'correct': []
  'undo': []
  'select-action': [actionId: string]
}>()

const open = defineModel<boolean>('open', { required: true })

const MAX_NOTE_LENGTH = 2000

const step = ref<'details' | 'issue' | 'action'>('details')
const issueType = ref<ScannerIssueType | null>(null)
const note = ref('')
const photoInputRef = ref<HTMLInputElement | null>(null)
const photoFile = ref<File | null>(null)
const photoPreviewUrl = ref<string | null>(null)

// Ohne Recht auf Meldungen lässt sich der Zustand noch zusammen mit der Rückgabe festhalten
const canOpenIssue = computed(() => Boolean(props.material) && (props.canReport || props.canReturn))

/** Unterwegs ist Material auch mit Status „Im Lager“, wenn es bei einer Aktion noch offen ist */
const isAway = computed(() => props.material?.status === 'Außer Haus'
  || (props.canReturn && props.material?.status === 'Im Lager'))

const sheetTitle = computed(() => {
  if (step.value === 'issue') return `Mangel an ${props.title}`
  return step.value === 'action' ? 'Aktion wählen' : props.title
})

/** Bis das Material geladen ist, bestimmt wie in „Zuletzt“ nur der Name das Icon */
const materialIcon = computed(() =>
  resolveMaterialIcon(props.material ?? { name: props.title, category: 'sonstiges' }),
)

const sheetDescription = computed(() => {
  if (step.value === 'issue') return 'Art des Mangels wählen und melden'
  return step.value === 'action'
    ? 'Aktion wählen, für die das Material zurückgegeben wird'
    : 'Material zurückgeben oder Mangel melden'
})

function selectAction(actionId: string) {
  emit('select-action', actionId)
  step.value = 'details'
}

/** Die Notiz beginnt mit den Schlagworten, die schon als Art in der Zeile stehen */
function stripTags(text: string, tags: ReturnIssueTag[]): string {
  const prefix = tags.map(tag => RETURN_ISSUE_TAG_LABELS[tag]).join(', ')
  if (!prefix || !text.startsWith(prefix)) return text
  return text.slice(prefix.length).replace(/^ · /, '')
}

function issueRow(key: string, status: string, tags: ReturnIssueTag[], text: string, fallback: string): DetailRow {
  const { label, icon } = getIssueDisplay(status, tags)
  const message = stripTags(text, tags)
  return { key, icon, label: message || label, description: message ? label : fallback }
}

const rows = computed<DetailRow[]>(() => {
  const list: DetailRow[] = []
  const { material, entry } = props

  if (material) {
    list.push({
      key: 'location',
      icon: MapPin,
      label: material.location || 'Kein Lagerort',
      description: entry || isAway.value ? 'Lagerort' : material.status,
    })
  }

  if (props.action) {
    const canChange = props.actionOptions.length > 1
    list.push({
      key: 'action',
      action: props.action,
      label: props.action.title,
      description: canChange ? 'Aktion ändern' : 'Aktion',
      onClick: canChange ? () => { step.value = 'action' } : undefined,
    })
  }

  if (entry) {
    list.push({
      key: 'entry',
      icon: CircleCheck,
      label: props.entryMeta,
      description: entry.reportedOnly ? 'Gemeldet' : 'Zurückgegeben',
    })
    if (entry.status !== 'Im Lager') {
      list.push(issueRow('issue', entry.status, entry.issueTags, entry.note, 'Mangel'))
    }
    if (entry.photoPreviewUrl) {
      list.push({ key: 'photo', icon: Camera, label: '1 Foto', description: 'Ansehen', onClick: () => emit('view-photo') })
    }
  }
  else {
    for (const damage of props.knownDamages) {
      const row = issueRow(`damage-${damage.id}`, damage.status, damage.issueTags, damage.note, 'Bekannter Schaden')
      list.push({ ...row, description: 'Bekannter Schaden' })
    }
    if (material && props.canAssignQr) {
      list.push({
        key: 'qr',
        icon: QrCode,
        label: material.qrCode,
        description: 'QR-Code zuordnen',
        onClick: () => emit('assign-qr'),
      })
    }
  }
  return list
})

function removePhoto() {
  if (photoPreviewUrl.value) URL.revokeObjectURL(photoPreviewUrl.value)
  photoPreviewUrl.value = null
  photoFile.value = null
}

function reset() {
  step.value = 'details'
  issueType.value = null
  note.value = ''
  removePhoto()
}

async function handlePhotoSelected(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    const compressed = await compressImageToWebP(file, IMAGE_COMPRESSION_PRESETS.damage)
    removePhoto()
    photoFile.value = compressed
    photoPreviewUrl.value = URL.createObjectURL(compressed)
  }
  catch {
    toast.error('Das Foto konnte nicht gelesen werden.')
  }
}

function submitIssue(andReturn: boolean) {
  if (!issueType.value) return
  const issue: ScannerIssueInput = {
    type: issueType.value,
    note: note.value.trim(),
    photoFile: photoFile.value,
    photoPreviewUrl: photoPreviewUrl.value,
  }
  if (andReturn) emit('report-and-return', issue)
  else emit('report', issue)
}

/** Nach dem Speichern gehört die Vorschau dem Eintrag und darf hier nicht freigegeben werden */
function releasePhoto() {
  photoPreviewUrl.value = null
  photoFile.value = null
}
defineExpose({ releasePhoto })

/** Fokus aufs Sheet statt auf den ersten Button, der sonst wie ausgewählt aussieht */
function focusSheet(event: Event) {
  event.preventDefault()
  ;(event.target as HTMLElement | null)?.focus()
}

// Erst beim Öffnen zurücksetzen, sonst springt der Inhalt während des Schließens
watch(open, (isOpen) => { if (isOpen) reset() })
onBeforeUnmount(removePhoto)
</script>

<template>
  <MobileModal
    v-model:open="open"
    :title="sheetTitle"
    :description="sheetDescription"
    :show-back="step !== 'details'"
    @back="step = 'details'"
    @open-auto-focus="focusSheet"
  >
    <template #title-leading>
      <MaterialIconWrapper :icon="materialIcon" class="size-9" aria-hidden="true" />
    </template>

    <div v-if="step === 'details'" class="flex flex-col gap-4">
      <MobileListWrapper>
        <div
          v-if="props.loading"
          class="flex h-15 items-center gap-3 bg-secondary p-3"
          role="status"
          aria-label="Material wird geladen"
        >
          <Skeleton class="size-9" />
          <Skeleton class="h-4 w-28" />
        </div>
        <MobileListItem
          v-for="row in rows"
          :key="row.key"
          :label="row.label"
          :description="row.description"
          :type="row.onClick ? 'chevron' : 'default'"
          wrap-label
          @click="row.onClick?.()"
        >
          <template #leading>
            <ScannerActionIcon v-if="row.action" :icon="row.action.icon" :color="row.action.color" />
            <span
              v-else
              class="flex size-9 shrink-0 items-center justify-center rounded-md bg-background"
              aria-hidden="true"
            >
              <component :is="row.icon" class="size-[18px]" />
            </span>
          </template>
        </MobileListItem>
      </MobileListWrapper>

      <div class="flex flex-col gap-2 empty:hidden">
        <Button
          v-if="props.canUndo"
          type="button"
          variant="secondary"
          class="w-full"
          :disabled="props.submitting"
          @click="emit('undo')"
        >
          <Loader2 v-if="props.submitting" class="animate-spin" />
          Rückgabe rückgängig
        </Button>
        <Button
          v-if="props.canCorrect"
          type="button"
          variant="secondary"
          class="w-full"
          :disabled="props.submitting"
          @click="emit('correct')"
        >
          Rückgabe korrigieren
        </Button>
        <Button
          v-if="canOpenIssue"
          type="button"
          :variant="props.canReturn ? 'secondary' : 'default'"
          class="w-full"
          :disabled="props.submitting"
          @click="step = 'issue'"
        >
          Mangel melden
        </Button>
        <Button
          v-if="props.canReturn"
          type="button"
          class="w-full"
          :disabled="props.submitting"
          @click="emit('return')"
        >
          <Loader2 v-if="props.submitting" class="animate-spin" />
          Zurückgeben
        </Button>
      </div>
    </div>

    <MobileListWrapper v-else-if="step === 'action'" class="shrink-0">
      <MobileListItem
        v-for="option in props.actionOptions"
        :key="option.id"
        :label="option.title"
        :description="option.id === props.action?.id ? 'Ausgewählt' : openItemsText(option)"
        :aria-current="option.id === props.action?.id || undefined"
        detailed
        interactive
        @click="selectAction(option.id)"
      >
        <template #leading>
          <ScannerActionIcon :icon="option.icon" :color="option.color" />
        </template>
      </MobileListItem>
    </MobileListWrapper>

    <div v-else class="flex flex-col gap-4">
      <div
        role="group"
        aria-label="Art des Mangels"
        class="grid grid-cols-2 gap-2"
      >
        <Button
          v-for="type in SCANNER_ISSUE_TYPES"
          :key="type.status"
          type="button"
          :variant="issueType?.status === type.status ? 'default' : 'secondary'"
          :aria-pressed="issueType?.status === type.status"
          @click="issueType = type"
        >
          <component :is="type.icon" />
          {{ type.label }}
        </Button>
      </div>

      <template v-if="issueType">
        <div class="flex flex-col gap-2">
          <div class="flex items-center gap-2">
            <Input
              v-model="note"
              :maxlength="MAX_NOTE_LENGTH"
              placeholder="Nachricht (optional)"
              aria-label="Nachricht (optional)"
              autocomplete="off"
              enterkeyhint="done"
              class="flex-1"
            />
            <template v-if="props.canReport">
              <input
                ref="photoInputRef"
                type="file"
                accept="image/*"
                capture="environment"
                class="hidden"
                @change="handlePhotoSelected"
              >
              <Button
                type="button"
                variant="secondary"
                size="icon"
                :aria-label="photoFile ? 'Foto ersetzen' : 'Foto aufnehmen'"
                @click="photoInputRef?.click()"
              >
                <Camera />
              </Button>
            </template>
          </div>

          <MobileListWrapper v-if="photoPreviewUrl">
            <MobileListItem label="1 Foto" detailed>
              <template #leading>
                <img
                  :src="photoPreviewUrl"
                  alt="Vorschau des Fotos"
                  class="size-9 shrink-0 rounded-md object-cover"
                >
              </template>
              <template #trailing>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Foto entfernen"
                  @click="removePhoto"
                >
                  <X class="size-4" />
                </Button>
              </template>
            </MobileListItem>
          </MobileListWrapper>
        </div>

        <div class="flex flex-col gap-2">
          <Button
            v-if="props.canReport"
            type="button"
            :variant="props.canReturn ? 'secondary' : 'default'"
            class="w-full"
            :disabled="props.submitting"
            @click="submitIssue(false)"
          >
            {{ props.canReturn ? 'Nur melden' : 'Melden' }}
          </Button>
          <Button
            v-if="props.canReturn"
            type="button"
            class="w-full"
            :disabled="props.submitting"
            @click="submitIssue(true)"
          >
            <Loader2 v-if="props.submitting" class="animate-spin" />
            Melden & zurückgeben
          </Button>
        </div>
      </template>
    </div>
  </MobileModal>
</template>
