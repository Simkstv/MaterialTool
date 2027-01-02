import type { ActionNewWorkgroup, ActionWorkgroupResponsibility } from '@/lib/actionsApiModel'

export interface ReadyWorkgroup {
  label: string
  icon: 'utensils' | 'compass' | 'package' | 'tent' | 'wrench' | 'heartPulse' | 'car' | 'camera' | 'music' | 'megaphone'
  /** Bereich, dessen automatische Aufgaben der AK bekommt */
  responsibility: ActionWorkgroupResponsibility | null
  /** Wortteile, an denen ein selbst eingegebener Name erkannt wird */
  keywords: readonly string[]
  /** Beim Anlegen einer Aktion vorausgewählt */
  preselected?: boolean
}

/** Fertige AKs zum Auswählen, beim Anlegen und in der Aktion */
export const READY_WORKGROUPS: readonly ReadyWorkgroup[] = [
  { label: 'Küche', icon: 'utensils', responsibility: 'kitchen', keywords: ['küche', 'kueche', 'koch', 'essen', 'verpfleg'], preselected: true },
  { label: 'Programm', icon: 'compass', responsibility: 'program', keywords: ['programm', 'spiel', 'workshop'], preselected: true },
  { label: 'Material', icon: 'package', responsibility: 'material', keywords: ['material', 'ausrüstung'], preselected: true },
  { label: 'Lagerbau', icon: 'tent', responsibility: null, keywords: ['lagerbau', 'zelt', 'aufbau'] },
  { label: 'Technik', icon: 'wrench', responsibility: null, keywords: ['technik', 'strom', 'werkzeug'] },
  { label: 'Erste Hilfe', icon: 'heartPulse', responsibility: null, keywords: ['hilfe', 'sanit', 'gesundheit'] },
  { label: 'Fahrt & Logistik', icon: 'car', responsibility: null, keywords: ['fahrt', 'logistik', 'transport', 'anreise'] },
  { label: 'Foto & Medien', icon: 'camera', responsibility: null, keywords: ['foto', 'medien', 'video'] },
  { label: 'Musik', icon: 'music', responsibility: null, keywords: ['musik', 'sing'] },
  { label: 'Kommunikation', icon: 'megaphone', responsibility: null, keywords: ['kommunikation', 'öffentlich', 'werbung'] },
]

/** AKs heißen überall „AK …“, auch wenn nur „Lagerbau“ eingegeben wurde. */
export function workgroupName(name: string): string {
  return /^AK\b/i.test(name) ? name : `AK ${name}`
}

export function preselectedWorkgroups(): string[] {
  return READY_WORKGROUPS.filter(group => group.preselected).map(group => group.label)
}

/** Beim Anlegen ausgewählte AKs in fester Reihenfolge */
export function buildNewWorkgroups(selectedLabels: readonly string[]): ActionNewWorkgroup[] {
  return READY_WORKGROUPS
    .filter(group => selectedLabels.includes(group.label))
    .map(({ label, icon, responsibility }) => ({
      name: workgroupName(label),
      icon,
      ...(responsibility ? { responsibility } : {}),
    }))
}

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
