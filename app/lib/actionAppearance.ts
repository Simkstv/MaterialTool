import type { Component } from 'vue'
import {
  Backpack,
  CalendarDays,
  Compass,
  Flame,
  MapPin,
  Mountain,
  Sparkles,
  Tent,
  Trees,
  Utensils,
} from '@lucide/vue'

/**
 * Verfügbare Farb-Keys für Aktionen (basiert ausschließlich auf bestehenden Tokens in tailwind.css).
 * Die ersten 3 sind die App-Farben (brand-*), die letzten 2 nutzen bestehende Status-Variablen.
 */
export type ActionColorKey = 'indigo' | 'mint' | 'amber' | 'blue' | 'rose'

export type ActionIconKey =
  | 'tent'
  | 'trees'
  | 'flame'
  | 'compass'
  | 'backpack'
  | 'mountain'
  | 'utensils'
  | 'calendar-days'
  | 'sparkles'
  | 'map-pin'

export interface ActionAppearance {
  icon: ActionIconKey
  color: ActionColorKey
}

export interface ActionColorOption {
  key: ActionColorKey
  label: string
  badgeClass: string
  dotClass: string
  hoverOutlineClass: string
}

export interface ActionIconOption {
  key: ActionIconKey
  label: string
  icon: Component
}

export const DEFAULT_ACTION_APPEARANCE: ActionAppearance = {
  icon: 'tent',
  color: 'indigo',
}

export const ACTION_COLOR_OPTIONS: readonly ActionColorOption[] = [
  {
    key: 'indigo',
    label: 'Indigo',
    badgeClass: 'bg-brand-indigo text-brand-indigo-foreground',
    dotClass: 'bg-brand-indigo-foreground',
    hoverOutlineClass: 'group-hover/menu-item:ring-1 group-hover/menu-item:ring-inset group-hover/menu-item:ring-brand-indigo-foreground/15',
  },
  {
    key: 'mint',
    label: 'Mint',
    badgeClass: 'bg-brand-mint text-brand-mint-foreground',
    dotClass: 'bg-brand-mint-solid',
    hoverOutlineClass: 'group-hover/menu-item:ring-1 group-hover/menu-item:ring-inset group-hover/menu-item:ring-brand-mint-foreground/15',
  },
  {
    key: 'amber',
    label: 'Amber',
    badgeClass: 'bg-brand-amber text-brand-amber-foreground',
    dotClass: 'bg-status-damaged-dot',
    hoverOutlineClass: 'group-hover/menu-item:ring-1 group-hover/menu-item:ring-inset group-hover/menu-item:ring-brand-amber-foreground/15',
  },
  {
    key: 'blue',
    label: 'Blau',
    badgeClass: 'bg-status-out text-status-out-foreground',
    dotClass: 'bg-status-out-dot',
    hoverOutlineClass: 'group-hover/menu-item:ring-1 group-hover/menu-item:ring-inset group-hover/menu-item:ring-status-out-foreground/15',
  },
  {
    key: 'rose',
    label: 'Rose',
    badgeClass: 'bg-status-empty text-status-empty-foreground',
    dotClass: 'bg-status-empty-dot',
    hoverOutlineClass: 'group-hover/menu-item:ring-1 group-hover/menu-item:ring-inset group-hover/menu-item:ring-status-empty-foreground/15',
  },
] as const

export const ACTION_ICON_OPTIONS: readonly ActionIconOption[] = [
  { key: 'tent', label: 'Zelt', icon: Tent },
  { key: 'trees', label: 'Wald', icon: Trees },
  { key: 'flame', label: 'Lagerfeuer', icon: Flame },
  { key: 'compass', label: 'Kompass', icon: Compass },
  { key: 'backpack', label: 'Fahrt', icon: Backpack },
  { key: 'mountain', label: 'Berg', icon: Mountain },
  { key: 'utensils', label: 'Küche', icon: Utensils },
  { key: 'calendar-days', label: 'Termin', icon: CalendarDays },
  { key: 'sparkles', label: 'Special', icon: Sparkles },
  { key: 'map-pin', label: 'Ort', icon: MapPin },
] as const

const colorMap = new Map<ActionColorKey, ActionColorOption>(
  ACTION_COLOR_OPTIONS.map(option => [option.key, option]),
)

const iconMap = new Map<ActionIconKey, ActionIconOption>(
  ACTION_ICON_OPTIONS.map(option => [option.key, option]),
)

export function isActionColorKey(value: unknown): value is ActionColorKey {
  return typeof value === 'string' && colorMap.has(value as ActionColorKey)
}

export function isActionIconKey(value: unknown): value is ActionIconKey {
  return typeof value === 'string' && iconMap.has(value as ActionIconKey)
}

export function getActionColorConfig(color?: ActionColorKey): ActionColorOption {
  return (color && colorMap.get(color)) || colorMap.get(DEFAULT_ACTION_APPEARANCE.color)!
}

export function getActionIconComponent(icon?: ActionIconKey): Component {
  return (icon && iconMap.get(icon)?.icon) || iconMap.get(DEFAULT_ACTION_APPEARANCE.icon)!.icon
}
