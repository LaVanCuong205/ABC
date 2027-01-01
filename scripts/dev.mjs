// Chạy toàn bộ dự án bằng một lệnh: blockchain cục bộ -> triển khai -> dữ liệu demo -> giao diện.
// Dùng: node scripts/dev.mjs   (hoặc bấm đúp start.bat, hoặc `npm start`)
// Thêm --no-seed để bỏ dữ liệu demo, --no-open để không tự mở trình duyệt.
// Dữ liệu blockchain được lưu trong .chain/ ; thêm --reset-data để xóa và làm lại từ đầu.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, statfsSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const FRONTEND = path.join(ROOT, 'frontend')
const RPC = 'http://127.0.0.1:8545'
const APP_URL = 'http://localhost:5173'
const args = process.argv.slice(2)
const children = []

const log = (message) => console.log(`\n\x1b[36m[nexus]\x1b[0m ${message}`)

/** Chạy một lệnh và chờ xong; dừng toàn bộ nếu lệnh lỗi. */
function run(command, cwd = ROOT) {
  const result = spawnSync(command, { cwd, stdio: 'inherit', shell: true })
  if (result.status !== 0) {
    console.error(`\n[nexus] Lệnh thất bại: ${command}`)
    shutdown(1)
  }
}

/** Chạy một tiến trình nền (node blockchain, dev server). */
function start(command, cwd = ROOT) {
  const child = spawn(command, { cwd, stdio: 'inherit', shell: true })
  children.push(child)
  child.on('exit', (code) => {
    if (!stopping) {
      console.error(`\n[nexus] Tiến trình đã dừng (mã ${code}): ${command}`)
      shutdown(code ?? 1)
    }
  })
  return child
}

let stopping = false
function shutdown(code = 0) {
  if (stopping) return
  stopping = true
  for (const child of children) {
    if (child.exitCode !== null || !child.pid) continue
    // Trên Windows phải diệt cả cây tiến trình, nếu không node/vite con vẫn chiếm cổng
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    else child.kill('SIGTERM')
  }
  process.exit(code)
}
process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))

const hostOpen = (port, host) =>
  new Promise((resolve) => {
    const socket = net.connect({ port, host })
    socket.once('connect', () => { socket.destroy(); resolve(true) })
    socket.once('error', () => resolve(false))
  })

/** Cổng đang bị chiếm ở IPv4 hoặc IPv6 (Vite thường chỉ nghe trên ::1). */
const portOpen = async (port) => (await hostOpen(port, '127.0.0.1')) || (await hostOpen(port, '::1'))

