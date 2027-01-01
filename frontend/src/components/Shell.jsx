import { useEffect, useRef, useState } from 'react'
import Icon from './Icon.jsx'
import { Avatar, Badge, Button, CopyButton, IconButton, Modal, Notice } from './ui.jsx'
import { ADDRESSES, APP_NAME, APPEAL, AUCTION_STATUS, CHAIN_ID, CHAIN_NAME } from '../lib/config.js'
import { formatEth, sameAddress, shortAddress } from '../lib/format.js'
import { useUI, useWeb3 } from '../state/contexts.js'

const NAV = [
  {
    group: 'Khám phá',
    items: [
      { route: 'market', icon: 'store', label: 'Sàn bản quyền' },
      { route: 'auctions', icon: 'gavel', label: 'Đấu giá' },
      { route: 'verify', icon: 'shieldCheck', label: 'Xác thực bản quyền' },
      { route: 'activity', icon: 'activity', label: 'Nhật ký on-chain' },
    ],
  },
  {
    group: 'Của tôi',
    items: [
      { route: 'register', icon: 'upload', label: 'Đăng ký tác phẩm' },
      { route: 'library', icon: 'folder', label: 'Tài sản của tôi' },
      { route: 'dashboard', icon: 'chart', label: 'Thống kê doanh thu' },
    ],
  },
]

// Admin chỉ quản trị hệ thống: không có khu "Khám phá" và "Của tôi"
const ADMIN_NAV = [
  {
    group: 'Điều hành',
    items: [
      { route: 'admin', icon: 'chart', label: 'Tổng quan' },
      { route: 'admin-disputes', icon: 'scale', label: 'Tranh chấp' },
      { route: 'admin-works', icon: 'layers', label: 'Tác phẩm' },
      { route: 'admin-users', icon: 'users', label: 'Người dùng' },
      { route: 'admin-auctions', icon: 'gavel', label: 'Đấu giá' },
    ],
  },
  {
    group: 'Hệ thống',
    items: [
      { route: 'admin-finance', icon: 'coins', label: 'Tài chính' },
      { route: 'admin-audit', icon: 'activity', label: 'Nhật ký quản trị' },
      { route: 'admin-storage', icon: 'folder', label: 'Kho file' },
      { route: 'admin-settings', icon: 'settings', label: 'Cấu hình & quỹ' },
    ],
  },
]

function Sidebar({ open, onNavigate }) {
  const { route, navigate } = useUI()
  const web3 = useWeb3()

  const counts = {
    auctions: web3.auctions.filter((a) => a.status === AUCTION_STATUS.ACTIVE).length,
    library: web3.account
      ? web3.works.filter((w) => sameAddress(w.owner, web3.account) && w.flagCount > 0 && w.appealStatus === APPEAL.NONE).length
      : 0,
    'admin-disputes': web3.works.filter((w) => w.flagCount > 0 && w.appealStatus !== APPEAL.REJECTED).length,
    'admin-auctions': web3.auctions.filter((a) => a.status === AUCTION_STATUS.ACTIVE).length,
  }
  const groups = web3.isAdmin ? ADMIN_NAV : NAV

  const online = web3.status === 'ready'

  return (
    <aside className={`sidebar ${open ? 'is-open' : ''}`}>
      <a className="brand" href={web3.isAdmin ? '#/admin' : '#/market'} onClick={onNavigate}>
        <span className="brand-mark">
          <Icon name="shieldCheck" size={20} />
        </span>
        <span>
          <strong>{APP_NAME}</strong>
          <small>{web3.isAdmin ? 'Quản trị' : 'Registry'}</small>
        </span>
      </a>

      <nav className="nav">
        {groups.map((section) => (
          <div key={section.group} className="nav-group">
            <span className="nav-title">{section.group}</span>
            {section.items.map((item) => (
              <button
                key={item.route}
                type="button"
                className={`nav-item ${route === item.route ? 'is-active' : ''}`}
                onClick={() => {
                  navigate(item.route)
                  onNavigate()
                }}
              >
                <Icon name={item.icon} size={18} />
                <span>{item.label}</span>
                {counts[item.route] > 0 && (
                  <span className={`nav-count ${item.route.endsWith('auctions') ? '' : 'is-alert'}`}>{counts[item.route]}</span>
                )}
              </button>
            ))}
          </div>
        ))}
      </nav>

      <div className="network-card">
        <div className="network-row">
          <span className={`dot ${online ? 'dot-on' : 'dot-off'}`} />
          <strong>{CHAIN_NAME}</strong>
          <span className="muted">#{CHAIN_ID}</span>
        </div>
        <div className="network-row muted">
          <Icon name="box" size={14} />
          {online ? `Khối ${web3.blockNumber}` : web3.status === 'loading' ? 'Đang kết nối…' : 'Mất kết nối'}
        </div>
        {ADDRESSES.manager && (
          <div className="network-row muted">
            <Icon name="file" size={14} />
            <code>{shortAddress(ADDRESSES.manager)}</code>
            <CopyButton text={ADDRESSES.manager} label="Sao chép địa chỉ hợp đồng" />
          </div>
        )}
      </div>
    </aside>
  )
}

