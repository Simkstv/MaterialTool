<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import {
  Download,
  File as FileIcon,
  FileSpreadsheet,
  FileText,
  Folder,
  Image as ImageIcon,
  Link2,
  Loader2,
  Plus,
  Presentation,
  Trash2,
  Upload,
} from '@lucide/vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import PdfThumbnail from '@/components/common/PdfThumbnail.vue'
import PhotoPreviewDialog, { type PreviewKind } from '@/components/common/PhotoPreviewDialog.vue'
import ResponsivePopover from '@/components/common/ResponsivePopover.vue'
import { Separator } from '@/components/ui/separator'
import { formatFileSize } from '@/lib/format'
import { cn } from '@/lib/utils'

export type PlanerAttachmentKind =
  | 'file'
  | 'image'
  | 'pdf'
  | 'google-sheet'
  | 'google-doc'
  | 'google-slide'
  | 'google-folder'
  | 'google-drive'
  | 'link'

export interface PlanerAttachment {
  id: string
  name: string
  ext: string
  sizeLabel: string
  uploadedBy: string
  url?: string
  isObjectUrl?: boolean
  kind?: PlanerAttachmentKind
  thumbnailUrl?: string
  /** Noch nicht hochgeladen: wird erst nach dem Anlegen des Blocks gespeichert. */
  pending?: boolean
  file?: File
}

const props = withDefaults(defineProps<{
  attachments: PlanerAttachment[]
  acceptedFiles?: string
  maxFileSizeBytes?: number
  uploadedBy?: string
  columns?: 2 | 3
  showLinkAction?: boolean
  isUploading?: boolean
}>(), {
  acceptedFiles: '.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.md,.png,.jpg,.jpeg,.webp,.gif',
  maxFileSizeBytes: 5 * 1024 * 1024,
  uploadedBy: '',
  columns: 2,
  showLinkAction: true,
  isUploading: false,
})

const emit = defineEmits<{
  addFiles: [files: File[]]
  filesRejected: [files: File[]]
  addLink: [attachment: PlanerAttachment]
  remove: [id: string]
}>()

const isDraggingFiles = ref(false)
let dragDepth = 0
const fileInputRef = ref<HTMLInputElement | null>(null)
const linkPopoverOpen = ref(false)
const linkUrl = ref('')
const linkName = ref('')
const linkError = ref('')
const isFetchingLinkTitle = ref(false)
const failedThumbnails = reactive<Record<string, boolean>>({})

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'])
const SHEET_EXTS = new Set(['xls', 'xlsx', 'csv', 'ods'])
const DOC_EXTS = new Set(['doc', 'docx', 'txt', 'md', 'rtf', 'odt'])
const SLIDE_EXTS = new Set(['ppt', 'pptx', 'odp'])

function resolveKind(att: PlanerAttachment): PlanerAttachmentKind {
  if (att.kind) return att.kind
  const ext = att.ext.toLowerCase()
  if (IMAGE_EXTS.has(ext)) return 'image'
  if (ext === 'pdf') return 'pdf'
  if (att.url) {
    const parsed = parseExternalUrl(att.url)
    if (parsed.kind !== 'link') return parsed.kind
  }
  if (ext === 'link') return 'link'
  return 'file'
}

