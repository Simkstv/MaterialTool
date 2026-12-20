<script setup lang="ts">
import { programData } from '@/lib/commonVariables'

const props = withDefaults(defineProps<{
  variant?: 'links' | 'consent'
  showVersion?: boolean
}>(), {
  variant: 'links',
  showVersion: true,
})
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
  </footer>

  <footer
    v-else
    class="space-y-2 text-center text-xs text-white"
  >
    <p>
      <NuxtLink
        to="/rechtliches/nutzungsbedingungen"
        class="underline underline-offset-4"
      >
        Nutzungsbedingungen
      </NuxtLink>
      <span class="mx-2">·</span>
      <NuxtLink
        to="/rechtliches/datenschutz"
        class="underline underline-offset-4"
      >
        Datenschutzerklärung
      </NuxtLink>
    </p>

    <p
      v-if="props.showVersion"
      class="opacity-70"
    >
      {{ programData.programName }} · {{ programData.programDeveloper }} · {{ programData.programVersion }}
    </p>
  </footer>
</template>
