import { registerAppInstallListeners } from '@/composables/useAppInstall'

export default defineNuxtPlugin(() => {
  registerAppInstallListeners()
})
