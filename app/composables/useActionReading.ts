import { inject, provide, ref, type InjectionKey, type Ref } from 'vue'
import { toast } from 'vue-sonner'
import { formatActionApiError } from '@/lib/actionsApiModel'
import { actionApi } from '@/services/actionApi'

interface ActionReadingOptions {
  /** Die Person gehört nicht zur Aktion und liest nur mit */
  isReadOnly: Ref<boolean>
  /** Ihre Beitrittsanfrage ist noch offen */
  hasJoinRequest: Ref<boolean>
  context: Ref<{ organizationId: string, actionId: string } | null>
  /** Lädt den Stand der Aktion neu */
  reload: () => Promise<unknown>
}

function createActionReading({ isReadOnly, hasJoinRequest, context, reload }: ActionReadingOptions) {
  const isSaving = ref(false)

  async function save(operation: (organizationId: string, actionId: string) => Promise<void>, errorMessage: string) {
    const current = context.value
    if (!current || isSaving.value) return
    isSaving.value = true
    try {
      await operation(current.organizationId, current.actionId)
    }
    catch (error) {
      toast.error(formatActionApiError(error, errorMessage))
    }
    finally {
      // Auch nach einem Fehler: Vielleicht wurde inzwischen schon entschieden.
      if (context.value?.actionId === current.actionId) await reload()
      isSaving.value = false
    }
  }

  return {
    isReadOnly,
    hasJoinRequest,
    isSaving,
    requestJoin: () => save(actionApi.requestJoin, 'Die Anfrage konnte nicht gesendet werden.'),
    withdrawRequest: () => save(actionApi.withdrawJoinRequest, 'Die Anfrage konnte nicht zurückgezogen werden.'),
  }
}

const actionReadingKey: InjectionKey<ReturnType<typeof createActionReading>> = Symbol('action-reading')

/** Einmal je Aktionsseite; alle Tabs fragen hier nach, ob sich etwas ändern lässt. */
export function provideActionReading(options: ActionReadingOptions) {
  const reading = createActionReading(options)
  provide(actionReadingKey, reading)
  return reading
}

export function useActionReading() {
  const reading = inject(actionReadingKey)
  if (!reading) throw new Error('useActionReading braucht provideActionReading in einer übergeordneten Komponente.')
  return reading
}
