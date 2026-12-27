<script setup lang="ts">
import PageHeader from '@/components/common/PageHeader.vue'
import UserSettingsPanel from '@/components/user/UserSettingsPanel.vue'
import { useSettingsModal } from '@/composables/useSettingsModal'

const { activeSection } = useSettingsModal()
</script>

<template>
  <PageHeader title="Profil & Einstellungen">
    <UserSettingsPanel
      v-model:section="activeSection"
      mode="page"
    />
  </PageHeader>
</template>
