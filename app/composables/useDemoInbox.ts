import type { ActionTask } from '@/lib/actionTasks'
import type { ActionWorkgroupResponsibility } from '@/lib/actionsApiModel'
import type { NewsItem, NewsSource } from '@/lib/news'

const ACTIONS = {
  sommerlager: { id: 'sommerlager-2027', title: 'Sommerlager 2027' },
  pfingstlager: { id: 'pfingstlager-2027', title: 'Pfingstlager 2027' },
  jupfi: { id: 'jupfi-wochenende-2027', title: 'Jupfi-Wochenende' },
  jamboree: { id: 'world-scout-jamboree-2027', title: 'World Scout Jamboree' },
} as const

/** Dieselben IDs wie in `useActionWorkgroups` */
const WORKGROUPS = {
  lead: { id: 'ak-leitung', name: 'AK Leitung' },
  program: { id: 'ak-programm', name: 'AK Programm' },
  kitchen: { id: 'ak-kueche', name: 'AK Küche' },
  material: { id: 'ak-material', name: 'AK Material' },
} as const

const RESPONSIBILITY_TASK_KEYS: Record<ActionWorkgroupResponsibility, readonly string[]> = {
  program: ['schedule'],
  kitchen: ['recipes', 'shopping', 'print'],
  material: ['material', 'return'],
}

type TaskDetails = Partial<Pick<ActionTask, 'isMine' | 'targetDate' | 'progress' | 'progressLabel' | 'completedAt'>>

function autoTask(
  action: keyof typeof ACTIONS,
  taskKey: string,
  title: string,
  workgroup: keyof typeof WORKGROUPS,
  status: ActionTask['status'],
  tab: string | null,
  details: TaskDetails = {},
): ActionTask {
  const { id: actionId, title: actionTitle } = ACTIONS[action]
  return {
    id: `auto:${actionId}:${taskKey}`,
    kind: 'auto',
    taskKey,
    title,
    actionId,
    actionTitle,
    workgroupId: WORKGROUPS[workgroup].id,
    workgroupName: WORKGROUPS[workgroup].name,
    isMine: false,
    status,
    targetDate: null,
    progress: null,
    progressLabel: null,
    completedAt: null,
    link: `/actions/${actionId}${tab ? `?tab=${tab}` : ''}`,
    revision: null,
    canEdit: true,
    canDelete: false,
    isManual: false,
    ...details,
  }
}

function customTask(
  actionId: string,
  actionTitle: string,
  title: string,
  id: string,
  workgroup: { id: string, name: string } | null = null,
): ActionTask {
  return {
    id: `custom:${id}`,
    kind: 'custom',
    taskKey: null,
    title,
    actionId,
    actionTitle,
    workgroupId: workgroup && workgroup.id,
    workgroupName: workgroup && workgroup.name,
    isMine: true,
    status: 'now',
    targetDate: null,
    progress: null,
    progressLabel: null,
    completedAt: null,
    link: `/actions/${actionId}`,
    revision: 1,
    canEdit: true,
    canDelete: true,
    isManual: false,
  }
}

