import { create } from 'zustand'
import type { TwoFactorSetup } from '@lib/types'

export type SettingsTabKey = 'profile' | 'security' | 'activity' | 'audit'

interface SettingsUIState {
  activeTab: SettingsTabKey
  setActiveTab: (tab: SettingsTabKey) => void
  twoFASetup: TwoFactorSetup | null
  setTwoFASetup: (setup: TwoFactorSetup | null) => void
}

export const useSettingsStore = create<SettingsUIState>((set) => ({
  activeTab: 'profile',
  setActiveTab: (tab) => set({ activeTab: tab }),
  twoFASetup: null,
  setTwoFASetup: (setup) => set({ twoFASetup: setup })
}))
