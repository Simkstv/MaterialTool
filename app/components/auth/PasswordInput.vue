<script setup lang="ts">
import { ref } from 'vue'
import { Eye, EyeOff } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  id?: string
  placeholder?: string
  autocomplete?: string
  minlength?: number
  required?: boolean
  disabled?: boolean
  ariaInvalid?: boolean
  inputClass?: string
}>(), {
  id: undefined,
  placeholder: 'Passwort',
  autocomplete: 'current-password',
  minlength: undefined,
  required: false,
  disabled: false,
  ariaInvalid: undefined,
  inputClass: '',
})

const modelValue = defineModel<string>({ default: '' })
const showPassword = ref(false)
</script>

<template>
  <div class="relative">
    <Input
      :id="props.id"
      v-model="modelValue"
      :type="showPassword ? 'text' : 'password'"
      :placeholder="props.placeholder"
      :autocomplete="props.autocomplete"
      :minlength="props.minlength"
      :required="props.required"
      :disabled="props.disabled"
      :aria-invalid="props.ariaInvalid"
      :class="cn('pr-10', props.inputClass)"
    />
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      class="absolute top-1/2 right-1 -translate-y-1/2 text-muted-foreground hover:text-foreground"
      :aria-label="showPassword ? 'Passwort verbergen' : 'Passwort anzeigen'"
      @click="showPassword = !showPassword"
    >
      <EyeOff
        v-if="showPassword"
        class="size-4"
      />
      <Eye
        v-else
        class="size-4"
      />
    </Button>
  </div>
</template>