function createDemoTasks(): ActionTask[] {
  return [
    autoTask('jupfi', 'team', 'Team aufstellen', 'lead', 'now', null, {
      isMine: true, targetDate: '2026-12-12', progress: { current: 2, total: 4 }, progressLabel: '2 von 4 AKs',
    }),
    autoTask('pfingstlager', 'location', 'Ort festlegen', 'lead', 'now', null, { isMine: true, targetDate: '2026-11-14' }),
    autoTask('jamboree', 'team', 'Team aufstellen', 'lead', 'now', null, {
      targetDate: '2027-01-30', progress: { current: 1, total: 4 }, progressLabel: '1 von 4 AKs',
    }),
    customTask(ACTIONS.jamboree.id, ACTIONS.jamboree.title, 'Bus anfragen', 'demo-bus', WORKGROUPS.material),
    autoTask('pfingstlager', 'participants', 'Teilnehmendenzahl eintragen', 'lead', 'later', null, {
      isMine: true, targetDate: '2027-03-14',
    }),
    autoTask('sommerlager', 'schedule', 'Tagesplan füllen', 'program', 'later', 'calendar', {
      targetDate: '2027-04-14', progress: { current: 10, total: 14 },
    }),
    autoTask('sommerlager', 'recipes', 'Rezepte auswählen', 'kitchen', 'later', 'calendar', {
      isMine: true, targetDate: '2027-04-14', progress: { current: 10, total: 40 },
    }),
    autoTask('sommerlager', 'material', 'Materialliste zusammenstellen', 'material', 'later', 'materiallist', {
      targetDate: '2027-04-23',
    }),
    autoTask('sommerlager', 'shopping', 'Einkaufslisten erstellen', 'kitchen', 'later', 'shoppinglist', {
      isMine: true, targetDate: '2027-05-07', progress: { current: 0, total: 10 },
    }),
    autoTask('sommerlager', 'print', 'Rezepte drucken', 'kitchen', 'later', 'calendar', {
      isMine: true, targetDate: '2027-05-11',
    }),
    autoTask('sommerlager', 'return', 'Material zurückbringen', 'material', 'later', 'materiallist', {
      targetDate: '2027-06-03',
    }),
    autoTask('jupfi', 'location', 'Ort festlegen', 'lead', 'done', null, {
      isMine: true, targetDate: '2026-12-12', completedAt: '2026-12-28T17:00:00Z',
    }),
    autoTask('pfingstlager', 'team', 'Team aufstellen', 'lead', 'done', null, {
      isMine: true, targetDate: '2026-11-14', completedAt: '2026-12-19T17:00:00Z',
    }),
    autoTask('sommerlager', 'team', 'Team aufstellen', 'lead', 'done', null, { targetDate: '2026-11-14' }),
    autoTask('sommerlager', 'location', 'Ort festlegen', 'lead', 'done', null, { targetDate: '2026-11-14' }),
    autoTask('sommerlager', 'participants', 'Teilnehmendenzahl eintragen', 'lead', 'done', null, { targetDate: '2027-03-14' }),
  ]
}

function createDemoNews(): Omit<NewsItem, 'isNew'>[] {
  const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString()
  const entry = (
    id: string,
    item: Pick<NewsItem, 'kind' | 'actor' | 'text' | 'subject' | 'createdAt' | 'link'> & Partial<NewsItem>,
  ): Omit<NewsItem, 'isNew'> => ({ id, sourceIds: [id], scope: 'personal', actionId: null, actionTitle: null, ...item })
  const inAction = (actionId: string, actionTitle: string) => ({ scope: 'action', actionId, actionTitle } as const)
  const camp = inAction(ACTIONS.sommerlager.id, ACTIONS.sommerlager.title)
  return [
    entry('demo-1', {
      kind: 'task', actor: 'Miriam', text: 'hat dir eine Aufgabe gegeben', subject: 'Küchenzelt reservieren',
      createdAt: ago(0.34), link: '/actions/sommerlager-2027',
    }),
    entry('demo-2', {
      ...camp, kind: 'material', actor: 'Lukas', text: 'hat 6 Dinge zur Packliste ergänzt',
      subject: 'Heringe, Planen und 4 weitere', createdAt: ago(2), link: '/actions/sommerlager-2027?tab=materiallist',
    }),
    entry('demo-3', {
      kind: 'schedule', actor: '', text: 'Leiter-Wochenende verschoben', subject: 'Jetzt 12.–14. März',
      createdAt: ago(3), link: '/actions/leiter-wochenende-2027',
    }),
    entry('demo-4', {
      ...camp, kind: 'task', actor: 'Ben', text: 'hat 2 Aufgaben erledigt', subject: 'Bus buchen, Feuerholz',
      createdAt: ago(5), link: '/actions/sommerlager-2027',
    }),
    entry('demo-5', {
      ...camp, kind: 'team', actor: 'Anna', text: 'ist jetzt dabei', subject: 'Mit Einladungscode',
      createdAt: ago(24), link: '/actions/sommerlager-2027?tab=teilnehmer',
    }),
    entry('demo-6', {
      ...inAction('leiter-wochenende-2027', 'Leiter-Wochenende'), kind: 'material', actor: 'Lukas',
      text: 'hat ein Ding zur Packliste ergänzt', subject: 'Beamer', createdAt: ago(26),
      link: '/actions/leiter-wochenende-2027?tab=materiallist',
    }),
    entry('demo-7', {
      kind: 'damage', actor: 'Clara', text: 'hat einen Schaden gemeldet', subject: 'Kohte 3',
      createdAt: ago(2.1 * 24), link: '/damages',
    }),
    entry('demo-8', {
      ...inAction('dioezesan-lager-2027', 'Diözesan-Lager (DiLa)'), kind: 'task', actor: 'Ben',
      text: 'hat eine Aufgabe erledigt', subject: 'Anmeldung abschicken', createdAt: ago(3 * 24),
      link: '/actions/dioezesan-lager-2027',
    }),
    entry('demo-9', {
      scope: 'organization', kind: 'action', actor: 'Miriam', text: 'hat eine Aktion erstellt',
      subject: 'Pfingstlager 2027', createdAt: ago(4 * 24), link: '/actions/pfingstlager-2027',
    }),
    entry('demo-10', {
      scope: 'organization', kind: 'recipe', actor: 'Anna', text: 'hat ein Rezept angelegt',
      subject: 'Rotes Linsen-Dal', createdAt: ago(4 * 24 + 1), link: '/cookbook',
    }),
    entry('demo-11', {
      scope: 'organization', kind: 'recipe', actor: 'Anna', text: 'hat ein Rezept angelegt',
      subject: 'Stockbrot', createdAt: ago(5 * 24), link: '/cookbook',
    }),
  ]
}

