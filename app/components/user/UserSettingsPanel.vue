<script setup lang="ts">
import { ref, reactive, computed, watch, onBeforeUnmount } from 'vue'
import { toast } from 'vue-sonner'
import { useColorMode } from '@vueuse/core'
import {
  User,
  ShieldCheck,
  KeyRound,
  Palette,
  ChevronRight,
  ArrowLeft,
  Pencil,
  Check,
  Sun,
  Moon,
  Monitor,
  Info,
  X,
} from '@lucide/vue'

import ResponsivePopover from '@/components/common/ResponsivePopover.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import {
  Tabs,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs'

import ChangePasswordModal from '@/components/user/modals/auth/ChangePasswordModal.vue'
import TwoFactorModal from '@/components/user/modals/auth/TwoFactorModal.vue'

import type { SettingsSectionId } from '@/composables/useSettingsModal'
import {
  profileImages,
  defaultAvatar,
} from '@/lib/profileImages'

const props = withDefaults(defineProps<{
  mode?: 'page' | 'modal'
}>(), {
  mode: 'page',
})

const emit = defineEmits<{
  close: []
}>()

const activeSection = defineModel<SettingsSectionId>('section', {
  default: 'profile',
})

// --------------------------------------------------
// Typen & Benutzerdaten
// --------------------------------------------------

interface SettingsSection {
  id: SettingsSectionId
  label: string
  subtitle: string
  description: string
  icon: typeof User
}

interface PasswordData {
  currentPassword: string
  newPassword: string
}

const {
  user,
  fullName,
  memberSince,
  updateUser,
  setAvatar,
  setTwoFactorEnabled,
} = useCurrentUser()

const colorMode = useColorMode({
  emitAuto: true,
})

// --------------------------------------------------
// Navigation (Master-Detail / Android-Muster)
// --------------------------------------------------

const sections: SettingsSection[] = [
  {
    id: 'profile',
    label: 'Persönliche Daten',
    subtitle: 'Profilbild, Name & E-Mail',
    description: 'Verwalte dein Profilbild, deinen Namen und deine Kontaktadresse.',
    icon: User,
  },
  {
    id: 'security',
    label: 'Sicherheit',
    subtitle: 'Passwort & 2FA',
    description: 'Schütze den Zugang zu deinem Benutzerkonto.',
    icon: ShieldCheck,
  },
  {
    id: 'account',
    label: 'Konto & Berechtigungen',
    subtitle: 'Rolle, Gruppe & Status',
    description: 'Deine Rolle und Gruppenzugehörigkeit im MaterialTool.',
    icon: KeyRound,
  },
  {
    id: 'appearance',
    label: 'Erscheinungsbild',
    subtitle: 'Hell, Dunkel oder System',
    description: 'Wähle das Design der Anwendung.',
    icon: Palette,
  },
]

const mobileShowDetail = ref(false)

const currentSection = computed(() =>
  sections.find(section => section.id === activeSection.value) ?? sections[0]!,
)

function selectSection(id: SettingsSectionId) {
  activeSection.value = id
  mobileShowDetail.value = true
}

function backToList() {
  mobileShowDetail.value = false
}

// --------------------------------------------------
// Inline-Bearbeitung: Persönliche Daten
// --------------------------------------------------

const profileForm = reactive({
  firstName: user.value.firstName,
  lastName: user.value.lastName,
  email: user.value.email,
})

const saving = ref(false)
const profileSaved = ref(false)
let savedTimer: ReturnType<typeof setTimeout> | undefined

watch(
  () => [user.value.firstName, user.value.lastName, user.value.email],
  ([firstName, lastName, email]) => {
    profileForm.firstName = firstName ?? ''
    profileForm.lastName = lastName ?? ''
    profileForm.email = email ?? ''
  },
  { immediate: true },
)

const isProfileDirty = computed(() =>
  profileForm.firstName.trim() !== user.value.firstName.trim() ||
  profileForm.lastName.trim() !== user.value.lastName.trim() ||
  profileForm.email.trim() !== user.value.email.trim(),
)

const isEmailValid = computed(() =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profileForm.email.trim()),
)

const isProfileValid = computed(() =>
  Boolean(
    profileForm.firstName.trim() &&
    profileForm.lastName.trim() &&
    isEmailValid.value,
  ),
)

function resetProfileForm() {
  profileForm.firstName = user.value.firstName
  profileForm.lastName = user.value.lastName
  profileForm.email = user.value.email
  profileSaved.value = false
}

