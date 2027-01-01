import { assertUnsignedBigIntId } from '@/lib/actionPlannerModel'
import { mapActionDetail } from '@/lib/actionsApiModel'
import type { ActionTasksSource } from '@/lib/actionTasks'
import { actionApi } from '@/services/actionApi'

export const actionTasksApi: ActionTasksSource = {
  async load(organizationId, signal) {
    return await $fetch<unknown>(`/api/organizations/${assertUnsignedBigIntId(organizationId, 'Organisations-ID')}/tasks`, {
      credentials: 'same-origin',
      cache: 'no-store',
      retry: 0,
      timeout: 30_000,
      signal,
    })
  },

  async setDone(organizationId, item, done) {
    // Das Speichern ersetzt die ganze Aufgabe; Frist und Zuständigkeit stehen nur in der Aktion.
    const detail = mapActionDetail(await actionApi.getById(organizationId, item.actionId), organizationId, item.actionId)
    const task = detail.tasks.find(entry => `custom:${entry.id}` === item.id)
    if (!task) throw new Error('Die Aufgabe gibt es nicht mehr.')
    const updated = await actionApi.updateTask(organizationId, item.actionId, task.id, {
      title: task.title,
      isDone: done,
      dueDate: task.dueDate,
      assignedUserId: task.assignedUserId,
      position: task.position,
      // Version aus der Liste: Wurde die Aufgabe seitdem geändert, lehnt der Server ab.
      revision: item.revision ?? task.revision,
    })
    return updated.revision
  },
}
