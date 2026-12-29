import { ref, type Ref } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import { featureScopeKey } from '@/lib/featureScope'
import { useCurrentUser } from '@/composables/useCurrentUser'

interface FeatureScopeOptions {
  action?: boolean
  actionId?: string
}

function captureFeatureKey(feature: string, options: FeatureScopeOptions = {}) {
  const { user, activeOrganization } = useCurrentUser()
  let actionId: string | null | undefined
  if (options.action) {
    const route = useRoute()
    const routeId = route.path.startsWith('/actions/') ? route.params.id : null
    actionId = options.actionId ?? (typeof routeId === 'string' ? routeId : null)
  }
  return featureScopeKey(feature, user.value.id, activeOrganization.value?.id, actionId)
}

// Bind once per setup. A late callback from an old view cannot write into the
// newly selected organization's state. The layout is remounted on scope change.
export function useScopedFeatureState<T>(
  feature: string, initial: () => T, options?: FeatureScopeOptions,
): Ref<T> {
  const key = captureFeatureKey(feature, options)
  return key ? useState<T>(key, initial) : ref(initial()) as Ref<T>
}

// Personal browser preferences, never authoritative organization data. The
// unscoped legacy keys are intentionally not migrated to an arbitrary account.
export function useScopedFeatureStorage<T>(feature: string, initial: () => T): Ref<T> {
  const key = captureFeatureKey(feature)
  if (!key) return ref(initial()) as Ref<T>
  return useLocalStorage<T>(key, initial(), { initOnMounted: true, writeDefaults: false }) as Ref<T>
}
