import { computed } from 'vue'
import { FEATURE_STATE_PREFIX } from '@/lib/featureScope'
import {
  defaultAvatar,
  getProfileAvatar,
} from '@/lib/profileImages'
import { formatDateDe } from '@/lib/format'
import type { AuthMeResponseDto, AuthUserDto, OrganizationMembershipDto } from '@/types/dto'

// Datenstruktur der API (Re-Export aus zentralen DTOs)
export type ApiUser = AuthUserDto

// Antwort von /api/auth/me
export type AuthResponse = AuthMeResponseDto

// Datenstruktur für das Frontend
export interface CurrentUser extends ApiUser {
  organizations: OrganizationMembershipDto[]
  group: string
  role: string
  organization: string
  avatar: string
}

function createEmptyUser(): CurrentUser {
  return {
    id: '',
    firstName: '',
    lastName: '',
    email: '',
    avatarKey: null,
    group: '',
    role: '',
    organization: '',
    status: '',
    memberSince: '',
    avatar: defaultAvatar,
    twoFactorEnabled: false,

    platformRoles: [],
    platformPermissions: [],
    organizations: [],
    organizationPermissions: [],
  }
}

// Rollenbezeichnungen
const roleLabels: Record<string, string> = {
  PlatformAdmin: 'Website Administrator',
  OrganizationAdmin: 'Organisationsadministrator',
  Materialwart: 'Materialwart',
  Gruppenleitung: 'Gruppenleitung',
  Mitglied: 'Mitglied',
  Leser: 'Leser',
}

export function useCurrentUser() {
  const nuxtApp = useNuxtApp()
  const requestFetch = useRequestFetch()
  const config = useRuntimeConfig()

  const frontendOnly =
    import.meta.dev &&
    String(config.public.frontendOnly) === 'true'

  // Globaler State
  const user = useState<CurrentUser>(
    'current-user',
    createEmptyUser,
  )

  const loading = useState(
    'current-user-loading',
    () => false,
  )

  const authenticated = computed(() => !!user.value.id)
  const activeOrganizationId = useState<string | null>('active-organization-id', () => null)
  const organizations = computed(() => user.value.organizations)
  const activeOrganization = computed(() =>
    organizations.value.find(org => org.id === activeOrganizationId.value) ?? null,
  )

  function applyOrganization(organization: OrganizationMembershipDto | null) {
    activeOrganizationId.value = organization?.id ?? null
    user.value.organization = organization?.name ?? 'Keine Organisation ausgewählt'
    user.value.organizationPermissions = [...(organization?.permissions ?? [])]
    user.value.role = [...new Set([...user.value.platformRoles, ...(organization?.roles ?? [])])]
      .map(role => roleLabels[role] ?? role)
      .join(', ') || 'Keine Rolle'
  }

  function selectOrganization(id: string): boolean {
    const organization = organizations.value.find(org => org.id === id)
    if (!authenticated.value || !organization) return false
    applyOrganization(organization)
    return true
  }

  // API-Daten übernehmen; keep the selection only if the same account still has access.
  function setUser(data: ApiUser) {
    if (user.value.id && user.value.id !== data.id) {
      nuxtApp.runWithContext(() => clearNuxtState(key => key.startsWith(FEATURE_STATE_PREFIX)))
    }
    const previousId = user.value.id === data.id ? activeOrganizationId.value : null
    const memberships = Array.isArray(data.organizations) ? data.organizations : []
    user.value = {
      ...data,
      organizations: memberships,
      organizationPermissions: [],
      avatar: data.avatarKey ? getProfileAvatar(data.avatarKey) : defaultAvatar,
      group: data.platformRoles.length ? 'Plattform' : 'Benutzer',
      role: '',
      organization: '',
    }
    applyOrganization(memberships.find(org => org.id === previousId) ?? memberships[0] ?? null)
  }

  // Benutzer zurücksetzen
  function clearUser() {
    nuxtApp.runWithContext(() => clearNuxtState(key => key.startsWith(FEATURE_STATE_PREFIX)))
    activeOrganizationId.value = null
    user.value = createEmptyUser()
  }

  // Benutzer von der API laden
  async function fetchUser(): Promise<boolean> {
    loading.value = true

    try {
      // Frontend-only Development
      if (import.meta.dev && frontendOnly) {
        const { mockCurrentUser } = await import('@/mocks/currentUser')
        if (user.value.id !== mockCurrentUser.id) {
          setUser(structuredClone(mockCurrentUser))
        }

        return true
      }

      // Reguläre Backend-Authentifizierung
      const response = await requestFetch<AuthResponse>(
        '/api/auth/me',
      )

      if (!response.authenticated) {
        clearUser()
        return false
      }

      setUser(response.user)

      return true
    } catch (error) {
      clearUser()
      throw error
    } finally {
      loading.value = false
    }
  }

  // Abmelden
  async function logout() {
    // Keine Backend-Anfragen im Frontend-Modus
    if (frontendOnly) return

    await $fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
    })

    clearUser()

    return navigateTo('/auth/login')
  }

  // Vollständiger Benutzername
  const fullName = computed(() =>
    `${user.value.firstName} ${user.value.lastName}`.trim(),
  )

  // Initialen
  const initials = computed(() =>
    (
      user.value.firstName.charAt(0) +
      user.value.lastName.charAt(0)
    ).toUpperCase(),
  )

  // Mitglied seit
  const memberSince = computed(() => {
    if (!user.value.memberSince) return '–'

    const date = new Date(user.value.memberSince)

    if (Number.isNaN(date.getTime())) return '–'

    return formatDateDe(date, {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    })
  })

  // Benutzerinformationen für die Sidebar
  const sidebarUser = computed(() => ({
    name: fullName.value,
    type: user.value.group,
    role: user.value.role,
    avatar: user.value.avatar || defaultAvatar,
  }))

  // Profilinformationen im State aktualisieren
  function updateUser(
    data: Partial<
      Pick<CurrentUser, 'firstName' | 'lastName' | 'email' | 'avatarKey'>
    >,
  ) {
    if (!authenticated.value) return

    Object.assign(user.value, data)
  }

  // Profilbild im State aktualisieren
  function setAvatar(avatar: string, avatarKey?: string) {
    if (!authenticated.value) return

    user.value.avatar = avatar
    if (avatarKey !== undefined) {
      user.value.avatarKey = avatarKey
    }
  }

  // 2FA darf erst nach serverseitiger Bestätigung
  // als aktiviert oder deaktiviert angezeigt werden.
  function setTwoFactorEnabled(enabled: boolean) {
    if (!authenticated.value) return

    user.value.twoFactorEnabled = enabled
  }

return {
  user,
  loading,
  authenticated,
  frontendOnly,
  organizations,
  activeOrganization,
  activeOrganizationId,
  selectOrganization,

  fullName,
  initials,
  memberSince,
  sidebarUser,

  fetchUser,
  clearUser,
  logout,

  updateUser,
  setAvatar,
  setTwoFactorEnabled,
}
}