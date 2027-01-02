import { onScopeDispose, ref } from 'vue'
import { toast } from 'vue-sonner'
import type { PlanerAttachment } from '@/components/aktionen/PlanerAttachments.vue'
import {
  attachmentLimitError,
  attachmentLinkError,
  preparePendingFiles,
  releaseAttachmentUrls,
} from '@/lib/plannerPendingAttachments'

/** Anhänge, die erst beim Speichern des Blocks hochgeladen werden. Gemeinsam für Modal und Drawer. */
export function usePendingPlanerAttachments(options: {
  read: () => PlanerAttachment[]
  write: (attachments: PlanerAttachment[]) => void
  uploadedBy: () => string
}) {
  const isPreparing = ref(false)
  const owned = new Map<string, PlanerAttachment>()
  let session = 0

  function release(attachments: PlanerAttachment[]) {
    releaseAttachmentUrls(attachments)
    for (const attachment of attachments) owned.delete(attachment.id)
  }

  /** Beim Öffnen, Schließen oder Blockwechsel: laufende Vorbereitung gehört nicht mehr zum Entwurf. */
  function startSession() {
    session += 1
    isPreparing.value = false
  }

  async function addFiles(files: File[]) {
    const current = session
    isPreparing.value = true
    try {
      const { attachments, errors } = await preparePendingFiles(files, options.uploadedBy(), options.read().length)
      if (current !== session) {
        releaseAttachmentUrls(attachments)
        return
      }
      for (const attachment of attachments) owned.set(attachment.id, attachment)
      if (attachments.length > 0) options.write([...options.read(), ...attachments])
      if (errors.length > 0) toast.error(errors.join(' '))
    }
    finally {
      if (current === session) isPreparing.value = false
    }
  }

  function addLink(attachment: PlanerAttachment) {
    const error = attachmentLimitError(options.read().length) ?? attachmentLinkError(attachment)
    if (error) {
      toast.error(error)
      return
    }
    options.write([...options.read(), { ...attachment, pending: true }])
  }

  function remove(id: string) {
    release(options.read().filter(attachment => attachment.id === id))
    options.write(options.read().filter(attachment => attachment.id !== id))
  }

  function rejectFiles(files: File[]) {
    const names = files.map(file => file.name).join(', ')
    toast.error(
      files.length === 1
        ? `„${names}“ ist größer als 5 MB und wurde nicht hochgeladen.`
        : `Diese Dateien überschreiten das Limit von 5 MB: ${names}`,
    )
  }

  onScopeDispose(() => {
    startSession()
    release([...owned.values()])
  })

  return { isPreparing, startSession, addFiles, addLink, remove, rejectFiles, release }
}