function saveProfile() {
  if (!isProfileDirty.value || !isProfileValid.value || saving.value) return

  // TODO: Änderungen an das Backend senden
  updateUser({
    firstName: profileForm.firstName.trim(),
    lastName: profileForm.lastName.trim(),
    email: profileForm.email.trim(),
  })

  profileSaved.value = true
  clearTimeout(savedTimer)
  savedTimer = setTimeout(() => {
    profileSaved.value = false
  }, 2500)
}

onBeforeUnmount(() => {
  clearTimeout(savedTimer)
})

// --------------------------------------------------
// Modals (Passwort & 2FA)
// --------------------------------------------------

const passwordModalOpen = ref(false)
const twoFactorModalOpen = ref(false)

function savePassword(_data: PasswordData) {
  // TODO: Passwortänderung über das Backend durchführen
  // Modal erst nach erfolgreicher Speicherung schließen
  toast.info('Die Passwortänderung ist noch nicht mit dem Backend verbunden.')
}

function onTwoFactorEnabled() {
  setTwoFactorEnabled(true)
}

// --------------------------------------------------
// Profilbilder
// --------------------------------------------------

const avatarPopoverOpen = ref(false)

const avatarOrder = [
  'Default',
  'Biber',
  'Woelflinge',
  'Jungpfadfinder',
  'Pfadfinder',
  'Rover',
  'Leiter',
  'Woodbadge',
]

const avatarLabels: Record<string, string> = {
  Default: 'Standard',
  Biber: 'Biber',
  Woelflinge: 'Wölflinge',
  Jungpfadfinder: 'Jungpfadfinder',
  Pfadfinder: 'Pfadfinder',
  Rover: 'Rover',
  Leiter: 'Leiter',
  Woodbadge: 'Woodbadge',
}

const sortedAvatars = computed(() =>
  avatarOrder.flatMap(name =>
    profileImages.filter(image => image.name === name),
  ),
)

function selectAvatar(url: string) {
  setAvatar(url)
  avatarPopoverOpen.value = false
  // TODO: Profilbild im Backend speichern
}

// --------------------------------------------------
// Konto & Berechtigungen
// --------------------------------------------------

const accountDetails = computed(() => [
  {
    label: 'Benutzergruppe',
    value: user.value.group || '–',
  },
  {
    label: 'Rolle',
    value: user.value.role || '–',
  },
  {
    label: 'Organisationseinheit',
    value: user.value.organization || '–',
  },
  {
    label: 'Kontostatus',
    value: user.value.status || '–',
  },
  {
    label: 'Mitglied seit',
    value: memberSince.value,
  },
])

const isModal = computed(() => props.mode === 'modal')
</script>

