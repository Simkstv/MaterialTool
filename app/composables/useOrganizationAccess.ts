import { computed, watch, type Ref } from 'vue'
import { FEATURE_STATE_PREFIX } from '@/lib/featureScope'
import {
  AccessDeclinedError,
  AccessRenewedError,
  apiErrorCode,
  isForeignOrganization,
  isTemporaryOrganization,
  memberOrganizations,
  type AccessOrganization,
} from '@/lib/organizationAccess'
import { organizationAccessApi, type AccessGrant } from '@/services/organizationAccessApi'
import type { OrganizationMembershipDto } from '@/types/dto'

/** Ein Zugang, der fragt. Nach seinem Ende (`released`) stellt er keine Frage mehr. */
export interface AccessOwner { released: boolean }
interface AccessRequest {
  organization: AccessOrganization
  /** Zugänge, denen die Frage gehört. Ohne sie gehört sie zur Ansicht und endet mit ihrer Adresse. */
  owners: AccessOwner[]
  decision: Promise<boolean>
  finish: (allowed: boolean) => void
}
interface AccessState {
  /** Ablauf je Organisation in der Zeit von `performance.now()`, unabhängig von der Uhr des Geräts. */
  deadlines: Record<string, number>
  /** Bestätigte Mitgliedschaften. Gesperrte Organisationen fehlen in der Liste des Kontos. */
  members: string[]
  /** Das Backend hat eine Anfrage abgelehnt: Der lokale Stand gilt erst nach neuem Laden wieder. */
  rejected: boolean
  refreshing: Promise<void> | null
  requests: AccessRequest[]
  /** Nur damit Anzeigen die Restzeit neu berechnen. */
  ticks: number
}

const createState = (): AccessState =>
  ({ deadlines: {}, members: [], rejected: false, refreshing: null, requests: [], ticks: 0 })

/** Der Präfix leert den Zustand beim Kontowechsel; vorhandene Refs sind danach `undefined`. */
export function useOrganizationAccessState() {
  return useState<AccessState | undefined>(`${FEATURE_STATE_PREFIX}organization-access`, createState)
}

/** Nach einem 403 `ORGANIZATION_ACCESS_REQUIRED`. Die Antwort nennt die Organisation nicht. */
export function rejectOrganizationAccess(state: Ref<AccessState | undefined>) {
  if (state.value) state.value.rejected = true
}

/** Übernimmt die Restzeiten aus `/api/auth/me`. `started` ist der Beginn der Anfrage. */
export function syncTemporaryAccess(
  state: Ref<AccessState | undefined>,
  previous: readonly OrganizationMembershipDto[], next: readonly OrganizationMembershipDto[], started: number,
) {
  const ended = previous.filter(({ temporaryAccessSeconds }) => !!temporaryAccessSeconds)
  const running = next.filter(isTemporaryOrganization)
  if (!ended.length && !running.length) return
  const data = state.value ??= createState()
  for (const { id } of ended) delete data.deadlines[id]
  for (const { id, temporaryAccessSeconds } of running) data.deadlines[id] = started + temporaryAccessSeconds! * 1000
}

