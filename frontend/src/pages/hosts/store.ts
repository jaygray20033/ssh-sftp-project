import { create } from 'zustand'
import type { Host } from '@lib/types'

export interface TrustDialogState {
  host: Host
  fingerprint: string
  isChanged: boolean
}

// UI-only state. Server data lives in TanStack Query (see hooks.ts).
interface HostsUIState {
  search: string
  selectedTag: string
  showModal: boolean
  editingHost: Host | null
  showDeleteDialog: boolean
  deletingHostId: string | null
  testingHostId: string | null
  trustDialog: TrustDialogState | null
  setSearch: (search: string) => void
  setSelectedTag: (tag: string) => void
  openCreateModal: () => void
  openEditModal: (host: Host) => void
  closeModal: () => void
  openDeleteDialog: (id: string) => void
  closeDeleteDialog: () => void
  setTestingHostId: (id: string | null) => void
  openTrustDialog: (payload: TrustDialogState) => void
  closeTrustDialog: () => void
}

export const useHostsStore = create<HostsUIState>((set) => ({
  search: '',
  selectedTag: '',
  showModal: false,
  editingHost: null,
  showDeleteDialog: false,
  deletingHostId: null,
  testingHostId: null,
  trustDialog: null,
  setSearch: (search) => set({ search }),
  setSelectedTag: (selectedTag) => set({ selectedTag }),
  openCreateModal: () => set({ showModal: true, editingHost: null }),
  openEditModal: (host) => set({ showModal: true, editingHost: host }),
  closeModal: () => set({ showModal: false, editingHost: null }),
  openDeleteDialog: (id) => set({ showDeleteDialog: true, deletingHostId: id }),
  closeDeleteDialog: () => set({ showDeleteDialog: false, deletingHostId: null }),
  setTestingHostId: (testingHostId) => set({ testingHostId }),
  openTrustDialog: (trustDialog) => set({ trustDialog }),
  closeTrustDialog: () => set({ trustDialog: null })
}))
