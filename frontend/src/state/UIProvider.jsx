import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { UIContext } from './contexts.js'

const ROUTES = [
  'market', 'auctions', 'verify', 'activity', 'register', 'library', 'dashboard',
  'admin', 'admin-disputes', 'admin-works', 'admin-users', 'admin-auctions', 'admin-finance', 'admin-audit', 'admin-storage', 'admin-settings',
]

const readRoute = () => {
  const name = window.location.hash.replace(/^#\/?/, '').split('?')[0]
  return ROUTES.includes(name) ? name : 'market'
}

const readFavorites = () => {
  try {
    return JSON.parse(localStorage.getItem('nexus.favorites') || '[]')
  } catch {
    return []
  }
}

let toastSeq = 0

export default function UIProvider({ children }) {
  const [route, setRoute] = useState(readRoute)
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'dark')
  const [toasts, setToasts] = useState([])
  const [confirmState, setConfirmState] = useState(null)
  const [detailId, setDetailId] = useState(null)
  const [modal, setModal] = useState(null)
  const [favorites, setFavorites] = useState(readFavorites)
  const timers = useRef(new Map())

  useEffect(() => {
    const onHashChange = () => setRoute(readRoute())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const navigate = useCallback((name) => {
    window.location.hash = `#/${name}`
    window.scrollTo({ top: 0 })
  }, [])

  const toggleTheme = useCallback(() => {
    setTheme((current) => {
      const next = current === 'dark' ? 'light' : 'dark'
      document.documentElement.dataset.theme = next
      try { localStorage.setItem('nexus.theme', next) } catch { /* không lưu được cũng không sao */ }
      return next
    })
  }, [])

  const dismissToast = useCallback((id) => {
    clearTimeout(timers.current.get(id))
    timers.current.delete(id)
    setToasts((list) => list.filter((t) => t.id !== id))
  }, [])

  /** Hiện thông báo; truyền lại `id` để cập nhật một thông báo đang hiện (ví dụ: đang gửi → thành công). */
  const toast = useCallback((type, message, options = {}) => {
    const id = options.id ?? ++toastSeq
    const entry = { id, type, message, detail: options.detail }
    setToasts((list) => (list.some((t) => t.id === id) ? list.map((t) => (t.id === id ? entry : t)) : [...list, entry]))
    clearTimeout(timers.current.get(id))
    if (type !== 'loading') {
      const duration = options.duration ?? (type === 'error' ? 7000 : 4500)
      timers.current.set(id, setTimeout(() => dismissToast(id), duration))
    }
    return id
  }, [dismissToast])

  /** Hộp xác nhận dạng Promise: `if (await confirm({...})) ...` */
  const confirm = useCallback((options) => new Promise((resolve) => {
    setConfirmState({ ...options, resolve })
  }), [])

  const resolveConfirm = useCallback((answer) => {
    setConfirmState((current) => {
      current?.resolve(answer)
      return null
    })
  }, [])

  const toggleFavorite = useCallback((id) => {
    setFavorites((list) => {
      const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
      try { localStorage.setItem('nexus.favorites', JSON.stringify(next)) } catch { /* bỏ qua */ }
      return next
    })
  }, [])

  const openWork = useCallback((id) => setDetailId(id), [])
  const closeWork = useCallback(() => setDetailId(null), [])
  const openModal = useCallback((type, props = {}) => setModal({ type, props }), [])
  const closeModal = useCallback(() => setModal(null), [])

  const value = useMemo(() => ({
    route, navigate, theme, toggleTheme,
    toasts, toast, dismissToast,
    confirm, confirmState, resolveConfirm,
    detailId, openWork, closeWork,
    modal, openModal, closeModal,
    favorites, toggleFavorite,
  }), [route, navigate, theme, toggleTheme, toasts, toast, dismissToast, confirm, confirmState, resolveConfirm,
    detailId, openWork, closeWork, modal, openModal, closeModal, favorites, toggleFavorite])

  return <UIContext.Provider value={value}>{children}</UIContext.Provider>
}
