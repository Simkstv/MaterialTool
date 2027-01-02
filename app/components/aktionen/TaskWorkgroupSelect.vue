<script setup lang="ts">
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

defineOptions({ inheritAttrs: false })

/** AK, dem eine neue Aufgabe gehört */
const props = defineProps<{
  workgroups: readonly { id: string, name: string }[]
}>()

const selected = defineModel<string>({ required: true })
const open = defineModel<boolean>('open', { default: false })
</script>

<template>
  <Select v-model="selected" v-model:open="open">
    <SelectTrigger v-bind="$attrs" aria-label="Arbeitskreis">
      <SelectValue placeholder="AK wählen" />
    </SelectTrigger>
    <SelectContent>
      <SelectItem v-for="group in props.workgroups" :key="group.id" :value="group.id">
        {{ group.name }}
      </SelectItem>
    </SelectContent>
  </Select>
</template>
