<script setup lang="ts">
import {
  AlertTriangle,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Droplets,
  HelpCircle,
  Loader2,
  Mic,
  MicOff,
  PackageX,
  X,
} from '@lucide/vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import QuantityStepper from '@/components/common/QuantityStepper.vue'
import MaterialIconWrapper from '@/components/material/MaterialIconWrapper.vue'
import MaterialStatusBadge from '@/components/material/MaterialStatusBadge.vue'
import { resolveMaterialIcon } from '@/components/material/materialConfig'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer'
import { Separator } from '@/components/ui/separator'
import { Textarea } from '@/components/ui/textarea'
import {
  RETURN_ISSUE_TAG_LABELS,
  type MaterialReturnPayload,
  type ReturnIssueTag,
  type ReturnStatusOption,
  type ReturnableMaterial,
} from '@/composables/useMaterialReturn'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { compressImageToWebP, IMAGE_COMPRESSION_PRESETS } from '@/lib/imageCompression'

interface SpeechRecognitionEventLike {
  results: ArrayLike<{
    isFinal: boolean
    0: { transcript: string }
  }>
}

interface SpeechRecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike

const props = withDefaults(defineProps<{
  material: ReturnableMaterial | null
  actionId?: string
  isSubmitting?: boolean
}>(), {
  actionId: undefined,
  isSubmitting: false,
})

const emit = defineEmits<{
  submit: [payload: MaterialReturnPayload]
}>()

const open = defineModel<boolean>('open', { default: false })

const { currentUser } = useCurrentUser()

const selectedStatus = ref<ReturnStatusOption | null>(null)
const selectedTags = ref<ReturnIssueTag[]>([])
const note = ref('')
const returnedQuantity = ref(1)
const checkedChildIds = ref<number[]>([])
const showChildrenList = ref(false)

const photoInputRef = ref<HTMLInputElement | null>(null)
const photoFile = ref<File | null>(null)
const photoPreviewUrl = ref<string | null>(null)

const isSpeechSupported = ref(false)
const isListening = ref(false)
const speechError = ref<string | null>(null)
let recognition: SpeechRecognitionLike | null = null
let noteBeforeSpeech = ''

const problemOptions: Array<{
  status: ReturnStatusOption
  label: string
  icon: typeof AlertTriangle
  defaultTag?: ReturnIssueTag
}> = [
  { status: 'Beschädigt', label: 'Beschädigt', icon: AlertTriangle, defaultTag: 'riss_bruch' },
  { status: 'Defekt', label: 'Defekt', icon: PackageX, defaultTag: 'funktion_defekt' },
  { status: 'Überprüfen', label: 'Fehlt / Prüfen', icon: HelpCircle, defaultTag: 'teil_fehlt' },
  { status: 'Leer', label: 'Leer / Alle', icon: Droplets, defaultTag: 'leer' },
]

const availableTags: ReturnIssueTag[] = [
  'riss_bruch',
  'teil_fehlt',
  'funktion_defekt',
  'verschmutzt',
  'leer',
]

const isIssueExpanded = computed(() =>
  Boolean(selectedStatus.value && selectedStatus.value !== 'Im Lager'),
)

const hasQuantityControl = computed(() => {
  if (!props.material) return false
  return Boolean((props.material.targetQuantity && props.material.targetQuantity > 1) || props.material.quantity > 1)
})

const missingChildIds = computed(() => {
  const children = props.material?.children ?? []
  return children
    .filter(child => !checkedChildIds.value.includes(child.id))
    .map(child => child.id)
})

const canSubmitIssue = computed(() => Boolean(selectedStatus.value && selectedStatus.value !== 'Im Lager'))

const currentUserName = computed(() => currentUser.value?.name || 'Aktueller User')

function getSpeechConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor
    webkitSpeechRecognition?: SpeechRecognitionConstructor
  }
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null
}

function stopSpeech() {
  if (recognition && isListening.value) {
    try {
      recognition.stop()
    }
    catch {
      // ignore
    }
  }
  isListening.value = false
}

function revokePhotoPreview() {
  if (photoPreviewUrl.value && photoPreviewUrl.value.startsWith('blob:')) {
    URL.revokeObjectURL(photoPreviewUrl.value)
  }
  photoPreviewUrl.value = null
  photoFile.value = null
}

function resetForm(material: ReturnableMaterial | null) {
  stopSpeech()
  revokePhotoPreview()
  selectedStatus.value = null
  selectedTags.value = []
  note.value = ''
  speechError.value = null
  showChildrenList.value = false

  if (material) {
    returnedQuantity.value = material.targetQuantity ?? material.quantity
    checkedChildIds.value = (material.children ?? []).map(child => child.id)
  }
  else {
    returnedQuantity.value = 1
    checkedChildIds.value = []
  }
}

