<script setup lang="ts">
import { Button } from '@/components/ui/button'
import RecipeModal from '@/components/cookbook/modals/RecipeModal.vue'
import { Plus } from '@lucide/vue'

const recipeModalOpen = ref(false)

// TODO(backend): Rezeptliste laden und gespeicherte Rezepte an die API senden
function handleSave(data: unknown) {
  console.log(data)

  recipeModalOpen.value = false
}
</script>

<template>
  <Button @click="recipeModalOpen = true">
    <Plus class="size-4" />
    Rezept erstellen
  </Button>

  <RecipeModal
    v-model:open="recipeModalOpen"
    @save="handleSave"
  />
</template>