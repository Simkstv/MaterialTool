import { watch } from 'vue'
import { accountApi } from '@/services/accountApi'

/**
 * Verbleibende Sekunden laut Backend. Ein neues Objekt je Antwort sorgt dafür,
 * dass der Ablauf auch bei gleichem Wert neu gestellt wird.
 */
export function usePasswordConfirmationState() {
  return useState<{ seconds: number }>('password-confirmation', () => ({ seconds: 0 }))
}

export function usePasswordConfirmation() {
  const state = usePasswordConfirmationState()
  /** Öffnet die Abfrage auch außerhalb der Verwaltung; `false` beim Abbrechen. */
  const requested = useState<boolean>('password-confirmation-requested', () => false)

  /** `true`, sobald das Passwort bestätigt ist, `false` bei Abbruch. */
  function request(): Promise<boolean> {
    if (state.value.seconds > 0) return Promise.resolve(true)
    requested.value = true
    return new Promise((resolve) => {
      const stop = watch([requested, state], () => {
        const confirmed = state.value.seconds > 0
        if (!confirmed && requested.value) return
        stop()
        requested.value = false
        resolve(confirmed)
      }, { flush: 'sync' })
    })
  }

  async function confirm(password: string): Promise<void> {
    const response = await accountApi.confirmPassword(password)
    state.value = { seconds: response.passwordConfirmedSeconds }
  }

  function expire() {
    state.value = { seconds: 0 }
  }

  return { state, requested, request, confirm, expire }
}
