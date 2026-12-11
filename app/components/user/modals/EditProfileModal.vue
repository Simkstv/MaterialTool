<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import AppModal from '@/components/common/AppModal.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

interface ProfileData {
  firstName: string
  lastName: string
  email: string
}

const props = withDefaults(defineProps<{
  user: ProfileData
  loading?: boolean
}>(), { loading: false })

const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{
  save: [data: ProfileData]
  changePassword: []
}>()

const form = reactive<ProfileData>({ firstName: '', lastName: '', email: '' })

watch(open, (isOpen) => {
  if (!isOpen) return
  form.firstName = props.user.firstName
  form.lastName = props.user.lastName
  form.email = props.user.email
}, { immediate: true })

const valid = computed(() => Boolean(
  form.firstName.trim() && form.lastName.trim() &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())
))

const modalOpen = computed({
  get: () => open.value,
  set: (value: boolean) => { if (!props.loading) open.value = value },
})

function save() {
  if (!valid.value || props.loading) return
  emit('save', {
    firstName: form.firstName.trim(),
    lastName: form.lastName.trim(),
    email: form.email.trim(),
  })
}
</script>

<template>
  <AppModal
    v-model:open="modalOpen"
    title="Profil bearbeiten"
    description="Ändere deine persönlichen Daten und speichere deine Änderungen."
    save-label="Änderungen speichern"
    :loading="loading"
    :disabled="!valid"
    :show-close-button="!loading"
    @save="save"
  >
    <form class="flex flex-col gap-4" @submit.prevent="save">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div class="grid gap-1.5">
          <Label for="profile-first-name">Vorname</Label>
          <Input id="profile-first-name" v-model="form.firstName"
            autocomplete="given-name" class="h-9 rounded-[10px]"
            :disabled="loading" required />
        </div>
        <div class="grid gap-1.5">
          <Label for="profile-last-name">Nachname</Label>
          <Input id="profile-last-name" v-model="form.lastName"
            autocomplete="family-name" class="h-9 rounded-[10px]"
            :disabled="loading" required />
        </div>
      </div>
      <div class="grid gap-1.5">
        <Label for="profile-email">E-Mail-Adresse</Label>
        <Input id="profile-email" v-model="form.email" type="email"
          autocomplete="email" class="h-9 rounded-[10px]"
          :disabled="loading" required />
      </div>
      <p class="text-[13px] leading-5 text-muted-foreground">
        Rolle, Benutzergruppe und Organisationseinheit können nur über
        die Benutzerverwaltung geändert werden.
      </p>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex min-w-0 flex-col gap-0.5">
          <span class="text-sm font-medium">Passwort</span>
          <span class="text-[13px] leading-5 text-muted-foreground">
            Ändere dein Passwort separat.
          </span>
        </div>
        <Button type="button" variant="outline" size="sm"
          class="shrink-0 rounded-[10px] px-2.5" :disabled="loading"
          @click="emit('changePassword')">
          Passwort ändern
        </Button>
      </div>
    </form>
    <template #footer>
      <Button type="button" variant="outline" class="rounded-[10px]"
        :disabled="loading" @click="modalOpen = false">Abbrechen</Button>
      <Button type="button" class="rounded-[10px]" :disabled="!valid || loading"
        @click="save">{{ loading ? 'Wird gespeichert ...' : 'Änderungen speichern' }}</Button>
    </template>
  </AppModal>
</template>
