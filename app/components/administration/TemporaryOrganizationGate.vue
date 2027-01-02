<script setup lang="ts">
import { computed } from 'vue'
import { toast } from 'vue-sonner'
import AdminNoticeGate from '@/components/administration/AdminNoticeGate.vue'
import OrganizationAccessStatus from '@/components/administration/OrganizationAccessStatus.vue'
import { Button } from '@/components/ui/button'
import { requiresPasswordConfirmation } from '@/lib/passwordConfirmation'
import { accountApiError } from '@/services/accountApi'

/** Umschließt jede Seite: Restzeit und Ende eines temporären Zugriffs, ohne Zugriff statt des Inhalts die Verlängerung. */
const route = useRoute()
const { organization, required, accessible, ending, resume, end } = useTemporaryOrganizationGate()
// Verwaltungsseiten zeigen den Sicherheitshinweis selbst.
const pageShowsNotice = computed(() => requiresPasswordConfirmation(route.path))

async function endAccess() {
  try { await end() }
  catch (e) { toast.error(accountApiError(e, 'Der Zugriff konnte nicht beendet werden. Bitte versuche es erneut.')) }
}
</script>

<template>
  <div
    v-if="organization && required"
    role="region"
    aria-label="Temporärer Zugriff"
    class="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-muted px-5 pt-[calc(env(safe-area-inset-top)+0.5rem)] pb-2 md:px-4 print:hidden"
  >
    <div class="flex min-w-0 flex-col">
      <span class="text-xs text-muted-foreground">Temporärer Zugriff</span>
      <span class="truncate text-sm font-medium">{{ organization.name }}</span>
    </div>
    <OrganizationAccessStatus class="shrink-0" :organization-id="organization.id" :ending="ending" @end="endAccess" />
  </div>

  <!-- Ausblenden statt abbauen, damit Eingaben nach der Verlängerung noch da sind. -->
  <div v-show="accessible" class="contents">
    <slot />
  </div>

  <!-- Ein verborgener Dialog sperrt Klicks auf der ganzen Seite, hier sollen sie weiter gehen. -->
  <div v-if="organization && !accessible" class="pointer-events-auto min-h-0 flex-1 overflow-y-auto px-5 md:px-4">
    <AdminNoticeGate :with-modal="!pageShowsNotice">
      <div class="flex flex-wrap items-center gap-2 py-4">
        <p role="status" class="text-sm text-muted-foreground">Diese Organisation siehst du nur mit laufendem Zugriff.</p>
        <Button variant="outline" size="sm" :disabled="ending" @click="resume">Zugriff starten</Button>
      </div>
    </AdminNoticeGate>
  </div>
</template>
