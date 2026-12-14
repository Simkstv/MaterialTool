<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import { Eye, EyeOff } from '@lucide/vue'
import AppModal from '@/components/common/AppModal.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const props = withDefaults(defineProps<{ loading?: boolean }>(), { loading: false })
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{
  save: [data: { currentPassword: string; newPassword: string }]
}>()

const form = reactive({ currentPassword: '', newPassword: '', confirmPassword: '' })
const visible = reactive({ currentPassword: false, newPassword: false, confirmPassword: false })
const fields = [
  { key: 'currentPassword', label: 'Aktuelles Passwort', placeholder: 'Aktuelles Passwort eingeben', autocomplete: 'current-password' },
  { key: 'newPassword', label: 'Neues Passwort', placeholder: 'Neues Passwort eingeben', autocomplete: 'new-password' },
  { key: 'confirmPassword', label: 'Neues Passwort bestätigen', placeholder: 'Neues Passwort erneut eingeben', autocomplete: 'new-password' },
] as const

const matches = computed(() => form.newPassword === form.confirmPassword)
const valid = computed(() => form.currentPassword.length > 0 &&
  form.newPassword.length >= 12 && matches.value && form.currentPassword !== form.newPassword)

const modalOpen = computed({
  get: () => open.value,
  set: (value: boolean) => { if (!props.loading) open.value = value },
})

watch(open, (isOpen) => {
  if (isOpen) return
  for (const field of fields) {
    form[field.key] = ''
    visible[field.key] = false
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
        <div class="relative">
          <Input :id="`password-${field.key}`" v-model="form[field.key]"
            :type="visible[field.key] ? 'text' : 'password'"
            :placeholder="field.placeholder" :autocomplete="field.autocomplete"
            class="h-9 rounded-[10px] pr-10" :disabled="loading" required />
          <Button type="button" variant="ghost" size="icon"
            class="absolute inset-y-0 right-0 size-9 text-muted-foreground"
            :aria-label="visible[field.key] ? 'Passwort ausblenden' : 'Passwort anzeigen'"
            :aria-pressed="visible[field.key]" :disabled="loading"
            @click="visible[field.key] = !visible[field.key]">
            <EyeOff v-if="visible[field.key]" class="size-4" />
            <Eye v-else class="size-4" />
          </Button>
        </div>
      </div>
      <p v-if="form.confirmPassword && !matches" role="alert" class="text-sm text-destructive">
        Die Passwörter stimmen nicht überein.
      </p>
      <p v-if="form.newPassword && form.newPassword === form.currentPassword"
        role="alert" class="text-sm text-destructive">
        Das neue Passwort muss sich vom aktuellen unterscheiden.
      </p>
      <p class="text-[13px] leading-5 text-muted-foreground">
        Empfehlung: Verwende mindestens 12 Zeichen und ein einzigartiges Passwort.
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
