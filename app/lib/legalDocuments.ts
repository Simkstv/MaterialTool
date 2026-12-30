// Schlüssel müssen zu LegalDocumentKeys in UserRepository.PlatformContent.cs passen.
export const legalDocuments = {
  datenschutz: {
    title: 'Datenschutzerklärung',
    description: 'Informationen zur Verarbeitung personenbezogener Daten',
    path: '/rechtliches/datenschutz',
  },
  nutzungsbedingungen: {
    title: 'Nutzungsbedingungen',
    description: 'Bedingungen für die Nutzung der Plattform',
    path: '/rechtliches/nutzungsbedingungen',
  },
  impressum: {
    title: 'Impressum',
    description: 'Angaben zum Anbieter der Plattform',
    path: '/rechtliches/impressum',
  },
} as const

export type LegalDocumentKey = keyof typeof legalDocuments
export const legalDocumentKeys = Object.keys(legalDocuments) as LegalDocumentKey[]
