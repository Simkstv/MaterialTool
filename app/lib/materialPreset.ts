import type { MaterialCategory } from '@/components/material/materialConfig'
import { validMaterialWrite } from '@/lib/materialWrite'

export interface MaterialPresetWritePayload {
  name: string
  category: MaterialCategory
  location: string
  count: number
  createGroups: boolean
  items: Array<{ name: string; amount: number; isPool?: boolean }>
}

export function materialPresetRecordCount(payload: MaterialPresetWritePayload): number {
  const individual = payload.items.filter(item => !item.isPool).length
  return payload.count * (individual + Number(payload.createGroups)) + payload.items.length - individual
}

export function validMaterialPreset(payload: MaterialPresetWritePayload): boolean {
  if (!Number.isInteger(payload.count) || payload.count < 1 || payload.count > 20
    || typeof payload.createGroups !== 'boolean' || payload.name.trim().length > 135
    || payload.items.length < 1 || payload.items.length > 50
    || materialPresetRecordCount(payload) > 250
    || (payload.createGroups && payload.items.every(item => item.isPool))) return false
  const common = { category: payload.category, location: payload.location, status: 'Im Lager' as const }
  return validMaterialWrite({ ...common, name: payload.name, quantity: 1 }) && payload.items.every(item =>
    (item.isPool === undefined || typeof item.isPool === 'boolean') && item.amount >= 1
    && validMaterialWrite({ ...common, name: item.name, quantity: item.amount })
    && (!item.isPool || item.amount * payload.count <= 4294967295))
}
