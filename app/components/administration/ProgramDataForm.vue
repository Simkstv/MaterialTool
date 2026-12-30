<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import PlatformContentForm from '@/components/administration/PlatformContentForm.vue'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  normalizeProgramData, platformContentApi, programDataLimits, validProgramData,
  type ProgramData, type StoredProgramData,
} from '@/services/platformContentApi'

const props = defineProps<{ canEdit: boolean }>()
const stored = defineModel<StoredProgramData>({ required: true })
const emit = defineEmits<{ dirty: [value: boolean] }>()

const fields: { key: keyof ProgramData, label: string, hint: string }[] = [
  { key: 'name', label: 'Programmname', hint: 'Erscheint auf den Login-Seiten und in den Rechtstexten.' },
  { key: 'description', label: 'Beschreibung', hint: 'Kurzbeschreibung der Login-Seiten für Suchmaschinen und Link-Vorschauen.' },
  { key: 'version', label: 'Version', hint: 'Erscheint in der Fußzeile der Login-Seiten.' },
  { key: 'developer', label: 'Entwickler', hint: 'Erscheint in der Fußzeile der Login-Seiten und der Rechtstexte.' },
]

const pick = ({ name, description, version, developer }: ProgramData): ProgramData =>
  ({ name, description, version, developer })
const draft = ref<ProgramData>(pick(stored.value))
const dirty = computed(() => {
  const next = normalizeProgramData(draft.value)
  return fields.some(({ key }) => next[key] !== stored.value[key])
})
const valid = computed(() => validProgramData(draft.value))

watch(dirty, value => emit('dirty', value))

async function save() {
  // Das Model übernimmt den neuen Wert erst mit dem nächsten Rendern.
  const saved = await platformContentApi.updateProgramData(draft.value, stored.value.revision)
  stored.value = saved
  draft.value = pick(saved)
}
</script>

<template>
  <Card variant="tonal">
    <CardContent>
      <PlatformContentForm
        class="max-w-xl"
        :dirty="dirty"
        :valid="valid"
        :can-edit="props.canEdit"
        :updated-at="stored.updatedAt"
        :save="save"
        @discard="draft = pick(stored)"
      >
        <div v-for="field in fields" :key="field.key" class="flex flex-col gap-2">
          <Label :for="`program-data-${field.key}`">{{ field.label }}</Label>
          <Input
            :id="`program-data-${field.key}`"
            v-model="draft[field.key]"
            :maxlength="programDataLimits[field.key]"
            :required="field.key === 'name'"
            :aria-describedby="`program-data-${field.key}-hint`"
          />
          <p :id="`program-data-${field.key}-hint`" class="text-xs text-muted-foreground">{{ field.hint }}</p>
        </div>
        <p v-if="!valid" role="alert" class="text-sm text-destructive">Der Programmname darf nicht leer sein, und die Felder dürfen keine Steuerzeichen enthalten.</p>
      </PlatformContentForm>
    </CardContent>
  </Card>
</template>