function parseExternalUrl(rawUrl: string): {
  kind: PlanerAttachmentKind
  defaultName: string
  ext: string
  thumbnailUrl?: string
} {
  const trimmed = rawUrl.trim()
  let parsed: URL | null = null
  try {
    parsed = new URL(trimmed)
  }
  catch {
    return { kind: 'link', defaultName: trimmed, ext: 'link' }
  }

  const host = parsed.hostname.toLowerCase()
  const path = parsed.pathname

  // Google Sheets
  const sheetMatch = path.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/)
  if (host.includes('docs.google.com') && sheetMatch) {
    return {
      kind: 'google-sheet',
      defaultName: 'Google Tabelle',
      ext: 'sheet',
      thumbnailUrl: `https://drive.google.com/thumbnail?id=${sheetMatch[1]}&sz=w800`,
    }
  }

  // Google Docs
  const docMatch = path.match(/\/document\/d\/([a-zA-Z0-9_-]+)/)
  if (host.includes('docs.google.com') && docMatch) {
    return {
      kind: 'google-doc',
      defaultName: 'Google Dokument',
      ext: 'doc',
      thumbnailUrl: `https://drive.google.com/thumbnail?id=${docMatch[1]}&sz=w800`,
    }
  }

  // Google Slides
  const slideMatch = path.match(/\/presentation\/d\/([a-zA-Z0-9_-]+)/)
  if (host.includes('docs.google.com') && slideMatch) {
    return {
      kind: 'google-slide',
      defaultName: 'Google Präsentation',
      ext: 'slide',
      thumbnailUrl: `https://drive.google.com/thumbnail?id=${slideMatch[1]}&sz=w800`,
    }
  }

  // Google Drive Folder
  if (host.includes('drive.google.com') && path.includes('/folders/')) {
    return {
      kind: 'google-folder',
      defaultName: 'Google Drive-Ordner',
      ext: 'folder',
    }
  }

  // Google Drive File
  const driveFileMatch = path.match(/\/file\/d\/([a-zA-Z0-9_-]+)/)
  const driveOpenId = parsed.searchParams.get('id')
  if (host.includes('drive.google.com') && (driveFileMatch || driveOpenId)) {
    const fileId = driveFileMatch?.[1] ?? driveOpenId
    return {
      kind: 'google-drive',
      defaultName: 'Google Drive-Datei',
      ext: 'drive',
      thumbnailUrl: fileId ? `https://drive.google.com/thumbnail?id=${fileId}&sz=w800` : undefined,
    }
  }

  const hostLabel = host.replace(/^www\./, '')
  return {
    kind: 'link',
    defaultName: hostLabel || 'Externer Link',
    ext: 'link',
  }
}

const detectedLinkPreview = computed(() => {
  const val = linkUrl.value.trim()
  if (!val) return null
  return parseExternalUrl(val.startsWith('http') ? val : `https://${val}`)
})

function kindMeta(att: PlanerAttachment) {
  const kind = resolveKind(att)
  const ext = att.ext.toLowerCase()

  if (kind === 'image') {
    return {
      icon: ImageIcon,
      iconClass: 'text-destructive',
      label: ext.toUpperCase(),
      isGoogle: false,
    }
  }
  if (kind === 'google-sheet' || SHEET_EXTS.has(ext)) {
    return {
      icon: FileSpreadsheet,
      iconClass: 'text-brand-mint-solid',
      label: kind === 'google-sheet' ? 'Google Sheets' : ext.toUpperCase(),
      isGoogle: kind === 'google-sheet',
    }
  }
  if (kind === 'google-doc' || DOC_EXTS.has(ext)) {
    return {
      icon: FileText,
      iconClass: 'text-status-out-dot',
      label: kind === 'google-doc' ? 'Google Docs' : ext.toUpperCase(),
      isGoogle: kind === 'google-doc',
    }
  }
  if (kind === 'google-slide' || SLIDE_EXTS.has(ext)) {
    return {
      icon: Presentation,
      iconClass: 'text-status-damaged-dot',
      label: kind === 'google-slide' ? 'Google Slides' : ext.toUpperCase(),
      isGoogle: kind === 'google-slide',
    }
  }
  if (kind === 'pdf') {
    return {
      icon: FileText,
      iconClass: 'text-destructive',
      label: 'PDF',
      isGoogle: false,
    }
  }
  if (kind === 'google-folder') {
    return {
      icon: Folder,
      iconClass: 'text-muted-foreground',
      label: 'Google Drive',
      isGoogle: true,
    }
  }
  if (kind === 'google-drive') {
    return {
      icon: FileIcon,
      iconClass: 'text-status-out-dot',
      label: 'Google Drive',
      isGoogle: true,
    }
  }
  if (kind === 'link') {
    return {
      icon: Link2,
      iconClass: 'text-muted-foreground',
      label: 'Link',
      isGoogle: false,
    }
  }
  return {
    icon: FileIcon,
    iconClass: 'text-muted-foreground',
    label: ext.toUpperCase() || 'Datei',
    isGoogle: false,
  }
}

function previewImageUrl(att: PlanerAttachment): string | null {
  if (failedThumbnails[att.id]) return null
  const kind = resolveKind(att)
  if (kind === 'image' && att.url) return att.url
  if (att.thumbnailUrl) return att.thumbnailUrl
  return null
}

