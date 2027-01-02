<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ExternalLink } from '@lucide/vue'
import PlatformContentForm from '@/components/administration/PlatformContentForm.vue'
import LegalText from '@/components/legal/LegalText.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { editableLegalDocuments } from '@/lib/legalDocuments'
import { findLegalPlaceholders } from '@/lib/legalMarkup'
import {
  legalBodyMaxLength, normalizeLegalBody, platformContentApi, validLegalBody,
  type ProgramData, type StoredLegalDocument,
} from '@/services/platformContentApi'

const props = defineProps<{ canEdit: boolean, programData: ProgramData }>()
const stored = defineModel<StoredLegalDocument>({ required: true })
const emit = defineEmits<{ dirty: [value: boolean] }>()

const adminNotice = useAdminNoticeState()
const page = computed(() => editableLegalDocuments[stored.value.key])
const inputId = computed(() => `legal-document-${stored.value.key}`)
const draft = ref(stored.value.body)
const dirty = computed(() => normalizeLegalBody(draft.value) !== stored.value.body)
const valid = computed(() => validLegalBody(draft.value))
const placeholderCount = computed(() => findLegalPlaceholders(draft.value).length)

watch(dirty, value => emit('dirty', value))

async function save() {
  // Das Model übernimmt den neuen Wert erst mit dem nächsten Rendern.
  const saved = await platformContentApi.updateLegalDocument(stored.value.key, draft.value, stored.value.revision)
  stored.value = saved
  draft.value = saved.body
  // Die neue Fassung bestätigt auch, wer sie geschrieben hat.
  if (saved.key === 'admin-hinweis') expireAdminNotice(adminNotice)
}
</script>

<template>
  <div class="grid items-start gap-4 lg:grid-cols-2">
    <Card variant="tonal">
      <CardContent>
        <PlatformContentForm
          :dirty="dirty"
          :valid="valid"
          :can-edit="props.canEdit"
          :updated-at="stored.updatedAt"
          :save="save"
          @discard="draft = stored.body"
        >
          <div class="flex flex-col gap-2">
            <Label :for="inputId">Text</Label>
            <Textarea :id="inputId" v-model="draft" class="min-h-96" :aria-describedby="`${inputId}-hint`" />
            <div :id="`${inputId}-hint`" class="flex flex-col gap-1 text-xs text-muted-foreground">
              <p>## Überschrift · - Listenpunkt · &gt; Hinweis · **fett** · [Text](https://…)</p>
              <p>{Programmname}, {Version} und {Entwickler} werden aus den Programmdaten eingesetzt.</p>
            </div>
          </div>
          <p v-if="placeholderCount" role="status" class="text-sm text-muted-foreground">
            {{ placeholderCount === 1 ? 'Eine Angabe' : `${placeholderCount} Angaben` }} in [eckigen Klammern] {{ placeholderCount === 1 ? 'ist' : 'sind' }} noch offen und so auch {{ page.path ? 'öffentlich' : 'für alle Admins' }} sichtbar.
          </p>
          <p v-if="!valid" role="alert" class="text-sm text-destructive">Der Text darf nicht leer sein und höchstens {{ legalBodyMaxLength.toLocaleString('de-DE') }} Zeichen enthalten.</p>
        </PlatformContentForm>
      </CardContent>
    </Card>

    <Card variant="tonal">
      <CardContent class="flex flex-col gap-4">
        <div class="flex items-center justify-between gap-3">
          <h2 class="text-sm font-medium text-muted-foreground">Vorschau</h2>
          <Button v-if="page.path" as-child variant="outline" size="sm">
            <NuxtLink :to="page.path" target="_blank">
              Öffentliche Seite <ExternalLink class="size-4" aria-hidden="true" />
            </NuxtLink>
          </Button>
        </div>
        <LegalText :source="draft" :program-data="props.programData" />
      </CardContent>
    </Card>
  </div>
</template>
