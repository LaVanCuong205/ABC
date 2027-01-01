import { createContext, useContext, useEffect, useState } from 'react'

export const UIContext = createContext(null)
export const Web3Context = createContext(null)

/** Thông báo, hộp xác nhận, điều hướng, cửa sổ nổi, giao diện sáng/tối, danh sách yêu thích. */
export const useUI = () => useContext(UIContext)
/** Ví, dữ liệu on-chain và hàm gửi giao dịch. */
export const useWeb3 = () => useContext(Web3Context)

/** Đồng hồ cập nhật định kỳ, dùng cho đếm ngược. */
export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(timer)
  }, [intervalMs])
  return now
}