function isPdfPreview(att: PlanerAttachment): boolean {
  if (failedThumbnails[att.id]) return false
  return resolveKind(att) === 'pdf' && Boolean(att.url)
}

function isDownloadable(att: PlanerAttachment): boolean {
  const kind = resolveKind(att)
  if (!att.url) return false
  if (kind.startsWith('google-') || kind === 'link') return false
  return true
}

function handleFileSelect(event: Event) {
  const input = event.target as HTMLInputElement
  if (input.files?.length) {
    emitValidFiles(input.files)
  }
  input.value = ''
}

function hasDraggedFiles(event: DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes('Files')
}

function handleDragEnter(event: DragEvent) {
  if (!hasDraggedFiles(event)) return
  dragDepth++
  isDraggingFiles.value = true
}

function handleDragOver(event: DragEvent) {
  if (!hasDraggedFiles(event)) return
  isDraggingFiles.value = true
}

function handleDragLeave(event: DragEvent) {
  const currentTarget = event.currentTarget
  const relatedTarget = event.relatedTarget
  if (currentTarget instanceof HTMLElement && relatedTarget instanceof Node && !currentTarget.contains(relatedTarget)) {
    dragDepth = 0
    isDraggingFiles.value = false
    return
  }
  if (dragDepth > 0) dragDepth--
  if (dragDepth === 0) {
    isDraggingFiles.value = false
  }
}

function handleFileDrop(event: DragEvent) {
  dragDepth = 0
  isDraggingFiles.value = false
  if (event.dataTransfer?.files?.length) {
    emitValidFiles(event.dataTransfer.files)
  }
}

function emitValidFiles(files: FileList | File[]) {
  if (props.isUploading) return
  const all = Array.from(files)
  const valid = all.filter(f => f.size <= props.maxFileSizeBytes)
  const rejected = all.filter(f => f.size > props.maxFileSizeBytes)
  if (valid.length) emit('addFiles', valid)
  if (rejected.length) emit('filesRejected', rejected)
}

function resetLinkForm() {
  linkUrl.value = ''
  linkName.value = ''
  linkError.value = ''
}

async function submitLink() {
  if (isFetchingLinkTitle.value) return

  let raw = linkUrl.value.trim()
  if (!raw) {
    linkError.value = 'Bitte einen Link einfügen.'
    return
  }
  if (!/^https?:\/\//i.test(raw)) {
    raw = `https://${raw}`
  }

  try {
    // Validate URL syntax
    // eslint-disable-next-line no-new
    new URL(raw)
  }
  catch {
    linkError.value = 'Bitte eine gültige URL eingeben.'
    return
  }

  const info = parseExternalUrl(raw)
  let finalName = linkName.value.trim()

  if (!finalName) {
    isFetchingLinkTitle.value = true
    try {
      const result = await $fetch<{ title: string | null }>('/api/link-title', {
        query: { url: raw },
      })
      finalName = result.title?.trim() || ''
    }
    catch {
      finalName = ''
    }
    finally {
      isFetchingLinkTitle.value = false
    }
  }

  emit('addLink', {
    id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: finalName || info.defaultName,
    ext: info.ext,
    sizeLabel: info.kind.startsWith('google-') ? 'Google Drive' : 'Link',
    uploadedBy: props.uploadedBy,
    url: raw,
    kind: info.kind,
    thumbnailUrl: info.thumbnailUrl,
  })

  resetLinkForm()
  linkPopoverOpen.value = false
}

const lightboxOpen = ref(false)
const activeAttachmentId = ref<string | null>(null)

const EXTERNAL_LINK_KINDS = new Set<PlanerAttachmentKind>([
  'link',
  'google-sheet',
  'google-doc',
  'google-slide',
  'google-folder',
  'google-drive',
])

function isExternalLink(att: PlanerAttachment): boolean {
  return EXTERNAL_LINK_KINDS.has(resolveKind(att))
}

function canOpenInLightbox(att: PlanerAttachment): boolean {
  if (isExternalLink(att)) return false
  return Boolean(att.url || previewImageUrl(att))
}

const lightboxItems = computed(() => props.attachments.filter(canOpenInLightbox))

const activeLightboxIndex = computed(() =>
  activeAttachmentId.value
    ? lightboxItems.value.findIndex(att => att.id === activeAttachmentId.value)
    : -1,
)

