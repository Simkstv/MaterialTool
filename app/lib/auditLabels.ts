import type { AuditDetail, AuditEntry } from '@/services/auditLogApi'
import type { AccessActivity } from '@/services/organizationAccessApi'

import { editableLegalDocuments } from './legalDocuments'
import { organizationModules } from './organizationModules'

/** Alle Aktionen, die das Backend protokolliert; `tests/audit-log.test.mjs` meldet fehlende Bezeichnungen. */
const actionGroups: Record<string, Record<string, string>> = {
  'Anmeldung und Konto': {
    'Auth.login.success': 'Angemeldet',
    'Auth.login.failed': 'Anmeldung fehlgeschlagen',
    'Auth.login.throttled': 'Anmeldung nach zu vielen Versuchen blockiert',
    'Auth.logout': 'Abgemeldet',
    'Auth.profile.update': 'Eigenes Profil geändert',
    'Auth.avatar.update': 'Eigenes Profilbild geändert',
    'Auth.password.confirm.success': 'Passwort für die Verwaltung bestätigt',
    'Auth.password.confirm.failed': 'Passwortabfrage für die Verwaltung fehlgeschlagen',
    'Auth.password.confirm.throttled': 'Passwortabfrage nach zu vielen Versuchen blockiert',
    'Auth.password.change': 'Passwort geändert',
    'Auth.password.change.failed': 'Passwortänderung fehlgeschlagen',
    'Auth.password.change.throttled': 'Passwortänderung nach zu vielen Versuchen blockiert',
    'Auth.password.reset.requested': 'Zurücksetzen des Passworts angefordert',
    'Auth.password.reset': 'Passwort zurückgesetzt',
    'Auth.password.reset.throttled': 'Zurücksetzen des Passworts nach zu vielen Versuchen blockiert',
    'Auth.email.change.requested': 'Änderung der E-Mail-Adresse angefordert',
    'Auth.email.change': 'E-Mail-Adresse geändert',
    'Auth.email.change.request.failed': 'Änderung der E-Mail-Adresse fehlgeschlagen',
    'Auth.email.change.request.throttled': 'Änderung der E-Mail-Adresse nach zu vielen Versuchen blockiert',
  },
  'Zwei-Faktor-Anmeldung': {
    'Auth.2fa.setup.started': 'Einrichtung der Zwei-Faktor-Anmeldung begonnen',
    'Auth.2fa.setup.failed': 'Einrichtung der Zwei-Faktor-Anmeldung fehlgeschlagen',
    'Auth.2fa.setup.throttled': 'Einrichtung der Zwei-Faktor-Anmeldung nach zu vielen Versuchen blockiert',
    'Auth.2fa.enabled': 'Zwei-Faktor-Anmeldung aktiviert',
    'Auth.2fa.enable.failed': 'Aktivieren der Zwei-Faktor-Anmeldung fehlgeschlagen',
    'Auth.2fa.enable.throttled': 'Aktivieren der Zwei-Faktor-Anmeldung nach zu vielen Versuchen blockiert',
    'Auth.2fa.disabled': 'Zwei-Faktor-Anmeldung deaktiviert',
    'Auth.2fa.disable.failed': 'Deaktivieren der Zwei-Faktor-Anmeldung fehlgeschlagen',
    'Auth.2fa.disable.throttled': 'Deaktivieren der Zwei-Faktor-Anmeldung nach zu vielen Versuchen blockiert',
    'Auth.2fa.verify.totp': 'Anmeldung mit Code bestätigt',
    'Auth.2fa.verify.recovery': 'Anmeldung mit Wiederherstellungscode bestätigt',
    'Auth.2fa.verify.failed': 'Falscher Code bei der Anmeldung',
    'Auth.2fa.verify.throttled': 'Codeeingabe nach zu vielen Versuchen blockiert',
    'Auth.2fa.recovery_codes.regenerated': 'Wiederherstellungscodes neu erstellt',
    'Auth.2fa.recovery_codes.failed': 'Erstellen neuer Wiederherstellungscodes fehlgeschlagen',
    'Auth.2fa.recovery_codes.throttled': 'Erstellen neuer Wiederherstellungscodes nach zu vielen Versuchen blockiert',
  },
  'Anfragen': {
    'Auth.signup.request': 'Anfrage gestellt',
    'Auth.signup.approve': 'Anfrage genehmigt',
    'Auth.signup.reject': 'Anfrage abgelehnt',
    'Auth.signup.delete': 'Anfrage gelöscht',
  },
  'Mitglieder': {
    'User.create': 'Mitglied angelegt',
    'User.edit': 'Mitglied bearbeitet',
    'User.addMembership': 'Mitglied hinzugefügt',
    'User.removeMembership': 'Mitglied entfernt',
    'User.assignRole.OrganizationAdmin': 'Zum Organisationsadmin ernannt',
  },
  'Rollen und Berechtigungen': {
    'Role.create': 'Rolle erstellt',
    'Role.update': 'Rolle umbenannt',
    'Role.delete': 'Rolle gelöscht',
    'Role.assign': 'Rolle zugewiesen',
    'Role.revoke': 'Rolle entzogen',
    'Role.permissions.update': 'Berechtigungen einer Rolle geändert',
    'Role.migrate': 'Entfallene Rolle ersetzt',
  },
  'Organisation': {
    'Organization.create': 'Organisation angelegt',
    'Organization.details.update': 'Organisationsdaten geändert',
    'Organization.logo.update': 'Logo der Organisation geändert',
    'Organization.modules.update': 'Module geändert',
    'Organization.status.active': 'Organisation reaktiviert',
    'Organization.status.suspended': 'Organisation gesperrt',
    'Organization.status.archived': 'Organisation archiviert',
  },
  'Zugriffe auf fremde Organisationen': {
    'OrganizationAccess.grant': 'Zugriff gestartet',
    'OrganizationAccess.end': 'Zugriff beendet',
    'OrganizationAccess.read': 'Lesezugriff',
    'OrganizationAccess.change': 'Änderungszugriff',
    'OrganizationAccess.delete': 'Löschzugriff',
  },
  'Stammdaten': {
    'MasterData.location.create': 'Lagerort angelegt',
    'MasterData.location.update': 'Lagerort geändert',
    'MasterData.location.archive': 'Lagerort archiviert',
    'MasterData.location.restore': 'Lagerort wiederhergestellt',
    'MaterialPreset.create': 'Materialvorlage angelegt',
    'MaterialPreset.edit': 'Materialvorlage bearbeitet',
    'MaterialPreset.delete': 'Materialvorlage gelöscht',
  },
  'Aktionen': {
    'Action.create': 'Aktion angelegt',
    'Action.edit': 'Aktion bearbeitet',
    'Action.archive': 'Aktion gelöscht',
    'Action.join': 'Aktion beigetreten',
    'Action.join_code.create': 'Beitrittscode erstellt',
    'Action.join_code.renew': 'Beitrittscode erneuert',
    'Action.join_code.disable': 'Beitrittscode deaktiviert',
    'Action.join_request.create': 'Beitritt angefragt',
    'Action.join_request.withdraw': 'Beitrittsanfrage zurückgezogen',
    'Action.join_request.decline': 'Beitrittsanfrage abgelehnt',
    'Action.person.set': 'Person in der Aktion eingetragen',
    'Action.person.remove': 'Person aus der Aktion entfernt',
    'Action.workgroup.create': 'Arbeitskreis angelegt',
    'Action.workgroup.edit': 'Arbeitskreis bearbeitet',
    'Action.workgroup.members': 'Mitglieder eines Arbeitskreises geändert',
    'Action.workgroup.archive': 'Arbeitskreis gelöscht',
    'Action.task.create': 'Aufgabe angelegt',
    'Action.task.edit': 'Aufgabe bearbeitet',
    'Action.task.archive': 'Aufgabe gelöscht',
    'Action.auto_task.set': 'Automatische Aufgabe geändert',
    'Action.note.create': 'Notiz angelegt',
    'Action.note.edit': 'Notiz bearbeitet',
    'Action.note.archive': 'Notiz gelöscht',
    'Action.attachment.upload': 'Datei hochgeladen',
    'Action.attachment.link': 'Link hinzugefügt',
    'Action.attachment.delete': 'Anhang gelöscht',
    'Action.material.create': 'Material zur Aktion hinzugefügt',
    'Action.material.edit': 'Material der Aktion bearbeitet',
    'Action.material.archive': 'Material aus der Aktion entfernt',
  },
  'Planer': {
    'ActionPlannerBlock.create': 'Planer-Block angelegt',
    'ActionPlannerBlock.edit': 'Planer-Block bearbeitet',
    'ActionPlannerBlock.move': 'Planer-Block verschoben',
    'ActionPlannerBlock.delete': 'Planer-Block gelöscht',
    'ActionPlannerBlock.restore': 'Planer-Block wiederhergestellt',
    'ActionPlannerBlock.attachment.add': 'Anhang zum Planer-Block hinzugefügt',
    'ActionPlannerBlock.attachment.delete': 'Anhang vom Planer-Block entfernt',
  },
  'Kochbuch': {
    'Cookbook.recipe.create': 'Rezept angelegt',
    'Cookbook.recipe.edit': 'Rezept bearbeitet',
    'Cookbook.recipe.delete': 'Rezept gelöscht',
    'Cookbook.ingredient.create': 'Zutat angelegt',
    'Cookbook.ingredient.update': 'Zutat bearbeitet',
    'Cookbook.ingredient.delete': 'Zutat gelöscht',
    'Cookbook.shopping_list.create': 'Einkaufsliste angelegt',
    'Cookbook.shopping_list.edit': 'Einkaufsliste bearbeitet',
    'Cookbook.shopping_list.check': 'Einkaufsliste abgehakt',
    'Cookbook.shopping_list.delete': 'Einkaufsliste gelöscht',
  },
  'Material': {
    'Material.create': 'Material angelegt',
    'Material.edit': 'Material bearbeitet',
    'Material.delete': 'Material gelöscht',
    'MaterialGroup.create': 'Materialgruppe angelegt',
    'MaterialGroup.edit': 'Materialgruppe bearbeitet',
    'MaterialGroup.delete': 'Materialgruppe gelöscht',
    'MaterialLog.create': 'Eintrag im Materiallogbuch angelegt',
    'MaterialLog.edit': 'Eintrag im Materiallogbuch bearbeitet',
    'MaterialLog.flags': 'Markierung im Materiallogbuch geändert',
    'MaterialLog.photo': 'Foto im Materiallogbuch geändert',
    'MaterialLog.delete': 'Eintrag im Materiallogbuch gelöscht',
    'MaterialGroupLog.create': 'Eintrag im Gruppenlogbuch angelegt',
    'MaterialGroupLog.edit': 'Eintrag im Gruppenlogbuch bearbeitet',
    'MaterialGroupLog.flags': 'Markierung im Gruppenlogbuch geändert',
    'MaterialGroupLog.photo': 'Foto im Gruppenlogbuch geändert',
    'MaterialGroupLog.delete': 'Eintrag im Gruppenlogbuch gelöscht',
  },
  'Scanner und Schäden': {
    'QRCode.assign': 'QR-Code zugewiesen',
    'MaterialReturn.create': 'Rückgabe erfasst',
    'MaterialReturn.correct': 'Rückgabe korrigiert',
    'MaterialReturn.undo': 'Rückgabe rückgängig gemacht',
    'Damage.create': 'Schaden gemeldet',
    'Damage.edit': 'Schadensmeldung bearbeitet',
    'Damage.resolve': 'Schaden als behoben markiert',
    'Damage.reopen': 'Schadensmeldung wieder geöffnet',
    'Damage.delete': 'Schadensmeldung gelöscht',
    'Damage.undo': 'Schadensmeldung zurückgenommen',
  },
  'Tool-Verwaltung': {
    'Platform.users.create': 'Benutzerkonto angelegt',
    'Platform.users.edit': 'Benutzerkonto bearbeitet',
    'Platform.users.lock': 'Benutzerkonto gesperrt',
    'Platform.users.unlock': 'Benutzerkonto entsperrt',
    'Platform.users.delete': 'Benutzerkonto gelöscht',
    'Platform.users.assignAdmin': 'Zum Tool-Admin ernannt',
    'Platform.users.revokeAdmin': 'Tool-Adminrechte entzogen',
    'Platform.settings.update': 'Systemeinstellungen geändert',
    'Platform.content.update': 'Inhalt geändert',
  },
}

