<script setup lang="ts">
import { formatDateDe } from '@/lib/format'
import { onMounted, ref } from 'vue'
import { RefreshCw, Server } from '@lucide/vue'

import PageHeader from '@/components/common/PageHeader.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card, CardContent, CardDescription, CardHeader, CardTitle,
} from '@/components/ui/card'

interface HealthResponse {
  status: string
  application: string
  version: string
  timestamp: string
}

const health = ref<HealthResponse | null>(null)
const loading = ref(false)
const error = ref('')
const checkedAt = ref('')

async function checkHealth() {
  if (loading.value) return
  loading.value = true
  error.value = ''
  health.value = null
  try {
    const result = await $fetch<HealthResponse>('/api/health', {
      timeout: 5000,
      retry: 0,
    })
    if (!result || result.status !== 'online' || typeof result.application !== 'string' || typeof result.version !== 'string') {
      throw new Error('Unerwartete API-Antwort')
    }
    health.value = result
  } catch {
    error.value = 'Die Backend-API ist derzeit nicht erreichbar oder liefert eine unerwartete Antwort.'
  } finally {
    checkedAt.value = formatDateDe(new Date(), { dateStyle: 'short', timeStyle: 'medium' })
    loading.value = false
  }
}

onMounted(checkHealth)
</script>

<template>
  <PageHeader
    title="Tool-Verwaltung"
    meta="Systeminformationen und technische Erreichbarkeit."
    show-back
    parent-label="Administration"
    parent-to="/toolverwaltung"
    @back="navigateTo('/toolverwaltung')"
  >
    <template #actions>
      <Button variant="outline" :disabled="loading" @click="checkHealth">
        <RefreshCw class="size-4" aria-hidden="true" />
        Aktualisieren
      </Button>
    </template>
    <div class="grid gap-4 py-4 lg:grid-cols-2">
      <Card variant="tonal">
        <CardHeader>
          <div class="flex items-start justify-between gap-3">
            <div class="flex flex-col gap-1">
              <CardTitle class="flex items-center gap-2">
                <Server class="size-4" aria-hidden="true" /> Backend-API
              </CardTitle>
              <CardDescription>Ergebnis des vorhandenen Health-Endpunkts.</CardDescription>
            </div>
            <Badge :variant="error ? 'destructive' : 'secondary'">
              {{ loading ? 'Wird geprüft' : health ? 'Online' : error ? 'Nicht erreichbar' : 'Ungeprüft' }}
            </Badge>
          </div>
        </CardHeader>
        <CardContent class="flex flex-col gap-3">
          <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
          <p v-else-if="loading" role="status" class="text-sm text-muted-foreground">Systemstatus wird abgerufen …</p>
          <dl v-if="health" class="grid grid-cols-2 gap-3 text-sm">
            <dt class="text-muted-foreground">Anwendung</dt><dd>{{ health.application }}</dd>
            <dt class="text-muted-foreground">API-Version</dt><dd>{{ health.version }}</dd>
          </dl>
          <p v-if="checkedAt" class="text-xs text-muted-foreground">Zuletzt geprüft: {{ checkedAt }}</p>
          <p class="text-xs text-muted-foreground">Die Prüfung bestätigt nur die API-Erreichbarkeit, nicht den Zustand der Datenbank oder einzelner Dienste.</p>
        </CardContent>
      </Card>
      <Card variant="tonal">
        <CardHeader>
          <CardTitle>Globale Einstellungen</CardTitle>
          <CardDescription>Plattformweite Konfiguration.</CardDescription>
        </CardHeader>
        <CardContent>
          <p class="text-sm text-muted-foreground">
            Für globale Einstellungen steht noch keine Speicher-API zur Verfügung. Dieser Bereich enthält daher keine veränderbaren Systemparameter.
          </p>
        </CardContent>
      </Card>
    </div>
  </PageHeader>
</template>
