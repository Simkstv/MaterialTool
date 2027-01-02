import type { EditableLegalDocumentKey, LegalDocumentKey } from '@/lib/legalDocuments'

export interface ProgramData {
  name: string
  description: string
  version: string
  developer: string
}
interface Revisioned {
  revision: number
  updatedAt: string | null
}
export type StoredProgramData = ProgramData & Revisioned
export interface LegalDocument {
  key: LegalDocumentKey
  body: string
  updatedAt: string | null
}
export type StoredLegalDocument = Omit<LegalDocument, 'key'> & { key: EditableLegalDocumentKey } & Revisioned
export interface PlatformContent {
  programData: StoredProgramData
  documents: StoredLegalDocument[]
}

// Grenzen müssen zu UserRepository.PlatformContent.cs passen.
export const programDataLimits = { name: 60, description: 200, version: 40, developer: 120 } as const
export const legalBodyMaxLength = 60000

export function normalizeProgramData(value: ProgramData): ProgramData {
  return {
    name: value.name.trim(),
    description: value.description.trim(),
    version: value.version.trim(),
    developer: value.developer.trim(),
  }
}
export function validProgramData(value: ProgramData): boolean {
  return value.name.trim().length > 0
    && (Object.keys(programDataLimits) as (keyof ProgramData)[]).every(key =>
      value[key].length <= programDataLimits[key] && !/[\u0000-\u001f\u007f-\u009f]/.test(value[key]))
}
export function normalizeLegalBody(value: string): string {
  return value.replace(/\r\n?/g, '\n').trim()
}
export function validLegalBody(value: string): boolean {
  const body = normalizeLegalBody(value)
  return body.length > 0 && body.length <= legalBodyMaxLength
    && !/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/.test(body)
}

const options = { cache: 'no-store' as const, retry: 0 }
export const platformContentApi = {
  get(signal?: AbortSignal): Promise<PlatformContent> {
    return $fetch<PlatformContent>('/api/platform/content', { ...options, signal })
  },
  updateProgramData(value: ProgramData, expectedRevision: number): Promise<StoredProgramData> {
    return $fetch<StoredProgramData>('/api/platform/content/program-data', {
      ...options, method: 'PUT', body: { ...normalizeProgramData(value), expectedRevision },
    })
  },
  updateLegalDocument(key: EditableLegalDocumentKey, body: string, expectedRevision: number): Promise<StoredLegalDocument> {
    return $fetch<StoredLegalDocument>(`/api/platform/content/legal/${key}`, {
      ...options, method: 'PUT', body: { body: normalizeLegalBody(body), expectedRevision },
    })
  },
}
