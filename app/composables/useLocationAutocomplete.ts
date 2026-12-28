import { onBeforeUnmount, ref } from 'vue'

export interface LocationSuggestion {
  id: string
  name: string
  address: string
  lat: number
  lon: number
}

interface PhotonFeature {
  geometry?: {
    coordinates?: [number, number]
  }
  properties?: {
    osm_id?: number
    osm_type?: string
    name?: string
    street?: string
    housenumber?: string
    postcode?: string
    city?: string
    town?: string
    village?: string
    municipality?: string
    county?: string
    state?: string
    country?: string
  }
}

interface PhotonResponse {
  features?: PhotonFeature[]
}

function formatPhotonFeature(feature: PhotonFeature, index: number): LocationSuggestion | null {
  const props = feature.properties
  const coords = feature.geometry?.coordinates
  if (!props || !coords || coords.length < 2) return null

  const [lon, lat] = coords
  const streetLine = [props.street, props.housenumber].filter(Boolean).join(' ')
  const cityName = props.city || props.town || props.village || props.municipality || ''
  const cityLine = [props.postcode, cityName].filter(Boolean).join(' ')

  const name = (props.name || streetLine || cityName || props.county || props.state || '').trim()
  if (!name) return null

  const rawAddressParts = props.name
    ? [streetLine, cityLine || props.county || props.state]
    : streetLine
      ? [cityLine || props.county || props.state]
      : [props.county, props.state, props.country]

  const address = rawAddressParts
    .map(part => part?.trim())
    .filter((part): part is string => Boolean(part) && part !== name)
    .filter((part, idx, arr) => arr.indexOf(part) === idx)
    .join(', ')

  const id = `${props.osm_type ?? 'p'}-${props.osm_id ?? index}-${lat.toFixed(4)}-${lon.toFixed(4)}`

  return { id, name, address, lat, lon }
}

export function useLocationAutocomplete() {
  const suggestions = ref<LocationSuggestion[]>([])
  const isLoading = ref(false)
  const hasSearched = ref(false)
  const error = ref<string | null>(null)

  let debounceTimer: ReturnType<typeof setTimeout> | null = null
  let activeController: AbortController | null = null

  function cancelPending() {
    if (debounceTimer) {
      clearTimeout(debounceTimer)
      debounceTimer = null
    }
    if (activeController) {
      activeController.abort()
      activeController = null
    }
  }

  function clear() {
    cancelPending()
    suggestions.value = []
    isLoading.value = false
    hasSearched.value = false
    error.value = null
  }

  function search(query: string) {
    const trimmed = query.trim()
    cancelPending()
    error.value = null

    if (trimmed.length < 2) {
      suggestions.value = []
      isLoading.value = false
      hasSearched.value = false
      return
    }

    isLoading.value = true
    debounceTimer = setTimeout(async () => {
      const controller = new AbortController()
      activeController = controller

      try {
        const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(trimmed)}&lang=de&limit=5`
        const response = await fetch(url, { signal: controller.signal })
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`)
        }

        const data = (await response.json()) as PhotonResponse
        const seen = new Set<string>()
        const results: LocationSuggestion[] = []

        for (const [idx, feature] of (data.features ?? []).entries()) {
          const item = formatPhotonFeature(feature, idx)
          if (!item) continue
          const dedupeKey = `${item.name.toLowerCase()}|${item.address.toLowerCase()}`
          if (seen.has(dedupeKey)) continue
          seen.add(dedupeKey)
          results.push(item)
        }

        suggestions.value = results
        hasSearched.value = true
      }
      catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return
        suggestions.value = []
        hasSearched.value = true
        error.value = 'Vorschläge konnten nicht geladen werden.'
      }
      finally {
        if (activeController === controller) {
          activeController = null
          isLoading.value = false
        }
      }
    }, 250)
  }

  onBeforeUnmount(cancelPending)

  return {
    suggestions,
    isLoading,
    hasSearched,
    error,
    search,
    clear,
  }
}
