import { ref } from 'vue'

export type SettingsSectionId = 'profile' | 'security' | 'account' | 'appearance' | 'install'

const isOpen = ref(false)
const activeSection = ref<SettingsSectionId>('profile')

export function useSettingsModal() {
  function openSettings(section?: SettingsSectionId) {
    if (section) {
      activeSection.value = section
    }
    isOpen.value = true
  }

  function closeSettings() {
    isOpen.value = false
  }

  return {
    isOpen,
    activeSection,
    openSettings,
    closeSettings,
  }
}
