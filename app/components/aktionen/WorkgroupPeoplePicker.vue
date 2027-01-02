<script setup lang="ts">
import { computed, ref } from 'vue'
import WorkgroupPersonRow from '@/components/aktionen/WorkgroupPersonRow.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import InboxGroup from '@/components/inbox/InboxGroup.vue'
import type { InboxVariant } from '@/components/inbox/InboxListItem.vue'
import { useActionWorkgroups, type ActionWorkgroup } from '@/composables/useActionWorkgroups'

/** Suche und Auswahl für einen AK, Personen aus der Aktion zuerst */
const props = defineProps<{
  group: ActionWorkgroup
  variant: InboxVariant
}>()

const emit = defineEmits<{
  toggle: [personId: string]
}>()

const { allPeople, uniqueMemberIds, getOtherWorkgroupNames } = useActionWorkgroups()

// Aufteilung beim Öffnen festhalten, sonst springen Zeilen beim Antippen weg.
const initialMemberIds = new Set(props.group.memberIds)
const initialActionIds = new Set(uniqueMemberIds.value)
const query = ref('')

const sections = computed(() => {
  const search = query.value.trim().toLocaleLowerCase('de')
  const people = allPeople.value.filter(person =>
    !initialMemberIds.has(person.id)
    && (!search || [person.name, person.email].some(value => value?.toLocaleLowerCase('de').includes(search))))
  return [
    { title: 'In der Aktion', people: people.filter(person => initialActionIds.has(person.id)) },
    { title: 'Weitere im Stamm', people: people.filter(person => !initialActionIds.has(person.id)) },
  ].filter(section => section.people.length > 0)
})

/** Gleichnamige Personen unterscheidet die E-Mail. */
const duplicateNames = computed(() => {
  const names = allPeople.value.map(person => person.name)
  return new Set(names.filter((name, index) => names.indexOf(name) !== index))
})

function describe(personId: string, name: string, email?: string) {
  return [
    getOtherWorkgroupNames(personId, props.group.id).join(', '),
    duplicateNames.value.has(name) && email,
  ].filter(Boolean).join(' · ') || undefined
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <SearchInput
      v-model="query"
      type="search"
      enterkeyhint="search"
      clearable
      placeholder="Name suchen …"
      aria-label="Person suchen"
    />
    <InboxGroup v-for="section in sections" :key="section.title" :variant="props.variant" :title="section.title" title-size="md">
      <WorkgroupPersonRow
        v-for="person in section.people"
        :key="person.id"
        :person="person"
        :variant="props.variant"
        :description="describe(person.id, person.name, person.email)"
        :selected="props.group.memberIds.includes(person.id)"
        @toggle="emit('toggle', person.id)"
      />
    </InboxGroup>
    <p v-if="sections.length === 0" class="py-6 text-center text-sm text-muted-foreground">
      Keine Personen gefunden
    </p>
  </div>
</template>
