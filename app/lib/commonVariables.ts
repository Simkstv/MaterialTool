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

// TODO(backend): Aus der API geladene Stämme/Organisationen verwenden
export const defaultOrganizations = [
  {
    id: 'don-bosco',
    name: 'Don Bosco',
    subtitle: 'DPSG Stamm Berlin',
    logo: donBoscoSquareLogo,
  },
] as const