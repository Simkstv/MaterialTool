export const ACTION_JOIN_PATH = '/beitreten'

export interface ActionJoinLink {
  organizationId: string
  actionId: string
  code: string
}

const PENDING_KEY = 'pending-action-join'

/** Der Code steht hinter dem #, damit er nie an einen Server gesendet wird. */
export function buildActionJoinLink(origin: string, link: ActionJoinLink): string {
  const fragment = new URLSearchParams({ org: link.organizationId, aktion: link.actionId, code: link.code })
  return `${origin}${ACTION_JOIN_PATH}#${fragment}`
}

export function parseActionJoinFragment(fragment: string): ActionJoinLink | null {
  const params = new URLSearchParams(fragment.replace(/^#/, ''))
  const organizationId = params.get('org') ?? ''
  const actionId = params.get('aktion') ?? ''
  const code = params.get('code') ?? ''
  const validId = /^[1-9]\d{0,19}$/
  if (!validId.test(organizationId) || !validId.test(actionId) || !/^[A-Za-z0-9-]{4,20}$/.test(code)) return null
  return { organizationId, actionId, code }
}

// Der geöffnete Link überbrückt den Login, aber nur in diesem Tab.
export function storePendingActionJoin(fragment: string): void {
  try {
    window.sessionStorage.setItem(PENDING_KEY, fragment)
  }
  catch {
    // Ohne Speicher muss der Link nach dem Login erneut geöffnet werden
  }
}

export function readPendingActionJoin(): ActionJoinLink | null {
  try {
    return parseActionJoinFragment(window.sessionStorage.getItem(PENDING_KEY) ?? '')
  }
  catch {
    return null
  }
}

export function clearPendingActionJoin(): void {
  try {
    window.sessionStorage.removeItem(PENDING_KEY)
  }
  catch {
    // Nichts gespeichert
  }
}
