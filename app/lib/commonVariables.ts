import siteLogo from '~/assets/img/logo/logo.svg?url'
import donBoscoSquareLogo from '~/assets/img/logo/don-bosco-square.svg?url'

export { profileImages, defaultAvatar } from './profileImages'

export const programData = {
  programName: 'VatiPlani',
  programDescripption: 'Materialverwaltung für Pfadfinder',
  programVersion: '1.0.0',
  programLogo: siteLogo,
  programLanguage: 'de-DE',
  programDeveloper: 'DPSG Stamm Don Bosco Berlin'
} as const

// Only resolve explicitly allowed local assets, never arbitrary database URLs.
export function getOrganizationLogo(logoKey: string | null | undefined): string | null {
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