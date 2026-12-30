import type { Component } from 'vue'
import {
  Backpack,
  Bike,
  CalendarDays,
  Church,
  Compass,
  Dice5,
  Flag,
  Flame,
  Footprints,
  Ghost,
  Gift,
  Hammer,
  HeartHandshake,
  MapPin,
  Moon,
  Mountain,
  Music,
  Snowflake,
  Sparkles,
  Tent,
  Trees,
  Trophy,
  Utensils,
  Waves,
} from '@lucide/vue'

/**
 * Verfügbare Farb-Keys für Aktionen (basiert auf bestehenden Tokens in tailwind.css
 * plus 3 kuratierten Special-Swatches mit eigenem Tilt-Effekt).
 */
export type StandardActionColorKey = 'indigo' | 'mint' | 'amber' | 'yellow' | 'blue' | 'rose'
export type SpecialActionColorKey = 'cosmos' | 'ember' | 'holo'
export type ActionColorKey = StandardActionColorKey | SpecialActionColorKey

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
  | 'ghost'
  | 'snowflake'
  | 'footprints'
  | 'waves'
  | 'flag'
  | 'dice-5'
  | 'church'
  | 'gift'
  | 'bike'
  | 'music'
  | 'trophy'
  | 'heart-handshake'
  | 'moon'
  | 'hammer'

export interface ActionAppearance {
  icon: ActionIconKey
  color: ActionColorKey
}

export interface ActionColorOption {
  key: ActionColorKey
  label: string
  badgeClass: string
  swatchClass?: string
  dotClass: string
  hoverOutlineClass: string
  special?: boolean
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

export const STANDARD_ACTION_COLOR_OPTIONS: readonly ActionColorOption[] = [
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
    key: 'yellow',
    label: 'Gelb',
    badgeClass: 'bg-status-repair text-status-repair-foreground',
    dotClass: 'bg-status-repair-dot',
    hoverOutlineClass: 'group-hover/menu-item:ring-1 group-hover/menu-item:ring-inset group-hover/menu-item:ring-status-repair-foreground/15',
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

export const SPECIAL_ACTION_COLOR_OPTIONS: readonly ActionColorOption[] = [
  {
    key: 'cosmos',
    label: 'Cosmos',
    badgeClass: 'action-badge-cosmos',
    swatchClass: 'action-swatch-cosmos',
    dotClass: 'bg-indigo-300',
    hoverOutlineClass: 'group-hover/menu-item:ring-1 group-hover/menu-item:ring-inset group-hover/menu-item:ring-white/25',
    special: true,
  },
  {
    key: 'ember',
    label: 'Lagerfeuer',
    badgeClass: 'action-badge-ember',
    swatchClass: 'action-swatch-ember',
    dotClass: 'bg-orange-400',
    hoverOutlineClass: 'group-hover/menu-item:ring-1 group-hover/menu-item:ring-inset group-hover/menu-item:ring-orange-200/30',
    special: true,
  },
  {
    key: 'holo',
    label: 'Rainbow',
    badgeClass: 'action-badge-holo',
    swatchClass: 'action-swatch-holo',
    dotClass: 'bg-violet-500',
    hoverOutlineClass: 'group-hover/menu-item:ring-1 group-hover/menu-item:ring-inset group-hover/menu-item:ring-violet-500/20',
    special: true,
  },
] as const

export const ACTION_COLOR_OPTIONS: readonly ActionColorOption[] = [
  ...STANDARD_ACTION_COLOR_OPTIONS,
  ...SPECIAL_ACTION_COLOR_OPTIONS,
] as const

const specialColorSet = new Set<string>(SPECIAL_ACTION_COLOR_OPTIONS.map(option => option.key))

export function isSpecialActionColor(color?: ActionColorKey): color is SpecialActionColorKey {
  return typeof color === 'string' && specialColorSet.has(color)
}

export const ACTION_ICON_OPTIONS: readonly ActionIconOption[] = [
  { key: 'tent', label: 'Zelt', icon: Tent },
  { key: 'trees', label: 'Wald', icon: Trees },
  { key: 'flame', label: 'Feuer & Licht', icon: Flame },
  { key: 'compass', label: 'Kompass', icon: Compass },
  { key: 'backpack', label: 'Fahrt', icon: Backpack },
  { key: 'mountain', label: 'Berg & Klettern', icon: Mountain },
  { key: 'footprints', label: 'Wandern', icon: Footprints },
  { key: 'waves', label: 'Wasser & Kajak', icon: Waves },
  { key: 'bike', label: 'Fahrradtour', icon: Bike },
  { key: 'flag', label: 'Geländespiel', icon: Flag },
  { key: 'dice-5', label: 'Spiele', icon: Dice5 },
  { key: 'utensils', label: 'Küche', icon: Utensils },
  { key: 'music', label: 'Musik', icon: Music },
  { key: 'hammer', label: 'Werkeln', icon: Hammer },
  { key: 'moon', label: 'Nachtaktion', icon: Moon },
  { key: 'snowflake', label: 'Winter & Eislaufen', icon: Snowflake },
  { key: 'ghost', label: 'Halloween', icon: Ghost },
  { key: 'gift', label: 'Weihnachten', icon: Gift },
  { key: 'church', label: 'Gottesdienst', icon: Church },
  { key: 'heart-handshake', label: 'Sozialaktion', icon: HeartHandshake },
  { key: 'trophy', label: 'Turnier', icon: Trophy },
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
