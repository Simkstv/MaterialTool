<script setup lang="ts">
import { legalDocumentKeys, legalDocuments } from '@/lib/legalDocuments'

const props = withDefaults(defineProps<{
  variant?: 'links' | 'consent'
  showVersion?: boolean
}>(), {
  variant: 'links',
  showVersion: true,
})

const programData = useProgramData()
const programLine = computed(() =>
  [programData.value.name, programData.value.developer, programData.value.version].filter(Boolean).join(' · '))
</script>

<template>
  <footer
    v-if="props.variant === 'consent'"
    class="mx-auto max-w-64 text-center text-xs text-white"
  >
    Mit einem Klick auf „Account Anfragen“ stimmst du unseren
    <NuxtLink
      to="/rechtliches/nutzungsbedingungen"
      class="underline underline-offset-4"
    >
      Nutzungsbedingungen
    </NuxtLink>
    und unserer
    <NuxtLink
      to="/rechtliches/datenschutz"
      class="underline underline-offset-4"
    >
      Datenschutzerklärung
    </NuxtLink>
    zu.
    <NuxtLink
      :to="legalDocuments.impressum.path"
      class="mt-2 block underline underline-offset-4"
    >
      {{ legalDocuments.impressum.title }}
    </NuxtLink>
  </footer>

  <footer
    v-else
    class="space-y-2 text-center text-xs text-white"
  >
    <p class="flex flex-wrap justify-center gap-x-4 gap-y-1">
      <NuxtLink
        v-for="key in legalDocumentKeys"
        :key="key"
        :to="legalDocuments[key].path"
        class="underline underline-offset-4"
      >
        {{ legalDocuments[key].title }}
      </NuxtLink>
    </p>

    <p
      v-if="props.showVersion"
      class="opacity-70"
    >
      {{ programLine }}
    </p>
  </footer>
</template>
