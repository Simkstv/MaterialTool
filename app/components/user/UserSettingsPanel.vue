<script setup lang="ts">
import { ref, reactive, computed, watch, onBeforeUnmount } from 'vue'
import { toast } from 'vue-sonner'
import { useColorMode } from '@vueuse/core'
import {
  User,
  ShieldCheck,
  ShieldAlert,
  KeyRound,
  Palette,
  Smartphone,
  Pencil,
  Check,
  Info,
  X,
  LogOut,
  Lock,
  Building2,
  Calendar,
  CircleCheck,
  Users,
  Wrench,
} from '@lucide/vue'

import ResponsivePopover from '@/components/common/ResponsivePopover.vue'
import MobileBackButton from '@/components/common/MobileBackButton.vue'
import MobileListItem from '@/components/common/MobileListItem.vue'
import MobileListWrapper from '@/components/common/MobileListWrapper.vue'
import AppInstallPanel from '@/components/user/AppInstallPanel.vue'
import ThemePreviewCard from '@/components/user/ThemePreviewCard.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

import ChangeEmailModal from '@/components/user/modals/auth/ChangeEmailModal.vue'
import ChangePasswordModal from '@/components/user/modals/auth/ChangePasswordModal.vue'

import { useBackGestureClose } from '@/composables/useBackGestureClose'
import type { SettingsSectionId } from '@/composables/useSettingsModal'
import {
  profileImages,
  defaultAvatar,
} from '@/lib/profileImages'
import { accountApi, accountApiError } from '@/services/accountApi'
import { cn } from '@/lib/utils'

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

interface SettingsGroup {
  label: string
  items: SettingsSection[]
}

interface PasswordData {
  currentPassword: string
  newPassword: string
}

const {
  user,
  fullName,
  memberSince,
  frontendOnly,
  logout,
  updateUser,
  setAvatar,
} = useCurrentUser()

const colorMode = useColorMode({
  emitAuto: true,
})

// --------------------------------------------------
// Gruppierte Navigation (Notion / Linear Muster)
// --------------------------------------------------

const sectionGroups: SettingsGroup[] = [
  {
    label: 'Konto',
    items: [
      {
        id: 'profile',
        label: 'Profil',
        subtitle: 'Bild, Name & E-Mail',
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
        label: 'Rolle & Konto',
        subtitle: 'Berechtigungen & Status',
        description: 'Übersicht über deine Rolle, Gruppe und Kontodaten im MaterialTool.',
        icon: KeyRound,
      },
    ],
  },
  {
    label: 'App',
    items: [
      {
        id: 'appearance',
        label: 'Erscheinungsbild',
        subtitle: 'Hell, Dunkel oder System',
        description: 'Passe das Farbschema der Anwendung an deine Vorlieben an.',
        icon: Palette,
      },
      {
        id: 'install',
        label: 'App installieren',
        subtitle: 'Auf dem Startbildschirm ablegen',
        description: 'Öffne VatiPlani direkt vom Startbildschirm, ganz ohne Browserleiste.',
        icon: Smartphone,
      },
    ],
  },
]

const allSections = sectionGroups.flatMap(group => group.items)

// „App installieren“ nur auf Mobilgeräten und solange die App nicht installiert ist
const { showInstallOption } = useAppInstall()
const visibleSectionGroups = computed(() => sectionGroups.map(group => ({
  ...group,
  items: group.items.filter(section => section.id !== 'install' || showInstallOption.value),
})))

const mobileShowDetail = ref(false)
/** Erst nach dem ersten Wechsel animieren, nicht beim Öffnen der Seite */
const mobileHasSwitched = ref(false)

const currentSection = computed(() =>
  allSections.find(section => section.id === activeSection.value) ?? allSections[0]!,
)

function selectSection(id: SettingsSectionId) {
  activeSection.value = id
  mobileShowDetail.value = true
  mobileHasSwitched.value = true
}

function backToList() {
  mobileShowDetail.value = false
}

