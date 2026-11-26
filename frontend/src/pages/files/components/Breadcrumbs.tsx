import { ChevronRight } from 'lucide-react'

interface BreadcrumbsProps {
  dir: string
  homeLabel: string
  onNavigate: (dir: string) => void
}

// Path bar: Home = SSH user's home, "/" = filesystem root (WinSCP style).
// Absolute dirs get a "/" chip first, then segments build "/var/www".
export function Breadcrumbs({ dir, homeLabel, onNavigate }: BreadcrumbsProps) {
  const root = dir.startsWith('/')
  const segments = dir.split('/').filter(Boolean)

  return (
    <nav className='flex items-center gap-1 text-sm font-medium flex-wrap min-w-0'>
      <button
        onClick={() => onNavigate('')}
        className='cursor-pointer hover:underline'
        style={{ color: 'var(--color-primary)' }}
      >
        {homeLabel}
      </button>

      {root && (
        <span className='flex items-center gap-1'>
          <ChevronRight size={14} style={{ color: 'var(--color-muted)' }} />
          {dir === '/' ? (
            <span className='font-bold' style={{ color: 'var(--color-text)' }}>
              /
            </span>
          ) : (
            <button
              onClick={() => onNavigate('/')}
              className='cursor-pointer hover:underline'
              style={{ color: 'var(--color-primary)' }}
            >
              /
            </button>
          )}
        </span>
      )}

      {segments.map((segment, index) => {
        const prefix = segments.slice(0, index + 1).join('/')
        const target = root ? `/${prefix}` : prefix
        const isLast = index === segments.length - 1

        return (
          <span key={target} className='flex items-center gap-1'>
            <ChevronRight size={14} style={{ color: 'var(--color-muted)' }} />
            {isLast ? (
              <span className='font-bold truncate' style={{ color: 'var(--color-text)' }}>
                {segment}
              </span>
            ) : (
              <button
                onClick={() => onNavigate(target)}
                className='cursor-pointer hover:underline'
                style={{ color: 'var(--color-primary)' }}
              >
                {segment}
              </button>
            )}
          </span>
        )
      })}
    </nav>
  )
}
