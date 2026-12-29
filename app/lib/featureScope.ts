export const FEATURE_STATE_PREFIX = 'vatiplani:feature:v2:'

// Undefined actionId means an organization-wide feature. Null means that an
// action-scoped feature has no valid action and must not share its state.
export function featureScopeKey(
  feature: string,
  userId: string | null | undefined,
  organizationId: string | null | undefined,
  actionId?: string | null,
): string | null {
  if (!feature || !userId || !organizationId || actionId === null || actionId === '') return null
  return FEATURE_STATE_PREFIX + JSON.stringify([userId, organizationId, actionId ?? null, feature])
}
