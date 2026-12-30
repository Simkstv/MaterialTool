import type { CreateOrganizationRequest, CreatedOrganization, UpdateOrganizationDetailsRequest, OrganizationStatus, PlatformOrganization } from '@/types/dto/organizationCreation'
import type { OrganizationModuleSettings } from '@/lib/organizationModules'
import { realtimeClientHeaders } from '@/lib/realtimeEvents'

export const organizationApi = {
  create: (request: CreateOrganizationRequest) => $fetch<CreatedOrganization>('/api/platform/organizations', {
    method: 'POST',
    body: request,
    headers: realtimeClientHeaders(), retry: 0,
  }),
  list: () => $fetch<PlatformOrganization[]>('/api/platform/organizations', { cache: 'no-store', retry: 0 }),
  updateStatus: (organizationId: string, status: OrganizationStatus, expectedStatus: OrganizationStatus) =>
    $fetch<PlatformOrganization>(`/api/platform/organizations/${encodeURIComponent(organizationId)}/status`, {
      method: 'PUT', body: { status, expectedStatus }, headers: realtimeClientHeaders(), retry: 0,
    }),
  getDetails: (organizationId: string) =>
    $fetch<CreatedOrganization>(`/api/platform/organizations/${encodeURIComponent(organizationId)}`, { cache: 'no-store', retry: 0 }),
  updateDetails: (organizationId: string, request: UpdateOrganizationDetailsRequest) =>
    $fetch<CreatedOrganization>(`/api/platform/organizations/${encodeURIComponent(organizationId)}`, {
      method: 'PUT', body: request, headers: realtimeClientHeaders(), retry: 0,
    }),
  getModules: (organizationId: string) =>
    $fetch<OrganizationModuleSettings>(`/api/platform/organizations/${encodeURIComponent(organizationId)}/modules`, { cache: 'no-store', retry: 0 }),
  updateModules: (organizationId: string, settings: OrganizationModuleSettings, expected: OrganizationModuleSettings) =>
    $fetch<OrganizationModuleSettings>(`/api/platform/organizations/${encodeURIComponent(organizationId)}/modules`, {
      method: 'PUT', body: { settings, expected }, headers: realtimeClientHeaders(), retry: 0,
    }),
  updateLogo: (organizationId: string, logoPngBase64: string) =>
    $fetch<{ logoKey: string }>(`/api/platform/organizations/${encodeURIComponent(organizationId)}/logo`, {
      method: 'PUT', body: { logoPngBase64 }, headers: realtimeClientHeaders(), retry: 0,
    }),
}
