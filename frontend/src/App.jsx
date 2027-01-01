import ModalHost from './components/modals.jsx'
import { PreviewSync } from './components/Preview.jsx'
import Shell, { ConfirmDialog, Toasts } from './components/Shell.jsx'
import WorkDetail from './components/WorkDetail.jsx'
import Activity from './pages/Activity.jsx'
import Admin from './pages/Admin.jsx'
import Auctions from './pages/Auctions.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Library from './pages/Library.jsx'
import Marketplace from './pages/Marketplace.jsx'
import Register from './pages/Register.jsx'
import Verify from './pages/Verify.jsx'
import UIProvider from './state/UIProvider.jsx'
import Web3Provider from './state/Web3Provider.jsx'
import { useEffect } from 'react'
import { useUI, useWeb3 } from './state/contexts.js'

const PAGES = {
  market: Marketplace,
  auctions: Auctions,
  verify: Verify,
  activity: Activity,
  register: Register,
  library: Library,
  dashboard: Dashboard,
}

function Router() {
  const { route, navigate } = useUI()
  const { isAdmin } = useWeb3()
  const adminRoute = route.startsWith('admin')
  // Admin chỉ quản trị hệ thống: mọi đường dẫn của người dùng thường đều đưa về khu quản trị
  const misplaced = isAdmin && !adminRoute
  useEffect(() => {
    if (misplaced) navigate('admin')
  }, [misplaced, navigate])

  if (isAdmin || adminRoute) return <Admin />
  const Page = PAGES[route] || Marketplace
  return <Page />
}

export default function App() {
  return (
    <UIProvider>
      <Web3Provider>
        <PreviewSync />
        <Shell>
          <Router />
        </Shell>
        {/* Thứ tự xếp lớp: chi tiết tác phẩm → cửa sổ chức năng → hộp xác nhận → thông báo */}
        <WorkDetail />
        <ModalHost />
        <ConfirmDialog />
        <Toasts />
      </Web3Provider>
    </UIProvider>
  )
}
