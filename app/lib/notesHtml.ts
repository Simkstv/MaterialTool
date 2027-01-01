import DOMPurify from 'dompurify'

// Muss zu backend/services/NotesHtmlSanitizer.cs passen.
const ALLOWED_TAGS = ['a', 'b', 'strong', 'i', 'em', 'u', 'br', 'p', 'div', 'ul', 'ol', 'li']

/** Reduziert Notizen auf die Formatierungen des Editors. Nur im Browser verwenden. */
export function sanitizeNotesHtml(html: string | null | undefined): string {
  if (!html) return ''

  const fragment = DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR: ['href'],
    ALLOWED_URI_REGEXP: /^https?:\/\//i,
    ALLOW_ARIA_ATTR: false,
    ALLOW_DATA_ATTR: false,
    RETURN_DOM_FRAGMENT: true,
  })

  if (!fragment) return ''

  for (const link of fragment.querySelectorAll('a[href]')) {
    link.setAttribute('target', '_blank')
    link.setAttribute('rel', 'noopener noreferrer')
  }

  const container = document.createElement('div')
  container.append(fragment)
  return container.innerHTML
}