<template>
  <div
    class="flex min-h-0 min-w-0 flex-1 flex-col md:flex-row"
    :class="isModal ? 'h-full overflow-hidden' : 'pt-4 md:-mr-4 md:-mb-4'"
  >
    <!-- ========================================== -->
    <!-- Linke Spalte: Kategorien (Desktop immer,   -->
    <!-- Mobile nur wenn keine Detailansicht offen) -->
    <!-- ========================================== -->

    <aside
      class="flex shrink-0 flex-col gap-4"
      :class="[
        mobileShowDetail ? 'hidden md:flex' : 'flex',
        isModal
          ? 'p-4 md:w-60 md:border-r md:border-border md:bg-muted/30 lg:w-64'
          : 'md:w-[300px] md:border-r md:border-border md:pr-4 md:pb-6',
      ]"
    >
      <!-- Mobile Kopfzeile im Modal -->
      <div
        v-if="isModal"
        class="flex items-center justify-between md:hidden"
      >
        <h2 class="text-base font-semibold text-foreground">
          Einstellungen
        </h2>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Schließen"
          @click="emit('close')"
        >
          <X class="size-4" aria-hidden="true" />
        </Button>
      </div>

      <!-- Kompakte Benutzer-Zusammenfassung -->
      <div class="flex items-center gap-3 px-2">
        <img
          :src="user.avatar || defaultAvatar"
          :alt="`Profilbild von ${fullName}`"
          class="size-10 shrink-0 rounded-full border border-border bg-muted/40 object-contain"
        />

        <div class="flex min-w-0 flex-col">
          <span class="truncate text-sm font-semibold text-foreground">
            {{ fullName || 'Benutzer' }}
          </span>
          <span class="truncate text-xs text-muted-foreground">
            {{ user.email || '–' }}
          </span>
        </div>
      </div>

      <Separator />

      <!-- Kategorien-Navigation -->
      <nav
        aria-label="Einstellungskategorien"
        class="flex flex-col gap-1"
      >
        <button
          v-for="section in sections"
          :key="section.id"
          type="button"
          class="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-muted/60 md:rounded-md md:px-2.5 md:py-2"
          :class="activeSection === section.id
            ? 'text-foreground md:bg-secondary md:font-medium'
            : 'text-foreground md:text-muted-foreground md:hover:text-foreground'"
          :aria-current="activeSection === section.id ? 'true' : undefined"
          @click="selectSection(section.id)"
        >
          <component
            :is="section.icon"
            class="size-4 shrink-0"
            aria-hidden="true"
          />

          <div class="flex min-w-0 flex-1 flex-col">
            <span class="truncate text-sm leading-5">
              {{ section.label }}
            </span>
            <span class="truncate text-xs font-normal text-muted-foreground md:hidden">
              {{ section.subtitle }}
            </span>
          </div>

          <ChevronRight
            class="size-4 shrink-0 text-muted-foreground md:hidden"
            aria-hidden="true"
          />
        </button>
      </nav>
    </aside>

    <!-- ========================================== -->
    <!-- Rechte Spalte: Detailansicht               -->
    <!-- ========================================== -->

    <section
      class="min-w-0 flex-1"
      :class="[
        mobileShowDetail ? 'flex flex-col' : 'hidden md:flex md:flex-col',
        isModal ? 'min-h-0 overflow-hidden' : 'pb-8 md:overflow-y-auto md:pb-0',
      ]"
    >
      <!-- Modal Header (fixiert über dem Scroll-Bereich) -->
      <template v-if="isModal">
        <div class="flex shrink-0 items-start justify-between gap-4 border-b border-border px-5 py-4 md:px-6">
          <div class="flex min-w-0 flex-col gap-1">
            <!-- Mobile Zurück-Button -->
            <div class="mb-1 flex items-center md:hidden">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                class="-ml-2 gap-1.5 text-muted-foreground"
                @click="backToList"
              >
                <ArrowLeft class="size-4" aria-hidden="true" />
                Einstellungen
              </Button>
            </div>

            <h2 class="text-base font-semibold leading-6 text-foreground">
              {{ currentSection.label }}
            </h2>
            <p class="text-sm text-muted-foreground">
              {{ currentSection.description }}
            </p>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="shrink-0"
            aria-label="Schließen"
            @click="emit('close')"
          >
            <X class="size-4" aria-hidden="true" />
          </Button>
        </div>
      </template>

      <div
        class="flex w-full flex-col gap-6"
        :class="isModal
          ? 'min-h-0 flex-1 overflow-y-auto px-5 py-5 md:px-6 md:py-6'
          : 'mx-auto max-w-4xl md:px-10 md:pt-2 md:pb-10 xl:px-16'"
      >
        <!-- Page-Modus: Mobile Zurück-Button & Abschnitts-Kopf -->
        <template v-if="!isModal">
          <div class="flex items-center md:hidden">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="-ml-2 gap-1.5 text-muted-foreground"
              @click="backToList"
            >
              <ArrowLeft class="size-4" aria-hidden="true" />
              Einstellungen
            </Button>
          </div>

          <div class="flex flex-col gap-1">
            <h2 class="text-lg font-semibold leading-6 text-foreground">
              {{ currentSection.label }}
            </h2>
            <p class="text-sm text-muted-foreground">
              {{ currentSection.description }}
            </p>
          </div>

          <Separator />
        </template>

        <!-- 1. Persönliche Daten (Inline) -->
        <template v-if="activeSection === 'profile'">
          <!-- Profilbild -->
          <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div class="flex items-center gap-4">
              <img
                :src="user.avatar || defaultAvatar"
                :alt="`Profilbild von ${fullName}`"
                class="size-16 shrink-0 rounded-full border border-border bg-muted/40 object-contain"
              />

              <div class="flex flex-col gap-0.5">
                <span class="text-sm font-medium text-foreground">
                  Profilbild
                </span>
                <span class="text-xs text-muted-foreground">
                  Wähle ein Avatar-Symbol aus der Sammlung.
                </span>
              </div>
            </div>

            <ResponsivePopover
              v-model:open="avatarPopoverOpen"
              title="Profilbild wählen"
              align="end"
              side="bottom"
              :side-offset="8"
              content-class="w-[404px] max-w-[calc(100vw-2rem)] rounded-xl p-4"
            >
              <template #trigger>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  class="w-fit gap-1.5"
                >
                  <Pencil class="size-3.5" aria-hidden="true" />
                  Bild ändern
                </Button>
              </template>

              <div class="flex flex-col gap-4">
                <h3 class="hidden text-sm font-medium text-foreground md:block">
                  Profilbild wählen
                </h3>

                <div class="grid grid-cols-4 gap-x-2 gap-y-4 p-1 md:p-0">
                  <button
                    v-for="avatar in sortedAvatars"
                    :key="avatar.name"
                    type="button"
                    class="group flex min-w-0 cursor-pointer flex-col items-center gap-2 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-popover"
                    :aria-pressed="user.avatar === avatar.url"
                    :aria-label="avatarLabels[avatar.name]"
                    @click="selectAvatar(avatar.url)"
                  >
                    <div class="relative size-14 shrink-0">
                      <img
                        :src="avatar.url"
                        :alt="avatarLabels[avatar.name]"
                        class="size-14 rounded-full bg-muted/40 object-contain transition-all"
                        :class="user.avatar === avatar.url
                          ? 'ring-2 ring-primary ring-offset-2 ring-offset-popover'
                          : 'ring-1 ring-border group-hover:scale-105 group-hover:ring-2 group-hover:ring-muted-foreground/40'"
                      />

                      <span
                        v-if="user.avatar === avatar.url"
                        class="absolute -bottom-0.5 -right-0.5 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground ring-2 ring-popover"
                        aria-hidden="true"
                      >
                        <Check class="size-3 stroke-[2.5]" />
                      </span>
                    </div>

                    <span
                      class="max-w-full truncate text-[11px] leading-tight transition-colors"
                      :class="user.avatar === avatar.url
                        ? 'font-medium text-foreground'
                        : 'text-muted-foreground group-hover:text-foreground'"
                    >
                      {{ avatarLabels[avatar.name] }}
                    </span>
                  </button>
                </div>
              </div>
            </ResponsivePopover>
          </div>

          <Separator />

          <!-- Inline-Formular -->
          <form
            class="flex flex-col gap-5"
            @submit.prevent="saveProfile"
          >
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div class="flex flex-col gap-2">
                <Label for="profile-first-name">Vorname</Label>
                <Input
                  id="profile-first-name"
                  v-model="profileForm.firstName"
                  autocomplete="given-name"
                  :disabled="saving"
                />
              </div>

              <div class="flex flex-col gap-2">
                <Label for="profile-last-name">Nachname</Label>
                <Input
                  id="profile-last-name"
                  v-model="profileForm.lastName"
                  autocomplete="family-name"
                  :disabled="saving"
                />
              </div>
            </div>

            <div class="flex flex-col gap-2">
              <Label for="profile-email">E-Mail-Adresse</Label>
              <Input
                id="profile-email"
                v-model="profileForm.email"
                type="email"
                autocomplete="email"
                :disabled="saving"
              />
              <p
                v-if="profileForm.email.trim() && !isEmailValid"
                role="alert"
                class="text-xs text-destructive"
              >
                Bitte gib eine gültige E-Mail-Adresse ein.
              </p>
            </div>

            <div class="flex flex-col gap-1 text-xs text-muted-foreground">
              <span>Mitglied seit {{ memberSince }}</span>
              <span>Deine Daten werden für dein Benutzerkonto im MaterialTool verwendet.</span>
            </div>

            <Separator />

            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="min-h-5">
                <span
                  v-if="profileSaved && !isProfileDirty"
                  role="status"
                  class="inline-flex items-center gap-1.5 text-sm font-medium text-brand-mint-foreground"
                >
                  <Check class="size-4" aria-hidden="true" />
                  Änderungen gespeichert
                </span>
              </div>

              <div class="flex items-center gap-2">
                <Button
                  v-if="isProfileDirty"
                  type="button"
                  variant="ghost"
                  :disabled="saving"
                  @click="resetProfileForm"
                >
                  Verwerfen
                </Button>

                <Button
                  type="submit"
                  :disabled="!isProfileDirty || !isProfileValid || saving"
                >
                  {{ saving ? 'Wird gespeichert ...' : 'Speichern' }}
                </Button>
              </div>
            </div>
          </form>
        </template>

        <!-- 2. Sicherheit -->
        <template v-else-if="activeSection === 'security'">
          <div class="flex flex-col">
            <!-- Passwort -->
            <div class="flex flex-col gap-3 py-4 first:pt-0 sm:flex-row sm:items-center sm:justify-between">
              <div class="flex flex-col gap-0.5">
                <span class="text-sm font-medium text-foreground">
                  Passwort
                </span>
                <p class="text-sm text-muted-foreground">
                  Ändere dein Passwort regelmäßig, um dein Konto zu schützen.
                </p>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                class="w-fit shrink-0"
                @click="passwordModalOpen = true"
              >
                Passwort ändern
              </Button>
            </div>

            <Separator />

            <!-- 2-Faktor-Authentifizierung -->
            <div class="flex flex-col gap-3 py-4 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
              <div class="flex flex-col gap-0.5">
                <span class="text-sm font-medium text-foreground">
                  2-Faktor-Authentifizierung
                </span>
                <p class="text-sm text-muted-foreground">
                  {{ user.twoFactorEnabled
                    ? 'Dein Konto ist durch 2FA zusätzlich geschützt.'
                    : 'Aktiviere 2FA mit einer Authenticator-App für zusätzlichen Schutz.'
                  }}
                </p>
              </div>

              <Button
                v-if="!user.twoFactorEnabled"
                type="button"
                variant="outline"
                size="sm"
                class="w-fit shrink-0"
                @click="twoFactorModalOpen = true"
              >
                2FA einrichten
              </Button>

              <Badge
                v-else
                role="status"
                variant="success"
              >
                <ShieldCheck aria-hidden="true" />
                Aktiviert
              </Badge>
            </div>
          </div>
        </template>

        <!-- 3. Konto & Berechtigungen -->
        <template v-else-if="activeSection === 'account'">
          <div class="flex flex-col gap-6">
            <dl class="flex flex-col divide-y divide-border">
              <div
                v-for="detail in accountDetails"
                :key="detail.label"
                class="flex flex-col gap-1 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              >
                <dt class="text-sm text-muted-foreground">
                  {{ detail.label }}
                </dt>
                <dd class="break-words text-sm font-medium text-foreground sm:text-right">
                  {{ detail.value }}
                </dd>
              </div>
            </dl>

            <div class="flex items-start gap-2.5 rounded-lg border border-border bg-muted/40 p-3.5 text-sm text-muted-foreground">
              <Info class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <p>
                Organisationseinheit, Rolle und Benutzergruppe werden über die
                Benutzerverwaltung vergeben. Bei Fragen zu deinem Konto oder deinen
                Berechtigungen wende dich an die Administration.
              </p>
            </div>
          </div>
        </template>

        <!-- 4. Erscheinungsbild -->
        <template v-else-if="activeSection === 'appearance'">
          <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div class="flex flex-col gap-0.5">
              <span class="text-sm font-medium text-foreground">
                Design-Modus
              </span>
              <p class="text-sm text-muted-foreground">
                Wähle zwischen hellem, dunklem oder dem Design deines Systems.
              </p>
            </div>

            <ClientOnly>
              <Tabs v-model="colorMode" class="w-full sm:w-auto">
                <TabsList class="grid w-full grid-cols-3 sm:w-auto">
                  <TabsTrigger value="light">
                    <Sun class="size-4" aria-hidden="true" />
                    Hell
                  </TabsTrigger>
                  <TabsTrigger value="dark">
                    <Moon class="size-4" aria-hidden="true" />
                    Dunkel
                  </TabsTrigger>
                  <TabsTrigger value="auto">
                    <Monitor class="size-4" aria-hidden="true" />
                    System
                  </TabsTrigger>
                </TabsList>
              </Tabs>
              <template #fallback>
                <div class="h-9 w-full rounded-lg bg-muted sm:w-64" />
              </template>
            </ClientOnly>
          </div>
        </template>
      </div>
    </section>

    <!-- ========================================== -->
    <!-- Sicherheits-Modals                         -->
    <!-- ========================================== -->

    <ChangePasswordModal
      v-model:open="passwordModalOpen"
      :loading="saving"
      @save="savePassword"
    />

    <TwoFactorModal
      v-model:open="twoFactorModalOpen"
      @enabled="onTwoFactorEnabled"
    />
  </div>
</template>