const actionLabels = new Map(Object.values(actionGroups).flatMap(group => Object.entries(group)))

/** Unbekannte Aktionen bleiben als Schlüssel sichtbar, statt zu verschwinden. */
export function auditActionLabel(action: string): string {
  return actionLabels.get(action) ?? action
}

export interface AuditActionGroup { label: string; actions: { key: string; label: string }[] }

export function groupAuditActions(actions: readonly string[]): AuditActionGroup[] {
  const groups = Object.entries(actionGroups).map(([label, entries]) => ({
    label,
    actions: Object.entries(entries).filter(([key]) => actions.includes(key)).map(([key, text]) => ({ key, label: text })),
  }))
  groups.push({
    label: 'Weitere',
    actions: actions.filter(key => !actionLabels.has(key)).map(key => ({ key, label: key })),
  })
  return groups.filter(group => group.actions.length > 0)
}

/** Das Backend kennt nur die Schlüssel; so findet die Suche auch die angezeigten Bezeichnungen. */
export function auditActionsMatching(search: string): string[] {
  const term = search.trim().toLocaleLowerCase('de')
  return term ? [...actionLabels].filter(([, label]) => label.toLocaleLowerCase('de').includes(term)).map(([key]) => key) : []
}

const targetLabels = new Map(Object.entries({
  user: 'Benutzer',
  role: 'Rolle',
  organization: 'Organisation',
  account_request: 'Anfrage',
  master_data_location: 'Lagerort',
  material_preset: 'Materialvorlage',
  action: 'Aktion',
  action_planner_block: 'Planer-Block',
  recipe: 'Rezept',
  custom_ingredient: 'Zutat',
  shopping_list: 'Einkaufsliste',
  material: 'Material',
  material_group: 'Materialgruppe',
  material_log_entry: 'Logbucheintrag',
  material_group_log_entry: 'Logbucheintrag',
  material_return: 'Rückgabe',
  damage_report: 'Schadensmeldung',
  organization_access_grant: 'Zugriffsfreigabe',
}))

