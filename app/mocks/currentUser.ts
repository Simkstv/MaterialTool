
import type { ApiUser } from '@/composables/useCurrentUser'
import { defaultOrganizations } from '@/lib/commonVariables'
import { createModuleSettings } from '@/lib/organizationModules'

export const mockCurrentUser: ApiUser = {
  id: 'dev-user',

  // This fixture is used only in frontend-only development mode.
  get organizations() {
    return defaultOrganizations.map(org => ({
      id: org.id,
      slug: org.id,
      name: org.name,
      description: org.subtitle,
      logoKey: 'don-bosco-square',
      roles: ['OrganizationAdmin'],
      permissions: [...this.organizationPermissions],
      modules: createModuleSettings(true),
    }))
  },

  firstName: 'Frontend',
  lastName: 'Developer',

  email: 'developer@example.com',

  avatarKey: 'Default',

  memberSince: '2026-01-01T00:00:00Z',

  status: 'Aktiv',

  twoFactorEnabled: false,

  // Platform Roles
  platformRoles: [
    'PlatformAdmin',
  ],

  // Platform Permissions
  platformPermissions: [
    'Organization.create',
    'Organization.view',
    'Organization.edit',
    'Organization.delete',
    'Organization.suspend',
    'Organization.restore',
    'Organization.access',
    'Organization.assignAdmin',

    'Platform.settings.view',
    'Platform.settings.edit',
    'Platform.users.view',
    'Platform.auditLog.view',
    'Platform.auditLog.export',
    'Platform.roles.manage',
  ],

  // Organization Permissions
  organizationPermissions: [
    'Dashboard.view',

    'Material.view',
    'Material.create',
    'Material.edit',
    'Material.delete',
    'Material.copy',
    'Material.export',
    'Material.import',
    'Material.archive',
    'Material.restore',
    'Material.history',
    'Material.stock',

    'User.view',
    'User.create',
    'User.edit',
    'User.delete',
    'User.assignRole',

    'Role.view',
    'Role.create',
    'Role.edit',
    'Role.delete',
    'Role.assignPermissions',

    'Damage.view',
    'Damage.create',
    'Damage.edit',
    'Damage.delete',

    'Cookbook.view',
    'Cookbook.create',
    'Cookbook.edit',
    'Cookbook.delete',

    'Inventory.view',
    'Inventory.create',
    'Inventory.edit',
    'Inventory.delete',

    'QRCode.view',
    'QRCode.create',
    'QRCode.scan',

    'MasterData.view',
    'MasterData.create',
    'MasterData.edit',
    'MasterData.delete',

    'Task.view',
    'Task.create',
    'Task.edit',
    'Task.delete',

    'Settings.view',
    'Settings.edit',

    'AuditLog.view',
    'AuditLog.export',
  ],
}
