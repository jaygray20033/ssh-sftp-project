import { create } from 'zustand'
import type { AlertState } from '@lib/types'

export type AlertsTab = 'events' | 'rules' | 'channels'

interface AlertsUiState {
  activeTab: AlertsTab
  eventStateFilter: 'all' | AlertState
  eventsOffset: number
  setActiveTab: (tab: AlertsTab) => void
  setEventStateFilter: (state: 'all' | AlertState) => void
  setEventsOffset: (offset: number) => void
}

export const useAlertsStore = create<AlertsUiState>((set) => ({
  activeTab: 'events',
  eventStateFilter: 'all',
  eventsOffset: 0,
  setActiveTab: (activeTab) => set({ activeTab }),
  setEventStateFilter: (eventStateFilter) => set({ eventStateFilter, eventsOffset: 0 }),
  setEventsOffset: (eventsOffset) => set({ eventsOffset })
}))
