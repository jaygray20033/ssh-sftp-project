import { create } from 'zustand'
import type { SftpEntry } from '@lib/types'

interface FilesUIState {
  currentPath: string
  searchQuery: string
  showMkdirModal: boolean
  renamingEntry: SftpEntry | null
  deletingEntry: SftpEntry | null
  editingTextEntry: SftpEntry | null
  uploadProgress: number | null
  downloadingPath: string | null
  setCurrentPath: (path: string) => void
  setSearchQuery: (q: string) => void
  openMkdirModal: () => void
  closeMkdirModal: () => void
  openRenameModal: (entry: SftpEntry) => void
  closeRenameModal: () => void
  openDeleteModal: (entry: SftpEntry) => void
  closeDeleteModal: () => void
  openTextEditorModal: (entry: SftpEntry) => void
  closeTextEditorModal: () => void
  setUploadProgress: (progress: number | null) => void
  setDownloadingPath: (path: string | null) => void
  resetForHost: () => void
}

export const useFilesStore = create<FilesUIState>((set) => ({
  currentPath: '',
  searchQuery: '',
  showMkdirModal: false,
  renamingEntry: null,
  deletingEntry: null,
  editingTextEntry: null,
  uploadProgress: null,
  downloadingPath: null,
  setCurrentPath: (currentPath) => set({ currentPath, searchQuery: '' }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  openMkdirModal: () => set({ showMkdirModal: true }),
  closeMkdirModal: () => set({ showMkdirModal: false }),
  openRenameModal: (renamingEntry) => set({ renamingEntry }),
  closeRenameModal: () => set({ renamingEntry: null }),
  openDeleteModal: (deletingEntry) => set({ deletingEntry }),
  closeDeleteModal: () => set({ deletingEntry: null }),
  openTextEditorModal: (editingTextEntry) => set({ editingTextEntry }),
  closeTextEditorModal: () => set({ editingTextEntry: null }),
  setUploadProgress: (uploadProgress) => set({ uploadProgress }),
  setDownloadingPath: (downloadingPath) => set({ downloadingPath }),
  resetForHost: () =>
    set({
      currentPath: '',
      searchQuery: '',
      showMkdirModal: false,
      renamingEntry: null,
      deletingEntry: null,
      editingTextEntry: null,
      uploadProgress: null,
      downloadingPath: null
    })
}))