const contentLabels = new Map<string, string>([
  ['program-data', 'Programmdaten'],
  ['branding', 'Logo & Tab-Icon'],
  ...Object.entries(editableLegalDocuments).map(([key, document]) => [key, document.title] as [string, string]),
])

export function auditTargetLabel(entry: Pick<AuditEntry, 'targetType' | 'targetId' | 'targetName'>): string {
  const { targetType, targetId, targetName } = entry
  if (targetType === 'platform_settings') return 'Systemeinstellungen'
  if (targetType === 'platform_content') return contentLabels.get(targetId ?? '') ?? targetId ?? 'Inhalt'
  if (!targetType) return targetId ? `Nr. ${targetId}` : '—'
  const label = targetLabels.get(targetType) ?? targetType
  if (targetName) return `${label} „${targetName}“`
  return targetId ? `${label} Nr. ${targetId}` : label
}

const detailLabels = new Map<string, string>([
  ['added', 'Hinzugefügte Berechtigungen'],
  ['removed', 'Entfernte Berechtigungen'],
  ['member', 'Mitglied'],
  ['removedRole', 'Bisherige Rolle'],
  ['role', 'Neue Rolle'],
  ['clientIp', 'IP-Adresse'],
  ['grantId', 'Zugriffsfreigabe'],
  ['method', 'Methode'],
  ['route', 'Schnittstelle'],
  ['signupEnabledBefore', 'Account-Anfragen vorher'],
  ['signupEnabledAfter', 'Account-Anfragen nachher'],
  ['organizationSignupEnabledBefore', 'Organisationsanfragen vorher'],
  ['organizationSignupEnabledAfter', 'Organisationsanfragen nachher'],
  ['signupNoticeChanged', 'Öffentlicher Hinweis geändert'],
  ...organizationModules.map(module => [module.key, module.title] as [string, string]),
])

