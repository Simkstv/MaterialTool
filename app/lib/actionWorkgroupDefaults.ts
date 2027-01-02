import type { ActionNewWorkgroup, ActionWorkgroupResponsibility } from '@/lib/actionsApiModel'

export interface WorkgroupPreset {
  label: string
  icon: 'utensils' | 'compass' | 'package' | 'tent' | 'wrench' | 'heartPulse' | 'car' | 'camera' | 'music' | 'megaphone'
  /** Bereich, dessen automatische Aufgaben der AK bekommt */
  responsibility?: ActionWorkgroupResponsibility
  /** Beim Anlegen einer Aktion vorausgewählt */
  preselected?: boolean
}

/** Fertige AKs zum Auswählen */
export const WORKGROUP_PRESETS: readonly WorkgroupPreset[] = [
  { label: 'Küche', icon: 'utensils', responsibility: 'kitchen', preselected: true },
  { label: 'Programm', icon: 'compass', responsibility: 'program', preselected: true },
  { label: 'Material', icon: 'package', responsibility: 'material', preselected: true },
  { label: 'Lagerbau', icon: 'tent' },
  { label: 'Technik', icon: 'wrench' },
  { label: 'Erste Hilfe', icon: 'heartPulse' },
  { label: 'Fahrt & Logistik', icon: 'car' },
  { label: 'Foto & Medien', icon: 'camera' },
  { label: 'Musik', icon: 'music' },
  { label: 'Kommunikation', icon: 'megaphone' },
]

export function preselectedWorkgroups(): string[] {
  return WORKGROUP_PRESETS.filter(preset => preset.preselected).map(preset => preset.label)
}

/** Ausgewählte AKs in fester Reihenfolge; sie heißen überall „AK …“. */
export function buildNewWorkgroups(selectedLabels: readonly string[]): ActionNewWorkgroup[] {
  return WORKGROUP_PRESETS
    .filter(preset => selectedLabels.includes(preset.label))
    .map(({ label, icon, responsibility }) => ({
      name: `AK ${label}`,
      icon,
      ...(responsibility ? { responsibility } : {}),
    }))
}
