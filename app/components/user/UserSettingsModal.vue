<script setup lang="ts">
import AppModal from '@/components/common/AppModal.vue'
import UserSettingsPanel from '@/components/user/UserSettingsPanel.vue'
import { useSettingsModal } from '@/composables/useSettingsModal'

const { isOpen, activeSection, closeSettings } = useSettingsModal()
</script>

<template>
  <AppModal
    v-model:open="isOpen"
    title="Profil & Einstellungen"
    description="Verwalte dein Profil, deine Sicherheit, dein Konto und das Erscheinungsbild."
    :show-header="false"
    :show-footer="false"
    mobile-fullscreen
    size="xl"
    content-class="p-0 flex flex-col overflow-hidden md:px-0 md:py-0"
    dialog-class="md:h-[620px] md:max-h-[85dvh]"
  >
    <UserSettingsPanel
      v-model:section="activeSection"
      mode="modal"
      @close="closeSettings"
    />
  </AppModal>
</template>