export function auditDetailRows(details: NonNullable<AuditDetail['details']>): { label: string; values: string[] }[] {
  return Object.entries(details).map(([key, value]) => ({
    label: detailLabels.get(key) ?? key,
    values: Array.isArray(value)
      ? (value.length ? value : ['Keine'])
      : typeof value === 'boolean'
        ? [key === 'signupNoticeChanged' ? (value ? 'Ja' : 'Nein') : value ? 'Aktiv' : 'Inaktiv']
        : [value],
  }))
}

/** Bereiche aus `OrganizationAccessPolicy.Area` im Backend. */
const accessAreaLabels = new Map<string, string>([
  ['organization', 'Organisationsdaten'],
  ['modules', 'Module'],
  ['members', 'Mitglieder'],
  ['roles', 'Rollen und Berechtigungen'],
  ['requests', 'Account-Anfragen'],
  ['auditLog', 'Protokoll'],
  ['accessHistory', 'Zugriffe'],
  ['locations', 'Lagerorte'],
  ['actions', 'Aktionen und Aufgaben'],
  ['cookbook', 'Kochbuch'],
  ['material', 'Material'],
  ['scanner', 'Scanner'],
  ['damages', 'Schäden'],
  ['news', 'Neuigkeiten'],
  ['other', 'Sonstiger Bereich'],
])

export function accessAreaLabel(area: string): string {
  return accessAreaLabels.get(area) ?? 'Sonstiger Bereich'
}

const accessKindLabels = { read: 'Lesezugriff', change: 'Änderungszugriff', delete: 'Löschzugriff' }

/** Nennt nur den Zugriff: Der Eintrag entsteht vor der Ausführung, auch wenn sie danach scheitert. */
export function accessActivityLabel({ kind, area }: Pick<AccessActivity, 'kind' | 'area'>): string {
  return `${accessKindLabels[kind]} auf „${accessAreaLabel(area)}“`
}
