import { http } from '../axios'
import type { AuthUser, ChangePasswordRequest, PaginatedUsers, UpdateProfileRequest, UserRoleType } from '../types'

export interface ChangePasswordResponse {
  message: string
}

export async function getMe(): Promise<AuthUser> {
  const { data } = await http.get<AuthUser>('/users/me')
  return data
}

export async function updateMe(payload: UpdateProfileRequest): Promise<AuthUser> {
  const { data } = await http.patch<AuthUser>('/users/me', payload)
  return data
}

export async function changePassword(payload: ChangePasswordRequest): Promise<ChangePasswordResponse> {
  const { data } = await http.patch<ChangePasswordResponse>('/users/me/password', payload)
  return data
}

export async function deleteAccount(): Promise<void> {
  await http.delete('/users/me')
}

export async function listUsers(params?: { limit?: number; offset?: number }): Promise<PaginatedUsers> {
  const { data } = await http.get<{ users: PaginatedUsers }>('/users', { params })
  return data.users
}

export async function updateUserRole(userId: string, role: UserRoleType): Promise<AuthUser> {
  const { data } = await http.patch<{ user: AuthUser }>(`/users/${userId}/role`, { role })
  return data.user
}

export const usersService = { getMe, updateMe, changePassword, deleteAccount, listUsers, updateUserRole }
