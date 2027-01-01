import { useEffect, useId, useState } from 'react'
import Icon from './Icon.jsx'
import { categoryMeta } from '../lib/config.js'
import { formatEth, shortAddress, shortHash } from '../lib/format.js'
import { PREVIEW_LABELS, previewUrl, usePreviewIndex } from '../lib/preview.js'
import { useUI, useWeb3 } from '../state/contexts.js'

export function Button({ variant = 'secondary', size = 'md', icon, block, loading, children, className = '', ...rest }) {
  return (
    <button
      type="button"
      className={`btn btn-${variant} btn-${size} ${block ? 'btn-block' : ''} ${className}`}
      {...rest}
      disabled={rest.disabled || loading}
    >
      {loading ? <span className="spinner" /> : icon ? <Icon name={icon} size={size === 'sm' ? 15 : 17} /> : null}
      {children && <span>{children}</span>}
    </button>
  )
}

export function IconButton({ icon, label, active, className = '', size = 18, ...rest }) {
  return (
    <button type="button" className={`icon-btn ${active ? 'is-active' : ''} ${className}`} aria-label={label} title={label} {...rest}>
      <Icon name={icon} size={size} filled={active && icon === 'heart'} />
    </button>
  )
}

export function Badge({ tone = 'neutral', icon, children, title }) {
  return (
    <span className={`badge badge-${tone}`} title={title}>
      {icon && <Icon name={icon} size={12} />}
      {children}
    </span>
  )
}

const STATUS_META = {
  active: { tone: 'success', label: 'Đang hoạt động' },
  flagged: { tone: 'warning', label: 'Bị báo cáo', icon: 'flag' },
  locked: { tone: 'danger', label: 'Tạm khóa (3 cờ)', icon: 'lock' },
  rejected: { tone: 'danger', label: 'Vi phạm - đã khóa', icon: 'ban' },
  delisted: { tone: 'neutral', label: 'Đã gỡ khỏi sàn', icon: 'eyeOff' },
  removed: { tone: 'danger', label: 'Admin đã gỡ', icon: 'ban' },
}

export function StatusBadge({ status }) {
  const meta = STATUS_META[status] || STATUS_META.active
  return <Badge tone={meta.tone} icon={meta.icon}>{meta.label}</Badge>
}