export function useOrganizationAccess() {
  const { user, frontendOnly, fetchUser } = useCurrentUser()
  const state = useOrganizationAccessState()
  const current = () => state.value ??= createState()
  /** Die Frage, die `OrganizationAccessModal` gerade zeigt; weitere warten dahinter. */
  const pending = computed(() => state.value?.requests[0]?.organization ?? null)

  const isMember = (organizationId: string) => !isForeignOrganization(
    organizationId, [...memberOrganizations(user.value.organizations).map(({ id }) => id), ...state.value?.members ?? []])

  function remainingSeconds(organizationId: string): number {
    void state.value?.ticks
    const deadline = state.value?.deadlines[organizationId]
    return deadline === undefined ? 0 : Math.max(0, Math.ceil((deadline - performance.now()) / 1000))
  }

  /** Nur der lokale Stand; verbindlich entscheidet das Backend. */
  function hasAccess(organizationId: string): boolean {
    return frontendOnly || (!state.value?.rejected && (isMember(organizationId) || remainingSeconds(organizationId) > 0))
  }

  function tick() {
    if (Object.keys(state.value?.deadlines ?? {}).length) current().ticks++
  }

  // Der Beginn der Anfrage zählt, damit die Restzeit eher zu kurz als zu lang ist.
  const deadline = (grant: AccessGrant, started: number) => started + grant.remainingSeconds * 1000

  async function refresh(account: string) {
    if (current().rejected) {
      current().members = []
      // Vielleicht wurde die Mitgliedschaft beendet. Schlägt das fehl, ist niemand mehr angemeldet.
      await fetchUser().catch(() => {})
      if (account !== user.value.id) return
    }
    const started = performance.now()
    const [grants, memberships] = await Promise.all([
      organizationAccessApi.listActive().catch(() => null),
      organizationAccessApi.listMemberships().catch(() => null),
    ])
    if (account !== user.value.id) return
    if (memberships) current().members = memberships
    // Die Liste verlangt ein bestätigtes Passwort. Ohne sie gilt, was das Konto selbst gemeldet hat;
    // für andere Organisationen fragt das Modal, dort wird der Fehler sichtbar.
    const reported = user.value.organizations.filter(isTemporaryOrganization).map(({ id }) => id)
    current().deadlines = Object.fromEntries(grants
      ? grants.map(grant => [grant.organizationId, deadline(grant, started)])
      : Object.entries(current().deadlines).filter(([id]) => reported.includes(id)))
    current().rejected = false
  }

  /** Laufende Freigaben laden, zum Beispiel aus einem anderen Tab. */
  async function reloadGrants(): Promise<void> {
    if (frontendOnly || !user.value.id) return
    const data = current()
    await (data.refreshing ??= refresh(user.value.id).finally(() => { data.refreshing = null }))
  }

  function ask(organization: AccessOrganization, owner?: AccessOwner): Promise<boolean> {
    const open = current().requests.find(request => request.organization.id === organization.id)
    if (open) {
      if (owner) open.owners.push(owner)
      return open.decision
    }
    let resolve!: (allowed: boolean) => void
    const decision = new Promise<boolean>((done) => { resolve = done })
    const finish = (allowed: boolean) => {
      stop()
      if (state.value) state.value.requests = state.value.requests.filter(request => request.decision !== decision)
      resolve(allowed)
    }
    const stop = watch(() => user.value.id, () => finish(false), { flush: 'sync' })
    current().requests.push({ organization: { id: organization.id, name: organization.name }, owners: owner ? [owner] : [], decision, finish })
    return decision
  }

  /** `true` bei Mitgliedschaft oder gültiger Freigabe, sonst fragt das Modal; `false` bei Abbruch. */
  async function ensureAccess(organization: AccessOrganization, owner?: AccessOwner): Promise<boolean> {
    if (!hasAccess(organization.id)) {
      const account = user.value.id
      await reloadGrants()
      if (!account || account !== user.value.id || owner?.released) return false
      if (!hasAccess(organization.id)) return ask(organization, owner)
    }
    if (!frontendOnly && isMember(organization.id) && !current().members.includes(organization.id))
      current().members.push(organization.id)
    return true
  }

  /** Beantwortet die gezeigte Frage. Bei einem Fehler bleibt sie offen. */
  async function startAccess(reason: string, minutes: number): Promise<void> {
    const request = state.value?.requests[0]
    if (!request) return
    const { id } = request.organization
    const account = user.value.id
    const started = performance.now()
    try {
      const grant = await organizationAccessApi.create(id, { reason: reason.trim(), minutes })
      if (account !== user.value.id) return
      current().deadlines[id] = deadline(grant, started)
    }
    catch (error) {
      if (account !== user.value.id) return
      if (apiErrorCode(error) !== 'ORGANIZATION_ACCESS_NOT_NEEDED') throw error
      await fetchUser().catch(() => {})
      if (account !== user.value.id) return
      current().members.push(id)
    }
    current().rejected = false
    request.finish(true)
  }

  function cancelAccess() {
    state.value?.requests[0]?.finish(false)
  }
  /** `true`, wenn eine Frage offen war. */
  function cancelAll(): boolean {
    const requests = [...state.value?.requests ?? []]
    for (const request of requests) request.finish(false)
    return requests.length > 0
  }
  /** Nach einem Wechsel der Adresse: Fragen eines Zugangs bleiben, bis er selbst endet. */
  function cancelViewQuestions() {
    for (const request of [...state.value?.requests ?? []]) if (!request.owners.length) request.finish(false)
  }
  function releaseQuestions(owner: AccessOwner) {
    owner.released = true
    for (const request of [...state.value?.requests ?? []]) {
      if (!request.owners.includes(owner)) continue
      request.owners = request.owners.filter(item => item !== owner)
      if (!request.owners.length) request.finish(false)
    }
  }

  async function endAccess(organizationId: string): Promise<void> {
    const account = user.value.id
    await organizationAccessApi.end(organizationId)
    if (account === user.value.id) delete current().deadlines[organizationId]
  }

  /**
   * Führt die Anfrage erst mit Zugriff auf alle genannten Organisationen aus, Abbruch ergibt
   * `AccessDeclinedError`. Lehnt das Backend trotzdem ab, wird neu gefragt; nur Ladevorgänge
   * (`reload`) laufen danach von selbst noch einmal.
   */
  async function withAccess<T>(
    organizations: readonly AccessOrganization[], request: () => Promise<T>, { reload = false } = {},
  ): Promise<T> {
    async function ensureAll() {
      for (const organization of organizations)
        if (!await ensureAccess(organization)) throw new AccessDeclinedError(organization.name)
    }
    await ensureAll()
    try {
      return await request()
    }
    catch (error) {
      if (apiErrorCode(error) !== 'ORGANIZATION_ACCESS_REQUIRED') throw error
      rejectOrganizationAccess(state)
      await ensureAll()
      if (!reload) throw new AccessRenewedError()
      return request()
    }
  }

  return {
    pending, hasAccess, remainingSeconds, tick, reloadGrants,
    ensureAccess, startAccess, cancelAccess, cancelAll, cancelViewQuestions, releaseQuestions, endAccess, withAccess,
  }
}
