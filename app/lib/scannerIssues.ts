import type { Component } from 'vue'
import { CircleHelp, Droplets, PackageX, TriangleAlert } from '@lucide/vue'
import type { ReturnIssueTag, ReturnStatusOption } from '@/lib/scannerDamagesModel'

export interface ScannerIssueType {
  status: ReturnStatusOption
  label: string
  icon: Component
  issueTags: ReturnIssueTag[]
}

/** Arten, unter denen ein Mangel im Scanner gemeldet wird */
export const SCANNER_ISSUE_TYPES: readonly ScannerIssueType[] = [
  { status: 'Beschädigt', label: 'Beschädigt', icon: TriangleAlert, issueTags: [] },
  { status: 'Defekt', label: 'Defekt', icon: PackageX, issueTags: [] },
  // Der Status „Überprüfen“ sagt allein nicht, dass etwas fehlt
  { status: 'Überprüfen', label: 'Unvollständig', icon: CircleHelp, issueTags: ['teil_fehlt'] },
  { status: 'Leer', label: 'Leer', icon: Droplets, issueTags: [] },
]

export function getIssueDisplay(
  status: string,
  issueTags: readonly ReturnIssueTag[] = [],
): { label: string; icon: Component } {
  const type = SCANNER_ISSUE_TYPES.find(entry => entry.status === status)
  if (!type) return { label: status, icon: TriangleAlert }
  const isComplete = type.issueTags.every(tag => issueTags.includes(tag))
  return { label: isComplete ? type.label : status, icon: type.icon }
}
