import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ethers } from 'ethers'
import { CHAIN_ID, CHAIN_NAME, IS_LOCAL_CHAIN, RPC_URL } from '../lib/config.js'
import { EMPTY_SNAPSHOT, contractsFor, loadSnapshot, readProvider } from '../lib/chain.js'
import { describeError } from '../lib/errors.js'
import { lower, sameAddress, shortAddress, shortHash } from '../lib/format.js'
import { Web3Context, useUI } from './contexts.js'

const WALLET_KEY = 'nexus.wallet'
const POLL_MS = 4000

const saveWallet = (wallet) => {
  try {
    if (wallet) localStorage.setItem(WALLET_KEY, JSON.stringify(wallet))
    else localStorage.removeItem(WALLET_KEY)
  } catch { /* bỏ qua */ }
}

const readSavedWallet = () => {
  try {
    return JSON.parse(localStorage.getItem(WALLET_KEY) || 'null')
  } catch {
    return null
  }
}

export default function Web3Provider({ children }) {
  const { toast } = useUI()
  const [wallet, setWallet] = useState({ type: null, account: '' })
  const [walletChainId, setWalletChainId] = useState(null)
  const [devAccounts, setDevAccounts] = useState([])
  const [snapshot, setSnapshot] = useState(EMPTY_SNAPSHOT)
  const [busy, setBusy] = useState(false)

  const accountRef = useRef('')
  const loadSeq = useRef(0)
  const lastBlock = useRef(-1)

  // ------------------------------------------------------------------ dữ liệu
  const refresh = useCallback(async () => {
    const seq = ++loadSeq.current
    try {
      const next = await loadSnapshot(accountRef.current)
      if (seq !== loadSeq.current) return // đã có lượt tải mới hơn
      lastBlock.current = next.blockNumber ?? -1
      setSnapshot(next.status === 'ready' ? next : { ...EMPTY_SNAPSHOT, status: next.status })
    } catch (error) {
      if (seq !== loadSeq.current) return
      console.error('Không đọc được dữ liệu blockchain:', error)
      setSnapshot((current) => ({ ...current, status: 'offline' }))
    }
  }, [])

  const applyWallet = useCallback((next) => {
    accountRef.current = next.account
    setWallet(next)
    saveWallet(next.account ? next : null)
    refresh()
  }, [refresh])

  // Tải lần đầu, khôi phục ví đã kết nối và dò khối mới định kỳ
  useEffect(() => {
    let cancelled = false

    const restore = async () => {
      let accounts = []
      if (IS_LOCAL_CHAIN) {
        accounts = await readProvider.send('eth_accounts', []).catch(() => [])
        if (!cancelled) setDevAccounts(accounts)
      }
      const saved = readSavedWallet()
      if (cancelled) return
      if (saved?.type === 'dev' && accounts.some((a) => sameAddress(a, saved.account))) {
        return applyWallet({ type: 'dev', account: ethers.getAddress(saved.account) })
      }
      if (saved?.type === 'metamask' && window.ethereum) {
        const authorized = await window.ethereum.request({ method: 'eth_accounts' }).catch(() => [])
        if (cancelled) return
        if (authorized.length > 0) {
          const chainHex = await window.ethereum.request({ method: 'eth_chainId' }).catch(() => null)
          if (chainHex) setWalletChainId(Number(chainHex))
          return applyWallet({ type: 'metamask', account: ethers.getAddress(authorized[0]) })
        }
      }
      refresh()
    }
    restore()

    const timer = setInterval(async () => {
      try {
        const block = await readProvider.getBlockNumber()
        if (block !== lastBlock.current) refresh()
      } catch {
        setSnapshot((current) => (current.status === 'offline' ? current : { ...current, status: 'offline' }))
        lastBlock.current = -1
      }
    }, POLL_MS)

    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [applyWallet, refresh])

  // Theo dõi MetaMask đổi tài khoản / đổi mạng
  useEffect(() => {
    const provider = window.ethereum
    if (!provider?.on || wallet.type !== 'metamask') return undefined

    const onAccounts = (accounts) => {
      if (accounts.length === 0) applyWallet({ type: null, account: '' })
      else applyWallet({ type: 'metamask', account: ethers.getAddress(accounts[0]) })
    }
    const onChain = (chainHex) => setWalletChainId(Number(chainHex))

    provider.on('accountsChanged', onAccounts)
    provider.on('chainChanged', onChain)
    return () => {
      provider.removeListener?.('accountsChanged', onAccounts)
      provider.removeListener?.('chainChanged', onChain)
    }
  }, [wallet.type, applyWallet])

  // ---------------------------------------------------------------------- ví
  const connectMetaMask = useCallback(async () => {
    if (!window.ethereum) {
      toast('error', 'Chưa cài MetaMask', { detail: 'Cài tiện ích MetaMask rồi tải lại trang, hoặc dùng ví thử nghiệm Hardhat.' })
      return false
    }
    try {
      const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' })
      const chainHex = await window.ethereum.request({ method: 'eth_chainId' })
      setWalletChainId(Number(chainHex))
      applyWallet({ type: 'metamask', account: ethers.getAddress(accounts[0]) })
      toast('success', 'Đã kết nối ví MetaMask')
      return true
    } catch (error) {
      toast('error', 'Không kết nối được ví', { detail: describeError(error) })
      return false
    }
  }, [applyWallet, toast])

  const connectDev = useCallback((account) => {
    applyWallet({ type: 'dev', account: ethers.getAddress(account) })
  }, [applyWallet])

  const disconnect = useCallback(() => {
    applyWallet({ type: null, account: '' })
  }, [applyWallet])

  /** Yêu cầu MetaMask chuyển sang đúng mạng của ứng dụng (tự thêm mạng nếu chưa có). */
  const switchNetwork = useCallback(async () => {
    const chainIdHex = ethers.toQuantity(CHAIN_ID)
    try {
      await window.ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: chainIdHex }] })
    } catch (error) {
      if (error?.code !== 4902) {
        toast('error', 'Không chuyển được mạng', { detail: describeError(error) })
        return
      }
      try {
        await window.ethereum.request({
          method: 'wallet_addEthereumChain',
          params: [{
            chainId: chainIdHex,
            chainName: CHAIN_NAME,
            rpcUrls: [RPC_URL],
            nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
          }],
        })
      } catch (addError) {
        toast('error', 'Không thêm được mạng', { detail: describeError(addError) })
      }
    }
  }, [toast])

  const wrongNetwork = wallet.type === 'metamask' && walletChainId !== null && walletChainId !== CHAIN_ID

  const getSigner = useCallback(async () => {
    if (!wallet.account) throw new Error('Hãy kết nối ví trước.')
    if (wallet.type === 'dev') return readProvider.getSigner(wallet.account)

    const browserProvider = new ethers.BrowserProvider(window.ethereum)
    const network = await browserProvider.getNetwork()
    if (Number(network.chainId) !== CHAIN_ID) {
      setWalletChainId(Number(network.chainId))
      throw new Error(`Ví đang ở sai mạng. Hãy chuyển sang ${CHAIN_NAME} (chain ${CHAIN_ID}).`)
    }
    const signer = await browserProvider.getSigner()
    if (!sameAddress(await signer.getAddress(), wallet.account)) {
      throw new Error('Tài khoản trong ví vừa thay đổi. Hãy thử lại.')
    }
    return signer
  }, [wallet])

  const signMessage = useCallback(async (message) => (await getSigner()).signMessage(message), [getSigner])

  // -------------------------------------------------------------- giao dịch
  /**
   * Gửi một giao dịch và báo tiến trình bằng thông báo.
   * @param {string} label  mô tả ngắn, ví dụ "Thuê tác phẩm"
   * @param {(contracts) => Promise<TransactionResponse>} action
   * @returns {Promise<boolean>} true nếu giao dịch được ghi nhận thành công
   */
  const send = useCallback(async (label, action, successMessage) => {
    if (!wallet.account) {
      toast('info', 'Hãy kết nối ví để thực hiện thao tác này')
      return false
    }
    setBusy(true)
    const id = toast('loading', label, { detail: 'Chờ xác nhận trong ví…' })
    try {
      const signer = await getSigner()
      const tx = await action(contractsFor(signer))
      toast('loading', label, { id, detail: `Đang ghi lên blockchain · ${shortHash(tx.hash)}` })
      const receipt = await tx.wait()
      if (receipt?.status === 0) throw new Error('Giao dịch bị hoàn tác.')
      await refresh()
      toast('success', successMessage || `${label} thành công`, { id, detail: `Giao dịch ${shortHash(tx.hash)}` })
      return true
    } catch (error) {
      console.error(label, error)
      toast('error', `${label} thất bại`, { id, detail: describeError(error) })
      return false
    } finally {
      setBusy(false)
    }
  }, [wallet.account, getSigner, refresh, toast])

  /**
   * Gửi một giao dịch "thầm lặng" cho thao tác hàng loạt: không hiện thông báo, không tải lại dữ liệu.
   * Ném lỗi nếu giao dịch thất bại; nơi gọi tự báo tiến trình và gọi `refresh` khi xong cả lô.
   */
  const transact = useCallback(async (action) => {
    setBusy(true)
    try {
      const signer = await getSigner()
      const tx = await action(contractsFor(signer))
      const receipt = await tx.wait()
      if (receipt?.status === 0) throw new Error('Giao dịch bị hoàn tác.')
      return tx.hash
    } finally {
      setBusy(false)
    }
  }, [getSigner])

  // ------------------------------------------------------------ dẫn xuất
  const value = useMemo(() => {
    const account = wallet.account
    const worksById = Object.fromEntries(snapshot.works.map((w) => [w.id, w]))
    const userStates = snapshot.user && sameAddress(snapshot.user.account, account) ? snapshot.user.states : []

    return {
      ...snapshot,
      worksById,
      account,
      walletType: wallet.type,
      devAccounts,
      wrongNetwork,
      busy,
      balance: snapshot.user?.balance ?? 0n,
      pendingReturns: snapshot.user?.pendingReturns ?? 0n,
      isBanned: Boolean(snapshot.user?.banned),
      /** Ví đã cấp quyền cho sàn đấu giá chuyển NFT khi chốt phiên hay chưa. */
      auctionApproved: Boolean(snapshot.user?.auctionApproved),
      isAdmin: sameAddress(account, snapshot.admin),
      isPendingAdmin: sameAddress(account, snapshot.pendingAdmin),
      hasMetaMask: typeof window !== 'undefined' && Boolean(window.ethereum),
      /** Trạng thái của ví hiện tại với một tác phẩm (quyền thuê, đã báo cáo, đã đánh giá...). */
      userState: (tokenId) => userStates[tokenId] || null,
      /** Tên hiển thị: tên trong hồ sơ nếu có, không thì địa chỉ rút gọn. */
      displayName: (address) => snapshot.profiles[lower(address)]?.name || shortAddress(address),
      profileOf: (address) => snapshot.profiles[lower(address)] || null,
      connectMetaMask,
      connectDev,
      disconnect,
      switchNetwork,
      signMessage,
      send,
      transact,
      refresh,
    }
  }, [snapshot, wallet, devAccounts, wrongNetwork, busy, connectMetaMask, connectDev, disconnect, switchNetwork,
    signMessage, send, transact, refresh])

  return <Web3Context.Provider value={value}>{children}</Web3Context.Provider>
}
