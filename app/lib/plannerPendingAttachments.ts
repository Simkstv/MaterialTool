import type { PlanerAttachment } from '@/components/aktionen/PlanerAttachments.vue'
import { validateActionAttachmentFile } from '@/lib/actionsApiModel'
import { inferAttachmentMimeType } from '@/lib/actionPlannerModel'
import { formatFileSize } from '@/lib/format'
import { compressImageToWebP, IMAGE_COMPRESSION_PRESETS } from '@/lib/imageCompression'

// Grenzen wie im Backend (ActionPlannerRepository, ActionPlannerValidation).
const MAX_ATTACHMENTS_PER_BLOCK = 50
const MAX_URL_LENGTH = 2000
const MAX_NAME_LENGTH = 255
const LIMIT_ERROR = `Maximal ${MAX_ATTACHMENTS_PER_BLOCK} Anhänge pro Block sind erlaubt.`

export function attachmentFileError(file: File): string | null {
  if (file.name.length > MAX_NAME_LENGTH) return `Der Dateiname darf höchstens ${MAX_NAME_LENGTH} Zeichen lang sein.`
  const knownType = file.type === 'application/octet-stream' ? '' : file.type
  const type = inferAttachmentMimeType({ name: file.name, type: knownType } as File)
  return validateActionAttachmentFile({ name: file.name, type, size: file.size })
}

export function attachmentLinkError(link: Pick<PlanerAttachment, 'name' | 'url'>): string | null {
  const url = link.url ?? ''
  if (!/^https?:\/\//i.test(url)) return 'Der Link muss mit http:// oder https:// beginnen.'
  if (url.length > MAX_URL_LENGTH) return `Der Link darf höchstens ${MAX_URL_LENGTH} Zeichen lang sein.`
  if (link.name.length > MAX_NAME_LENGTH) return `Der Link-Titel darf höchstens ${MAX_NAME_LENGTH} Zeichen lang sein.`
  return null
}

export function attachmentLimitError(count: number): string | null {
  return count >= MAX_ATTACHMENTS_PER_BLOCK ? LIMIT_ERROR : null
}

/** Prüft und komprimiert Dateien, ohne sie hochzuladen. Die Objekt-URLs gibt der Aufrufer frei. */
export async function preparePendingFiles(
  files: File[],
  uploadedBy: string,
  existingCount: number,
): Promise<{ attachments: PlanerAttachment[], errors: string[] }> {
  const attachments: PlanerAttachment[] = []
  const errors: string[] = []
  for (const rawFile of files) {
    const limitError = attachmentLimitError(existingCount + attachments.length)
    if (limitError) {
      errors.push(limitError)
      break
    }
    const file = rawFile.type.startsWith('image/')
      ? await compressImageToWebP(rawFile, IMAGE_COMPRESSION_PRESETS.attachment)
      : rawFile
    const error = attachmentFileError(file)
    if (error) {
      errors.push(`„${rawFile.name}“: ${error}`)
      continue
    }
    attachments.push({
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: file.name,
      ext: file.name.split('.').pop() ?? 'dat',
      sizeLabel: formatFileSize(file.size),
      uploadedBy,
      url: URL.createObjectURL(file),
      isObjectUrl: true,
      pending: true,
      file,
    })
  }
  return { attachments, errors }
}

export function releaseAttachmentUrls(attachments: PlanerAttachment[]) {
  for (const { isObjectUrl, url } of attachments) {
    if (isObjectUrl && url) URL.revokeObjectURL(url)
  }
}

export interface PendingUploadResult<T> {
  failed: T[]
  /** Nach einem Wechsel von Aktion oder Organisation nicht mehr sicher hochgeladen. */
  aborted: T[]
  error: string
}

/** Lädt nacheinander hoch, weil jeder Anhang die Blockversion erhöht. Fehler stoppen die übrigen nicht. */
export async function uploadPendingAttachments<T>(
  items: T[],
  upload: (item: T) => Promise<{ status: 'success' | 'error' | 'stale', error?: string }>,
): Promise<PendingUploadResult<T>> {
  const result: PendingUploadResult<T> = { failed: [], aborted: [], error: '' }
  for (const [index, item] of items.entries()) {
    try {
      const outcome = await upload(item)
      if (outcome.status === 'stale') {
        result.aborted = items.slice(index)
        break
      }
      if (outcome.status === 'success') continue
      result.error ||= outcome.error ?? ''
    }
    catch (error) {
      console.error('[plannerPendingAttachments] Anhang konnte nicht hochgeladen werden:', error)
    }
    result.failed.push(item)
  }
  return result
}

interface RevisionCommand {
  kind: string
  blockId?: string
  revision?: number
  items?: RevisionCommand[]
}

/** Hebt Verlaufseinträge auf die eigene neue Blockversion, sonst gälte „Rückgängig“ als Fremdänderung. */
export function addOwnRevision(commands: RevisionCommand[], blockId: string, revision: number) {
  for (const command of commands) {
    if (command.items) addOwnRevision(command.items, blockId, revision)
    else if (command.blockId === blockId && command.revision === revision - 1) command.revision = revision
  }
}
