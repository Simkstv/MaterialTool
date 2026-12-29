import type { MaterialCategory, MaterialStatus } from '@/components/material/materialConfig'

/**
 * Entspricht `backend/Models/Material.cs` (ASP.NET Core liefert JSON standardmäßig in camelCase).
 * Dient als vorbereitete Schnittstelle zwischen Frontend und Backend — noch nicht live angebunden.
 */
export interface MaterialDto {
  id: number
  revision: number
  organizationId: number
  parentId: number | null
  name: string
  description: string | null
  quantity: number
  targetQuantity: number | null
  category: MaterialCategory | string
  subCategory: string | null
  location: string
  status: MaterialStatus | string
  condition: string
  inventoryNumber: string | null
  isContainer: boolean
  createdAt: string
  updatedAt: string
  archivedAt: string | null
  children: MaterialDto[]
}

/**
 * Vorbereitet für `backend/DTOs/Material/CreateMaterialRequest.cs` (POST /api/organizations/{id}/materials).
 */
export interface CreateMaterialRequestDto {
  parentId?: number | null
  name: string
  description?: string | null
  quantity: number
  targetQuantity?: number | null
  category: MaterialCategory | string
  subCategory?: string | null
  location: string
  status?: MaterialStatus | string
  condition?: string
  inventoryNumber?: string | null
  isContainer?: boolean
}

/**
 * Vorbereitet für `backend/DTOs/Material/UpdateMaterialRequest.cs` (PUT/PATCH /api/organizations/{id}/materials/{materialId}).
 */
export interface UpdateMaterialRequestDto {
  parentId?: number | null
  name?: string
  description?: string | null
  quantity?: number
  targetQuantity?: number | null
  category?: MaterialCategory | string
  subCategory?: string | null
  location?: string
  status?: MaterialStatus | string
  condition?: string
  inventoryNumber?: string | null
  isContainer?: boolean
  archivedAt?: string | null
}
