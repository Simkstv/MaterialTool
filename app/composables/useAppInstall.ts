import { computed, onMounted, readonly, ref, shallowRef } from 'vue'

export type InstallPlatform = 'ios' | 'android'

/** Chromium-Ereignis, noch nicht in den TypeScript-DOM-Typen enthalten. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

// Nur im Browser beschrieben (Plugin bzw. onMounted), daher kein geteilter SSR-Zustand.
const installPrompt = shallowRef<BeforeInstallPromptEvent | null>(null)
const platform = ref<InstallPlatform | null>(null)
const isInstalled = ref(false)

function detectPlatform(): InstallPlatform | null {
  const { userAgent, maxTouchPoints } = navigator
  if (/android/i.test(userAgent)) return 'android'
  // iPadOS meldet sich als Mac, hat aber einen Touchscreen
  if (/iphone|ipad|ipod/i.test(userAgent) || (/macintosh/i.test(userAgent) && maxTouchPoints > 1)) return 'ios'
  return null
}

function isStandalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

/** Früh registrieren: Der Browser meldet die Installierbarkeit nur einmal pro Seitenaufruf. */
export function registerAppInstallListeners() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    installPrompt.value = event as BeforeInstallPromptEvent
  })
  window.addEventListener('appinstalled', () => {
    installPrompt.value = null
    isInstalled.value = true
  })
}

export function useAppInstall() {
  onMounted(() => {
    platform.value = detectPlatform()
    if (isStandalone()) isInstalled.value = true
  })

  async function install() {
    const prompt = installPrompt.value
    if (!prompt) return
    // Jedes Ereignis darf nur einmal verwendet werden
    installPrompt.value = null
    await prompt.prompt()
    await prompt.userChoice
  }

  return {
    platform: readonly(platform),
    isInstalled: readonly(isInstalled),
    canPrompt: computed(() => installPrompt.value !== null),
    showInstallOption: computed(() => platform.value !== null && !isInstalled.value),
    install,
  }
}
