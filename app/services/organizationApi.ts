import type { CreateOrganizationRequest, CreatedOrganization, OrganizationDetailsRequest } from '@/types/dto/organizationCreation'
import type { OrganizationModuleSettings } from '@/lib/organizationModules'
import { realtimeClientHeaders } from '@/lib/realtimeEvents'

export const organizationApi = {
  create: (request: CreateOrganizationRequest) => $fetch<CreatedOrganization>('/api/platform/organizations', {
    method: 'POST',
    body: request,
    headers: realtimeClientHeaders(),
  }),
  getDetails: (organizationId: string) =>
    $fetch<CreatedOrganization>(`/api/platform/organizations/${encodeURIComponent(organizationId)}`, { cache: 'no-store', retry: 0 }),
  updateDetails: (organizationId: string, request: OrganizationDetailsRequest) =>
    $fetch<CreatedOrganization>(`/api/platform/organizations/${encodeURIComponent(organizationId)}`, {
      method: 'PUT', body: request, headers: realtimeClientHeaders(), retry: 0,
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
