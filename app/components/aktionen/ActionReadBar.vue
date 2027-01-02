<script setup lang="ts">
import { Clock, Eye } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { useActionReading } from '@/composables/useActionReading'

/** Mobile Leiste im Lesemodus: zeigt den Stand und fragt den Beitritt an */
const { hasJoinRequest, isSaving, requestJoin, withdrawRequest } = useActionReading()
</script>

<template>
  <div class="flex min-w-0 flex-1 items-center gap-3">
    <component :is="hasJoinRequest ? Clock : Eye" class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
    <p class="flex min-w-0 flex-1 flex-col" role="status">
      <span class="truncate text-sm font-medium leading-5 text-foreground">{{ hasJoinRequest ? 'Anfrage gesendet' : 'Nur lesen' }}</span>
      <span class="truncate text-xs leading-4 text-muted-foreground">{{ hasJoinRequest ? 'Die AK-Leitung entscheidet' : 'Du bist noch nicht dabei' }}</span>
    </p>
    <Button v-if="hasJoinRequest" type="button" variant="secondary" class="shrink-0" :disabled="isSaving" @click="withdrawRequest">
      Zurückziehen
    </Button>
    <Button v-else type="button" class="shrink-0" :disabled="isSaving" @click="requestJoin">
      Beitritt anfragen
    </Button>
  </div>
</template>
