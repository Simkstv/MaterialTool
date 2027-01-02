import { computed, onMounted } from 'vue'
import { toast } from 'vue-sonner'
import { platformOrganizationPath } from '@/lib/administrationTabs'
import { isTemporaryOrganization } from '@/lib/organizationAccess'

/** Die ausgewählte Organisation, wenn sie nur über eine laufende Freigabe offen ist. */
export function useTemporaryOrganization() {
  const { user, activeOrganization } = useCurrentUser()
  const { hasAccess } = useOrganizationAccess()
  const organization = computed(() =>
    activeOrganization.value && isTemporaryOrganization(activeOrganization.value) ? activeOrganization.value : null)

  /** `false` nur für temporäre Einträge, deren Zugriff beendet oder abgelaufen ist. */
  function isUsable(organizationId: string): boolean {
    const entry = user.value.organizations.find(({ id }) => id === organizationId)
    return !entry || !isTemporaryOrganization(entry) || (!!entry.temporaryAccessSeconds && hasAccess(organizationId))
  }
  const usable = computed(() => !organization.value || isUsable(organization.value.id))

  return { organization, usable, isUsable }
}

/** Zugang zu allen Seiten, solange eine temporäre Organisation ausgewählt ist. */
export function useTemporaryOrganizationGate() {
  const route = useRoute()
  const { fetchUser } = useCurrentUser()
  const { organization, usable } = useTemporaryOrganization()
  const { switching, leaveTemporaryOrganization } = useOrganizationSwitch()
  const { request } = usePasswordConfirmation()
  // Ihre Seite in der Tool-Verwaltung zeigt Restzeit und Verlängerung selbst.
  const required = computed(() => !!organization.value
    && route.path !== platformOrganizationPath(organization.value.id))

  const gate = useOrganizationAccessGate(organization, leaveTemporaryOrganization, {
    required,
    usable,
    paused: switching,
    // Das Beenden verlangt im Backend ein bestätigtes Passwort, auch außerhalb der Verwaltung.
    beforeEnd: request,
    async verify() {
      if (!usable.value) await fetchUser().catch(() => {})
      if (usable.value) return true
      // Zum Beispiel inzwischen gesperrt: Die Freigabe läuft, öffnet die Organisation aber nicht.
      toast.error('Diese Organisation ist gerade nicht verfügbar.')
      return false
    },
  })
  onMounted(() => { if (!gate.accessible.value && !switching.value) void gate.resume() })

  return { ...gate, organization, required }
}

/**
 * Endet eine Freigabe anderswo, antworten die Module nur mit `ACCESS_DENIED`. Ob es daran lag,
 * sagt das Konto; ein bloß fehlendes Recht ändert nichts.
 */
export function useTemporaryAccessCheck() {
  const { fetchUser } = useCurrentUser()
  const { organization } = useTemporaryOrganization()
  let checking = false

  return (path: string, errorCode: unknown) => {
    if (checking || errorCode !== 'ACCESS_DENIED' || !organization.value?.temporaryAccessSeconds) return
    if (!path.startsWith(`/api/organizations/${organization.value.id}/`)) return
    checking = true
    void fetchUser().catch(() => {}).finally(() => { checking = false })
  }
}
