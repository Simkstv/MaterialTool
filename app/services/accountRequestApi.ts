import {
  type AccountRequestApprovalResult,
  type AccountRequestRecord,
  type AccountRequestStatus,
  type RegistrationOrganization,
  type SignupRequestPayload,
  accountRequestActionPath,
  accountRequestsPath,
  isValidRejectionReason,
  mapAccountRequest,
  mapAccountRequestApproval,
  mapAccountRequestList,
  mapPlatformAccountRequestList,
  mapRegistrationOrganizations,
  organizationRequestPath,
} from '@/lib/accountRequests'
import { realtimeClientHeaders } from '@/lib/realtimeEvents'

const baseOptions = { credentials: 'same-origin' as const }

export const accountRequestApi = {
  async getRegistrationOrganizations(signal?: AbortSignal): Promise<RegistrationOrganization[]> {
    const raw = await $fetch<unknown>('/api/auth/registration-organizations', {
      ...baseOptions,
      signal,
    })
    return mapRegistrationOrganizations(raw)
  },

  async submitSignupRequest(payload: SignupRequestPayload): Promise<{ message: string }> {
    return await $fetch<{ message: string }>('/api/auth/signup-requests', {
      ...baseOptions,
      method: 'POST',
      body: payload,
    })
  },

  async list(
    organizationId: string,
    status?: AccountRequestStatus,
    signal?: AbortSignal,
  ): Promise<AccountRequestRecord[]> {
    const raw = await $fetch<unknown>(accountRequestsPath(organizationId), {
      ...baseOptions,
      query: status ? { status } : undefined,
      signal,
    })
    return mapAccountRequestList(raw, organizationId)
  },

  async listForPlatform(status?: AccountRequestStatus, signal?: AbortSignal): Promise<AccountRequestRecord[]> {
    const raw = await $fetch<unknown>('/api/platform/account-requests', {
      ...baseOptions,
      query: status ? { status } : undefined,
      signal,
    })
    return mapPlatformAccountRequestList(raw)
  },

  async approve(organizationId: string, requestId: string): Promise<AccountRequestApprovalResult> {
    const raw = await $fetch<unknown>(accountRequestActionPath(organizationId, requestId, 'approve'), {
      ...baseOptions,
      method: 'POST',
      headers: realtimeClientHeaders(),
    })
    return mapAccountRequestApproval(raw, organizationId)
  },

  async approveNewOrganization(
    requestId: string,
    organization: { name: string, slug: string },
  ): Promise<AccountRequestApprovalResult> {
    const raw = await $fetch<unknown>(accountRequestActionPath(null, requestId, 'approve'), {
      ...baseOptions,
      method: 'POST',
      body: organization,
      headers: realtimeClientHeaders(),
    })
    return mapAccountRequestApproval(raw)
  },

  async deleteNewOrganizationRequest(requestId: string): Promise<void> {
    await $fetch(organizationRequestPath(requestId), {
      ...baseOptions,
      method: 'DELETE',
      headers: realtimeClientHeaders(),
    })
  },

  async reject(
    organizationId: string | null,
    requestId: string,
    reason?: string,
  ): Promise<AccountRequestRecord> {
    if (!isValidRejectionReason(reason)) {
      throw new Error('Die Begründung darf maximal 255 Zeichen lang sein.')
    }
    const raw = await $fetch<unknown>(accountRequestActionPath(organizationId, requestId, 'reject'), {
      ...baseOptions,
      method: 'POST',
      body: { reason: reason?.trim() || null },
      headers: realtimeClientHeaders(),
    })
    return mapAccountRequest(raw)
  },
}
