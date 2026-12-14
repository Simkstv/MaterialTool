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

const open = defineModel<boolean>('open', {
  required: true,
})

const props = withDefaults(defineProps<{
  user: ProfileData
  loading?: boolean
}>(), {
  loading: false,
})

const emit = defineEmits<{
  save: [data: ProfileData]
  changePassword: []
}>()

const form = reactive<ProfileData>({
  firstName: '',
  lastName: '',
  email: '',
})

watch(open, (isOpen) => {
  if (!isOpen) return

  Object.assign(form, props.user)
}, { immediate: true })

const valid = computed(() => Boolean(
  form.firstName.trim() &&
  form.lastName.trim() &&
  form.email.trim()
))

function handleSave() {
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
    v-model:open="open"
    title="Profil bearbeiten"
    description="Verwalte deine persönlichen Informationen."
    save-label="Änderungen speichern"
    :loading="loading"
    :disabled="!valid"
    :prevent-close="loading"
    @save="handleSave"
  >
    <div class="flex flex-col gap-4">

      <!-- Name -->
      <div class="grid grid-cols-2 gap-4">
        <div class="flex flex-col gap-2">
          <Label for="firstName">Vorname</Label>
          <Input
            id="firstName"
            v-model="form.firstName"
          />
        </div>

        <div class="flex flex-col gap-2">
          <Label for="lastName">Nachname</Label>
          <Input
            id="lastName"
            v-model="form.lastName"
          />
        </div>
      </div>

      <!-- E-Mail -->
      <div class="flex flex-col gap-2">
        <Label for="email">E-Mail-Adresse</Label>
        <Input
          id="email"
          v-model="form.email"
          type="email"
        />
      </div>

      <!-- Passwort -->
      <Button
        variant="outline"
        type="button"
        @click="emit('changePassword')"
      >
        Passwort ändern
      </Button>

    </div>
  </AppModal>
</template>