function WalletMenu() {
  const web3 = useWeb3()
  const { openModal } = useUI()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const onClick = (event) => {
      if (!ref.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [open])

  if (!web3.account) {
    return (
      <Button variant="primary" icon="wallet" onClick={() => openModal('wallet')}>
        Kết nối ví
      </Button>
    )
  }

  const profile = web3.profileOf(web3.account)
  return (
    <div className="wallet" ref={ref}>
      <button type="button" className="wallet-chip" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <Avatar address={web3.account} size={30} />
        <span className="wallet-chip-text">
          <strong>{profile?.name || shortAddress(web3.account)}</strong>
          <small>{formatEth(web3.balance)} ETH</small>
        </span>
        <Icon name="chevronDown" size={16} />
      </button>
      {open && (
        <div className="menu" role="menu">
          <div className="menu-head">
            <span className="muted">{web3.walletType === 'dev' ? 'Ví thử nghiệm Hardhat' : 'MetaMask'}</span>
            <span className="menu-address">
              <code>{shortAddress(web3.account, 10, 8)}</code>
              <CopyButton text={web3.account} label="Sao chép địa chỉ" />
            </span>
            <span className="menu-roles">
              {web3.isAdmin && <Badge tone="danger" icon="shield">Admin</Badge>}
              {web3.isBanned && <Badge tone="danger" icon="ban">Bị khóa</Badge>}
            </span>
          </div>
          {!web3.isAdmin && (
            <button type="button" className="menu-item" onClick={() => { setOpen(false); openModal('profile') }}>
              <Icon name="user" size={16} /> Hồ sơ tác giả
            </button>
          )}
          <button type="button" className="menu-item" onClick={() => { setOpen(false); openModal('wallet') }}>
            <Icon name="refresh" size={16} /> Đổi ví / tài khoản
          </button>
          <button type="button" className="menu-item is-danger" onClick={() => { setOpen(false); web3.disconnect() }}>
            <Icon name="logout" size={16} /> Ngắt kết nối
          </button>
        </div>
      )}
    </div>
  )
}

function Banners() {
  const web3 = useWeb3()
  const { navigate } = useUI()
  const myFlagged = web3.account && !web3.isAdmin
    ? web3.works.filter((w) => sameAddress(w.owner, web3.account) && w.flagCount > 0 && w.appealStatus === APPEAL.NONE)
    : []

  return (
    <div className="banners">
      {web3.wrongNetwork && (
        <Notice
          tone="warning"
          title="Ví đang ở sai mạng"
          action={<Button size="sm" variant="primary" onClick={web3.switchNetwork}>Chuyển sang {CHAIN_NAME}</Button>}
        >
          Ứng dụng chạy trên {CHAIN_NAME} (chain {CHAIN_ID}). Bạn vẫn xem được dữ liệu nhưng chưa thể gửi giao dịch.
        </Notice>
      )}
      {web3.paused && (
        <Notice tone="danger" icon="pause" title="Hệ thống đang tạm dừng khẩn cấp">
          Đăng ký, thuê, mua bán, đấu giá và báo cáo đang bị khóa. Bạn vẫn rút được tiền ký quỹ và tiền đấu giá.
        </Notice>
      )}
      {web3.isBanned && (
        <Notice tone="danger" icon="ban" title="Tài khoản của bạn đã bị Admin khóa">
          Bạn không thể đăng ký, thuê, mua, trả giá hoặc báo cáo. Tiền ký quỹ vẫn rút được.
        </Notice>
      )}
      {web3.isPendingAdmin && (
        <Notice
          tone="info"
          icon="shield"
          title="Bạn được đề cử làm Admin mới"
          action={
            <Button
              size="sm"
              variant="primary"
              disabled={web3.busy}
              onClick={() => web3.send('Nhận quyền Admin', (c) => c.manager.acceptAdmin(), 'Bạn đã trở thành Admin')}
            >
              Nhận quyền quản trị
            </Button>
          }
        >
          Admin hiện tại đã đề cử ví này. Xác nhận để hoàn tất chuyển quyền (bước 2/2).
        </Notice>
      )}
      {myFlagged.length > 0 && (
        <Notice
          tone="warning"
          icon="flag"
          title={`${myFlagged.length} tác phẩm của bạn đang bị báo cáo vi phạm`}
          action={<Button size="sm" onClick={() => navigate('library')}>Xem và kháng nghị</Button>}
        >
          Giao dịch với các tác phẩm này tạm ngưng cho tới khi Admin xét duyệt.
        </Notice>
      )}
      {web3.pendingReturns > 0n && (
        <Notice
          tone="success"
          icon="coins"
          title={`Bạn có ${formatEth(web3.pendingReturns)} ETH chờ rút từ sàn đấu giá`}
          action={
            <Button
              size="sm"
              variant="primary"
              disabled={web3.busy}
              onClick={() => web3.send('Rút tiền đấu giá', (c) => c.auction.withdraw(), 'Đã rút tiền về ví')}
            >
              Rút về ví
            </Button>
          }
        >
          Tiền đặt giá đã bị vượt hoặc được hoàn lại.
        </Notice>
      )}
    </div>
  )
}

export function Toasts() {
  const { toasts, dismissToast } = useUI()
  const iconOf = { success: 'checkCircle', error: 'alertCircle', info: 'info' }
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.type}`}>
          {t.type === 'loading' ? <span className="spinner" /> : <Icon name={iconOf[t.type] || 'info'} size={18} />}
          <div className="toast-body">
            <strong>{t.message}</strong>
            {t.detail && <span>{t.detail}</span>}
          </div>
          {t.type !== 'loading' && <IconButton icon="x" label="Đóng" size={14} className="icon-btn-sm" onClick={() => dismissToast(t.id)} />}
        </div>
      ))}
    </div>
  )
}

export function ConfirmDialog() {
  const { confirmState, resolveConfirm } = useUI()
  if (!confirmState) return null
  return (
    <Modal
      size="sm"
      title={confirmState.title}
      tone={confirmState.danger ? 'danger' : undefined}
      onClose={() => resolveConfirm(false)}
      footer={
        <>
          <Button onClick={() => resolveConfirm(false)}>Hủy</Button>
          <Button variant={confirmState.danger ? 'danger' : 'primary'} onClick={() => resolveConfirm(true)}>
            {confirmState.confirmLabel || 'Xác nhận'}
          </Button>
        </>
      }
    >
      <p className="confirm-text">{confirmState.message}</p>
      {confirmState.details && (
        <dl className="kv">
          {confirmState.details.map(([key, value]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </Modal>
  )
}

function SetupScreen({ status }) {
  const offline = status === 'offline'
  return (
    <div className="setup">
      <span className="empty-icon">
        <Icon name={offline ? 'alertCircle' : 'box'} size={28} />
      </span>
      <h2>{offline ? 'Không kết nối được tới nút blockchain' : 'Chưa tìm thấy hợp đồng trên mạng này'}</h2>
      <p>
        {offline
          ? 'Hãy khởi động nút Hardhat local rồi trang sẽ tự kết nối lại.'
          : 'Nút blockchain đang chạy nhưng hợp đồng chưa được triển khai (hoặc nút vừa khởi động lại).'}
      </p>
      <ol className="setup-steps">
        <li>
          <span>Mở terminal ở thư mục gốc dự án, chạy nút local</span>
          <code>npm run node</code>
        </li>
        <li>
          <span>Triển khai hợp đồng và đồng bộ ABI sang giao diện</span>
          <code>npm run deploy:local</code>
        </li>
        <li>
          <span>(Tùy chọn) Tạo dữ liệu demo</span>
          <code>npm run seed</code>
        </li>
      </ol>
    </div>
  )
}

const TITLES = {
  market: 'Sàn bản quyền',
  auctions: 'Đấu giá',
  verify: 'Xác thực bản quyền',
  activity: 'Nhật ký on-chain',
  register: 'Đăng ký tác phẩm',
  library: 'Tài sản của tôi',
  dashboard: 'Thống kê doanh thu',
  admin: 'Quản trị · Tổng quan',
  'admin-disputes': 'Quản trị · Tranh chấp',
  'admin-works': 'Quản trị · Tác phẩm',
  'admin-users': 'Quản trị · Người dùng',
  'admin-auctions': 'Quản trị · Đấu giá',
  'admin-finance': 'Quản trị · Tài chính',
  'admin-audit': 'Quản trị · Nhật ký',
  'admin-storage': 'Quản trị · Kho file',
  'admin-settings': 'Quản trị · Cấu hình & quỹ',
}

export default function Shell({ children }) {
  const { route, theme, toggleTheme } = useUI()
  const web3 = useWeb3()
  const [menuOpen, setMenuOpen] = useState(false)
  const blocked = web3.status === 'offline' || web3.status === 'not-deployed'

  return (
    <div className="shell">
      <Sidebar open={menuOpen} onNavigate={() => setMenuOpen(false)} />
      {menuOpen && <div className="sidebar-backdrop" onClick={() => setMenuOpen(false)} />}

      <div className="main">
        <header className="topbar">
          <IconButton icon="menu" label="Mở menu" className="menu-toggle" onClick={() => setMenuOpen(true)} />
          <div className="topbar-title">{TITLES[web3.isAdmin && !route.startsWith('admin') ? 'admin' : route]}</div>
          <div className="topbar-actions">
            <IconButton icon="refresh" label="Tải lại dữ liệu" onClick={web3.refresh} />
            <IconButton icon={theme === 'dark' ? 'sun' : 'moon'} label="Đổi giao diện sáng / tối" onClick={toggleTheme} />
            <WalletMenu />
          </div>
        </header>

        <main className="content">
          {blocked ? (
            <SetupScreen status={web3.status} />
          ) : (
            <>
              <Banners />
              {children}
            </>
          )}
        </main>
      </div>
    </div>
  )
}
