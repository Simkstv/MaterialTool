import { computed } from 'vue'
import {
  defaultAvatar,
  profileImages,
} from '@/lib/profileImages'
import { mockCurrentUser } from '@/mocks/currentUser'
// Datenstruktur der API
export interface ApiUser {
  id: string
  firstName: string
  lastName: string
  email: string
  avatarKey: string | null
  memberSince: string
  status: string
  twoFactorEnabled: boolean
  platformRoles: string[]
  platformPermissions: string[]
  organizationPermissions: string[]
}

// Antwort von /api/auth/me
export type AuthResponse =
  | { authenticated: false }
  | { authenticated: true; user: ApiUser }

// Datenstruktur für das Frontend
export interface CurrentUser extends ApiUser {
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

  // API-Daten übernehmen
  function setUser(data: ApiUser) {
    user.value = {
      ...data,

      avatar: profileImages.find(
        image => image.name === data.avatarKey,
      )?.url ?? defaultAvatar,

      group: data.platformRoles.length
        ? 'Plattform'
        : 'Benutzer',

      role: data.platformRoles
        .map(role => roleLabels[role] ?? role)
        .join(', ') || 'Keine Rolle',

      organization: 'Keine Organisation ausgewählt',
    }
  }

  // Benutzer zurücksetzen
  function clearUser() {
    user.value = createEmptyUser()
  }

  // Benutzer von der API laden
  async function fetchUser(): Promise<boolean> {
    loading.value = true

    try {
      // Frontend-only Development
      if (frontendOnly) {
        if (user.value.id !== mockCurrentUser.id) {
          setUser(structuredClone(mockCurrentUser))

          user.value.organization = 'Testorganisation'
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

    return new Intl.DateTimeFormat('de-DE', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(date)
  })

  // Benutzerinformationen für die Sidebar
  const sidebarUser = computed(() => ({
    name: fullName.value,
    type: user.value.group,
    role: user.value.role,
    avatar: user.value.avatar || defaultAvatar,
  }))

  // Profilinformationen lokal aktualisieren
  // TODO: An Profil-API anbinden
  function updateUser(
    data: Partial<
      Pick<CurrentUser, 'firstName' | 'lastName' | 'email'>
    >,
  ) {
    if (!authenticated.value) return

    Object.assign(user.value, data)
  }

  // Profilbild lokal aktualisieren
  // TODO: An Avatar-API anbinden
  function setAvatar(avatar: string) {
    if (!authenticated.value) return

    user.value.avatar = avatar
  }

  // 2FA darf erst nach serverseitiger Bestätigung
  // als aktiviert angezeigt werden.
  function setTwoFactorEnabled(_enabled: boolean) {
    // TODO: 2FA-Backend implementieren
  }

return {
  user,
  loading,
  authenticated,
  frontendOnly,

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