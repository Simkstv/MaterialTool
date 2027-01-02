export interface OrganizationDetailsRequest {
  name: string
  slug: string
  description: string | null
  inventoryCode?: string | null
}

export interface UpdateOrganizationDetailsRequest extends OrganizationDetailsRequest {
  expected: OrganizationDetailsRequest
}

export interface CreateOrganizationRequest extends OrganizationDetailsRequest {
  logoPngBase64?: string | null
}

export type OrganizationStatus = 'active' | 'suspended' | 'archived'

export interface PlatformOrganization extends OrganizationDetailsRequest {
  id: string
  status: OrganizationStatus
  inventoryCodeLocked?: boolean
  logoKey: string | null
}

export interface CreatedOrganization extends PlatformOrganization {
  id: string
  status: 'active'
  logoKey: string | null
}
