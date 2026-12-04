import { http } from '../axios'
import type { CreateLogTicketRequest } from '../types'

export async function createLogTicket(body: CreateLogTicketRequest): Promise<{ ticket: string }> {
  const { data } = await http.post<{ ticket: string }>('/logs/tickets', body)
  return data
}

export const logsService = {
  createLogTicket
}
