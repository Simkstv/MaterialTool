<script setup lang="ts">
import { computed } from 'vue'
import { ArrowLeft, Tent } from '@lucide/vue'
import LegalText from '@/components/legal/LegalText.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { formatDateDe } from '@/lib/format'
import { legalDocumentKeys, legalDocuments, type LegalDocumentKey } from '@/lib/legalDocuments'
import type { LegalDocument } from '@/services/platformContentApi'

const props = defineProps<{ documentKey: LegalDocumentKey }>()

const programData = useProgramData()
const requestFetch = useRequestFetch()
const page = computed(() => legalDocuments[props.documentKey])
const otherDocuments = computed(() => legalDocumentKeys
  .filter(key => key !== props.documentKey).map(key => legalDocuments[key]))

const { data: legalDocument, status, refresh } = useAsyncData<LegalDocument>(
  `legal-${props.documentKey}`,
  () => requestFetch<LegalDocument>(`/api/public/legal/${props.documentKey}`, { retry: 0, timeout: 5000 }),
)

useSeoMeta({
  title: () => `${page.value.title} | ${programData.value.name}`,
  description: () => `${page.value.title} von ${programData.value.name}`,
})
</script>

<template>
  <div class="min-h-dvh bg-muted/40 px-6 py-10">
    <div class="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <NuxtLink to="/auth/login" class="flex items-center justify-center gap-2">
        <div class="flex size-6 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Tent class="size-4" aria-hidden="true" />
        </div>
        <span class="text-sm font-medium">{{ programData.name }}</span>
      </NuxtLink>

      <Card variant="tonal">
        <CardHeader>
          <NuxtLink
            to="/auth/login"
            class="mb-4 flex w-fit items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft class="size-4" aria-hidden="true" />
            Zurück zum Login
          </NuxtLink>
          <CardTitle class="text-2xl font-semibold">{{ page.title }}</CardTitle>
          <CardDescription>{{ page.description }}</CardDescription>
        </CardHeader>

        <CardContent class="flex flex-col gap-8">
          <LegalText v-if="legalDocument" :source="legalDocument.body" :program-data="programData" />
          <div v-else-if="status === 'error'" class="flex flex-col items-start gap-3">
            <p role="alert" class="text-sm text-destructive">Der Text konnte nicht geladen werden. Bitte versuche es erneut.</p>
            <Button variant="outline" @click="refresh()">Erneut laden</Button>
          </div>
          <p v-else role="status" class="text-sm text-muted-foreground">Text wird geladen …</p>

          <p v-if="legalDocument?.updatedAt" class="border-t pt-4 text-xs text-muted-foreground">
            Zuletzt geändert: {{ formatDateDe(legalDocument.updatedAt, { dateStyle: 'long' }) }}
          </p>
        </CardContent>
      </Card>

      <footer class="flex flex-col gap-2 text-center text-xs text-muted-foreground">
        <p>{{ [programData.name, programData.developer].filter(Boolean).join(' · ') }}</p>
        <nav aria-label="Rechtliches" class="flex justify-center gap-4">
          <NuxtLink v-for="item in otherDocuments" :key="item.path" :to="item.path" class="hover:underline">
            {{ item.title }}
          </NuxtLink>
        </nav>
      </footer>
    </div>
  </div>
</template>
