<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import {
  Bold,
  Italic,
  Link2,
  List,
  ListOrdered,
  Underline,
} from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  placeholder?: string
  ariaLabel?: string
  minHeightClass?: string
  compact?: boolean
  disabled?: boolean
}>(), {
  placeholder: 'Notizen hinzufügen …',
  ariaLabel: 'Notizen',
  minHeightClass: 'min-h-40',
  compact: false,
  disabled: false,
})

const modelValue = defineModel<string>({ default: '' })
// Initialen Inhalt schon beim SSR rendern, danach bleibt er nicht-reaktiv (Cursor bleibt erhalten)
const initialHtml = modelValue.value ?? ''

const editorRef = ref<HTMLDivElement | null>(null)
const linkPopoverOpen = ref(false)
const linkUrl = ref('')
const linkText = ref('')
const linkError = ref('')
let savedRange: Range | null = null

const formats = reactive({
  bold: false,
  italic: false,
  underline: false,
  unorderedList: false,
  orderedList: false,
  link: false,
})

const isEmpty = computed(() => {
  const html = modelValue.value ?? ''
  if (/<(ul|ol|li)\b/i.test(html)) return false
  const stripped = html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()
  return stripped.length === 0
})

function syncEditorContent() {
  const el = editorRef.value
  if (!el) return
  const next = modelValue.value ?? ''
  if (el.innerHTML !== next) {
    el.innerHTML = next
  }
}

watch(modelValue, (next) => {
  const el = editorRef.value
  if (!el) return
  if (document.activeElement === el) return
  if (el.innerHTML !== (next ?? '')) {
    el.innerHTML = next ?? ''
  }
})

watch(editorRef, (el) => {
  if (el) {
    syncEditorContent()
  }
})

function handleInput() {
  if (!editorRef.value) return
  modelValue.value = editorRef.value.innerHTML
}

function syncFormats() {
  const editor = editorRef.value
  const selection = window.getSelection()
  const isInside = Boolean(
    editor
    && selection
    && selection.rangeCount > 0
    && editor.contains(selection.anchorNode),
  )
  if (!isInside) {
    formats.bold = false
    formats.italic = false
    formats.underline = false
    formats.unorderedList = false
    formats.orderedList = false
    formats.link = false
    return
  }
  try {
    formats.bold = document.queryCommandState('bold')
    formats.italic = document.queryCommandState('italic')
    formats.underline = document.queryCommandState('underline')
    formats.unorderedList = document.queryCommandState('insertUnorderedList')
    formats.orderedList = document.queryCommandState('insertOrderedList')
  }
  catch {
    // Browser may throw queryCommandState errors in edge cases
  }
  const anchorEl = selection?.anchorNode instanceof HTMLElement
    ? selection.anchorNode
    : selection?.anchorNode?.parentElement
  formats.link = Boolean(anchorEl?.closest('a') && editor?.contains(anchorEl.closest('a')))
}

function execFormat(command: string) {
  if (props.disabled) return
  editorRef.value?.focus()
  document.execCommand(command, false)
  syncFormats()
  handleInput()
}

function resetLinkForm() {
  linkUrl.value = ''
  linkText.value = ''
  linkError.value = ''
  savedRange = null
}

function captureSelection() {
  const editor = editorRef.value
  const selection = window.getSelection()
  if (!editor || !selection || selection.rangeCount === 0) {
    savedRange = null
    linkText.value = ''
    return
  }
  const range = selection.getRangeAt(0)
  if (!editor.contains(range.commonAncestorContainer)) {
    savedRange = null
    linkText.value = ''
    return
  }
  savedRange = range.cloneRange()
  linkText.value = range.toString()
}

function handleLinkOpenChange(isOpen: boolean) {
  if (isOpen) {
    if (!savedRange) {
      captureSelection()
    }
  }
  else {
    resetLinkForm()
  }
}

function submitLink() {
  let raw = linkUrl.value.trim()
  if (!raw) {
    linkError.value = 'Bitte einen Link einfügen.'
    return
  }
  if (!/^https?:\/\//i.test(raw)) {
    raw = `https://${raw}`
  }

  try {
    // eslint-disable-next-line no-new
    new URL(raw)
  }
  catch {
    linkError.value = 'Bitte eine gültige URL eingeben.'
    return
  }

  const editor = editorRef.value
  if (!editor) return

  const label = linkText.value.trim() || raw
  const rangeToRestore = savedRange
  editor.focus()

  const selection = window.getSelection()
  if (selection && rangeToRestore && editor.contains(rangeToRestore.commonAncestorContainer)) {
    selection.removeAllRanges()
    selection.addRange(rangeToRestore)
    if (!rangeToRestore.collapsed) {
      document.execCommand('createLink', false, raw)
      const anchor = selection.anchorNode?.parentElement?.closest('a')
      if (anchor) {
        anchor.target = '_blank'
        anchor.rel = 'noopener noreferrer'
        if (linkText.value.trim() && anchor.textContent !== linkText.value.trim()) {
          anchor.textContent = linkText.value.trim()
        }
      }
    }
    else {
      const anchor = document.createElement('a')
      anchor.href = raw
      anchor.target = '_blank'
      anchor.rel = 'noopener noreferrer'
      anchor.textContent = label
      rangeToRestore.insertNode(anchor)
      rangeToRestore.setStartAfter(anchor)
      rangeToRestore.collapse(true)
      selection.removeAllRanges()
      selection.addRange(rangeToRestore)
    }
  }
  else {
    const anchor = document.createElement('a')
    anchor.href = raw
    anchor.target = '_blank'
    anchor.rel = 'noopener noreferrer'
    anchor.textContent = label
    editor.appendChild(anchor)
  }

  handleInput()
  linkPopoverOpen.value = false
}

