<script setup lang="ts">
import { ref } from 'vue'
import PasswordInput from '@/components/auth/PasswordInput.vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { PASSWORD_MAX_LENGTH } from '@/lib/passwordPolicy'
import { accountApiError } from '@/services/accountApi'

// Die Buttons liegen außerhalb und lösen das Formular über seine ID aus.
const props = defineProps<{ formId: string }>()
const loading = defineModel<boolean>('loading', { default: false })
const emit = defineEmits<{ confirmed: [] }>()

const { user } = useCurrentUser()
const { confirm } = usePasswordConfirmation()
const password = ref('')
const errorMessage = ref('')

async function submit() {
  if (loading.value || !password.value) return
  loading.value = true
  errorMessage.value = ''
  try {
    await confirm(password.value)
    emit('confirmed')
  } catch (error) {
    errorMessage.value = accountApiError(error, 'Das Passwort konnte nicht geprüft werden. Bitte versuche es erneut.')
  } finally {
    password.value = ''
    loading.value = false
  }
}
</script>

<template>
  <form :id="props.formId" @submit.prevent="submit">
    <FieldGroup class="gap-5">
      <!-- Ordnet das Passwort in Passwortmanagern dem richtigen Konto zu -->
      <input type="text" name="username" autocomplete="username" :value="user.email" hidden readonly>
      <Field>
        <FieldLabel :for="`${props.formId}-password`">Passwort</FieldLabel>
        <PasswordInput
          :id="`${props.formId}-password`"
          v-model="password"
          placeholder="Passwort eingeben"
          autocomplete="current-password"
          :maxlength="PASSWORD_MAX_LENGTH"
          :disabled="loading"
          required
        />
        <FieldDescription>
          Gib das Passwort deines Kontos ein. Danach bleibt die Verwaltung 30 Minuten freigeschaltet.
        </FieldDescription>
      </Field>
      <Alert v-if="errorMessage" variant="destructive">
        <AlertDescription>{{ errorMessage }}</AlertDescription>
      </Alert>
    </FieldGroup>
  </form>
</template>
