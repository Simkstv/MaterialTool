
<script setup lang="ts">
import { nextTick } from 'vue'

import EditProfileModal from './modals/auth/EditProfileModal.vue'
import ChangePasswordModal from './modals/auth/ChangePasswordModal.vue'
import TwoFactorModal from './modals/auth/TwoFactorModal.vue'

interface ProfileData {
  firstName: string
  lastName: string
  email: string
}

interface PasswordData {
  currentPassword: string
  newPassword: string
}

withDefaults(defineProps<{
  user: ProfileData
  loading?: boolean
}>(), {
  loading: false,
})

const profileOpen = defineModel<boolean>('profileOpen', {
  default: false,
})

const passwordOpen = defineModel<boolean>('passwordOpen', {
  default: false,
})

const twoFactorOpen = defineModel<boolean>('twoFactorOpen', {
  default: false,
})

const emit = defineEmits<{
  saveProfile: [data: ProfileData]
  savePassword: [data: PasswordData]
  twoFactorEnabled: []
}>()

async function openPasswordModal() {
  profileOpen.value = false
  await nextTick()
  passwordOpen.value = true
}
</script>

<template>
  <EditProfileModal
    v-model:open="profileOpen"
    :user="user"
    :loading="loading"
    @save="emit('saveProfile', $event)"
    @change-password="openPasswordModal"
  />

  <ChangePasswordModal
    v-model:open="passwordOpen"
    :loading="loading"
    @save="emit('savePassword', $event)"
  />

  <TwoFactorModal
    v-model:open="twoFactorOpen"
    @enabled="emit('twoFactorEnabled')"
  />
</template>
