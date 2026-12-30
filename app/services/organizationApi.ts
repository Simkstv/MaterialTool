import type { CreateOrganizationRequest, CreatedOrganization } from '@/types/dto/organizationCreation'
import type { OrganizationModuleSettings } from '@/lib/organizationModules'
import { realtimeClientHeaders } from '@/lib/realtimeEvents'

export const organizationApi = {
  create: (request: CreateOrganizationRequest) => $fetch<CreatedOrganization>('/api/platform/organizations', {
    method: 'POST',
    body: request,
    headers: realtimeClientHeaders(),
  }),
  getModules: (organizationId: string) =>
    $fetch<OrganizationModuleSettings>(`/api/platform/organizations/${encodeURIComponent(organizationId)}/modules`),
  updateModules: (organizationId: string, settings: OrganizationModuleSettings) =>
    $fetch<OrganizationModuleSettings>(`/api/platform/organizations/${encodeURIComponent(organizationId)}/modules`, {
      method: 'PUT', body: settings, headers: realtimeClientHeaders(),
    }),
  updateLogo: (organizationId: string, logoPngBase64: string) =>
    $fetch<{ logoKey: string }>(`/api/platform/organizations/${encodeURIComponent(organizationId)}/logo`, {
      method: 'PUT', body: { logoPngBase64 }, headers: realtimeClientHeaders(),
    }),
}
