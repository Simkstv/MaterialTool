/**
 * Einfache Auszeichnung für Rechtstexte. Das Ergebnis wird als Vue-Elemente
 * gerendert, nie als HTML, daher kann der Text keinen Code einschleusen.
 *
 *   ## Überschrift · - Listenpunkt · > Hinweis · **fett** · [Text](https://…)
 *   {Programmname}, {Version}, {Entwickler} werden durch die Programmdaten ersetzt.
 */
export type LegalInline =
  | { type: 'text' | 'bold', text: string }
  | { type: 'link', text: string, href: string, external: boolean }
  | { type: 'break' }

export type LegalBlock =
  | { type: 'heading' | 'paragraph' | 'notice', content: LegalInline[] }
  | { type: 'list', items: LegalInline[][] }

export interface LegalVariables {
  name: string
  version: string
  developer: string
}

const INLINE = /\*\*([^*\n]+)\*\*|\[([^[\]\n]+)\]\(([^()\s]+)\)/g

function linkTarget(href: string): 'internal' | 'external' | null {
  if (/^(https?:\/\/[^/]|mailto:[^/])/i.test(href)) return 'external'
  return /^\/(?![/\\])[\w\-/#?=&.%]*$/.test(href) ? 'internal' : null
}

export function legalLinkIsSafe(href: string): boolean {
  return linkTarget(href) !== null
}

function parseInline(line: string, variables: LegalVariables): LegalInline[] {
  // Erst zerlegen, dann ersetzen: Programmdaten können so keine Auszeichnung einbringen.
  const fill = (text: string) => text.replace(/\{(Programmname|Version|Entwickler)\}/g, (_, key) =>
    key === 'Programmname' ? variables.name : key === 'Version' ? variables.version : variables.developer)
  const result: LegalInline[] = []
  let last = 0
  for (const match of line.matchAll(INLINE)) {
    const target = match[3] === undefined ? null : linkTarget(match[3])
    if (match[3] !== undefined && !target) continue
    if (match.index > last) result.push({ type: 'text', text: fill(line.slice(last, match.index)) })
    if (match[3] !== undefined) {
      result.push({ type: 'link', text: fill(match[2]!), href: match[3], external: target === 'external' })
    }
    else result.push({ type: 'bold', text: fill(match[1]!) })
    last = match.index + match[0].length
  }
  if (last < line.length) result.push({ type: 'text', text: fill(line.slice(last)) })
  return result
}

export function parseLegalMarkup(source: string, variables: LegalVariables): LegalBlock[] {
  const blocks: LegalBlock[] = []
  // Aufeinanderfolgende Zeilen derselben Art gehören zusammen, eine Leerzeile trennt.
  let open: LegalBlock | null = null

  for (const raw of source.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim()
    if (!line) {
      open = null
      continue
    }
    const heading = line.match(/^#{1,6}\s+(.+)$/)
    if (heading) {
      blocks.push({ type: 'heading', content: parseInline(heading[1]!, variables) })
      open = null
      continue
    }
    const item = line.match(/^[-*•]\s+(.+)$/)
    if (item) {
      if (open?.type !== 'list') blocks.push(open = { type: 'list', items: [] })
      open.items.push(parseInline(item[1]!, variables))
      continue
    }
    const notice = line.match(/^>\s*(.+)$/)
    const type = notice ? 'notice' : 'paragraph'
    const content = parseInline(notice?.[1] ?? line, variables)
    if (open?.type === type) open.content.push({ type: 'break' }, ...content)
    else blocks.push(open = { type, content })
  }
  return blocks
}

/** Noch nicht ausgefüllte Angaben wie „[Kontaktadresse]“. */
export function findLegalPlaceholders(source: string): string[] {
  return [...source.matchAll(/\[[^[\]\n]+\](?!\()/g)].map(match => match[0])
}