// Zurück-Geste führt vom Bereich zur Liste statt aus den Einstellungen heraus
useBackGestureClose(backToList, mobileShowDetail)

// --------------------------------------------------
// Inline-Bearbeitung: Profil
// --------------------------------------------------

const profileForm = reactive({
  firstName: user.value.firstName,
  lastName: user.value.lastName,
  email: user.value.email,
})

const saving = ref(false)
const avatarSaving = ref(false)
const passwordSaving = ref(false)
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
  (frontendOnly && profileForm.email.trim() !== user.value.email.trim()),
)

const isEmailValid = computed(() =>
  !frontendOnly || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profileForm.email.trim()),
)

const isProfileValid = computed(() =>
  Boolean(
    profileForm.firstName.trim() &&
    profileForm.firstName.trim().length <= 100 &&
    profileForm.lastName.trim() &&
    profileForm.lastName.trim().length <= 100 &&
    isEmailValid.value,
  ),
)

function resetProfileForm() {
  profileForm.firstName = user.value.firstName
  profileForm.lastName = user.value.lastName
  profileForm.email = user.value.email
  profileSaved.value = false
}

async function saveProfile() {
  if (!isProfileDirty.value || !isProfileValid.value || saving.value) return

  const firstName = profileForm.firstName.trim()
  const lastName = profileForm.lastName.trim()

  if (frontendOnly) {
    updateUser({
      firstName,
      lastName,
      email: profileForm.email.trim(),
    })
  } else {
    saving.value = true
    try {
      const saved = await accountApi.updateProfile(firstName, lastName)
      updateUser({
        firstName: saved.firstName,
        lastName: saved.lastName,
      })
    } catch (error) {
      toast.error(accountApiError(error, 'Das Profil konnte nicht gespeichert werden.'))
      return
    } finally {
      saving.value = false
    }
  }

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

const emailModalOpen = ref(false)
const passwordModalOpen = ref(false)

async function savePassword(data: PasswordData) {
  if (frontendOnly) {
    toast.info('Im Frontend-Only-Modus wird kein Passwort geändert.')
    return
  }
  if (passwordSaving.value) return
  passwordSaving.value = true
  try {
    await accountApi.changePassword(data.currentPassword, data.newPassword)
    passwordModalOpen.value = false
    toast.success('Passwort wurde aktualisiert.')
  } catch (error) {
    toast.error(accountApiError(error, 'Das Passwort konnte nicht geändert werden.'))
  } finally {
    passwordSaving.value = false
  }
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

async function selectAvatar(avatarKey: string, url: string) {
  if (avatarSaving.value) return
  if (frontendOnly) {
    setAvatar(url, avatarKey)
    avatarPopoverOpen.value = false
    toast.success('Profilbild aktualisiert.')
    return
  }
  avatarSaving.value = true
  try {
    await accountApi.updateAvatar(avatarKey)
    setAvatar(url, avatarKey)
    avatarPopoverOpen.value = false
    toast.success('Profilbild aktualisiert.')
  } catch (error) {
    toast.error(accountApiError(error, 'Das Profilbild konnte nicht gespeichert werden.'))
  } finally {
    avatarSaving.value = false
  }
}

// --------------------------------------------------
// Erscheinungsbild
// --------------------------------------------------

const themeOptions: {
  value: 'light' | 'dark' | 'auto'
  label: string
  description: string
}[] = [
  {
    value: 'light',
    label: 'Hell',
    description: 'Helle Oberfläche.',
  },
  {
    value: 'dark',
    label: 'Dunkel',
    description: 'Dunkle Oberfläche.',
  },
  {
    value: 'auto',
    label: 'System',
    description: 'Folgt deinem Gerät.',
  },
]

function selectTheme(value: 'light' | 'dark' | 'auto') {
  colorMode.value = value
}

// --------------------------------------------------
// Konto & Berechtigungen
// --------------------------------------------------

const accountDetails = computed(() => [
  {
    label: 'Rolle',
    value: user.value.role || '–',
    icon: KeyRound,
    isBadge: true,
    badgeVariant: 'secondary' as const,
  },
  {
    label: 'Benutzergruppe',
    value: user.value.group || '–',
    icon: Users,
    isBadge: false,
  },
  {
    label: 'Organisationseinheit',
    value: user.value.organization || '–',
    icon: Building2,
    isBadge: false,
  },
  {
    label: 'Kontostatus',
    value: user.value.status || '–',
    icon: CircleCheck,
    isBadge: true,
    badgeVariant: user.value.status?.toLowerCase() === 'aktiv' ? 'success' as const : 'outline' as const,
  },
  {
    label: 'Mitglied seit',
    value: memberSince.value,
    icon: Calendar,
    isBadge: false,
  },
])

const isModal = computed(() => props.mode === 'modal')

// Zugang zur Tool-Verwaltung (Administration) nur für Plattformrechte
const { canAccessRoute } = usePermissions()
const canOpenToolAdministration = computed(() => canAccessRoute('/toolverwaltung'))

// Auf dem Handy gibt es keine Sidebar, deshalb führt das Profil dorthin.
const canOpenOrganizationAdministration = computed(() => canAccessRoute('/admin'))

async function openAdministration(path: '/admin' | '/toolverwaltung') {
  emit('close')
  await navigateTo(path)
}

async function handleLogout() {
  emit('close')
  await logout()
}
</script>

<template>
  <div
    class="flex min-h-0 min-w-0 flex-1 flex-col md:flex-row"
    :class="isModal ? 'h-full overflow-hidden' : 'pt-4 md:-mr-4 md:-mb-4'"
  >
    <!-- ========================================== -->
    <!-- Linke Spalte: Gruppierte Navigation        -->
    <!-- ========================================== -->

    <aside
      class="flex shrink-0 flex-col gap-5"
      :class="[
        mobileShowDetail ? 'hidden md:flex' : 'flex',
        mobileHasSwitched && 'max-md:animate-in max-md:fade-in-0 max-md:slide-in-from-left-8 max-md:duration-250 max-md:ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:animate-none',
        isModal
          ? 'p-4 md:w-60 md:border-r md:border-border/60 md:bg-muted/30 lg:w-64'
          : 'md:w-[272px] md:border-r md:border-border/60 md:pr-4 md:pb-6',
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

      <!-- Benutzer-Zusammenfassung -->
      <div class="flex items-center gap-3 rounded-xl bg-muted/50 p-2.5 md:bg-transparent md:px-2 md:py-1.5">
        <img
          :src="user.avatar || defaultAvatar"
          :alt="`Profilbild von ${fullName}`"
          class="size-9 shrink-0 rounded-full bg-background object-contain ring-1 ring-border/60"
        />

        <div class="flex min-w-0 flex-col">
          <span class="truncate text-sm font-semibold leading-5 text-foreground">
            {{ fullName || 'Benutzer' }}
          </span>
          <span class="truncate text-xs leading-4 text-muted-foreground">
            {{ user.email || '–' }}
          </span>
        </div>
      </div>

      <!-- Gruppierte Kategorien-Navigation -->
      <nav
        aria-label="Einstellungskategorien"
        class="-mx-1 flex flex-1 flex-col gap-5 overflow-y-auto px-1 py-0.5"
      >
        <div
          v-for="group in visibleSectionGroups"
          :key="group.label"
          class="flex flex-col gap-1"
        >
          <span class="px-3 pb-1 text-xs font-medium text-muted-foreground md:px-2.5">
            {{ group.label }}
          </span>

          <MobileListWrapper class="md:hidden">
            <MobileListItem
              v-for="section in group.items"
              :key="section.id"
              type="chevron"
              :label="section.label"
              :description="section.subtitle"
              @click="selectSection(section.id)"
            >
              <template #leading>
                <span
                  class="flex size-9 shrink-0 items-center justify-center rounded-md bg-background"
                  aria-hidden="true"
                >
                  <component :is="section.icon" class="size-[18px]" />
                </span>
              </template>
            </MobileListItem>
          </MobileListWrapper>

          <button
            v-for="section in group.items"
            :key="section.id"
            type="button"
            :class="cn(
              'hidden w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left transition-colors outline-none md:flex',
              'focus-visible:ring-2 focus-visible:ring-ring',
              activeSection === section.id
                ? 'bg-background font-medium text-foreground shadow-xs ring-1 ring-border/60'
                : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
            )"
            :aria-current="activeSection === section.id ? 'true' : undefined"
            @click="selectSection(section.id)"
          >
            <component
              :is="section.icon"
              :class="cn(
                'size-4 shrink-0',
                activeSection === section.id ? 'text-foreground' : 'text-muted-foreground',
              )"
              aria-hidden="true"
            />
            <span class="min-w-0 flex-1 truncate text-sm leading-5">
              {{ section.label }}
            </span>
          </button>
        </div>
      </nav>

      <!-- Tool-Verwaltung & Abmelden im Sidebar-Footer -->
      <div
        v-if="canOpenOrganizationAdministration || canOpenToolAdministration || !frontendOnly"
        class="mt-auto flex flex-col gap-1 pt-2"
      >
        <MobileListWrapper class="md:hidden">
          <MobileListItem
            v-if="canOpenOrganizationAdministration"
            type="chevron"
            label="Stammesverwaltung"
            @click="openAdministration('/admin')"
          >
            <template #leading>
              <Users class="size-[18px] shrink-0" aria-hidden="true" />
            </template>
          </MobileListItem>
          <MobileListItem
            v-if="canOpenToolAdministration"
            type="chevron"
            label="Tool-Verwaltung"
            @click="openAdministration('/toolverwaltung')"
          >
            <template #leading>
              <Wrench class="size-[18px] shrink-0" aria-hidden="true" />
            </template>
          </MobileListItem>
          <MobileListItem
            v-if="!frontendOnly"
            interactive
            label="Abmelden"
            @click="handleLogout"
          >
            <template #leading>
              <LogOut class="size-[18px] shrink-0" aria-hidden="true" />
            </template>
          </MobileListItem>
        </MobileListWrapper>

        <Button
          v-if="canOpenToolAdministration"
          type="button"
          variant="outline"
          size="sm"
          class="hidden w-full justify-start gap-2.5 md:inline-flex md:px-2.5"
          @click="openAdministration('/toolverwaltung')"
        >
          <Wrench class="size-4" aria-hidden="true" />
          Tool-Verwaltung
        </Button>

        <Button
          v-if="!frontendOnly"
          type="button"
          variant="ghost"
          size="sm"
          class="hidden w-full justify-start gap-2.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive md:inline-flex md:px-2.5"
          @click="handleLogout"
        >
          <LogOut class="size-4" aria-hidden="true" />
          Abmelden
        </Button>
      </div>
    </aside>

    <!-- ========================================== -->
    <!-- Rechte Spalte: Detailansicht               -->
    <!-- ========================================== -->

    <section
      class="min-w-0 flex-1"
      :class="[
        mobileShowDetail ? 'flex flex-col' : 'hidden md:flex md:flex-col',
        'max-md:animate-in max-md:fade-in-0 max-md:slide-in-from-right-8 max-md:duration-250 max-md:ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:animate-none',
        isModal ? 'min-h-0 overflow-hidden bg-background' : 'pb-8 md:overflow-y-auto md:pb-0',
      ]"
    >
      <!-- Fixierter Header im Modal-Modus -->
      <div
        v-if="isModal"
        class="flex shrink-0 items-start justify-between gap-4 border-b border-border/60 bg-background/95 px-5 py-4 backdrop-blur-xs md:px-7"
      >
        <div class="flex min-w-0 items-start gap-2">
          <MobileBackButton
            class="-ml-2 mt-0.5"
            aria-label="Zurück zu den Einstellungen"
            @click="backToList"
          />

          <div class="flex min-w-0 flex-col gap-0.5">
            <h2 class="text-base font-semibold leading-6 text-foreground">
              {{ currentSection.label }}
            </h2>
            <p class="text-sm text-muted-foreground">
              {{ currentSection.description }}
            </p>
          </div>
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

      <!-- Scrollbarer Inhalt -->
      <div
        class="flex w-full flex-col gap-6"
        :class="isModal
          ? 'min-h-0 flex-1 overflow-y-auto px-5 py-5 md:px-7 md:py-6'
          : 'mx-auto max-w-3xl md:px-10 md:pt-2 md:pb-10 xl:px-14'"
      >
        <!-- Page-Modus: Abschnitts-Kopf -->
        <div
          v-if="!isModal"
          class="flex items-start gap-2"
        >
          <MobileBackButton
            class="-ml-2 mt-0.5"
            aria-label="Zurück zu den Einstellungen"
            @click="backToList"
          />

          <div class="flex flex-col gap-0.5">
            <h2 class="text-lg font-semibold leading-6 text-foreground">
              {{ currentSection.label }}
            </h2>
            <p class="text-sm text-muted-foreground">
              {{ currentSection.description }}
            </p>
          </div>
        </div>

        <!-- ======================================== -->
        <!-- 1. Profil                                -->
        <!-- ======================================== -->
        <template v-if="activeSection === 'profile'">
          <!-- Profilbild-Header -->
          <Card variant="tonal" class="flex-row flex-wrap items-center justify-between gap-4 p-4">
            <div class="flex items-center gap-4">
              <ResponsivePopover
                v-model:open="avatarPopoverOpen"
                title="Profilbild wählen"
                align="start"
                side="bottom"
                :side-offset="8"
                content-class="w-[404px] max-w-[calc(100vw-2rem)] rounded-xl p-4"
              >
                <template #trigger>
                  <button
                    type="button"
                    class="group relative size-16 shrink-0 cursor-pointer overflow-hidden rounded-full bg-background ring-1 ring-border/70 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    aria-label="Profilbild ändern"
                  >
                    <img
                      :src="user.avatar || defaultAvatar"
                      :alt="`Profilbild von ${fullName}`"
                      class="size-full object-contain"
                    />
                    <span
                      class="absolute inset-0 flex items-center justify-center bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100"
                      aria-hidden="true"
                    >
                      <Pencil class="size-4" />
                    </span>
                  </button>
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
                      :disabled="avatarSaving"
                      @click="selectAvatar(avatar.name, avatar.url)"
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

              <div class="flex min-w-0 flex-col gap-0.5">
                <span class="truncate text-sm font-semibold text-foreground">
                  {{ fullName || 'Benutzer' }}
                </span>
                <span class="text-xs text-muted-foreground">
                  Mitglied seit {{ memberSince }}
                </span>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              class="gap-1.5"
              @click="avatarPopoverOpen = true"
            >
              <Pencil class="size-3.5" aria-hidden="true" />
              Bild ändern
            </Button>
          </Card>

          <!-- Persönliche Angaben Formular -->
          <form
            class="flex flex-col gap-5"
            @submit.prevent="saveProfile"
          >
            <div class="flex flex-col gap-4">
              <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div class="flex flex-col gap-2">
                  <Label for="profile-first-name">Vorname</Label>
                  <Input
                    id="profile-first-name"
                    v-model="profileForm.firstName"
                    autocomplete="given-name"
                    maxlength="100"
                    :disabled="saving"
                  />
                </div>

                <div class="flex flex-col gap-2">
                  <Label for="profile-last-name">Nachname</Label>
                  <Input
                    id="profile-last-name"
                    v-model="profileForm.lastName"
                    autocomplete="family-name"
                    maxlength="100"
                    :disabled="saving"
                  />
                </div>
              </div>

              <div class="flex flex-col gap-2">
                <div class="flex items-center justify-between gap-2">
                  <Label for="profile-email">E-Mail-Adresse</Label>
                  <Button
                    v-if="!frontendOnly"
                    type="button"
                    variant="link"
                    size="sm"
                    class="h-auto p-0 text-xs"
                    @click="emailModalOpen = true"
                  >
                    E-Mail ändern
                  </Button>
                </div>
                <Input
                  id="profile-email"
                  v-model="profileForm.email"
                  type="email"
                  autocomplete="email"
                  :disabled="saving || !frontendOnly"
                />
                <p
                  v-if="frontendOnly && profileForm.email.trim() && !isEmailValid"
                  role="alert"
                  class="text-xs text-destructive"
                >
                  Bitte gib eine gültige E-Mail-Adresse ein.
                </p>
                <p
                  v-else
                  class="text-xs text-muted-foreground"
                >
                  {{ frontendOnly
                    ? 'Wird für die Anmeldung und Benachrichtigungen verwendet.'
                    : 'Änderungen werden erst nach E-Mail-Bestätigung übernommen.' }}
                </p>
              </div>
            </div>

            <!-- Kontextuelle Speicherleiste (Notion/Linear Stil) -->
            <div class="flex min-h-9 flex-wrap items-center justify-between gap-3 pt-1">
              <div class="min-h-5">
                <span
                  v-if="profileSaved && !isProfileDirty"
                  role="status"
                  class="inline-flex items-center gap-1.5 text-sm font-medium text-brand-mint-foreground"
                >
                  <Check class="size-4" aria-hidden="true" />
                  Änderungen gespeichert
                </span>
                <span
                  v-else-if="isProfileDirty"
                  class="text-xs text-muted-foreground"
                >
                  Ungespeicherte Änderungen
                </span>
              </div>

              <div
                v-if="isProfileDirty || saving"
                class="flex items-center gap-2"
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  :disabled="saving"
                  @click="resetProfileForm"
                >
                  Verwerfen
                </Button>

                <Button
                  type="submit"
                  size="sm"
                  :disabled="!isProfileValid || saving"
                >
                  {{ saving ? 'Wird gespeichert ...' : 'Speichern' }}
                </Button>
              </div>
            </div>
          </form>
        </template>

        <!-- ======================================== -->
        <!-- 2. Sicherheit                            -->
        <!-- ======================================== -->
        <template v-else-if="activeSection === 'security'">
          <div class="flex flex-col gap-3">
            <!-- Passwort -->
            <Card variant="tonal" class="flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div class="flex items-start gap-3">
                <div class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-background text-muted-foreground ring-1 ring-border/50">
                  <Lock class="size-4" aria-hidden="true" />
                </div>

                <div class="flex flex-col gap-0.5">
                  <span class="text-sm font-medium text-foreground">
                    Passwort
                  </span>
                  <p class="text-sm text-muted-foreground">
                    Ändere dein Passwort regelmäßig, um dein Konto zu schützen.
                  </p>
                </div>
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
            </Card>

            <!-- 2-Faktor-Authentifizierung -->
            <Card variant="tonal" class="flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div class="flex items-start gap-3">
                <div
                  :class="cn(
                    'flex size-9 shrink-0 items-center justify-center rounded-lg',
                    user.twoFactorEnabled
                      ? 'bg-brand-mint text-brand-mint-foreground'
                      : 'bg-brand-amber text-brand-amber-foreground',
                  )"
                >
                  <ShieldCheck
                    v-if="user.twoFactorEnabled"
                    class="size-4"
                    aria-hidden="true"
                  />
                  <ShieldAlert
                    v-else
                    class="size-4"
                    aria-hidden="true"
                  />
                </div>

                <div class="flex flex-col gap-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="text-sm font-medium text-foreground">
                      2-Faktor-Authentifizierung
                    </span>
                    <Badge
                      variant="outline"
                      size="sm"
                    >
                      Inaktiv
                    </Badge>
                  </div>
                  <p class="text-sm text-muted-foreground">
                    Die 2-Faktor-Authentifizierung ist derzeit deaktiviert und wird erst zu einem späteren Zeitpunkt freigeschaltet.
                  </p>
                </div>
              </div>
            </Card>
          </div>
        </template>

        <!-- ======================================== -->
        <!-- 3. Rolle & Konto                         -->
        <!-- ======================================== -->
        <template v-else-if="activeSection === 'account'">
          <div class="flex flex-col gap-4">
            <Card variant="tonal" class="gap-0 overflow-hidden p-1">
              <dl class="flex flex-col">
                <div
                  v-for="detail in accountDetails"
                  :key="detail.label"
                  class="flex flex-col gap-1 rounded-lg px-3.5 py-3 transition-colors hover:bg-background/60 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                >
                  <dt class="flex items-center gap-2.5 text-sm text-muted-foreground">
                    <component
                      :is="detail.icon"
                      class="size-4 shrink-0"
                      aria-hidden="true"
                    />
                    {{ detail.label }}
                  </dt>

                  <dd class="pl-6.5 text-sm font-medium text-foreground sm:pl-0 sm:text-right">
                    <Badge
                      v-if="detail.isBadge && detail.value !== '–'"
                      :variant="detail.badgeVariant"
                    >
                      {{ detail.value }}
                    </Badge>
                    <span v-else class="break-words">
                      {{ detail.value }}
                    </span>
                  </dd>
                </div>
              </dl>
            </Card>

            <div class="flex items-start gap-2.5 rounded-xl bg-brand-indigo/40 p-3.5 text-sm text-foreground dark:bg-brand-indigo/25">
              <Info class="mt-0.5 size-4 shrink-0 text-brand-indigo-foreground" aria-hidden="true" />
              <p class="leading-5 text-muted-foreground">
                Organisationseinheit, Rolle und Benutzergruppe werden über die
                Benutzerverwaltung vergeben. Bei Fragen zu deinen Berechtigungen
                wende dich an die Administration.
              </p>
            </div>
          </div>
        </template>

        <!-- ======================================== -->
        <!-- 4. Erscheinungsbild                      -->
        <!-- ======================================== -->
        <template v-else-if="activeSection === 'appearance'">
          <div class="flex flex-col gap-3">
            <div class="flex flex-col gap-0.5">
              <span class="text-sm font-medium text-foreground">
                Design-Modus
              </span>
              <p class="text-sm text-muted-foreground">
                Änderungen werden sofort übernommen.
              </p>
            </div>

            <ClientOnly>
              <div
                role="radiogroup"
                aria-label="Design-Modus wählen"
                class="grid grid-cols-1 gap-3 sm:grid-cols-3"
              >
                <ThemePreviewCard
                  v-for="option in themeOptions"
                  :key="option.value"
                  :value="option.value"
                  :label="option.label"
                  :description="option.description"
                  :selected="colorMode === option.value"
                  @select="selectTheme"
                />
              </div>

              <template #fallback>
                <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div
                    v-for="i in 3"
                    :key="i"
                    class="h-40 rounded-xl bg-muted/60"
                  />
                </div>
              </template>
            </ClientOnly>
          </div>
        </template>

        <!-- ======================================== -->
        <!-- 5. App installieren                      -->
        <!-- ======================================== -->
        <AppInstallPanel v-else-if="activeSection === 'install'" />
      </div>
    </section>

    <!-- ========================================== -->
    <!-- Sicherheits-Modals                         -->
    <!-- ========================================== -->

    <ChangeEmailModal
      v-model:open="emailModalOpen"
    />

    <ChangePasswordModal
      v-model:open="passwordModalOpen"
      :loading="passwordSaving"
      @save="savePassword"
    />
  </div>
</template>
