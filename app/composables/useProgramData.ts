import { computed } from 'vue'
import { programData as defaults } from '@/lib/commonVariables'
import type { ProgramData } from '@/services/platformContentApi'

/** Gespeicherte Programmdaten. Ohne Backend gelten die Werte aus commonVariables.ts. */
export function useProgramData() {
  const { frontendOnly } = useCurrentUser()
  const requestFetch = useRequestFetch()
  const fallback: ProgramData = {
    name: defaults.programName,
    description: defaults.programDescripption,
    version: defaults.programVersion,
    developer: defaults.programDeveloper,
  }
  const { data } = useAsyncData<ProgramData>(
    'program-data',
    () => frontendOnly
      ? Promise.resolve(fallback)
      : requestFetch<ProgramData>('/api/public/program-data', { retry: 0, timeout: 5000 }),
  )
  return computed(() => data.value ?? fallback)
}
