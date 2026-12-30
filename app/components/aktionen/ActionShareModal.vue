<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ChevronDown, Copy, Link2, RefreshCw, ShieldCheck, ShieldMinus, UserMinus } from '@lucide/vue'
import { toast } from 'vue-sonner'
import ActionPersonRow from '@/components/aktionen/ActionPersonRow.vue'
import AppModal from '@/components/common/AppModal.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { buildActionJoinLink } from '@/lib/actionJoinLink'
import {
  formatActionApiError,
  formatActionJoinCode,
  listActionPeople,
  type ActionDetailApiDto,
  type ActionOrganizationMemberApiDto,
  type ActionPersonAccess,
} from '@/lib/actionsApiModel'
import { matchesFuzzyQuery } from '@/lib/fuzzySearch'
import { actionApi } from '@/services/actionApi'

const MAX_SEARCH_RESULTS = 5

const props = defineProps<{
  detail: ActionDetailApiDto
}>()

const open = defineModel<boolean>('open', { required: true })

const emit = defineEmits<{
  changed: []
}>()

const { user } = useCurrentUser()
const busy = ref(false)

// Personen -------------------------------------------------------------------
const search = ref('')
const removalTarget = ref<ActionOrganizationMemberApiDto | null>(null)
const confirmRemoveOpen = ref(false)
const people = computed(() => listActionPeople(props.detail))
const leadCount = computed(() => people.value.filter(person => person.isLead).length)
const searchResults = computed(() => {
  const query = search.value.trim()
  if (!query) return []
  const present = new Set(people.value.map(person => person.member.id))
  return props.detail.organizationMembers
    .filter(member => !present.has(member.id) && matchesFuzzyQuery(query, [member.displayName, member.email]))
    .slice(0, MAX_SEARCH_RESULTS)
})

async function changePeople(request: () => Promise<void>, message: string) {
  if (busy.value) return
  busy.value = true
  try {
    await request()
    toast.success(message)
    emit('changed')
  }
  catch (failure) {
    toast.error(formatActionApiError(failure, 'Die Person konnte nicht geändert werden.'))
  }
  finally {
    busy.value = false
  }
}

async function addPerson(member: ActionOrganizationMemberApiDto) {
  await changePeople(
    () => actionApi.setPerson(props.detail.organizationId, props.detail.id, member.id, false),
    `${member.displayName} ist jetzt Teil der Aktion`,
  )
  search.value = ''
}

function setLead({ member }: ActionPersonAccess, lead: boolean) {
  return changePeople(
    () => actionApi.setPerson(props.detail.organizationId, props.detail.id, member.id, lead),
    lead ? `${member.displayName} gehört jetzt zur AK-Leitung` : `${member.displayName} gehört nicht mehr zur AK-Leitung`,
  )
}

function requestRemoval(member: ActionOrganizationMemberApiDto) {
  removalTarget.value = member
  confirmRemoveOpen.value = true
}

function removePerson() {
  const member = removalTarget.value
  if (!member) return
  return changePeople(
    () => actionApi.removePerson(props.detail.organizationId, props.detail.id, member.id),
    `${member.displayName} wurde aus der Aktion entfernt`,
  )
}

// Beitritt per Link und Code ----------------------------------------------------
const code = ref<string | null>(null)
const codeStatus = ref<'loading' | 'ready' | 'error'>('loading')
const codeError = ref('')
const confirmDisableOpen = ref(false)
const displayCode = computed(() => (code.value ? formatActionJoinCode(code.value) : ''))

async function loadCode() {
  codeStatus.value = 'loading'
  code.value = null
  try {
    code.value = (await actionApi.getJoinCode(props.detail.organizationId, props.detail.id)).code
    codeStatus.value = 'ready'
  }
  catch (failure) {
    codeError.value = formatActionApiError(failure, 'Der Code konnte nicht geladen werden.')
    codeStatus.value = 'error'
  }
}

watch(open, (isOpen) => {
  if (!isOpen) return
  search.value = ''
  void loadCode()
}, { immediate: true })

async function changeCode(request: () => Promise<string | null>, message: string) {
  if (busy.value) return
  busy.value = true
  try {
    code.value = await request()
    toast.success(message)
  }
  catch (failure) {
    toast.error(formatActionApiError(failure, 'Der Beitritt konnte nicht geändert werden.'))
  }
  finally {
    busy.value = false
  }
}

function renewCode() {
  const message = code.value ? 'Neuer Code erstellt, der alte Code und Link gelten nicht mehr' : 'Beitritt per Link und Code ist an'
  return changeCode(
    async () => (await actionApi.renewJoinCode(props.detail.organizationId, props.detail.id)).code,
    message,
  )
}

function disableCode() {
  return changeCode(async () => {
    await actionApi.disableJoinCode(props.detail.organizationId, props.detail.id)
    return null
  }, 'Beitritt per Link und Code ist aus')
}

function toggleJoin(enabled: boolean) {
  if (enabled) void renewCode()
  else confirmDisableOpen.value = true
}

async function copy(text: string, message: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(message)
  }
  catch {
    toast.error('Kopieren nicht möglich')
  }
}

function copyLink() {
  if (!code.value) return
  const link = { organizationId: props.detail.organizationId, actionId: props.detail.id, code: code.value }
  return copy(buildActionJoinLink(window.location.origin, link), 'Link kopiert')
}
</script>

