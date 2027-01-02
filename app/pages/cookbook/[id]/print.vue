<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowLeft, Printer } from '@lucide/vue'
import OrganizationAccessModal from '@/components/administration/OrganizationAccessModal.vue'
import TemporaryOrganizationGate from '@/components/administration/TemporaryOrganizationGate.vue'
import PasswordConfirmationModal from '@/components/auth/PasswordConfirmationModal.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import RecipePrintOptions from '@/components/cookbook/RecipePrintOptions.vue'
import RecipePrintSheet from '@/components/cookbook/RecipePrintSheet.vue'
import { Button } from '@/components/ui/button'
import { useRecipes } from '@/composables/useRecipes'

definePageMeta({
  layout: false,
})

const route = useRoute()
const router = useRouter()
const { findRecipe } = useRecipes()

const recipeId = computed(() => {
  const raw = route.params.id
  return typeof raw === 'string' ? raw : undefined
})

const recipe = computed(() => findRecipe(recipeId.value))

const initialPortionsFromQuery = computed(() => {
  const raw = route.query.portions
  const parsed = typeof raw === 'string' ? Number.parseInt(raw, 10) : Number.NaN
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined
})

const portions = ref(10)
const showImage = ref(true)
const showCheckboxes = ref(false)
const compact = ref(false)
const inkSaver = ref(false)

watch(
  [recipe, initialPortionsFromQuery] as const,
  ([currentRecipe, queryPortions]) => {
    if (!currentRecipe) return
    portions.value = queryPortions ?? (currentRecipe.portions > 0 ? currentRecipe.portions : 10)
  },
  { immediate: true },
)

useHead(() => ({
  title: recipe.value ? `${recipe.value.name} – Druckansicht` : 'Rezept – Druckansicht',
}))

function handlePrint() {
  if (!import.meta.client) return
  window.print()
}

function goBackToCookbook() {
  if (recipe.value) {
    router.push({ path: '/cookbook', query: { recipe: recipe.value.id } })
    return
  }
  router.push('/cookbook')
}
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-muted text-foreground print:min-h-0 print:bg-white print:text-black">
    <!-- Ohne Layout: Restzeit und Verlängerung eines temporären Zugriffs hier selbst einbinden -->
    <TemporaryOrganizationGate>
    <!-- Top toolbar (hidden when printing) -->
    <header class="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-background/95 px-4 backdrop-blur-sm md:px-5 print:hidden">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        @click="goBackToCookbook"
      >
        <ArrowLeft class="size-4" />
        <span>Zurück zum Kochbuch</span>
      </Button>

      <Button
        v-if="recipe"
        type="button"
        size="sm"
        @click="handlePrint"
      >
        <Printer class="size-4" />
        <span>Drucken / PDF</span>
      </Button>
    </header>

    <div
      v-if="recipe"
      class="flex flex-1 flex-col md:flex-row print:block"
    >
      <!-- A4 preview canvas -->
      <main class="flex-1 px-4 py-6 sm:px-6 sm:py-8 print:p-0">
        <RecipePrintSheet
          :recipe="recipe"
          :portions="portions"
          :show-image="showImage"
          :show-checkboxes="showCheckboxes"
          :compact="compact"
          :ink-saver="inkSaver"
        />
      </main>

      <!-- Desktop options sidebar -->
      <aside class="hidden w-[296px] shrink-0 flex-col border-l border-border bg-background md:flex print:hidden">
        <div class="sticky top-14 p-5">
          <RecipePrintOptions
            v-model:portions="portions"
            v-model:show-image="showImage"
            v-model:show-checkboxes="showCheckboxes"
            v-model:compact="compact"
            v-model:ink-saver="inkSaver"
            :has-image="Boolean(recipe.imageUrl)"
            :base-portions="recipe.portions"
            id-prefix="print-page"
          />
        </div>
      </aside>
    </div>

    <main
      v-else
      class="mx-auto flex max-w-lg flex-1 items-center justify-center px-4 py-20"
    >
      <EmptyState
        title="Rezept nicht gefunden"
        description="Das angeforderte Rezept konnte nicht geladen werden."
        action-label="Zum Kochbuch"
        @action="router.push('/cookbook')"
      />
    </main>
    </TemporaryOrganizationGate>

    <OrganizationAccessModal />
    <PasswordConfirmationModal />
  </div>
</template>

<style>
@page {
  size: A4;
  margin: 0;
}

@media print {
  .recipe-print-sheet {
    height: 296.5mm !important;
    overflow: hidden !important;
    box-sizing: border-box !important;
  }
  .recipe-print-sheet[data-overflows="true"] {
    height: auto !important;
    min-height: 296.5mm !important;
    overflow: visible !important;
  }
}
</style>
