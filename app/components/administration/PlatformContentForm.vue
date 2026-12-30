<script setup lang="ts">
import { ref } from 'vue'
import { Button } from '@/components/ui/button'
import { formatDateDe } from '@/lib/format'
import { accountApiError } from '@/services/accountApi'

// Gemeinsamer Rahmen für Programmdaten und Rechtstexte: Speichern, Verwerfen, Rückmeldung.
const props = defineProps<{
  dirty: boolean
  valid: boolean
  canEdit: boolean
  updatedAt: string | null
  save: () => Promise<void>
}>()
const emit = defineEmits<{ discard: [] }>()

const saving = ref(false)
const error = ref('')
const success = ref('')

async function submit() {
  if (!props.canEdit || !props.dirty || !props.valid || saving.value) return
  saving.value = true
  error.value = ''
  success.value = ''
  try {
    await props.save()
    success.value = 'Die Änderungen wurden gespeichert.'
  }
  catch (e) {
    error.value = accountApiError(e, 'Die Änderungen konnten nicht gespeichert werden.')
  }
  finally { saving.value = false }
}
function discard() {
  error.value = ''
  success.value = ''
  emit('discard')
}
</script>

<template>
  <form class="flex flex-col gap-4" @submit.prevent="submit">
    <fieldset :disabled="!props.canEdit || saving" class="flex min-w-0 flex-col gap-4">
      <slot />
    </fieldset>
    <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
    <p v-else-if="success && !props.dirty" role="status" class="text-sm text-muted-foreground">{{ success }}</p>
    <p v-if="!props.canEdit" role="status" class="text-sm text-muted-foreground">Du hast nur Leserechte.</p>
    <div class="flex flex-wrap items-center gap-2">
      <template v-if="props.canEdit">
        <Button type="submit" :disabled="saving || !props.dirty || !props.valid">{{ saving ? 'Wird gespeichert …' : 'Speichern' }}</Button>
        <Button type="button" variant="outline" :disabled="saving || !props.dirty" @click="discard">Verwerfen</Button>
      </template>
      <p v-if="props.updatedAt" class="text-xs text-muted-foreground">
        Zuletzt gespeichert: {{ formatDateDe(props.updatedAt, { dateStyle: 'short', timeStyle: 'short' }) }}
      </p>
    </div>
  </form>
</template>
