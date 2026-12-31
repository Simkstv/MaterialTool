<script setup lang="ts">
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'

const open = defineModel<boolean>('open', { default: false })

const props = defineProps<{
  recipeName?: string
}>()

const emit = defineEmits<{
  confirm: []
}>()
</script>

<template>
  <ConfirmDialog
    v-model:open="open"
    :title="props.recipeName ? `„${props.recipeName}“ löschen?` : 'Rezept löschen?'"
    description="Das Rezept wird dauerhaft aus dem Kochbuch entfernt. Diese Aktion kann nicht rückgängig gemacht werden."
    confirm-label="Rezept löschen"
    @confirm="emit('confirm')"
  />
</template>