export function Modal({ title, subtitle, size = 'md', onClose, footer, children, tone }) {
  const titleId = useId()

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose?.()
    }
    document.addEventListener('keydown', onKey)
    document.body.classList.add('modal-open')
    return () => {
      document.removeEventListener('keydown', onKey)
      // Chỉ mở cuộn trang khi không còn cửa sổ nổi nào khác
      if (document.querySelectorAll('.modal-overlay').length <= 1) document.body.classList.remove('modal-open')
    }
  }, [onClose])

  return (
    <div
      className="modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose?.()
      }}
    >
      <div className={`modal modal-${size} ${tone ? `modal-${tone}` : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="modal-header">
          <div>
            <h2 id={titleId}>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <IconButton icon="x" label="Đóng" onClick={onClose} />
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-footer">{footer}</footer>}
      </div>
    </div>
  )
}

export function Field({ label, hint, error, required, children, className = '' }) {
  return (
    <label className={`field ${className}`}>
      {label && (
        <span className="field-label">
          {label}
          {required && <em> *</em>}
        </span>
      )}
      {children}
      {error ? <span className="field-error">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  )
}

/** Ô nhập số ETH có hậu tố đơn vị. */
export function EthInput({ value, onChange, placeholder = '0.00', ...rest }) {
  return (
    <div className="input-affix">
      <input
        className="input"
        inputMode="decimal"
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/[^\d.,]/g, ''))}
        {...rest}
      />
      <span>ETH</span>
    </div>
  )
}

export function Segmented({ options, value, onChange }) {
  return (
    <div className="segmented" role="tablist">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={option.value === value}
          className={option.value === value ? 'is-active' : ''}
          onClick={() => onChange(option.value)}
        >
          {option.label}
          {option.note && <small>{option.note}</small>}
        </button>
      ))}
    </div>
  )
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          role="tab"
          aria-selected={tab.value === value}
          className={`tab ${tab.value === value ? 'is-active' : ''}`}
          onClick={() => onChange(tab.value)}
        >
          {tab.icon && <Icon name={tab.icon} size={16} />}
          {tab.label}
          {tab.count !== undefined && tab.count !== null && <span className="tab-count">{tab.count}</span>}
        </button>
      ))}
    </div>
  )
}

export function Stat({ label, value, unit, icon, tone = 'primary', hint }) {
  return (
    <div className="stat">
      {icon && (
        <span className={`stat-icon tone-${tone}`}>
          <Icon name={icon} size={18} />
        </span>
      )}
      <div className="stat-body">
        <span className="stat-label">{label}</span>
        <span className="stat-value">
          {value}
          {unit && <small> {unit}</small>}
        </span>
        {hint && <span className="stat-hint">{hint}</span>}
      </div>
    </div>
  )
}

export function Empty({ icon = 'box', title, children, action }) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Icon name={icon} size={26} />
      </span>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}

export function Notice({ tone = 'info', icon, title, children, action }) {
  const defaultIcon = { info: 'info', warning: 'alert', danger: 'alertCircle', success: 'checkCircle' }[tone]
  return (
    <div className={`notice notice-${tone}`}>
      <Icon name={icon || defaultIcon} size={18} />
      <div className="notice-body">
        {title && <strong>{title}</strong>}
        {children && <div>{children}</div>}
      </div>
      {action}
    </div>
  )
}

export function CopyButton({ text, label = 'Sao chép' }) {
  const { toast } = useUI()
  const copy = async (event) => {
    event.stopPropagation()
    try {
      await navigator.clipboard.writeText(text)
      toast('success', 'Đã sao chép')
    } catch {
      toast('error', 'Trình duyệt không cho phép sao chép tự động')
    }
  }
  return <IconButton icon="copy" label={label} size={14} className="icon-btn-sm" onClick={copy} />
}

/** Địa chỉ ví: hiện tên hồ sơ (nếu có) kèm avatar màu sinh từ địa chỉ. */
export function Address({ address, full = false, copy = false, you = true }) {
  const { account, profileOf } = useWeb3()
  if (!address) return <span className="muted">—</span>
  const profile = profileOf(address)
  const isYou = you && account && address.toLowerCase() === account.toLowerCase()
  return (
    <span className="address" title={address}>
      <Avatar address={address} size={18} />
      <span className="address-text">
        {profile?.name ? <strong>{profile.name}</strong> : null}
        <code>{full ? address : shortAddress(address)}</code>
      </span>
      {isYou && <Badge tone="primary">Bạn</Badge>}
      {copy && <CopyButton text={address} label="Sao chép địa chỉ" />}
    </span>
  )
}

export function Avatar({ address, size = 28 }) {
  const seed = parseInt((address || '0x0').slice(2, 10), 16) || 0
  const hue = seed % 360
  return (
    <span
      className="avatar"
      style={{
        width: size,
        height: size,
        background: `linear-gradient(135deg, hsl(${hue} 75% 58%), hsl(${(hue + 70) % 360} 70% 45%))`,
      }}
    />
  )
}

export function HashText({ value, head = 12, tail = 10, copy = true }) {
  return (
    <span className="hash-text" title={value}>
      <code>{shortHash(value, head, tail)}</code>
      {copy && <CopyButton text={value} />}
    </span>
  )
}

export function Eth({ value, digits = 4, className = '' }) {
  return (
    <span className={`eth ${className}`}>
      {formatEth(value, digits)} <small>ETH</small>
    </span>
  )
}

export function Stars({ value = 0, count, size = 14, onChange }) {
  const rounded = Math.round(value)
  return (
    <span className={`stars ${onChange ? 'is-input' : ''}`} aria-label={`${value.toFixed(1)} trên 5 sao`}>
      {[1, 2, 3, 4, 5].map((n) =>
        onChange ? (
          <button key={n} type="button" className={n <= rounded ? 'on' : ''} onClick={() => onChange(n)} aria-label={`${n} sao`}>
            <Icon name="star" size={size} filled={n <= rounded} />
          </button>
        ) : (
          <Icon key={n} name="star" size={size} filled={n <= rounded} className={n <= rounded ? 'on' : ''} />
        ),
      )}
      {count !== undefined && <small>{count > 0 ? `${value.toFixed(1)} (${count})` : 'Chưa có đánh giá'}</small>}
    </span>
  )
}

/**
 * Ảnh bìa của tác phẩm. Nếu tác giả đã công bố bản xem trước dạng ảnh (hoặc ảnh bìa video) thì dùng ảnh đó,
 * còn lại là họa tiết sinh từ mã băm nội dung. `thumb` / `kind` dùng cho bản nháp ở trang đăng ký.
 */
export function Cover({ work, className = '', thumb, kind }) {
  const entry = usePreviewIndex()[work.contentHash]
  const [failedSrc, setFailedSrc] = useState('')
  const remote = entry?.kind === 'image'
    ? previewUrl(work.contentHash, entry)
    : entry?.poster ? previewUrl(work.contentHash, entry, 'poster') : ''
  const image = thumb || remote
  const label = PREVIEW_LABELS[kind || entry?.kind]
  const meta = categoryMeta(work.category)
  const seed = parseInt(work.contentHash.slice(0, 8), 16) || 0
  const hue = (meta.hue + (seed % 40) - 20 + 360) % 360
  const angle = 110 + (seed % 70)
  const x = 20 + ((seed >> 8) % 60)
  const y = 15 + ((seed >> 16) % 50)
  const showImage = image && image !== failedSrc
  return (
    <div
      className={`cover ${showImage ? 'has-thumb' : ''} ${className}`}
      style={{
        background: `radial-gradient(circle at ${x}% ${y}%, hsl(${(hue + 50) % 360} 85% 62% / 0.9), transparent 55%), linear-gradient(${angle}deg, hsl(${hue} 70% 42%), hsl(${(hue + 300) % 360} 65% 24%))`,
      }}
    >
      {showImage
        ? <img className="cover-thumb" src={image} alt="" loading="lazy" onError={() => setFailedSrc(image)} />
        : <Icon name={meta.icon} size={44} className="cover-icon" />}
      <span className="cover-id">#{work.id}</span>
      {label && (
        <span className="cover-preview">
          <Icon name={label.icon} size={12} /> {label.verb}
        </span>
      )}
    </div>
  )
}

export function Skeleton({ height = 16, width = '100%', radius = 8 }) {
  return <span className="skeleton" style={{ height, width, borderRadius: radius }} />
}

export function PageHeader({ title, description, actions }) {
  return (
    <div className="page-header">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  )
}

export function Card({ title, subtitle, actions, children, className = '', padded = true }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <header className="card-header">
          <div>
            {title && <h3>{title}</h3>}
            {subtitle && <p>{subtitle}</p>}
          </div>
          {actions && <div className="card-actions">{actions}</div>}
        </header>
      )}
      <div className={padded ? 'card-body' : ''}>{children}</div>
    </section>
  )
}

/** Yêu cầu kết nối ví cho các trang cá nhân. */
export function ConnectGate({ children }) {
  const { account } = useWeb3()
  const { openModal } = useUI()
  if (account) return children
  return (
    <Empty
      icon="wallet"
      title="Kết nối ví để tiếp tục"
      action={<Button variant="primary" icon="wallet" onClick={() => openModal('wallet')}>Kết nối ví</Button>}
    >
      Trang này hiển thị dữ liệu gắn với địa chỉ ví của bạn.
    </Empty>
  )
}
