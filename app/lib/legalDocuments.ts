// Öffentliche Texte. Schlüssel müssen zu LegalDocumentKeys in UserRepository.PlatformContent.cs passen.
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

/** Alle in der Tool-Verwaltung gepflegten Texte. Ohne `path` gibt es keine öffentliche Seite. */
export const editableLegalDocuments = {
  ...legalDocuments,
  'admin-hinweis': {
    title: 'Admin-Hinweis',
    description: 'Hinweis zu Datenschutz und Sicherheit, den Admins vor der Verwaltung bestätigen',
    path: null,
  },
} as const

export type EditableLegalDocumentKey = keyof typeof editableLegalDocuments
export const editableLegalDocumentKeys = Object.keys(editableLegalDocuments) as EditableLegalDocumentKey[]
