import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatChartTime, formatDateTime } from '@lib/format'

export type ChartSeries = { key: string; label: string; color: string }

type ChartRow = { collectedAt: string } & Record<string, string | number | null>

interface MetricChartProps {
  title: string
  hint?: string
  data: ChartRow[]
  series: ChartSeries[]
  unit?: string
  max?: number
  // 7d range needs date labels, shorter ranges only show the clock.
  longRange?: boolean
  emptyLabel?: string
}

// Small wrapper around recharts so every metric card looks the same.
export function MetricChart({ title, hint, data, series, unit = '', max, longRange, emptyLabel }: MetricChartProps) {
  const empty = data.length === 0

  return (
    <div
      className='rounded-2xl p-4 flex flex-col gap-2'
      style={{ background: 'var(--color-surface)', border: '1.5px solid var(--color-border)' }}
    >
      <div className='flex items-baseline justify-between gap-2 flex-wrap'>
        <p className='text-sm font-extrabold' style={{ color: 'var(--color-text)' }}>
          {title}
        </p>
        {hint && (
          <p className='text-[11px] font-semibold' style={{ color: 'var(--color-muted)' }}>
            {hint}
          </p>
        )}
      </div>

      {empty ? (
        <div className='h-40 flex items-center justify-center text-center px-3'>
          <p className='text-xs' style={{ color: 'var(--color-muted)' }}>
            {emptyLabel ?? 'Chưa có dữ liệu cho khoảng thời gian này.'}
          </p>
        </div>
      ) : (
        <div className='h-40'>
          <ResponsiveContainer width='100%' height='100%'>
            <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -18 }}>
              <CartesianGrid strokeDasharray='3 3' stroke='var(--color-border)' />
              <XAxis
                dataKey='collectedAt'
                tickFormatter={(value: string) => formatChartTime(value, longRange)}
                tick={{ fontSize: 10, fill: 'var(--color-muted)' }}
                minTickGap={24}
                stroke='var(--color-border)'
              />
              <YAxis
                tick={{ fontSize: 10, fill: 'var(--color-muted)' }}
                domain={max ? [0, max] : ['auto', 'auto']}
                width={44}
                stroke='var(--color-border)'
              />
              <Tooltip
                labelFormatter={(value) => formatDateTime(String(value))}
                formatter={(value) => [`${Number(value).toLocaleString('vi-VN')} ${unit}`.trim(), '']}
                contentStyle={{
                  background: 'var(--color-surface)',
                  border: '1.5px solid var(--color-border)',
                  borderRadius: 12,
                  fontSize: 12
                }}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              {series.map((item) => (
                <Area
                  key={item.key}
                  type='monotone'
                  dataKey={item.key}
                  name={item.label}
                  stroke={item.color}
                  fill={item.color}
                  fillOpacity={0.12}
                  strokeWidth={2}
                  dot={false}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}
