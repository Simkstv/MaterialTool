import { watch, type Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

function parseQueryList(raw: unknown): string[] {
  if (typeof raw === 'string') {
    return raw.split(',').map(s => s.trim()).filter(Boolean)
  }
  if (Array.isArray(raw)) {
    return raw
      .filter((item): item is string => typeof item === 'string')
      .flatMap(item => item.split(','))
      .map(s => s.trim())
      .filter(Boolean)
  }
  return []
}

/**
 * Synchronizes multi-select filter refs with URL query parameters so filtered
 * views stay shareable and survive reloads/back navigation.
 */
export function useUrlFilterSync(
  filters: Record<string, Ref<string[]>>,
  allowedValues?: Record<string, readonly string[]>,
) {
  const route = useRoute()
  const router = useRouter()

  for (const [key, filterRef] of Object.entries(filters)) {
    const parsed = parseQueryList(route.query[key])
    const allowed = allowedValues?.[key]
    const valid = allowed
      ? parsed.filter(v => allowed.includes(v))
      : parsed
    if (valid.length > 0) {
      filterRef.value = valid
    }
  }

  watch(
    () => Object.entries(filters).map(([key, r]) => [key, r.value.join(',')] as const),
    (entries) => {
      const nextQuery = { ...route.query }
      let changed = false

      for (const [key, serialized] of entries) {
        const currentRaw = route.query[key]
        const current = typeof currentRaw === 'string' ? currentRaw : ''
        if (serialized !== current) {
          changed = true
          if (serialized) {
            nextQuery[key] = serialized
          }
          else {
            delete nextQuery[key]
          }
        }
      }

      if (changed) {
        router.replace({ query: nextQuery })
      }
    },
    { flush: 'post' },
  )
}