async function rpc(method, params = []) {
  const response = await fetch(RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  return (await response.json()).result
}

async function waitForRpc() {
  for (let i = 0; i < 60; i++) {
    try {
      if (await rpc('eth_chainId')) return
    } catch { /* chưa sẵn sàng */ }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  console.error('[nexus] Blockchain cục bộ không khởi động được sau 30 giây.')
  shutdown(1)
}

/** Hợp đồng đã được triển khai trên node đang chạy chưa? */
async function alreadyDeployed() {
  try {
    const file = path.join(FRONTEND, 'src', 'contracts', 'deployments.json')
    const manager = JSON.parse(readFileSync(file, 'utf8'))['31337']?.manager
    if (!manager) return false
    const code = await rpc('eth_getCode', [manager, 'latest'])
    return Boolean(code && code !== '0x')
  } catch {
    return false
  }
}

// 0. Ổ hệ thống gần đầy thì Windows không nới được bộ nhớ ảo, Node sẽ sập với lỗi "out of memory"
try {
  const drive = `${process.env.SystemDrive || 'C:'}\\`
  const stats = statfsSync(process.platform === 'win32' ? drive : '/')
  const freeGb = (stats.bavail * stats.bsize) / 1024 ** 3
  if (freeGb < 2) {
    console.warn(`\n\x1b[33m[nexus] CẢNH BÁO: ổ hệ thống chỉ còn ${freeGb.toFixed(1)} GB trống.\x1b[0m`)
    console.warn('[nexus] Nếu gặp lỗi "out of memory", hãy giải phóng vài GB trên ổ này và đóng bớt ứng dụng rồi chạy lại.')
  }
} catch { /* không đọc được dung lượng thì bỏ qua */ }

// 1. Thư viện
// Thư mục node_modules cũ (trước khi dùng Anvil) vẫn cần cài bổ sung
const missingAnvil = process.platform === 'win32' && !existsSync(path.join(ROOT, 'node_modules', '@foundry-rs', 'anvil-win32-amd64', 'bin', 'anvil.exe'))
if (!existsSync(path.join(ROOT, 'node_modules')) || missingAnvil) {
  log('Cài thư viện cho hợp đồng (chỉ lần đầu)...')
  run('npm install')
}
if (!existsSync(path.join(FRONTEND, 'node_modules'))) {
  log('Cài thư viện cho giao diện (chỉ lần đầu)...')
  run('npm install', FRONTEND)
}

// 2. Blockchain cục bộ
const resetData = args.includes('--reset-data')
if (await portOpen(8545)) {
  if (resetData) {
    console.error('[nexus] Hãy tắt blockchain đang chạy ở cổng 8545 trước khi dùng --reset-data.')
    shutdown(1)
  }
  log('Blockchain cục bộ đang chạy sẵn ở cổng 8545, dùng lại.')
  const version = await rpc('web3_clientVersion').catch(() => '')
  if (!/anvil/i.test(version || '')) console.warn('[nexus] CẢNH BÁO: node này không phải Anvil, dữ liệu sẽ mất khi tắt nó.')
} else {
  log('Khởi động blockchain cục bộ (Anvil, có lưu dữ liệu)...')
  start(`node scripts/node.mjs${resetData ? ' --reset-data' : ''}`)
}
await waitForRpc()

// 3. Triển khai + dữ liệu demo
if (await alreadyDeployed()) {
  log('Hợp đồng đã được triển khai trên node này, bỏ qua bước triển khai.')
} else {
  log('Triển khai hợp đồng và xuất ABI sang frontend...')
  run('npm run deploy:local')
  if (!args.includes('--no-seed')) {
    log('Nạp dữ liệu demo...')
    // Dữ liệu demo chỉ là phần phụ: nếu lỗi thì vẫn chạy tiếp, không dừng cả hệ thống
    const seeded = spawnSync('npm run seed', { cwd: ROOT, stdio: 'inherit', shell: true })
    if (seeded.status !== 0) console.warn('[nexus] Bước nạp dữ liệu demo báo lỗi, bỏ qua và chạy tiếp. Có thể chạy lại sau bằng: npm run seed')
  }
}

// 4. Giao diện
/** Cổng này có đang phục vụ đúng giao diện Nexus không (hay là một dự án khác)? */
async function isOurApp(port) {
  try {
    const html = await (await fetch(`http://localhost:${port}/`, { signal: AbortSignal.timeout(3000) })).text()
    return html.includes('Nexus Copyright')
  } catch {
    return false
  }
}

let appUrl = APP_URL
if (await portOpen(5173) && (await isOurApp(5173))) {
  log(`Giao diện đang chạy sẵn tại ${appUrl}.`)
} else {
  // Cổng 5173 có thể đang bị dự án khác chiếm: tìm cổng trống kế tiếp
  let port = 5173
  while (port < 5200 && (await portOpen(port))) port++
  appUrl = `http://localhost:${port}`
  if (port !== 5173) log(`Cổng 5173 đang được chương trình khác dùng, chuyển sang cổng ${port}.`)
  log(`Khởi động giao diện tại ${appUrl} ...`)
  start(`npx vite --port ${port} --strictPort${args.includes('--no-open') ? '' : ' --open'}`, FRONTEND)
}

log(`Sẵn sàng tại ${appUrl} . Bấm "Kết nối ví" và chọn ví thử nghiệm (tài khoản #0 là Admin). Nhấn Ctrl+C để dừng tất cả.`)
if (children.length === 0) process.exit(0)
