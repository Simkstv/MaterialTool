import { computed } from 'vue'
import { FEATURE_STATE_PREFIX } from '@/lib/featureScope'
import {
  defaultAvatar,
  getProfileAvatar,
} from '@/lib/profileImages'
import { formatDateDe } from '@/lib/format'
import { usePasswordConfirmationState } from '@/composables/usePasswordConfirmation'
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
  OrganizationAdmin: 'Organisationsadmin / Stammesvorstand',
  Materialwart: 'Materialwart',
  Mitglied: 'Leiter',
  Leser: 'Leser',
}

const ACTIVE_ORGANIZATION_COOKIE_NAME = 'active_organization_id'
const ACTIVE_ORGANIZATION_COOKIE_MAX_AGE = 60 * 60 * 24 * 30 // 30 Tage

function formatOrganizationCookie(userId: string, organizationId: string): string {
  return `${encodeURIComponent(userId)}:${encodeURIComponent(organizationId)}`
}

function parseOrganizationCookie(
  raw: string | null | undefined,
  expectedUserId: string,
): string | null {
  if (typeof raw !== 'string') return null
  const separator = raw.indexOf(':')
  if (separator <= 0 || separator !== raw.lastIndexOf(':')) return null
  try {
    const storedUserId = decodeURIComponent(raw.slice(0, separator))
    const storedOrganizationId = decodeURIComponent(raw.slice(separator + 1))
    if (!storedUserId || !storedOrganizationId) return null
    return storedUserId === expectedUserId ? storedOrganizationId : null
  } catch {
    return null
  }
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

  // Gespeicherte Organisationsauswahl (an userId gebunden, nur Komfort-Hinweis —
  // die Berechtigung wird immer gegen /api/auth/me validiert).
  // Kein `default: () => null`, da sonst zweite useCookie-Instanzen im selben
  // SSR-Request `null !== undefined` sehen und den gesetzten Cookie mit Max-Age=0 löschen.
  const activeOrganizationCookie = useCookie<string | null | undefined>(
    ACTIVE_ORGANIZATION_COOKIE_NAME,
    {
      maxAge: ACTIVE_ORGANIZATION_COOKIE_MAX_AGE,
      path: '/',
      sameSite: 'lax',
      secure: !import.meta.dev,
    },
  )

  const authenticated = computed(() => !!user.value.id)
  const passwordConfirmation = usePasswordConfirmationState()
  const activeOrganizationId = useState<string | null>('active-organization-id', () => null)
  const switchingOrganization = useState('switching-organization', () => false)
  const organizations = computed(() => user.value.organizations)
  const activeOrganization = computed(() =>
    organizations.value.find(org => org.id === activeOrganizationId.value) ?? null,
  )

  function syncOrganizationCookie(userId: string, organizationId: string | null) {
    const next = organizationId ? formatOrganizationCookie(userId, organizationId) : undefined
    if (activeOrganizationCookie.value !== next) {
      activeOrganizationCookie.value = next
    }
  }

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
    syncOrganizationCookie(user.value.id, organization.id)
    return true
  }

  // API-Daten übernehmen; Auswahl aus State oder Cookie nur behalten,
  // wenn dasselbe Konto noch Zugriff auf diese Organisation hat.
  function setUser(data: ApiUser) {
    if (user.value.id && user.value.id !== data.id) {
      nuxtApp.runWithContext(() => clearNuxtState(key => key.startsWith(FEATURE_STATE_PREFIX)))
    }
    const isSameUser = user.value.id === data.id
    const cookieOrganizationId = parseOrganizationCookie(activeOrganizationCookie.value, data.id)
    const previousId = isSameUser
      ? (activeOrganizationId.value ?? cookieOrganizationId)
      : cookieOrganizationId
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
    const selected = memberships.find(org => org.id === previousId) ?? memberships[0] ?? null
    applyOrganization(selected)

    // Cookie bei initialem Laden, Konto-Wechsel oder ungültigem/entferntem Eintrag aktualisieren,
    // aber bei Hintergrund-Refreshs nicht die gültige Auswahl eines anderen Tabs überschreiben.
    const cookieValid = cookieOrganizationId !== null
      && memberships.some(org => org.id === cookieOrganizationId)
    if (!isSameUser || !cookieValid) {
      syncOrganizationCookie(data.id, selected?.id ?? null)
    }
  }

  // Benutzer zurücksetzen
  function clearUser() {
    nuxtApp.runWithContext(() => clearNuxtState(key => key.startsWith(FEATURE_STATE_PREFIX)))
    activeOrganizationId.value = null
    passwordConfirmation.value = { seconds: 0 }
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
      passwordConfirmation.value = { seconds: response.passwordConfirmedSeconds }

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

    activeOrganizationCookie.value = undefined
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
  switchingOrganization,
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