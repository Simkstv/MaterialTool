import { computed, ref } from 'vue'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { usePermissions } from '@/composables/usePermissions'
import { ACTION_TASK_SCOPES, type ActionTaskScope } from '@/lib/actionTasks'
import { handlesMaterialIssues } from '@/lib/materialIssues'

export type TaskView = ActionTaskScope | 'material'

/** Tabs der Aufgabenliste, die dem Konto zur Verfügung stehen, und der gewählte davon. */
export function useTaskViews() {
  const { activeOrganization } = useCurrentUser()
  const { isModuleEnabled } = useOrganizationModules()
  const { canAccessRoute } = usePermissions()

  const views = computed<{ value: TaskView, label: string }[]>(() => [
    ...ACTION_TASK_SCOPES,
    ...(handlesMaterialIssues(activeOrganization.value?.roles ?? [])
      && isModuleEnabled('material') && canAccessRoute('/material')
      ? [{ value: 'material' as const, label: 'Material' }]
      : []),
  ])

  const selected = ref<TaskView>('urgent')
  const view = computed<TaskView>({
    // Nach einem Wechsel der Organisation kann der gewählte Tab fehlen
    get: () => views.value.some(option => option.value === selected.value) ? selected.value : 'urgent',
    set: (value) => { selected.value = value },
  })

  return { view, views }
}
