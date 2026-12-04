import { useState } from 'react'
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import { ModalCloseBtn, ModalOverlay } from '@components/ui/Modal'
import type { AlertMetric, AlertOperator, AlertRule, CreateAlertRuleRequest } from '@lib/types'
import { useAlertRules, useCreateAlertRule, useDeleteAlertRule, useHostsOptions, useUpdateAlertRule } from '../hooks'

const METRIC_OPTIONS: { value: AlertMetric; label: string }[] = [
  { value: 'cpu', label: 'CPU (%)' },
  { value: 'mem', label: 'RAM (%)' },
  { value: 'disk', label: 'Ổ đĩa (%)' },
  { value: 'load', label: 'Load average (1m)' },
  { value: 'down', label: 'Mất kết nối (Host down)' }
]

const OPERATOR_OPTIONS: { value: AlertOperator; label: string }[] = [
  { value: 'gt', label: '>' },
  { value: 'gte', label: '>=' },
  { value: 'lt', label: '<' },
  { value: 'lte', label: '<=' },
  { value: 'eq', label: '=' }
]

export function AlertRulesTab() {
  const rulesQuery = useAlertRules()
  const hostsQuery = useHostsOptions()
  const createMut = useCreateAlertRule()
  const updateMut = useUpdateAlertRule()
  const deleteMut = useDeleteAlertRule()

  const [modalRule, setModalRule] = useState<AlertRule | 'new' | null>(null)
  const [name, setName] = useState('')
  const [hostId, setHostId] = useState<string>('')
  const [metric, setMetric] = useState<AlertMetric>('disk')
  const [operator, setOperator] = useState<AlertOperator>('gt')
  const [threshold, setThreshold] = useState<number>(85)
  const [forSeconds, setForSeconds] = useState<number>(60)
  const [cooldownSec, setCooldownSec] = useState<number>(300)

  const hosts = hostsQuery.data?.entries ?? []
  const hostMap = new Map(hosts.map((h) => [h.id, h.name]))

  const openNew = () => {
    setName('')
    setHostId('')
    setMetric('disk')
    setOperator('gt')
    setThreshold(85)
    setForSeconds(60)
    setCooldownSec(300)
    setModalRule('new')
  }

  const openEdit = (rule: AlertRule) => {
    setName(rule.name)
    setHostId(rule.hostId ?? '')
    setMetric(rule.metric)
    setOperator(rule.operator)
    setThreshold(rule.threshold)
    setForSeconds(rule.forSeconds)
    setCooldownSec(rule.cooldownSec)
    setModalRule(rule)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    const payload: CreateAlertRuleRequest = {
      name: name.trim() || undefined,
      hostId: hostId || null,
      metric,
      operator: metric === 'down' ? 'eq' : operator,
      threshold: metric === 'down' ? 1 : Number(threshold),
      forSeconds: Number(forSeconds),
      cooldownSec: Number(cooldownSec)
    }
    if (modalRule === 'new') {
      await createMut.mutateAsync(payload)
    } else if (modalRule) {
      await updateMut.mutateAsync({ id: modalRule.id, body: payload })
    }
    setModalRule(null)
  }

  const rules = rulesQuery.data?.entries ?? []

  return (
    <div className='space-y-4'>
      <div className='flex items-center justify-between'>
        <p className='text-xs font-medium' style={{ color: 'var(--color-muted)' }}>
          Đánh giá tự động sau mỗi chu kỳ thu metrics. Chỉ báo khi vượt ngưỡng liên tục đủ thời gian cấu hình.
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
          Thêm luật
        </button>
      </div>

      {rulesQuery.isPending ? (
        <div className='flex items-center justify-center gap-2 py-16'>
          <Loader2 size={16} className='animate-spin' />
          <span className='text-sm'>Đang tải luật cảnh báo...</span>
        </div>
      ) : rules.length === 0 ? (
        <div
          className='rounded-3xl p-10 text-center'
          style={{ background: 'var(--color-surface)', border: '2px solid var(--color-border)' }}
        >
          <p className='text-sm font-bold'>Chưa có luật cảnh báo nào</p>
          <p className='text-xs mt-1' style={{ color: 'var(--color-muted)' }}>
            Bấm "Thêm luật" để cảnh báo khi CPU, RAM, ổ đĩa cao hoặc máy chủ mất kết nối.
          </p>
        </div>
      ) : (
        <div className='grid gap-3'>
          {rules.map((rule) => (
            <div
              key={rule.id}
              className='rounded-2xl p-4 flex flex-wrap items-center gap-4'
              style={{
                background: 'var(--color-surface)',
                border: '2px solid var(--color-border)',
                boxShadow: 'var(--clay-shadow-sm)'
              }}
            >
              <div className='flex-1 min-w-48'>
                <div className='flex items-center gap-2'>
                  <span className='font-extrabold text-sm'>{rule.name}</span>
                  <span
                    className='text-[11px] font-bold px-2 py-0.5 rounded-md'
                    style={{
                      background: rule.enabled ? 'rgba(34,197,94,0.12)' : 'var(--color-bg)',
                      color: rule.enabled ? '#16a34a' : 'var(--color-muted)'
                    }}
                  >
                    {rule.enabled ? 'Đang bật' : 'Đã tắt'}
                  </span>
                </div>
                <p className='text-xs mt-1' style={{ color: 'var(--color-muted)' }}>
                  Phạm vi: <strong>{rule.hostId ? (hostMap.get(rule.hostId) ?? rule.hostId) : 'Mọi host'}</strong>
                  {' · '}
                  Điều kiện:{' '}
                  <span className='font-mono'>
                    {rule.metric === 'down'
                      ? 'host = down'
                      : `${rule.metric} ${OPERATOR_OPTIONS.find((o) => o.value === rule.operator)?.label ?? rule.operator} ${rule.threshold}`}
                  </span>
                  {' · '}Liên tục ≥ {rule.forSeconds}s · Cooldown {rule.cooldownSec}s
                </p>
              </div>

              <div className='flex items-center gap-2'>
                <button
                  onClick={() => updateMut.mutate({ id: rule.id, body: { enabled: !rule.enabled } })}
                  className='px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                >
                  {rule.enabled ? 'Tắt' : 'Bật'}
                </button>
                <button
                  onClick={() => openEdit(rule)}
                  aria-label='Sửa luật'
                  className='p-2 rounded-xl cursor-pointer'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                >
                  <Pencil size={14} />
                </button>
                <button
                  onClick={() => {
                    if (window.confirm(`Xoá luật cảnh báo "${rule.name}"?`)) {
                      deleteMut.mutate(rule.id)
                    }
                  }}
                  aria-label='Xoá luật'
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

      {modalRule && (
        <ModalOverlay onClose={() => setModalRule(null)}>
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
                {modalRule === 'new' ? 'Thêm luật cảnh báo' : 'Sửa luật cảnh báo'}
              </h2>
              <ModalCloseBtn onClose={() => setModalRule(null)} />
            </div>

            <div className='space-y-3 text-sm'>
              <div>
                <label className='block text-xs font-bold mb-1'>Tên luật (tuỳ chọn)</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder='VD: Ổ đĩa sắp đầy'
                  className='w-full px-3 py-2 rounded-xl text-sm'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                />
              </div>

              <div>
                <label className='block text-xs font-bold mb-1'>Áp dụng cho host</label>
                <select
                  value={hostId}
                  onChange={(e) => setHostId(e.target.value)}
                  className='w-full px-3 py-2 rounded-xl text-sm'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                >
                  <option value=''>Mọi host</option>
                  {hosts.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} ({h.hostname})
                    </option>
                  ))}
                </select>
              </div>

              <div className='grid grid-cols-2 gap-3'>
                <div>
                  <label className='block text-xs font-bold mb-1'>Chỉ số</label>
                  <select
                    value={metric}
                    onChange={(e) => setMetric(e.target.value as AlertMetric)}
                    className='w-full px-3 py-2 rounded-xl text-sm'
                    style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                  >
                    {METRIC_OPTIONS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                {metric !== 'down' && (
                  <div>
                    <label className='block text-xs font-bold mb-1'>Toán tử & Ngưỡng</label>
                    <div className='flex gap-2'>
                      <select
                        value={operator}
                        onChange={(e) => setOperator(e.target.value as AlertOperator)}
                        className='px-2 py-2 rounded-xl text-sm'
                        style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                      >
                        {OPERATOR_OPTIONS.map((op) => (
                          <option key={op.value} value={op.value}>
                            {op.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type='number'
                        step='any'
                        min={0}
                        required
                        value={threshold}
                        onChange={(e) => setThreshold(Number(e.target.value))}
                        className='w-full px-3 py-2 rounded-xl text-sm'
                        style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className='grid grid-cols-2 gap-3'>
                <div>
                  <label className='block text-xs font-bold mb-1'>Vượt liên tục (giây)</label>
                  <input
                    type='number'
                    min={0}
                    required
                    value={forSeconds}
                    onChange={(e) => setForSeconds(Number(e.target.value))}
                    className='w-full px-3 py-2 rounded-xl text-sm'
                    style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                  />
                </div>
                <div>
                  <label className='block text-xs font-bold mb-1'>Cooldown (giây)</label>
                  <input
                    type='number'
                    min={0}
                    required
                    value={cooldownSec}
                    onChange={(e) => setCooldownSec(Number(e.target.value))}
                    className='w-full px-3 py-2 rounded-xl text-sm'
                    style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                  />
                </div>
              </div>
            </div>

            <div className='flex justify-end gap-2 pt-2'>
              <button
                type='button'
                onClick={() => setModalRule(null)}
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
                Lưu luật
              </button>
            </div>
          </form>
        </ModalOverlay>
      )}
    </div>
  )
}