const activeAttachment = computed(() =>
  activeLightboxIndex.value >= 0 ? (lightboxItems.value[activeLightboxIndex.value] ?? null) : null,
)

const activePreview = computed<{
  kind: PreviewKind
  src: string | null
  downloadable: boolean
  externalUrl: string | null
  meta: string
}>(() => {
  const att = activeAttachment.value
  if (!att) {
    return { kind: 'image', src: null, downloadable: false, externalUrl: null, meta: '' }
  }

  const kind = resolveKind(att)
  const metaParts = [kindMeta(att).label, att.sizeLabel !== 'Google Drive' ? att.sizeLabel : null, att.uploadedBy ? `Von ${att.uploadedBy}` : null]
    .filter(Boolean)
    .join(' · ')

  if (kind === 'image' && att.url) {
    return { kind: 'image', src: att.url, downloadable: true, externalUrl: null, meta: metaParts }
  }

  if (kind === 'pdf' && att.url) {
    return { kind: 'pdf', src: att.url, downloadable: true, externalUrl: att.url, meta: metaParts }
  }

  const thumb = previewImageUrl(att)
  if (thumb) {
    return { kind: 'image', src: thumb, downloadable: false, externalUrl: att.url ?? null, meta: metaParts }
  }

  const downloadable = isDownloadable(att)
  return {
    kind: 'file',
    src: downloadable ? (att.url ?? null) : null,
    downloadable,
    externalUrl: !downloadable ? (att.url ?? null) : null,
    meta: metaParts,
  }
})

const lightboxCounter = computed(() =>
  lightboxItems.value.length > 1 && activeLightboxIndex.value >= 0
    ? `${activeLightboxIndex.value + 1} / ${lightboxItems.value.length}`
    : undefined,
)

const hasPrevAttachment = computed(() => activeLightboxIndex.value > 0)
const hasNextAttachment = computed(() =>
  activeLightboxIndex.value >= 0 && activeLightboxIndex.value < lightboxItems.value.length - 1,
)

function goToPrevAttachment() {
  if (!hasPrevAttachment.value) return
  activeAttachmentId.value = lightboxItems.value[activeLightboxIndex.value - 1]!.id
}

function goToNextAttachment() {
  if (!hasNextAttachment.value) return
  activeAttachmentId.value = lightboxItems.value[activeLightboxIndex.value + 1]!.id
}

watch(lightboxItems, (items) => {
  if (!lightboxOpen.value || !activeAttachmentId.value) return
  if (!items.some(item => item.id === activeAttachmentId.value)) {
    lightboxOpen.value = false
    activeAttachmentId.value = null
  }
})

function openAttachment(att: PlanerAttachment) {
  if (canOpenInLightbox(att)) {
    activeAttachmentId.value = att.id
    lightboxOpen.value = true
    return
  }
  if (!att.url) return
  window.open(att.url, '_blank', 'noopener,noreferrer')
}

function markThumbnailFailed(id: string) {
  failedThumbnails[id] = true
}

function maxFileSizeLabel(): string {
  return formatFileSize(props.maxFileSizeBytes)
}
</script>

