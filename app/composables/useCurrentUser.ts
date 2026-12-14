import { computed } from 'vue'
import { defaultAvatar } from '@/lib/profileImages'

export interface CurrentUser {
  firstName: string
  lastName: string
  email: string
  group: string
  role: string
  organization: string
  status: string
  memberSince: string
  avatar: string
  twoFactorEnabled: boolean

  // Permissions
  platformPermissions: string[]
  organizationPermissions: string[]
}

export function useCurrentUser() {
  const user = useState<CurrentUser>('current-user', () => ({
    firstName: 'Benjamin',
    lastName: 'Kaczynski',
    email: 'name@beispiel.de',
    group: 'Mitglied',
    role: 'Administrator',
    organization: 'Stamm Don Bosco',
    status: 'Aktiv',
    memberSince: '2026-12-01',
    avatar: defaultAvatar,
    twoFactorEnabled: false,

    // Temporäre Testberechtigungen
    platformPermissions: [
      'Platform.settings.view',
      'Platform.users.view',
      'Organization.view',
    ],

    organizationPermissions: [
      'User.view',
      'User.create',
      'User.edit',
      'User.delete',
    ],
  }))

  // Vollständiger Benutzername
  const fullName = computed(() => {
    return `${user.value.firstName} ${user.value.lastName}`.trim()
  })

  // Initialen
  const initials = computed(() => {
    return (
      user.value.firstName.charAt(0) +
      user.value.lastName.charAt(0)
    ).toUpperCase()
  })

  // Mitglied seit
  const memberSince = computed(() => {
    return new Intl.DateTimeFormat('de-DE', {
      month: 'long',
      year: 'numeric',
    }).format(new Date(user.value.memberSince))
  })

  // Benutzerinformationen für die Sidebar
  const sidebarUser = computed(() => ({
    name: fullName.value,
    type: user.value.group,
    role: user.value.role,
    avatar: user.value.avatar || defaultAvatar,
  }))

  // Benutzerinformationen aktualisieren
  function updateUser(data: Partial<CurrentUser>) {
    Object.assign(user.value, data)
  }

  // Profilbild aktualisieren
  function setAvatar(avatar: string) {
    user.value.avatar = avatar
  }

  // 2FA-Status aktualisieren
  function setTwoFactorEnabled(enabled: boolean) {
    user.value.twoFactorEnabled = enabled
  }

  return {
    user,
    fullName,
    initials,
    memberSince,
    sidebarUser,
    updateUser,
    setAvatar,
    setTwoFactorEnabled,
  }
}