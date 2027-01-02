import type { ActionNewWorkgroup, ActionWorkgroupResponsibility } from '@/lib/actionsApiModel'

export interface StandardWorkgroup {
  responsibility: ActionWorkgroupResponsibility
  label: string
  icon: 'utensils' | 'compass' | 'package'
}

/** AKs, die beim Anlegen einer Aktion vorausgewählt sind */
export const STANDARD_WORKGROUPS: readonly StandardWorkgroup[] = [
  { responsibility: 'kitchen', label: 'Küche', icon: 'utensils' },
  { responsibility: 'program', label: 'Programm', icon: 'compass' },
  { responsibility: 'material', label: 'Material', icon: 'package' },
]

export interface OwnWorkgroupDraft {
  name: string
  /** Leer = keine Angabe */
  responsibility: ActionWorkgroupResponsibility | ''
}

/** AKs heißen überall „AK …“, auch wenn nur „Lagerbau“ eingegeben wurde. */
export function workgroupName(name: string): string {
  return /^AK\b/i.test(name) ? name : `AK ${name}`
}

export function buildNewWorkgroups(
  selected: readonly ActionWorkgroupResponsibility[],
  own: readonly OwnWorkgroupDraft[],
): ActionNewWorkgroup[] {
  return [
    ...STANDARD_WORKGROUPS
      .filter(group => selected.includes(group.responsibility))
      .map(group => ({ name: workgroupName(group.label), icon: group.icon, responsibility: group.responsibility })),
    ...own
      .map(group => ({ ...group, name: group.name.trim() }))
      .filter(group => group.name)
      .map(group => ({
        name: workgroupName(group.name),
        icon: STANDARD_WORKGROUPS.find(item => item.responsibility === group.responsibility)?.icon ?? 'users',
        // Ohne Angabe leitet das Backend die Zuständigkeit aus dem Namen ab.
        ...(group.responsibility ? { responsibility: group.responsibility } : {}),
      })),
  ]
}

export interface ReadyWorkgroup {
  label: string
  icon: 'utensils' | 'compass' | 'package' | 'tent' | 'wrench' | 'heartPulse' | 'car' | 'camera' | 'music' | 'megaphone'
  responsibility: ActionWorkgroupResponsibility | null
  /** Wortteile, an denen ein selbst eingegebener Name erkannt wird */
  keywords: readonly string[]
}

const READY_WORKGROUPS: readonly ReadyWorkgroup[] = [
  { label: 'Küche', icon: 'utensils', responsibility: 'kitchen', keywords: ['küche', 'kueche', 'koch', 'essen', 'verpfleg'] },
  { label: 'Programm', icon: 'compass', responsibility: 'program', keywords: ['programm', 'spiel', 'workshop'] },
  { label: 'Material', icon: 'package', responsibility: 'material', keywords: ['material', 'ausrüstung'] },
  { label: 'Lagerbau', icon: 'tent', responsibility: null, keywords: ['lagerbau', 'zelt', 'aufbau'] },
  { label: 'Technik', icon: 'wrench', responsibility: null, keywords: ['technik', 'strom', 'werkzeug'] },
  { label: 'Erste Hilfe', icon: 'heartPulse', responsibility: null, keywords: ['hilfe', 'sanit', 'gesundheit'] },
  { label: 'Fahrt & Logistik', icon: 'car', responsibility: null, keywords: ['fahrt', 'logistik', 'transport', 'anreise'] },
  { label: 'Foto & Medien', icon: 'camera', responsibility: null, keywords: ['foto', 'medien', 'video'] },
  { label: 'Musik', icon: 'music', responsibility: null, keywords: ['musik', 'sing'] },
  { label: 'Kommunikation', icon: 'megaphone', responsibility: null, keywords: ['kommunikation', 'öffentlich', 'werbung'] },
]

/** Fertige AKs, die es in der Aktion noch nicht gibt */
export function listReadyWorkgroups(existing: readonly { name: string, responsibility?: ActionWorkgroupResponsibility | null }[]): ReadyWorkgroup[] {
  const names = new Set(existing.map(group => workgroupName(group.name.trim()).toLowerCase()))
  return READY_WORKGROUPS.filter(ready =>
    !names.has(workgroupName(ready.label).toLowerCase())
    && !(ready.responsibility && existing.some(group => group.responsibility === ready.responsibility)))
}

/** Passender fertiger AK zu einem eingegebenen Namen, für Icon und Zuständigkeit */
export function matchReadyWorkgroup(name: string): ReadyWorkgroup | null {
  const value = name.toLowerCase()
  return READY_WORKGROUPS.find(ready => ready.keywords.some(keyword => value.includes(keyword))) ?? null
}

export const RESPONSIBILITY_TASKS: Record<ActionWorkgroupResponsibility, { title: string, description: string }> = {
  kitchen: { title: 'Küchen-Aufgaben übernehmen', description: 'Rezepte, Einkaufslisten, Drucken' },
  program: { title: 'Programm-Aufgaben übernehmen', description: 'Tagesplan' },
  material: { title: 'Material-Aufgaben übernehmen', description: 'Materialliste, Rückgabe' },
}