<template>
  <section
    :class="cn(
      'flex flex-col gap-3 rounded-xl transition-colors',
      isDraggingFiles && 'bg-muted/60 ring-2 ring-dashed ring-ring',
    )"
    @dragenter.prevent="handleDragEnter"
    @dragover.prevent="handleDragOver"
    @dragleave.prevent="handleDragLeave"
    @drop.prevent="handleFileDrop"
  >
    <!-- Header -->
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        <h3 class="text-sm font-medium leading-5 text-muted-foreground">
          Anhänge
        </h3>
        <Badge
          v-if="props.attachments.length > 0"
          variant="secondary"
          size="sm"
          class="text-muted-foreground tabular-nums"
        >
          {{ props.attachments.length }}
        </Badge>
      </div>

      <input
        ref="fileInputRef"
        type="file"
        multiple
        :accept="props.acceptedFiles"
        class="hidden"
        @change="handleFileSelect"
      >

      <div class="flex items-center gap-1">
        <ResponsivePopover
          v-if="props.showLinkAction"
          v-model:open="linkPopoverOpen"
          title="Link hinzufügen"
          align="end"
          content-class="w-80 p-3"
          @update:open="(open) => { if (!open) resetLinkForm() }"
        >
          <template #trigger>
            <Button
              type="button"
              variant="ghost"
              size="sm"
            >
              <Link2 class="size-3.5" />
              Link
            </Button>
          </template>

          <form
            class="flex flex-col gap-3 md:gap-2.5"
            @submit.prevent="submitLink"
          >
            <span class="hidden text-sm font-medium text-foreground md:inline">
              Link hinzufügen
            </span>

            <Input
              v-model="linkUrl"
              placeholder="https://docs.google.com/…"
              aria-label="Google Drive oder Datei-URL"
              @input="linkError = ''"
            />

            <Input
              v-model="linkName"
              :placeholder="detectedLinkPreview?.defaultName || 'Titel (optional)'"
              aria-label="Anzeigename"
            />

            <p
              v-if="linkError"
              class="text-xs text-destructive"
            >
              {{ linkError }}
            </p>

            <div class="flex items-center justify-end gap-1.5 pt-1 md:pt-0.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                @click="linkPopoverOpen = false"
              >
                Abbrechen
              </Button>
              <Button
                type="submit"
                size="sm"
                :disabled="isFetchingLinkTitle"
              >
                <Loader2
                  v-if="isFetchingLinkTitle"
                  class="size-3.5 animate-spin"
                />
                Hinzufügen
              </Button>
            </div>
          </form>
        </ResponsivePopover>

        <Separator
          v-if="props.showLinkAction"
          orientation="vertical"
          class="mx-1 data-[orientation=vertical]:h-4"
        />

        <Button
          type="button"
          variant="ghost"
          size="sm"
          :disabled="props.isUploading"
          @click="fileInputRef?.click()"
        >
          <Loader2
            v-if="props.isUploading"
            class="size-3.5 animate-spin"
          />
          <Plus
            v-else
            class="size-3.5"
          />
          Datei
        </Button>
      </div>
    </div>

    <!-- Google Drive-style Card Grid -->
    <div
      v-if="props.attachments.length > 0"
      :class="cn(
        'grid gap-3',
        props.columns === 3 ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2',
      )"
    >
      <div
        v-for="att in props.attachments"
        :key="att.id"
        class="group flex flex-col gap-2 rounded-xl bg-muted/50 p-2.5 transition-colors hover:bg-muted/80"
      >
        <!-- Card header: icon + filename + more menu -->
        <div class="flex items-center gap-2">
          <component
            :is="kindMeta(att).icon"
            :class="cn('size-4 shrink-0', kindMeta(att).iconClass)"
          />
          <span
            class="min-w-0 flex-1 truncate text-sm font-medium text-foreground"
            :title="att.name"
          >
            {{ att.name }}
          </span>

          <div class="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity duration-150 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
            <Button
              v-if="isDownloadable(att)"
              as="a"
              :href="att.url"
              :download="att.name"
              variant="ghost"
              size="icon-xs"
              class="text-muted-foreground hover:text-foreground"
              :aria-label="`${att.name} herunterladen`"
            >
              <Download class="size-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              class="text-muted-foreground hover:text-destructive"
              :aria-label="`${att.name} löschen`"
              :disabled="props.isUploading"
              @click="emit('remove', att.id)"
            >
              <Trash2 class="size-3.5" />
            </Button>
          </div>
        </div>

        <!-- Card preview area -->
        <component
          :is="isExternalLink(att) && att.url ? 'a' : 'button'"
          :href="isExternalLink(att) && att.url ? att.url : undefined"
          :target="isExternalLink(att) && att.url ? '_blank' : undefined"
          :rel="isExternalLink(att) && att.url ? 'noopener noreferrer' : undefined"
          :type="isExternalLink(att) && att.url ? undefined : 'button'"
          class="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-lg bg-card text-left transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          :aria-label="isExternalLink(att) && att.url ? `${att.name} in neuem Tab öffnen` : `${att.name} öffnen`"
          @click="isExternalLink(att) && att.url ? undefined : openAttachment(att)"
        >
          <!-- Image or Google Drive thumbnail -->
          <img
            v-if="previewImageUrl(att)"
            :src="previewImageUrl(att)!"
            :alt="att.name"
            loading="lazy"
            decoding="async"
            referrerpolicy="no-referrer"
            class="size-full object-cover object-top"
            @error="markThumbnailFailed(att.id)"
          >

          <!-- PDF inline preview (rendered page 1 via pdf.js) -->
          <PdfThumbnail
            v-else-if="isPdfPreview(att)"
            :src="att.url!"
            :alt="att.name"
            @error="markThumbnailFailed(att.id)"
          />

          <!-- Fallback: Google Sheet / Excel stylized mini grid -->
          <div
            v-else-if="resolveKind(att) === 'google-sheet' || SHEET_EXTS.has(att.ext.toLowerCase())"
            class="flex size-full flex-col gap-1.5 bg-card p-3"
          >
            <div class="grid grid-cols-4 gap-1">
              <span
                v-for="n in 4"
                :key="`h-${n}`"
                class="h-2.5 rounded-[2px] bg-brand-mint"
              />
            </div>
            <div
              v-for="row in 5"
              :key="`r-${row}`"
              class="grid grid-cols-4 gap-1"
            >
              <span
                v-for="col in 4"
                :key="`c-${row}-${col}`"
                class="h-2 rounded-[2px] bg-muted"
              />
            </div>
          </div>

          <!-- Fallback: Google Doc / Word / PDF stylized mini page -->
          <div
            v-else-if="resolveKind(att) === 'google-doc' || resolveKind(att) === 'pdf' || DOC_EXTS.has(att.ext.toLowerCase())"
            class="flex size-full flex-col gap-2 bg-card p-3.5"
          >
            <span class="h-2.5 w-2/3 rounded-full bg-muted-foreground/25" />
            <span class="h-1.5 w-full rounded-full bg-muted" />
            <span class="h-1.5 w-11/12 rounded-full bg-muted" />
            <span class="h-1.5 w-4/5 rounded-full bg-muted" />
            <span class="mt-1 h-1.5 w-full rounded-full bg-muted" />
            <span class="h-1.5 w-3/4 rounded-full bg-muted" />
          </div>

          <!-- Fallback: Google Slides / Presentation stylized mini slide -->
          <div
            v-else-if="resolveKind(att) === 'google-slide' || SLIDE_EXTS.has(att.ext.toLowerCase())"
            class="flex size-full flex-col items-center justify-center gap-2 bg-card p-4"
          >
            <div class="flex h-full w-full flex-col justify-center gap-2 rounded-md border border-border bg-muted/40 p-3">
              <span class="h-2.5 w-3/4 rounded-full bg-status-damaged-dot/40" />
              <span class="h-1.5 w-1/2 rounded-full bg-muted-foreground/20" />
            </div>
          </div>

          <!-- Fallback: Generic / Folder / Link -->
          <div
            v-else
            class="flex flex-col items-center justify-center gap-1.5 text-muted-foreground"
          >
            <component
              :is="kindMeta(att).icon"
              :class="cn('size-8', kindMeta(att).iconClass)"
            />
            <span class="text-xs font-medium">
              {{ kindMeta(att).label }}
            </span>
          </div>
        </component>
      </div>
    </div>

    <!-- Empty State Dropzone -->
    <button
      v-else
      type="button"
      :disabled="props.isUploading"
      class="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-transparent px-4 py-4 text-center text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground active:bg-muted/60 active:text-foreground disabled:pointer-events-none disabled:opacity-60"
      @click="fileInputRef?.click()"
    >
      <Loader2
        v-if="props.isUploading"
        class="size-4 shrink-0 animate-spin"
      />
      <Upload
        v-else
        class="size-4 shrink-0"
      />
      <span class="whitespace-nowrap text-sm">
        {{ props.isUploading ? 'Wird hochgeladen …' : 'Datei auswählen' }}
        <span
          v-if="!props.isUploading"
          class="text-xs text-muted-foreground/80"
        >
          (max. {{ maxFileSizeLabel().replace(',0 ', ' ') }})
        </span>
      </span>
    </button>
    <PhotoPreviewDialog
      v-model:open="lightboxOpen"
      :src="activePreview.src"
      :kind="activePreview.kind"
      :alt="activeAttachment?.name || 'Anhang'"
      :title="activeAttachment?.name || 'Anhang'"
      :meta="activePreview.meta || undefined"
      :downloadable="activePreview.downloadable"
      :external-url="activePreview.externalUrl"
      :counter="lightboxCounter"
      :has-prev="hasPrevAttachment"
      :has-next="hasNextAttachment"
      @prev="goToPrevAttachment"
      @next="goToNextAttachment"
    />
  </section>
</template>