/**
 * Neuigkeiten und Aktionsaufgaben für den Betrieb ohne Backend (`npm run dev:frontend`).
 * Eigene Änderungen erscheinen wie im Backend nicht in den Neuigkeiten.
 */
export function useDemoInbox() {
  const tasks = useState<ActionTask[]>('demo-action-tasks', () => import.meta.dev ? createDemoTasks() : [])
  const news = useState('demo-news', () => import.meta.dev ? createDemoNews() : [])
  const dismissedNews = useState<string[]>('demo-news-dismissed', () => [])
  const newsSeenAt = useState('demo-news-seen-at', () => new Date(Date.now() - 2 * 86_400_000).toISOString())

  const newsSource: NewsSource = {
    async load(organizationId) {
      const lastSeenAt = newsSeenAt.value
      return {
        organizationId,
        lastSeenAt,
        items: news.value.filter(item => !dismissedNews.value.includes(item.id)).map(item => ({ ...item, isNew: item.createdAt > lastSeenAt })),
      }
    },
    async markSeen() {
      newsSeenAt.value = new Date().toISOString()
    },
    async dismiss(_organizationId, ids) {
      dismissedNews.value = [...dismissedNews.value, ...ids]
    },
    async restore(_organizationId, ids) {
      dismissedNews.value = dismissedNews.value.filter(id => !ids.includes(id))
    },
  }

  function addCustomTask(actionId: string, actionTitle: string, title: string, workgroup?: { id: string, name: string }) {
    tasks.value = [...tasks.value, customTask(actionId, actionTitle, title, `demo-${Date.now()}`, workgroup)]
  }

  /** Verteilt die Aufgaben wie das Backend: nach Zuständigkeit, sonst an die AK-Leitung. */
  function assignWorkgroups(actionId: string, workgroups: readonly { id: string, name: string, responsibility?: ActionWorkgroupResponsibility | null }[]) {
    tasks.value = tasks.value.map((task) => {
      if (task.actionId !== actionId) return task
      const group = task.taskKey
        ? workgroups.find(entry => entry.responsibility && RESPONSIBILITY_TASK_KEYS[entry.responsibility].includes(task.taskKey!))
        : workgroups.find(entry => entry.id === task.workgroupId)
      const next = group ?? (task.taskKey ? WORKGROUPS.lead : null)
      return { ...task, workgroupId: next?.id ?? null, workgroupName: next?.name ?? null }
    })
  }

  function setTaskDone(id: string, done: boolean) {
    tasks.value = tasks.value.map((task) => {
      if (task.id !== id) return task
      // Ohne Backend gibt es keine Berechnung: Zurückgesetzt entspricht wieder dem ursprünglichen Stand.
      const isCalculated = task.kind === 'auto' && !['material', 'return', 'print'].includes(task.taskKey ?? '')
      const hasChanged = (task.status === 'done') !== done
      return {
        ...task,
        status: done ? 'done' : task.kind === 'auto' ? 'later' : 'now',
        completedAt: done ? new Date().toISOString() : null,
        isManual: isCalculated && hasChanged ? !task.isManual : task.isManual,
      }
    })
  }

  function removeTask(id: string) {
    tasks.value = tasks.value.filter(task => task.id !== id)
  }

  /** Setzt eine entfernte Aufgabe an ihre alte Stelle zurück. */
  function restoreTask(task: ActionTask, index: number) {
    if (tasks.value.some(entry => entry.id === task.id)) return
    tasks.value = tasks.value.toSpliced(index, 0, task)
  }

  return { tasks, newsSource, addCustomTask, assignWorkgroups, setTaskDone, removeTask, restoreTask }
}