watch(
  () => [open.value, props.material?.id] as const,
  ([isOpen]) => {
    if (isOpen) {
      isSpeechSupported.value = Boolean(getSpeechConstructor())
      resetForm(props.material)
    }
    else {
      stopSpeech()
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  stopSpeech()
  revokePhotoPreview()
})

function selectProblem(status: ReturnStatusOption, defaultTag?: ReturnIssueTag) {
  selectedStatus.value = status
  if (defaultTag && !selectedTags.value.includes(defaultTag)) {
    selectedTags.value = [defaultTag]
  }
}

function toggleTag(tag: ReturnIssueTag) {
  if (selectedTags.value.includes(tag)) {
    selectedTags.value = selectedTags.value.filter(entry => entry !== tag)
  }
  else {
    selectedTags.value = [...selectedTags.value, tag]
  }
}

function toggleChild(childId: number, checked: boolean | 'indeterminate') {
  if (checked === true) {
    if (!checkedChildIds.value.includes(childId)) {
      checkedChildIds.value = [...checkedChildIds.value, childId]
    }
  }
  else {
    checkedChildIds.value = checkedChildIds.value.filter(id => id !== childId)
  }

  if (missingChildIds.value.length > 0 && !selectedStatus.value) {
    selectedStatus.value = 'Überprüfen'
    if (!selectedTags.value.includes('teil_fehlt')) {
      selectedTags.value = [...selectedTags.value, 'teil_fehlt']
    }
  }
}

function triggerPhotoInput() {
  photoInputRef.value?.click()
}

async function onPhotoSelected(event: Event) {
  const input = event.target as HTMLInputElement
  const rawFile = input.files?.[0]
  input.value = ''
  if (!rawFile) return

  const file = await compressImageToWebP(rawFile, IMAGE_COMPRESSION_PRESETS.damage)
  revokePhotoPreview()
  photoFile.value = file
  photoPreviewUrl.value = URL.createObjectURL(file)
}

function toggleSpeech() {
  speechError.value = null
  const SpeechCtor = getSpeechConstructor()
  if (!SpeechCtor) {
    speechError.value = 'Spracheingabe wird in diesem Browser nicht unterstützt. Nutze einfach das Mikrofon deiner Handy-Tastatur.'
    return
  }

  if (isListening.value) {
    stopSpeech()
    return
  }

  try {
    recognition = new SpeechCtor()
    recognition.lang = 'de-DE'
    recognition.continuous = false
    recognition.interimResults = true
    noteBeforeSpeech = note.value.trim()

    recognition.onresult = (event) => {
      let transcript = ''
      for (let i = 0; i < event.results.length; i += 1) {
        const result = event.results[i]
        if (result?.[0]?.transcript) {
          transcript += result[0].transcript
        }
      }
      const cleaned = transcript.trim()
      note.value = noteBeforeSpeech ? `${noteBeforeSpeech} ${cleaned}` : cleaned
    }

    recognition.onerror = (event) => {
      if (event.error === 'not-allowed') {
        speechError.value = 'Mikrofon-Zugriff wurde blockiert.'
      }
      else if (event.error !== 'no-speech' && event.error !== 'aborted') {
        speechError.value = 'Spracheingabe konnte nicht gestartet werden.'
      }
      isListening.value = false
    }

    recognition.onend = () => {
      isListening.value = false
    }

    isListening.value = true
    recognition.start()
  }
  catch {
    isListening.value = false
    speechError.value = 'Spracheingabe konnte nicht gestartet werden.'
  }
}

function submitAsOkay() {
  if (!props.material) return
  stopSpeech()

  emit('submit', {
    materialId: props.material.id,
    actionId: props.actionId,
    status: 'Im Lager',
    returnedQuantity: props.material.targetQuantity ?? props.material.quantity,
    issueTags: [],
    note: '',
    missingChildIds: [],
    returnedBy: currentUserName.value,
    clientTimestamp: new Date().toISOString(),
  })
}

function submitWithIssue() {
  if (!props.material || !selectedStatus.value) return
  stopSpeech()

  const submittedPhotoFile = photoFile.value
  const submittedPhotoPreviewUrl = photoPreviewUrl.value
  // Besitz der Blob-URL geht an den Rückgabe-Eintrag über, damit das Foto im Logbuch sichtbar bleibt
  photoFile.value = null
  photoPreviewUrl.value = null

  emit('submit', {
    materialId: props.material.id,
    actionId: props.actionId,
    status: selectedStatus.value,
    returnedQuantity: hasQuantityControl.value ? returnedQuantity.value : undefined,
    issueTags: [...selectedTags.value],
    note: note.value.trim(),
    missingChildIds: missingChildIds.value,
    photoFile: submittedPhotoFile,
    photoPreviewUrl: submittedPhotoPreviewUrl,
    returnedBy: currentUserName.value,
    clientTimestamp: new Date().toISOString(),
  })
}
</script>

<template>
  <Drawer v-model:open="open">
    <DrawerContent class="max-h-[92svh]">
      <div v-if="props.material" class="mx-auto flex w-full max-w-lg flex-col overflow-hidden">
        <DrawerHeader class="text-left">
          <div class="flex items-start gap-3">
            <MaterialIconWrapper
              :icon="resolveMaterialIcon(props.material)"
              class="size-11"
            />
            <div class="min-w-0 flex-1">
              <DrawerTitle class="truncate text-lg leading-tight">
                {{ props.material.name }}
              </DrawerTitle>
              <DrawerDescription class="mt-1 flex flex-wrap items-center gap-2 text-xs">
                <span v-if="props.material.inventoryNumber" class="font-mono text-foreground">
                  {{ props.material.inventoryNumber }}
                </span>
                <span>{{ props.material.location }}</span>
                <MaterialStatusBadge :status="props.material.status" />
              </DrawerDescription>
            </div>
          </div>

          <p
            v-if="props.material.nextBooking"
            class="mt-2 rounded-md bg-muted px-2.5 py-1.5 text-xs text-muted-foreground"
          >
            Aktuell bei:
            <span class="font-medium text-foreground">{{ props.material.nextBooking.actionName }}</span>
            ({{ props.material.nextBooking.dateRange }})
          </p>
        </DrawerHeader>

        <div class="flex flex-1 flex-col gap-4 overflow-y-auto px-4 pb-2">
          <!-- Kisten-Inhalt -->
          <div
            v-if="props.material.children?.length"
            class="rounded-lg border border-border bg-muted/40"
          >
            <button
              type="button"
              class="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2.5 text-left text-sm"
              @click="showChildrenList = !showChildrenList"
            >
              <span class="font-medium text-foreground">
                Kisten-Inhalt prüfen ({{ checkedChildIds.length }}/{{ props.material.children.length }} vollständig)
              </span>
              <ChevronUp v-if="showChildrenList" class="size-4 shrink-0 text-muted-foreground" />
              <ChevronDown v-else class="size-4 shrink-0 text-muted-foreground" />
            </button>

            <div v-if="showChildrenList" class="flex flex-col gap-2 border-t border-border px-3 py-2.5">
              <label
                v-for="child in props.material.children"
                :key="child.id"
                class="flex cursor-pointer items-center gap-2.5 text-sm"
              >
                <Checkbox
                  :model-value="checkedChildIds.includes(child.id)"
                  @update:model-value="toggleChild(child.id, $event)"
                />
                <span class="min-w-0 flex-1 truncate">{{ child.name }}</span>
                <span v-if="child.quantity > 1" class="text-xs text-muted-foreground tabular-nums">
                  {{ child.quantity }}x
                </span>
              </label>
            </div>
          </div>

          <!-- Primärer 1-Tap-Weg -->
          <div v-if="!isIssueExpanded" class="flex flex-col gap-3">
            <Button
              size="lg"
              class="h-12 w-full text-base"
              :disabled="props.isSubmitting"
              @click="submitAsOkay"
            >
              <Loader2 v-if="props.isSubmitting" class="size-4 animate-spin" />
              <Check v-else class="size-5" />
              Alles okay — ins Lager
            </Button>

            <div class="flex items-center gap-2 text-xs text-muted-foreground">
              <Separator class="flex-1" />
              <span>oder Problem melden</span>
              <Separator class="flex-1" />
            </div>

            <div class="grid grid-cols-2 gap-2">
              <Button
                v-for="option in problemOptions"
                :key="option.status"
                type="button"
                variant="outline"
                class="h-12 justify-start gap-2"
                @click="selectProblem(option.status, option.defaultTag)"
              >
                <component :is="option.icon" class="size-4 shrink-0 text-muted-foreground" />
                <span class="truncate">{{ option.label }}</span>
              </Button>
            </div>
          </div>

          <!-- Problem-Details (klappen nur bei Bedarf auf) -->
          <div v-else class="flex flex-col gap-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap gap-1.5">
                <Button
                  v-for="option in problemOptions"
                  :key="option.status"
                  type="button"
                  size="sm"
                  :variant="selectedStatus === option.status ? 'default' : 'outline'"
                  @click="selectProblem(option.status)"
                >
                  <component :is="option.icon" class="size-3.5" />
                  {{ option.label }}
                </Button>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                @click="selectedStatus = null"
              >
                Doch okay
              </Button>
            </div>

            <div
              v-if="hasQuantityControl && props.material.targetQuantity"
              class="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2"
            >
              <div>
                <p class="text-sm font-medium text-foreground">
                  Zurückgegebene Menge
                </p>
                <p class="text-xs text-muted-foreground">
                  Soll: {{ props.material.targetQuantity }} Stk.
                </p>
              </div>
              <QuantityStepper
                v-model="returnedQuantity"
                :min="0"
                :max="props.material.targetQuantity"
                aria-label="Zurückgegebene Menge"
                decrement-label="Menge verringern"
                increment-label="Menge erhöhen"
              />
            </div>

            <div class="flex flex-col gap-2">
              <span class="text-xs font-medium text-muted-foreground">Schnell-Tags</span>
              <div class="flex flex-wrap gap-2">
                <button
                  v-for="tag in availableTags"
                  :key="tag"
                  type="button"
                  class="relative cursor-pointer rounded-full before:absolute before:-inset-y-2 before:inset-x-0 before:content-[''] md:before:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  @click="toggleTag(tag)"
                >
                  <Badge
                    size="chip"
                    :variant="selectedTags.includes(tag) ? 'default' : 'outline'"
                  >
                    {{ RETURN_ISSUE_TAG_LABELS[tag] }}
                  </Badge>
                </button>
              </div>
            </div>

            <div class="flex flex-col gap-2">
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-medium text-muted-foreground">Notiz & Spracheingabe</span>
                <div class="flex items-center gap-1.5">
                  <input
                    ref="photoInputRef"
                    type="file"
                    accept="image/*"
                    capture="environment"
                    class="hidden"
                    @change="onPhotoSelected"
                  >
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    @click="triggerPhotoInput"
                  >
                    <Camera class="size-3.5" />
                    Foto
                  </Button>
                  <Button
                    type="button"
                    :variant="isListening ? 'destructive' : 'outline'"
                    size="sm"
                    :aria-label="isListening ? 'Spracheingabe stoppen' : 'Per Sprache diktieren'"
                    @click="toggleSpeech"
                  >
                    <MicOff v-if="isListening" class="size-3.5" />
                    <Mic v-else class="size-3.5" />
                    {{ isListening ? 'Stopp' : 'Diktieren' }}
                  </Button>
                </div>
              </div>

              <Textarea
                v-model="note"
                rows="3"
                placeholder="Kurz beschreiben oder reinsprechen, z. B. „Reißverschluss klemmt links“"
              />

              <p
                v-if="isListening"
                class="text-xs text-primary"
              >
                Höre zu … sprich einfach drauflos.
              </p>
              <p
                v-else-if="speechError"
                class="text-xs text-destructive"
              >
                {{ speechError }}
              </p>
              <p
                v-else-if="!isSpeechSupported"
                class="text-xs text-muted-foreground"
              >
                Tipp: Auf dem Handy kannst du auch direkt das Mikrofon deiner Tastatur nutzen.
              </p>

              <div
                v-if="photoPreviewUrl"
                class="relative mt-1 inline-flex w-fit items-center gap-2 rounded-lg border border-border bg-muted/40 p-1.5 pr-3"
              >
                <img
                  :src="photoPreviewUrl"
                  alt="Schadensfoto Vorschau"
                  class="size-12 rounded-md object-cover"
                >
                <span class="max-w-44 truncate text-xs text-muted-foreground">
                  {{ photoFile?.name || 'Foto angehängt' }}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  class="size-7"
                  aria-label="Foto entfernen"
                  @click="revokePhotoPreview"
                >
                  <X class="size-3.5" />
                </Button>
              </div>
            </div>
          </div>
        </div>

        <DrawerFooter class="pt-3">
          <Button
            v-if="isIssueExpanded"
            size="lg"
            class="h-12 w-full text-base"
            :disabled="!canSubmitIssue || props.isSubmitting"
            @click="submitWithIssue"
          >
            <Loader2 v-if="props.isSubmitting" class="size-4 animate-spin" />
            Melden & nächstes Teil
          </Button>
        </DrawerFooter>
      </div>
    </DrawerContent>
  </Drawer>
</template>
