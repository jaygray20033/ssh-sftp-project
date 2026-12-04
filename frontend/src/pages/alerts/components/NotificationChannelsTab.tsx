import { useState } from 'react'
import { Loader2, Pencil, Plus, Send, Trash2 } from 'lucide-react'
import { ModalCloseBtn, ModalOverlay } from '@components/ui/Modal'
import type { NotificationChannel, NotificationChannelType } from '@lib/types'
import {
  useCreateNotificationChannel,
  useDeleteNotificationChannel,
  useNotificationChannels,
  useTestNotificationChannel,
  useUpdateNotificationChannel
} from '../hooks'

const TYPE_LABELS: Record<NotificationChannelType, string> = {
  telegram: 'Telegram Bot',
  webhook: 'Webhook (HMAC)',
  email: 'Email'
}

export function NotificationChannelsTab() {
  const channelsQuery = useNotificationChannels()
  const createMut = useCreateNotificationChannel()
  const updateMut = useUpdateNotificationChannel()
  const deleteMut = useDeleteNotificationChannel()
  const testMut = useTestNotificationChannel()

  const [modalChannel, setModalChannel] = useState<NotificationChannel | 'new' | null>(null)
  const [name, setName] = useState('')
  const [type, setType] = useState<NotificationChannelType>('telegram')
  // Secrets (botToken, webhookSecret) are ALWAYS initialized empty so saved tokens are never shown back.
  const [botToken, setBotToken] = useState('')
  const [chatId, setChatId] = useState('')
  const [webhookUrl, setWebhookUrl] = useState('')
  const [webhookSecret, setWebhookSecret] = useState('')
  const [emailTo, setEmailTo] = useState('')

  const openNew = () => {
    setName('')
    setType('telegram')
    setBotToken('')
    setChatId('')
    setWebhookUrl('')
    setWebhookSecret('')
    setEmailTo('')
    setModalChannel('new')
  }

  const openEdit = (ch: NotificationChannel) => {
    setName(ch.name)
    setType(ch.type)
    setBotToken('')
    setChatId(ch.chatId ?? '')
    setWebhookUrl(ch.webhookUrl ?? '')
    setWebhookSecret('')
    setEmailTo(ch.emailTo ?? '')
    setModalChannel(ch)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (modalChannel === 'new') {
      if (type === 'telegram') {
        await createMut.mutateAsync({
          name: name.trim() || undefined,
          type: 'telegram',
          config: { botToken: botToken.trim(), chatId: chatId.trim() }
        })
      } else if (type === 'webhook') {
        await createMut.mutateAsync({
          name: name.trim() || undefined,
          type: 'webhook',
          config: {
            url: webhookUrl.trim(),
            ...(webhookSecret.trim() ? { secret: webhookSecret.trim() } : {})
          }
        })
      } else {
        await createMut.mutateAsync({
          name: name.trim() || undefined,
          type: 'email',
          config: { to: emailTo.trim() }
        })
      }
    } else if (modalChannel) {
      await updateMut.mutateAsync({
        id: modalChannel.id,
        body: {
          name: name.trim() || undefined,
          config:
            modalChannel.type === 'telegram'
              ? {
                  ...(botToken.trim() ? { botToken: botToken.trim() } : {}),
                  chatId: chatId.trim()
                }
              : modalChannel.type === 'webhook'
                ? {
                    url: webhookUrl.trim(),
                    ...(webhookSecret.trim() ? { secret: webhookSecret.trim() } : {})
                  }
                : { to: emailTo.trim() }
        }
      })
    }
    setModalChannel(null)
  }

  const channels = channelsQuery.data ?? []

  return (
    <div className='space-y-4'>
      <div className='flex items-center justify-between'>
        <p className='text-xs font-medium' style={{ color: 'var(--color-muted)' }}>
          Token và khoá ký HMAC được mã hoá AES-256-GCM và không bao giờ hiển thị lại sau khi lưu.
        </p>
        <button
          onClick={openNew}
          className='flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white cursor-pointer'
          style={{
            background: 'var(--cta)',
            border: '1.5px solid var(--text)',
            boxShadow: '2px 2px 0 var(--text)'
          }}
        >
          <Plus size={14} />
          Thêm kênh
        </button>
      </div>

      {channelsQuery.isPending ? (
        <div className='flex items-center justify-center gap-2 py-16'>
          <Loader2 size={16} className='animate-spin' />
          <span className='text-sm'>Đang tải kênh thông báo...</span>
        </div>
      ) : channels.length === 0 ? (
        <div
          className='rounded-3xl p-10 text-center'
          style={{ background: 'var(--color-surface)', border: '2px solid var(--color-border)' }}
        >
          <p className='text-sm font-bold'>Chưa cấu hình kênh thông báo nào</p>
          <p className='text-xs mt-1' style={{ color: 'var(--color-muted)' }}>
            Thêm Telegram Bot, Webhook hoặc Email để nhận cảnh báo tức thời.
          </p>
        </div>
      ) : (
        <div className='grid gap-3'>
          {channels.map((ch) => (
            <div
              key={ch.id}
              className='rounded-2xl p-4 flex flex-wrap items-center gap-4'
              style={{
                background: 'var(--color-surface)',
                border: '2px solid var(--color-border)',
                boxShadow: 'var(--clay-shadow-sm)'
              }}
            >
              <div className='flex-1 min-w-48'>
                <div className='flex items-center gap-2 flex-wrap'>
                  <span className='font-extrabold text-sm'>{ch.name}</span>
                  <span
                    className='text-[11px] font-bold px-2 py-0.5 rounded-md'
                    style={{ background: 'var(--color-bg)', color: 'var(--color-text)' }}
                  >
                    {TYPE_LABELS[ch.type]}
                  </span>
                  <span
                    className='text-[11px] font-bold px-2 py-0.5 rounded-md'
                    style={{
                      background: ch.enabled ? 'rgba(34,197,94,0.12)' : 'var(--color-bg)',
                      color: ch.enabled ? '#16a34a' : 'var(--color-muted)'
                    }}
                  >
                    {ch.enabled ? 'Đang bật' : 'Đã tắt'}
                  </span>
                </div>
                <p className='text-xs mt-1 font-mono truncate' style={{ color: 'var(--color-muted)' }}>
                  {ch.type === 'telegram' && `Chat ID: ${ch.chatId} · Token: ••••••••`}
                  {ch.type === 'webhook' &&
                    `${ch.webhookUrl}${ch.hasSecret ? ' · Đã bật chữ ký X-ShellDeck-Signature' : ''}`}
                  {ch.type === 'email' && `Người nhận: ${ch.emailTo}`}
                </p>
              </div>

              <div className='flex items-center gap-2 flex-wrap'>
                <button
                  onClick={() => testMut.mutate(ch.id)}
                  disabled={testMut.isPending}
                  className='flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                >
                  {testMut.isPending && testMut.variables === ch.id ? (
                    <Loader2 size={13} className='animate-spin' />
                  ) : (
                    <Send size={13} />
                  )}
                  Gửi thử
                </button>
                <button
                  onClick={() => updateMut.mutate({ id: ch.id, body: { enabled: !ch.enabled } })}
                  className='px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                >
                  {ch.enabled ? 'Tắt' : 'Bật'}
                </button>
                <button
                  onClick={() => openEdit(ch)}
                  aria-label='Sửa kênh'
                  className='p-2 rounded-xl cursor-pointer'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                >
                  <Pencil size={14} />
                </button>
                <button
                  onClick={() => {
                    if (window.confirm(`Xoá kênh "${ch.name}"?`)) {
                      deleteMut.mutate(ch.id)
                    }
                  }}
                  aria-label='Xoá kênh'
                  className='p-2 rounded-xl cursor-pointer'
                  style={{
                    background: 'rgba(239,68,68,0.08)',
                    border: '1.5px solid var(--color-down)',
                    color: 'var(--color-down)'
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalChannel && (
        <ModalOverlay onClose={() => setModalChannel(null)}>
          <form
            onSubmit={(e) => void handleSave(e)}
            className='w-full max-w-md rounded-3xl p-6 space-y-4'
            style={{
              background: 'var(--color-surface)',
              border: '2px solid var(--text)',
              boxShadow: '6px 6px 0 var(--text)'
            }}
          >
            <div className='flex items-center justify-between'>
              <h2 className='text-lg font-extrabold'>
                {modalChannel === 'new' ? 'Thêm kênh thông báo' : 'Sửa kênh thông báo'}
              </h2>
              <ModalCloseBtn onClose={() => setModalChannel(null)} />
            </div>

            <div className='space-y-3 text-sm'>
              <div>
                <label className='block text-xs font-bold mb-1'>Tên hiển thị</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder='VD: Nhóm Telegram trực hệ thống'
                  className='w-full px-3 py-2 rounded-xl text-sm'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                />
              </div>

              {modalChannel === 'new' && (
                <div>
                  <label className='block text-xs font-bold mb-1'>Loại kênh</label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value as NotificationChannelType)}
                    className='w-full px-3 py-2 rounded-xl text-sm'
                    style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                  >
                    <option value='telegram'>Telegram Bot</option>
                    <option value='webhook'>Webhook (HMAC)</option>
                    <option value='email'>Email</option>
                  </select>
                </div>
              )}

              {(modalChannel === 'new' ? type : modalChannel.type) === 'telegram' && (
                <>
                  <div>
                    <label className='block text-xs font-bold mb-1'>Bot Token</label>
                    <input
                      type='password'
                      autoComplete='off'
                      required={modalChannel === 'new'}
                      value={botToken}
                      onChange={(e) => setBotToken(e.target.value)}
                      placeholder={modalChannel === 'new' ? '123456789:AA...' : 'Để trống để giữ nguyên token đã lưu'}
                      className='w-full px-3 py-2 rounded-xl text-sm font-mono'
                      style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                    />
                  </div>
                  <div>
                    <label className='block text-xs font-bold mb-1'>Chat ID</label>
                    <input
                      required
                      value={chatId}
                      onChange={(e) => setChatId(e.target.value)}
                      placeholder='-1001234567890'
                      className='w-full px-3 py-2 rounded-xl text-sm font-mono'
                      style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                    />
                  </div>
                </>
              )}

              {(modalChannel === 'new' ? type : modalChannel.type) === 'webhook' && (
                <>
                  <div>
                    <label className='block text-xs font-bold mb-1'>Webhook URL</label>
                    <input
                      type='url'
                      required
                      value={webhookUrl}
                      onChange={(e) => setWebhookUrl(e.target.value)}
                      placeholder='https://hooks.example.com/shelldeck'
                      className='w-full px-3 py-2 rounded-xl text-sm font-mono'
                      style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                    />
                  </div>
                  <div>
                    <label className='block text-xs font-bold mb-1'>Secret ký HMAC (`X-ShellDeck-Signature`)</label>
                    <input
                      type='password'
                      autoComplete='off'
                      value={webhookSecret}
                      onChange={(e) => setWebhookSecret(e.target.value)}
                      placeholder={
                        modalChannel === 'new'
                          ? 'Khoá bí mật để ký payload (tuỳ chọn)'
                          : 'Để trống để giữ nguyên khoá đã lưu'
                      }
                      className='w-full px-3 py-2 rounded-xl text-sm font-mono'
                      style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                    />
                  </div>
                </>
              )}

              {(modalChannel === 'new' ? type : modalChannel.type) === 'email' && (
                <div>
                  <label className='block text-xs font-bold mb-1'>Email nhận cảnh báo</label>
                  <input
                    type='email'
                    required
                    value={emailTo}
                    onChange={(e) => setEmailTo(e.target.value)}
                    placeholder='ops@example.com'
                    className='w-full px-3 py-2 rounded-xl text-sm'
                    style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                  />
                </div>
              )}
            </div>

            <div className='flex justify-end gap-2 pt-2'>
              <button
                type='button'
                onClick={() => setModalChannel(null)}
                className='px-4 py-2 rounded-xl text-xs font-bold cursor-pointer'
                style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
              >
                Huỷ
              </button>
              <button
                type='submit'
                disabled={createMut.isPending || updateMut.isPending}
                className='px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50'
                style={{ background: 'var(--cta)', border: '1.5px solid var(--text)' }}
              >
                Lưu kênh
              </button>
            </div>
          </form>
        </ModalOverlay>
      )}
    </div>
  )
}
