// Blockchain cục bộ có lưu dữ liệu: Anvil ghi trạng thái ra .chain/state.json và nạp lại ở lần chạy sau.
// Dùng: npm run node            (thêm `-- --reset-data` để xóa dữ liệu, làm lại từ đầu)
import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA_DIR = path.join(ROOT, '.chain')
const STATE = path.join(DATA_DIR, 'state.json')
const BACKUP = path.join(DATA_DIR, 'state.backup.json')

/** Bản chạy cho Windows cài qua npm; hệ điều hành khác dùng `anvil` cài bằng Foundry. */
function anvilPath() {
  if (process.platform !== 'win32') return 'anvil'
  try {
    const manifest = createRequire(import.meta.url).resolve('@foundry-rs/anvil-win32-amd64/package.json')
    return path.join(path.dirname(manifest), 'bin', 'anvil.exe')
  } catch {
    console.error('[nexus] Chưa cài Anvil. Hãy chạy "npm install" ở thư mục gốc rồi thử lại.')
    process.exit(1)
  }
}

const isValidJson = (file) => {
  try {
    JSON.parse(readFileSync(file, 'utf8'))
    return true
  } catch {
    return false
  }
}

mkdirSync(DATA_DIR, { recursive: true })
if (process.argv.includes('--reset-data')) {
  rmSync(STATE, { force: true })
  rmSync(BACKUP, { force: true })
  console.log('[nexus] Đã xóa dữ liệu blockchain cũ.')
}

// Tắt máy đúng lúc đang ghi có thể làm hỏng file: giữ một bản dự phòng của lần chạy trước
if (existsSync(STATE) && isValidJson(STATE)) {
  copyFileSync(STATE, BACKUP)
} else if (existsSync(BACKUP)) {
  console.warn('[nexus] File dữ liệu thiếu hoặc hỏng, khôi phục từ bản dự phòng.')
  copyFileSync(BACKUP, STATE)
}

// Ghi định kỳ vì đóng cửa sổ trên Windows sẽ tắt ngang, Anvil không kịp ghi lúc thoát
const anvil = spawn(anvilPath(), ['--chain-id', '31337', '--state', STATE, '--state-interval', '2'], { stdio: 'inherit' })
anvil.on('error', (error) => {
  console.error(`[nexus] Không chạy được Anvil: ${error.message}`)
  process.exit(1)
})
anvil.on('exit', (code) => process.exit(code ?? 0))
process.on('SIGINT', () => { /* chờ Anvil ghi dữ liệu rồi tự thoát */ })
