import siteLogo from '~/assets/img/logo/vatiplani-logo-light.svg?url'
import donBoscoSquareLogo from '~/assets/img/logo/don-bosco-square.svg?url'

export { profileImages, defaultAvatar } from './profileImages'

// Name, Beschreibung, Version und Entwickler sind in der Toolverwaltung bearbeitbar.
// Diese Werte gelten nur, wenn das Backend nicht erreichbar ist (siehe useProgramData).
export const programData = {
  programName: 'VatiPlani',
  programDescripption: 'Materialverwaltung für Pfadfinder',
  programVersion: 'dev_0.5.1',
  programLogo: siteLogo,
  programLanguage: 'de-DE',
  programDeveloper: 'DPSG Stamm Don Bosco Berlin'
} as const

// Resolve only known local assets and server-generated organization logo keys.
export function getOrganizationLogo(logoKey: string | null | undefined): string | null {
  const uploaded = logoKey?.match(/^upload-([1-9][0-9]{0,19})(?:-([a-f0-9]{32}))?$/)
  if (uploaded) return `/api/organizations/${uploaded[1]}/logo${uploaded[2] ? `?v=${uploaded[2]}` : ''}`
  return logoKey === 'don-bosco-square' || logoKey === 'don-bosco-square.svg'
    ? donBoscoSquareLogo
    : null
}

// Development fixture only; production navigation uses useCurrentUser().organizations.
export const defaultOrganizations = [
  {
    id: 'don-bosco',
    name: 'Don Bosco',
    subtitle: 'DPSG Stamm Berlin',
    logo: donBoscoSquareLogo,
  },
] as const