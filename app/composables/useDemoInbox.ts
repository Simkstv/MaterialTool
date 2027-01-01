import type { ActionTask } from '@/lib/actionTasks'
import type { NewsItem, NewsSource } from '@/lib/news'

const ACTIONS = {
  sommerlager: { id: 'sommerlager-2027', title: 'Sommerlager 2027' },
  pfingstlager: { id: 'pfingstlager-2027', title: 'Pfingstlager 2027' },
  jupfi: { id: 'jupfi-wochenende-2027', title: 'Jupfi-Wochenende' },
  jamboree: { id: 'world-scout-jamboree-2027', title: 'World Scout Jamboree' },
} as const

const WORKGROUPS = {
  lead: 'AK Leitung',
  program: 'AK Programm',
  kitchen: 'AK Küche',
  material: 'AK Material',
} as const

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
    workgroupId: `demo-${workgroup}`,
    workgroupName: WORKGROUPS[workgroup],
    isMine: false,
    status,
    targetDate: null,
    progress: null,
    progressLabel: null,
    completedAt: null,
    link: `/actions/${actionId}${tab ? `?tab=${tab}` : ''}`,
    revision: null,
    canEdit: true,
    ...details,
  }
}

function customTask(
  actionId: string,
  actionTitle: string,
  title: string,
  id: string,
  workgroup: keyof typeof WORKGROUPS | null = null,
): ActionTask {
  return {
    id: `custom:${id}`,
    kind: 'custom',
    taskKey: null,
    title,
    actionId,
    actionTitle,
    workgroupId: workgroup && `demo-${workgroup}`,
    workgroupName: workgroup && WORKGROUPS[workgroup],
    isMine: true,
    status: 'now',
    targetDate: null,
    progress: null,
    progressLabel: null,
    completedAt: null,
    link: `/actions/${actionId}`,
    revision: 1,
    canEdit: true,
  }
}

function createDemoTasks(): ActionTask[] {
  return [
    autoTask('jupfi', 'team', 'Team aufstellen', 'lead', 'now', 'teilnehmer', {
      isMine: true, targetDate: '2026-12-12', progress: { current: 2, total: 4 }, progressLabel: '2 von 4 AKs',
    }),
    autoTask('pfingstlager', 'location', 'Ort festlegen', 'lead', 'now', null, { isMine: true, targetDate: '2026-11-14' }),
    autoTask('jamboree', 'team', 'Team aufstellen', 'lead', 'now', 'teilnehmer', {
      targetDate: '2027-01-30', progress: { current: 1, total: 4 }, progressLabel: '1 von 4 AKs',
    }),
    customTask(ACTIONS.jamboree.id, ACTIONS.jamboree.title, 'Bus anfragen', 'demo-bus', 'material'),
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
    autoTask('pfingstlager', 'team', 'Team aufstellen', 'lead', 'done', 'teilnehmer', {
      isMine: true, targetDate: '2026-11-14', completedAt: '2026-12-19T17:00:00Z',
    }),
    autoTask('sommerlager', 'team', 'Team aufstellen', 'lead', 'done', 'teilnehmer', { targetDate: '2026-11-14' }),
    autoTask('sommerlager', 'location', 'Ort festlegen', 'lead', 'done', null, { targetDate: '2026-11-14' }),
    autoTask('sommerlager', 'participants', 'Teilnehmendenzahl eintragen', 'lead', 'done', null, { targetDate: '2027-03-14' }),
  ]
}

function createDemoNews(): Omit<NewsItem, 'isNew'>[] {
  const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString()
  return [
    {
      id: 'demo-1', kind: 'material', actor: 'Lukas', text: 'hat 6 Dinge zur Packliste ergänzt',
      subject: 'Sommerlager 2027', createdAt: ago(2), link: '/actions/sommerlager-2027?tab=materiallist',
    },
    {
      id: 'demo-2', kind: 'action', actor: 'Miriam', text: 'hat eine Aktion erstellt',
      subject: 'Leiter-Wochenende', createdAt: ago(24), link: '/actions/leiter-wochenende-2027',
    },
    {
      id: 'demo-3', kind: 'recipe', actor: 'Anna', text: 'hat ein Rezept angelegt',
      subject: 'Rotes Linsen-Dal', createdAt: ago(3 * 24), link: '/cookbook',
    },
    {
      id: 'demo-4', kind: 'damage', actor: 'Clara', text: 'hat einen Schaden gemeldet',
      subject: 'Kohte 3', createdAt: ago(5 * 24), link: '/damages',
    },
    {
      id: 'demo-5', kind: 'action', actor: 'Ben', text: 'hat die Aktion angepasst',
      subject: 'Diözesan-Lager (DiLa)', createdAt: ago(7 * 24), link: '/actions/dioezesan-lager-2027',
    },
  ]
}

/**
 * Neuigkeiten und Aktionsaufgaben für den Betrieb ohne Backend (`npm run dev:frontend`).
 * Eigene Änderungen erscheinen wie im Backend nicht in den Neuigkeiten.
 */
export function useDemoInbox() {
  const tasks = useState<ActionTask[]>('demo-action-tasks', () => import.meta.dev ? createDemoTasks() : [])
  const news = useState('demo-news', () => import.meta.dev ? createDemoNews() : [])
  const newsSeenAt = useState('demo-news-seen-at', () => new Date(Date.now() - 2 * 86_400_000).toISOString())

  const newsSource: NewsSource = {
    async load(organizationId) {
      const lastSeenAt = newsSeenAt.value
      return {
        organizationId,
        lastSeenAt,
        items: news.value.map(item => ({ ...item, isNew: item.createdAt > lastSeenAt })),
      }
    },
    async markSeen() {
      newsSeenAt.value = new Date().toISOString()
    },
  }

  function addCustomTask(actionId: string, actionTitle: string, title: string) {
    tasks.value = [...tasks.value, customTask(actionId, actionTitle, title, `demo-${Date.now()}`)]
  }

  function setTaskDone(id: string, done: boolean) {
    tasks.value = tasks.value.map(task => task.id === id
      ? { ...task, status: done ? 'done' : task.kind === 'auto' ? 'later' : 'now', completedAt: done ? new Date().toISOString() : null }
      : task)
  }

  function removeTask(id: string) {
    tasks.value = tasks.value.filter(task => task.id !== id)
  }

  /** Setzt eine entfernte Aufgabe an ihre alte Stelle zurück. */
  function restoreTask(task: ActionTask, index: number) {
    if (tasks.value.some(entry => entry.id === task.id)) return
    tasks.value = tasks.value.toSpliced(index, 0, task)
  }

  return { tasks, newsSource, addCustomTask, setTaskDone, removeTask, restoreTask }
}
