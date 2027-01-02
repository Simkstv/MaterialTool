import { computed, inject, markRaw, onBeforeUnmount, provide, ref, watch, type InjectionKey, type Ref } from 'vue'
import { toast } from 'vue-sonner'
import type { AccessOwner } from '@/composables/useOrganizationAccess'
import type { AccessOrganization } from '@/lib/organizationAccess'

const accessibleKey: InjectionKey<Readonly<Ref<boolean>>> = Symbol('organization-accessible')

interface DraftGuard {
  /** `true` ohne Entwurf oder nach „Verwerfen“, `false`, wenn die Person bleiben möchte. */
  ask: () => Promise<boolean>
  /** Der Entwurf ist verworfen: beim Verlassen nicht noch einmal fragen. */
  release: () => void
  /** Die Seite blieb doch offen: wieder fragen. */
  arm: () => void
}
const draftGuardsKey: InjectionKey<Set<DraftGuard>> = Symbol('organization-draft-guards')

/** Meldet einen Entwurf bei der umgebenden Organisationsseite an. Anderswo ohne Wirkung. */
export function useDraftGuard(guard: DraftGuard) {
  const guards = inject(draftGuardsKey, null)
  guards?.add(guard)
  onBeforeUnmount(() => guards?.delete(guard))
}

/** Für Abfragen, die auch über verborgenem Inhalt erscheinen müssen, zum Beispiel nach Entwürfen. */
export function provideAlwaysAccessible() {
  provide(accessibleKey, ref(true))
}

/** Auf einer Organisationsseite: ob ihr Inhalt gerade sichtbar sein darf. Sonst immer `true`. */
export function useOrganizationAccessible() {
  return inject(accessibleKey, () => ref(true), true)
}

/**
 * Dialoge hängen am `body` und verschwinden nicht mit der Seite. Diese Sicht schließt sie ohne
 * Zugriff, lässt `open` aber stehen: Eingaben bleiben erhalten und sind nach der Verlängerung zurück.
 */
export function useAccessibleDialog(open: Ref<boolean>) {
  const accessible = useOrganizationAccessible()
  return computed({
    get: () => open.value && accessible.value,
    set: (value) => { if (accessible.value) open.value = value },
  })
}

/**
 * Verbirgt offene Dialoge ohne Zugriff, ohne sie abzubauen: Auch Eingaben, die nur im Dialog
 * liegen, sind nach der Verlängerung zurück. Nur `!important` schlägt das `display`, das reka-ui
 * bei Auswahllisten selbst als Stil setzt.
 */
export function useAccessibleClass() {
  const accessible = useOrganizationAccessible()
  return computed(() => accessible.value ? undefined : 'hidden!')
}

/** Weder ein Klick daneben noch Escape darf einen verborgenen Dialog schließen und seine Eingaben verwerfen. */
export function useKeepHiddenDialog() {
  const accessible = useOrganizationAccessible()
  return (event: Event) => { if (!accessible.value) event.preventDefault() }
}

interface GateOptions {
  /** `false`, solange der Inhalt keine Freigabe braucht. */
  required?: Readonly<Ref<boolean>>
  /** Weitere Bedingung neben der laufenden Freigabe. */
  usable?: Readonly<Ref<boolean>>
  /** Nach der Freigabe: ob die Organisation wirklich offen ist. Sonst wird sie verlassen. */
  verify?: () => Promise<boolean>
  /** Vor dem Beenden, nach den Entwürfen. `false` bricht ab. */
  beforeEnd?: () => Promise<boolean>
  /** Während eines Organisationswechsels wird nicht gefragt. */
  paused?: Readonly<Ref<boolean>>
}

/** Zugang zu einer Organisationsseite: fragt bei Ablauf neu und verlässt die Seite bei Abbruch. */
export function useOrganizationAccessGate(
  organization: Ref<AccessOrganization | null>, leave: () => unknown, options: GateOptions = {},
) {
  const { user } = useCurrentUser()
  const { hasAccess, ensureAccess, endAccess, releaseQuestions } = useOrganizationAccess()
  const ending = ref(false)
  const accessible = computed(() => options.required?.value === false
    || (!!organization.value && hasAccess(organization.value.id) && options.usable?.value !== false))
  const outer = useOrganizationAccessible()
  const draftGuards = new Set<DraftGuard>()
  const owner = markRaw<AccessOwner>({ released: false })
  let closed = false
  // Liegt die Seite selbst in einer temporären Organisation, gilt beides.
  useDraftGuard({ ask: askDrafts, release: releaseDrafts, arm: armDrafts })
  provide(accessibleKey, computed(() => accessible.value && outer.value))
  provide(draftGuardsKey, draftGuards)
  onBeforeUnmount(() => {
    closed = true
    releaseQuestions(owner)
  })

  // Hinweise hängen außerhalb der Seite, nennen aber ihre Inhalte und lassen Änderungen rückgängig machen.
  // Sofort, damit spätere Meldungen zum Ende des Zugriffs stehen bleiben.
  watch(accessible, (value) => { if (!value) toast.dismiss() }, { flush: 'sync' })

  async function askDrafts() {
    for (const guard of draftGuards) if (!await guard.ask()) return false
    return true
  }
  function releaseDrafts() {
    for (const guard of draftGuards) guard.release()
  }
  function armDrafts() {
    for (const guard of draftGuards) guard.arm()
  }
  /** Nach `askDrafts`: verlässt die Seite ohne zweite Frage. Bleibt sie offen, sind Entwürfe wieder geschützt. */
  async function withReleasedDrafts(leavePage: () => unknown) {
    releaseDrafts()
    try { await leavePage() }
    finally { armDrafts() }
  }

  async function enter(target: AccessOrganization): Promise<boolean> {
    const account = user.value.id
    let allowed = await ensureAccess(target, owner)
    if (closed || account !== user.value.id) return false
    if (allowed && options.verify) {
      allowed = await options.verify()
      if (closed || account !== user.value.id) return false
    }
    if (allowed) return true
    // Wer seinen Entwurf behalten möchte, bleibt ohne Zugriff und kann ihn neu starten.
    if (!await askDrafts() || closed || account !== user.value.id) return false
    await withReleasedDrafts(leave)
    return false
  }

  async function resume() {
    if (organization.value) await enter(organization.value)
  }
  watch(accessible, (value) => { if (!value && !ending.value && !options.paused?.value) void resume() })

  /** Fragt zuerst nach Entwürfen. Wer bleibt, behält Zugriff und Entwurf. */
  async function end() {
    if (!organization.value || ending.value) return
    if (!await askDrafts()) return
    if (options.beforeEnd && !await options.beforeEnd()) return
    if (closed || !organization.value || ending.value) return
    ending.value = true
    try {
      await endAccess(organization.value.id)
      await withReleasedDrafts(leave)
    }
    finally { ending.value = false }
  }

  return { accessible, ending, enter, resume, end, askDrafts, withReleasedDrafts }
}