function handleKeydown(event: KeyboardEvent) {
  if (!(event.metaKey || event.ctrlKey) || event.altKey) return
  const key = event.key.toLowerCase()
  if (key === 'b') {
    event.preventDefault()
    event.stopPropagation()
    execFormat('bold')
  }
  else if (key === 'i') {
    event.preventDefault()
    event.stopPropagation()
    execFormat('italic')
  }
  else if (key === 'u') {
    event.preventDefault()
    event.stopPropagation()
    execFormat('underline')
  }
}

onMounted(() => {
  document.addEventListener('selectionchange', syncFormats)
})

onBeforeUnmount(() => {
  document.removeEventListener('selectionchange', syncFormats)
})
</script>

<template>
  <div
    :class="cn(
      'group flex flex-col rounded-lg border border-border bg-background transition-shadow focus-within:border-foreground/30 focus-within:ring-2 focus-within:ring-ring/20',
      props.compact ? 'px-4 py-2.5' : 'gap-4 px-4 pt-3.5 pb-3',
    )"
  >
    <div :class="cn('relative', props.minHeightClass)">
      <span
        v-if="isEmpty"
        class="pointer-events-none absolute inset-0 text-sm leading-6 text-muted-foreground"
      >
        {{ props.placeholder }}
      </span>
      <div
        ref="editorRef"
        :contenteditable="!props.disabled"
        role="textbox"
        aria-multiline="true"
        :aria-label="props.ariaLabel"
        :class="cn(
          'w-full text-sm leading-6 text-foreground outline-none [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5',
          props.minHeightClass,
          props.disabled && 'cursor-not-allowed opacity-60',
        )"
        v-html="initialHtml"
        @input="handleInput"
        @keydown="handleKeydown"
        @keyup="syncFormats"
        @mouseup="syncFormats"
        @focus="syncFormats"
      />
    </div>

    <div
      :class="cn(
        'transition-all duration-150',
        props.compact
          ? cn(
              'grid',
              linkPopoverOpen
                ? 'pointer-events-auto mt-2 grid-rows-[1fr] opacity-100'
                : 'pointer-events-none mt-0 grid-rows-[0fr] opacity-0 group-focus-within:pointer-events-auto group-focus-within:mt-2 group-focus-within:grid-rows-[1fr] group-focus-within:opacity-100',
            )
          : cn(
              linkPopoverOpen
                ? 'pointer-events-auto opacity-100'
                : 'pointer-events-none opacity-0 group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100',
            ),
      )"
    >
      <div
        :class="cn(
          'flex items-center gap-0.5',
          props.compact && 'overflow-hidden',
        )"
      >
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label="Fett"
        :aria-pressed="formats.bold"
        :disabled="props.disabled"
        :class="formats.bold && 'bg-secondary text-foreground'"
        @mousedown.prevent="execFormat('bold')"
      >
        <Bold class="size-3.5" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label="Kursiv"
        :aria-pressed="formats.italic"
        :disabled="props.disabled"
        :class="formats.italic && 'bg-secondary text-foreground'"
        @mousedown.prevent="execFormat('italic')"
      >
        <Italic class="size-3.5" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label="Unterstrichen"
        :aria-pressed="formats.underline"
        :disabled="props.disabled"
        :class="formats.underline && 'bg-secondary text-foreground'"
        @mousedown.prevent="execFormat('underline')"
      >
        <Underline class="size-3.5" />
      </Button>
      <span class="mx-1 h-3.5 w-px bg-border" />
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label="Aufzählungsliste"
        :aria-pressed="formats.unorderedList"
        :disabled="props.disabled"
        :class="formats.unorderedList && 'bg-secondary text-foreground'"
        @mousedown.prevent="execFormat('insertUnorderedList')"
      >
        <List class="size-3.5" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label="Nummerierte Liste"
        :aria-pressed="formats.orderedList"
        :disabled="props.disabled"
        :class="formats.orderedList && 'bg-secondary text-foreground'"
        @mousedown.prevent="execFormat('insertOrderedList')"
      >
        <ListOrdered class="size-3.5" />
      </Button>
      <span class="mx-1 h-3.5 w-px bg-border" />
      <Popover
        v-model:open="linkPopoverOpen"
        @update:open="handleLinkOpenChange"
      >
        <PopoverTrigger as-child>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Link einfügen"
            :aria-pressed="formats.link"
            :disabled="props.disabled"
            :class="formats.link && 'bg-secondary text-foreground'"
            @mousedown="captureSelection"
          >
            <Link2 class="size-3.5" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          :side-offset="6"
          class="w-80 p-3"
        >
          <form
            class="flex flex-col gap-2.5"
            @submit.prevent="submitLink"
          >
            <span class="text-sm font-medium text-foreground">
              Link einfügen
            </span>

            <Input
              v-model="linkUrl"
              placeholder="https://…"
              aria-label="Link-URL"
              @input="linkError = ''"
            />

            <Input
              v-model="linkText"
              placeholder="Anzeigetext (optional)"
              aria-label="Anzeigetext"
            />

            <p
              v-if="linkError"
              class="text-xs text-destructive"
            >
              {{ linkError }}
            </p>

            <div class="flex items-center justify-end gap-1.5 pt-0.5">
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
              >
                Einfügen
              </Button>
            </div>
          </form>
        </PopoverContent>
      </Popover>
      </div>
    </div>
  </div>
</template>
