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

  async function confirm(password: string): Promise<void> {
    const response = await accountApi.confirmPassword(password)
    state.value = { seconds: response.passwordConfirmedSeconds }
  }

  function expire() {
    state.value = { seconds: 0 }
  }

  return { state, confirm, expire }
}
