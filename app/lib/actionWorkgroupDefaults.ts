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
function workgroupName(name: string): string {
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
