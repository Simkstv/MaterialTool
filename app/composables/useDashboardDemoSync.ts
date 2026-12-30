import type { DashboardNewsKind } from '@/components/dashboard/DashboardNewsCard.vue'

export interface DemoActionTodoRecord {
  id: string
  actionId: string
  actionTitle: string
  title: string
  done: boolean
  isModule?: boolean
  dueDate?: string | null
  targetLabel?: string
  targetTab?: string
}

export interface DemoNewsRecord {
  id: string
  kind: DashboardNewsKind
  actor: string
  verb: string
  subject: string
  areaLabel: string
  createdAt: string
  to?: string
}

const INITIAL_DEMO_TODOS: DemoActionTodoRecord[] = [
  {
    id: 'sommerlager-2027:todo-location',
    actionId: 'sommerlager-2027',
    actionTitle: 'Sommerlager 2027',
    title: 'Zeltplatz oder Ort gebucht',
    done: true,
    isModule: true,
  },
  {
    id: 'sommerlager-2027:todo-schedule',
    actionId: 'sommerlager-2027',
    actionTitle: 'Sommerlager 2027',
    title: 'Tagesplan erstellt',
    done: true,
    isModule: true,
    targetTab: 'calendar',
    targetLabel: 'Planer',
  },
  {
    id: 'sommerlager-2027:todo-registration',
    actionId: 'sommerlager-2027',
    actionTitle: 'Sommerlager 2027',
    title: 'Anmeldung erstellt',
    done: false,
    isModule: true,
    targetTab: 'teilnehmer',
    targetLabel: 'Teilnehmende',
  },
  {
    id: 'sommerlager-2027:todo-food',
    actionId: 'sommerlager-2027',
    actionTitle: 'Sommerlager 2027',
    title: 'Essen geplant',
    done: false,
    isModule: true,
    dueDate: '08. Jan',
    targetTab: 'shoppinglist',
    targetLabel: 'Einkaufsliste',
  },
  {
    id: 'sommerlager-2027:todo-material',
    actionId: 'sommerlager-2027',
    actionTitle: 'Sommerlager 2027',
    title: 'Material geplant',
    done: false,
    isModule: true,
    dueDate: '20. Jan',
    targetTab: 'materiallist',
    targetLabel: 'Materialliste',
  },
  {
    id: 'sommerlager-2027:todo-bus',
    actionId: 'sommerlager-2027',
    actionTitle: 'Sommerlager 2027',
    title: 'Busunternehmen anfragen',
    done: false,
    isModule: false,
    dueDate: '05. Jan',
  },
]

const now = Date.now()
const hoursAgo = (h: number) => new Date(now - h * 3_600_000).toISOString()
const daysAgo = (d: number) => new Date(now - d * 86_400_000).toISOString()

const INITIAL_DEMO_NEWS: DemoNewsRecord[] = [
  {
    id: 'news-1',
    kind: 'recipe',
    actor: 'Anna',
    verb: 'hat ein Rezept angelegt:',
    subject: 'Rotes Linsen-Dal',
    areaLabel: 'Kochbuch',
    createdAt: hoursAgo(2),
    to: '/cookbook',
  },
  {
    id: 'news-2',
    kind: 'material',
    actor: 'Lukas',
    verb: 'hat die Packliste ergänzt:',
    subject: 'Sommerlager 2027',
    areaLabel: 'Material',
    createdAt: daysAgo(1),
    to: '/material',
  },
  {
    id: 'news-3',
    kind: 'action',
    actor: 'Miriam',
    verb: 'hat eine Aktion erstellt:',
    subject: 'Pfingstlager 2027',
    areaLabel: 'Aktionen',
    createdAt: daysAgo(2),
    to: '/actions',
  },
  {
    id: 'news-4',
    kind: 'todo',
    actor: 'Ben',
    verb: 'hat ein To-Do erledigt:',
    subject: 'Zeltplatz oder Ort gebucht',
    areaLabel: 'To-Do',
    createdAt: daysAgo(5),
    to: '/actions/sommerlager-2027',
  },
]

export function useDashboardDemoSync() {
  const todos = useState<DemoActionTodoRecord[]>('demo-action-todos', () =>
    INITIAL_DEMO_TODOS.map(item => ({ ...item })),
  )
  const news = useState<DemoNewsRecord[]>('demo-dashboard-news', () =>
    INITIAL_DEMO_NEWS.map(item => ({ ...item })),
  )

  function getActionTodos(actionId: string) {
    return todos.value.filter(t => t.actionId === actionId)
  }

  function addNewsItem(entry: Omit<DemoNewsRecord, 'id' | 'createdAt'>) {
    news.value = [
      {
        ...entry,
        id: `demo-news-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: new Date().toISOString(),
      },
      ...news.value,
    ].slice(0, 30)
  }

  function addActionTodo(
    actionId: string,
    actionTitle: string,
    title: string,
    actor: string,
  ) {
    const record: DemoActionTodoRecord = {
      id: `${actionId}:todo-${Date.now()}`,
      actionId,
      actionTitle,
      title,
      done: false,
      isModule: false,
    }
    todos.value = [...todos.value, record]
    addNewsItem({
      kind: 'todo',
      actor: actor || 'Du',
      verb: 'hat ein To-Do erstellt:',
      subject: title,
      areaLabel: 'To-Do',
      to: `/actions/${actionId}`,
    })
    return record
  }

  function toggleActionTodo(id: string, done: boolean, actor: string) {
    const target = todos.value.find(t => t.id === id)
    if (!target) return
    todos.value = todos.value.map(t => (t.id === id ? { ...t, done } : t))
    if (done) {
      addNewsItem({
        kind: 'todo',
        actor: actor || 'Du',
        verb: 'hat ein To-Do erledigt:',
        subject: target.title,
        areaLabel: 'To-Do',
        to: `/actions/${target.actionId}`,
      })
    }
  }

  function removeActionTodo(id: string) {
    todos.value = todos.value.filter(t => t.id !== id)
  }

  return {
    todos,
    news,
    getActionTodos,
    addNewsItem,
    addActionTodo,
    toggleActionTodo,
    removeActionTodo,
  }
}
