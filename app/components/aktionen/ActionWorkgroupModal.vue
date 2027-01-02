<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Plus } from '@lucide/vue'
import { createReusableTemplate, useMediaQuery } from '@vueuse/core'
import ActionWorkgroupForm, { getAkIcon, type WorkgroupDraft } from '@/components/aktionen/ActionWorkgroupForm.vue'
import AppModal from '@/components/common/AppModal.vue'
import MobileChip from '@/components/common/MobileChip.vue'
import MobileModal from '@/components/common/MobileModal.vue'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { useActionWorkgroups } from '@/composables/useActionWorkgroups'
import { listReadyWorkgroups, workgroupName, type ReadyWorkgroup } from '@/lib/actionWorkgroupDefaults'

/** AK anlegen: erst ein fertiger AK mit einem Tipp, sonst ein eigener mit Name und Icon. */
const open = defineModel<boolean>('open', { required: true })

const emit = defineEmits<{
  create: [draft: WorkgroupDraft]
}>()

const { workgroups, takenResponsibilities } = useActionWorkgroups()
const isMobile = useMediaQuery('(max-width: 767px)')
const [DefineBody, ReuseBody] = createReusableTemplate()

const isOwn = ref(false)
const draft = ref<WorkgroupDraft>({ name: '', icon: 'users', responsibility: null })
const readyWorkgroups = computed(() => listReadyWorkgroups(workgroups.value))
const title = computed(() => isOwn.value ? 'Eigener AK' : 'AK anlegen')

watch(open, (isOpen) => {
  if (!isOpen) return
  isOwn.value = false
  draft.value = { name: '', icon: 'users', responsibility: null }
})

function create(next: WorkgroupDraft) {
  open.value = false
  emit('create', next)
}

function createReady({ label, icon, responsibility }: ReadyWorkgroup) {
  create({ name: workgroupName(label), icon, responsibility })
}

function createOwn() {
  const name = draft.value.name.trim()
  if (name) create({ ...draft.value, name: workgroupName(name) })
}
</script>

<template>
  <DefineBody>
    <ActionWorkgroupForm
      v-if="isOwn"
      v-model="draft"
      mode="create"
      :taken-responsibilities="takenResponsibilities"
      @submit="createOwn"
    />
    <div v-else class="flex flex-col gap-3 pt-0.5">
      <template v-if="readyWorkgroups.length > 0">
        <div class="flex flex-wrap gap-2">
          <MobileChip
            v-for="ready in readyWorkgroups"
            :key="ready.label"
            :label="ready.label"
            :icon="getAkIcon(ready.icon)"
            @click="createReady(ready)"
          />
        </div>
        <Separator />
      </template>
      <MobileChip label="Eigener AK" :icon="Plus" variant="outline" class="w-fit" @click="isOwn = true" />
    </div>
  </DefineBody>

  <MobileModal v-if="isMobile" v-model:open="open" :title="title">
    <ReuseBody />
    <template v-if="isOwn" #footer>
      <Button type="button" variant="secondary" class="flex-1" @click="open = false">
        Abbrechen
      </Button>
      <Button type="button" class="flex-1" :disabled="!draft.name.trim()" @click="createOwn">
        Erstellen
      </Button>
    </template>
  </MobileModal>

  <AppModal
    v-else
    v-model:open="open"
    :title="title"
    save-label="Erstellen"
    :show-footer="isOwn"
    :disabled="!draft.name.trim()"
    @save="createOwn"
  >
    <ReuseBody />
  </AppModal>
</template>
