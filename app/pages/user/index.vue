<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import UserSettingsPanel from '@/components/user/UserSettingsPanel.vue'
import { useSettingsModal } from '@/composables/useSettingsModal'
import { HOME_ROUTE } from '@/lib/homePath'

const { activeSection, openSettings } = useSettingsModal()
const { switchingOrganization } = useCurrentUser()
const router = useRouter()

const isDesktop = useMediaQuery('(min-width: 768px)')
/** Das Konto darf keine andere Seite öffnen, die Startseite führt also wieder hierher */
const hasNoOtherPage = ref(false)

// Auf Desktop gibt es die Einstellungen nur als Modal. Beim Stammwechsel ist
// diese Seite nur Zwischenstation, dann leitet useOrganizationSwitch selbst weiter.
onMounted(() => {
  watch([isDesktop, switchingOrganization], async ([desktop, switching]) => {
    if (!desktop || switching) return
    await navigateTo(HOME_ROUTE, { replace: true })
    hasNoOtherPage.value = router.currentRoute.value.name === 'user'
    openSettings()
  }, { immediate: true })
})
</script>

<template>
  <div>
    <div class="md:hidden">
      <PageHeader title="Profil & Einstellungen">
        <UserSettingsPanel
          v-model:section="activeSection"
          mode="page"
        />
      </PageHeader>
    </div>

    <div v-if="hasNoOtherPage" class="hidden md:block">
      <EmptyState
        title="Keine Bereiche verfügbar"
        description="Dein Konto hat derzeit auf keinen Bereich Zugriff."
        action-label="Profil & Einstellungen öffnen"
        @action="openSettings()"
      />
    </div>
  </div>
</template>
