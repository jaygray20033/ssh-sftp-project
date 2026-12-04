import { useAlertsStore, type AlertsTab } from './store'
import { AlertEventsTab } from './components/AlertEventsTab'
import { AlertRulesTab } from './components/AlertRulesTab'
import { NotificationChannelsTab } from './components/NotificationChannelsTab'

const TABS: { key: AlertsTab; label: string }[] = [
  { key: 'events', label: 'Sự kiện cảnh báo' },
  { key: 'rules', label: 'Luật cảnh báo' },
  { key: 'channels', label: 'Kênh thông báo' }
]

export default function AlertsPage() {
  const { activeTab, setActiveTab } = useAlertsStore()

  return (
    <div className='space-y-6'>
      <div>
        <h1 className='text-2xl font-extrabold' style={{ color: 'var(--color-text)' }}>
          Cảnh báo & Thông báo
        </h1>
        <p className='text-sm mt-0.5 font-medium' style={{ color: 'var(--color-muted)' }}>
          Theo dõi sự kiện vượt ngưỡng, cấu hình luật cảnh báo và kênh nhận tin Telegram / Webhook / Email
        </p>
      </div>

      <div
        className='flex gap-1 p-1 rounded-2xl w-fit flex-wrap'
        style={{
          background: 'var(--color-surface)',
          border: '2px solid var(--color-border)',
          boxShadow: 'var(--clay-shadow-sm)'
        }}
      >
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className='px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer'
            style={
              activeTab === tab.key
                ? { background: 'var(--cta)', color: '#fff', boxShadow: 'var(--clay-shadow-btn)' }
                : { color: 'var(--color-muted)' }
            }
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'events' && <AlertEventsTab />}
      {activeTab === 'rules' && <AlertRulesTab />}
      {activeTab === 'channels' && <NotificationChannelsTab />}
    </div>
  )
}
