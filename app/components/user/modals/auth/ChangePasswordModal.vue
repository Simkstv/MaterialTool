<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import AppModal from '@/components/common/AppModal.vue'
import PasswordInput from '@/components/auth/PasswordInput.vue'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_REQUIREMENT_HINT,
  isValidPassword,
} from '@/lib/passwordPolicy'

const props = withDefaults(defineProps<{ loading?: boolean }>(), { loading: false })
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{
  save: [data: { currentPassword: string; newPassword: string }]
}>()

const form = reactive({ currentPassword: '', newPassword: '', confirmPassword: '' })
const fields = [
  { key: 'currentPassword', label: 'Aktuelles Passwort', placeholder: 'Aktuelles Passwort eingeben', autocomplete: 'current-password' },
  { key: 'newPassword', label: 'Neues Passwort', placeholder: 'Neues Passwort eingeben', autocomplete: 'new-password' },
  { key: 'confirmPassword', label: 'Neues Passwort bestätigen', placeholder: 'Neues Passwort erneut eingeben', autocomplete: 'new-password' },
] as const

const matches = computed(() => form.newPassword === form.confirmPassword)
const valid = computed(() => form.currentPassword.length > 0 &&
  isValidPassword(form.newPassword) && matches.value && form.currentPassword !== form.newPassword)

const modalOpen = computed({
  get: () => open.value,
  set: (value: boolean) => { if (!props.loading) open.value = value },
})

watch(open, (isOpen) => {
  if (isOpen) return
  for (const field of fields) {
    form[field.key] = ''
  }
})

function save() {
  if (!valid.value || props.loading) return
  emit('save', { currentPassword: form.currentPassword, newPassword: form.newPassword })
}
</script>

<template>
  <AppModal
    v-model:open="modalOpen"
    title="Passwort ändern"
    description="Vergib ein neues Passwort für dein Benutzerkonto."
    save-label="Passwort speichern"
    :loading="loading" :disabled="!valid" :show-close-button="!loading"
    @save="save"
  >
    <form class="flex flex-col gap-4" @submit.prevent="save">
      <div v-for="field in fields" :key="field.key" class="grid gap-1.5">
        <Label :for="`password-${field.key}`">{{ field.label }}</Label>
        <PasswordInput
          :id="`password-${field.key}`"
          v-model="form[field.key]"
          :placeholder="field.placeholder"
          :autocomplete="field.autocomplete"
          input-class="md:h-9 md:rounded-[10px]"
          :minlength="field.key === 'currentPassword' ? undefined : PASSWORD_MIN_LENGTH"
          :maxlength="PASSWORD_MAX_LENGTH"
          :disabled="loading"
          required
        />
      </div>
      <p v-if="form.confirmPassword && !matches" role="alert" class="text-sm text-destructive">
        Die Passwörter stimmen nicht überein.
      </p>
      <p v-if="form.newPassword && form.newPassword === form.currentPassword"
        role="alert" class="text-sm text-destructive">
        Das neue Passwort muss sich vom aktuellen unterscheiden.
      </p>
      <p class="text-[13px] leading-5 text-muted-foreground">
        {{ PASSWORD_REQUIREMENT_HINT }}
      </p>
    </form>
    <template #footer>
      <Button type="button" variant="outline" class="rounded-[10px]"
        :disabled="loading" @click="modalOpen = false">Abbrechen</Button>
      <Button type="button" class="rounded-[10px]" :disabled="!valid || loading"
        @click="save">{{ loading ? 'Wird gespeichert ...' : 'Passwort speichern' }}</Button>
    </template>
  </AppModal>
</template>