<template>
  <AppModal v-model:open="open" :title="`„${detail.title}“ teilen`">
    <div class="flex flex-col gap-6">
      <section class="flex flex-col gap-2" aria-label="Personen hinzufügen">
        <SearchInput
          v-model="search"
          placeholder="Personen hinzufügen"
          aria-label="Personen deiner Organisation suchen"
          clearable
        />
        <template v-if="search.trim()">
          <ul v-if="searchResults.length" class="-mx-2 flex flex-col">
            <ActionPersonRow v-for="member in searchResults" :key="member.id" :member="member">
              <Button
                variant="outline"
                size="sm"
                :disabled="busy"
                :aria-label="`${member.displayName} hinzufügen`"
                @click="addPerson(member)"
              >
                Hinzufügen
              </Button>
            </ActionPersonRow>
          </ul>
          <p v-else class="px-2 py-3 text-sm text-muted-foreground">
            Keine weitere Person in deiner Organisation gefunden.
          </p>
        </template>
      </section>

      <section class="flex flex-col gap-2" aria-labelledby="action-share-people">
        <h3 id="action-share-people" class="text-sm font-medium text-muted-foreground">
          Personen mit Zugriff
        </h3>
        <ul class="-mx-2 flex max-h-64 flex-col overflow-y-auto scrollbar-subtle">
          <ActionPersonRow
            v-for="person in people"
            :key="person.member.id"
            :member="person.member"
            :suffix="person.member.id === user.id ? 'Du' : ''"
          >
            <span
              v-if="person.isLead && leadCount === 1"
              class="px-2.5 text-sm text-muted-foreground"
              title="Die AK-Leitung braucht mindestens eine Person"
            >
              {{ person.role }}
            </span>
            <DropdownMenu v-else>
              <DropdownMenuTrigger as-child>
                <Button
                  variant="ghost"
                  size="sm"
                  :disabled="busy"
                  :aria-label="`Zugriff von ${person.member.displayName} ändern, derzeit ${person.role}`"
                >
                  {{ person.role }}
                  <ChevronDown class="size-4 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" class="w-auto">
                <DropdownMenuItem v-if="person.isLead" @select="setLead(person, false)">
                  <ShieldMinus class="size-4" />
                  Aus der AK-Leitung nehmen
                </DropdownMenuItem>
                <DropdownMenuItem v-else @select="setLead(person, true)">
                  <ShieldCheck class="size-4" />
                  Zur AK-Leitung machen
                </DropdownMenuItem>
                <!-- Wer die Aktion erstellt hat, behält den Zugriff immer -->
                <template v-if="!person.isCreator">
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" @select="requestRemoval(person.member)">
                    <UserMinus class="size-4" />
                    Aus der Aktion entfernen
                  </DropdownMenuItem>
                </template>
              </DropdownMenuContent>
            </DropdownMenu>
          </ActionPersonRow>
        </ul>
      </section>

      <section class="flex flex-col gap-3" aria-labelledby="action-share-general">
        <h3 id="action-share-general" class="text-sm font-medium text-muted-foreground">
          Allgemeiner Zugriff
        </h3>
        <Skeleton v-if="codeStatus === 'loading'" class="h-14 w-full rounded-lg" aria-label="Code wird geladen" />
        <div v-else-if="codeStatus === 'error'" class="flex flex-col items-start gap-3">
          <p class="text-sm text-destructive" role="alert">
            {{ codeError }}
          </p>
          <Button variant="outline" size="sm" @click="loadCode">
            Erneut versuchen
          </Button>
        </div>
        <template v-else>
          <div class="flex items-start justify-between gap-4">
            <div class="flex min-w-0 flex-col gap-1">
              <Label for="action-share-join">Beitritt per Link und Code</Label>
              <p class="text-xs text-muted-foreground">
                {{ code
                  ? 'Alle aus deiner Organisation können mit dem Link oder Code beitreten.'
                  : 'Nur die Personen oben und Admins deiner Organisation haben Zugriff.' }}
              </p>
            </div>
            <Switch id="action-share-join" :model-value="Boolean(code)" :disabled="busy" @update:model-value="toggleJoin" />
          </div>
          <div v-if="code" class="flex items-center justify-between gap-2 rounded-lg bg-muted/60 py-2 pr-2 pl-4">
            <span class="font-mono text-base font-semibold tracking-widest text-foreground select-all">{{ displayCode }}</span>
            <div class="flex shrink-0 gap-1">
              <Button variant="ghost" size="icon-sm" aria-label="Code kopieren" title="Code kopieren" @click="copy(displayCode, 'Code kopiert')">
                <Copy class="size-4" />
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label="Neuen Code erstellen" title="Neuen Code erstellen" :disabled="busy" @click="renewCode">
                <RefreshCw class="size-4" />
              </Button>
            </div>
          </div>
        </template>
      </section>
    </div>

    <template #footer>
      <div class="flex w-full items-center justify-between gap-2">
        <Button variant="outline" :disabled="!code" @click="copyLink">
          <Link2 class="size-4" />
          Link kopieren
        </Button>
        <Button @click="open = false">
          Fertig
        </Button>
      </div>
    </template>

    <ConfirmDialog
      v-model:open="confirmDisableOpen"
      title="Beitritt per Link und Code abschalten?"
      description="Der jetzige Link und Code gelten danach nicht mehr. Wer schon dabei ist, bleibt in der Aktion."
      confirm-label="Abschalten"
      @confirm="disableCode"
    />
    <ConfirmDialog
      v-model:open="confirmRemoveOpen"
      :title="removalTarget?.id === user.id ? 'Aktion verlassen?' : `${removalTarget?.displayName ?? 'Person'} entfernen?`"
      :description="removalTarget?.id === user.id
        ? 'Du kommst danach nur mit einem Link oder Code wieder in die Aktion.'
        : 'Die Person verliert den Zugriff auf die Aktion und wird aus allen Arbeitskreisen entfernt.'"
      confirm-label="Entfernen"
      @confirm="removePerson"
    />
  </AppModal>
</template>
