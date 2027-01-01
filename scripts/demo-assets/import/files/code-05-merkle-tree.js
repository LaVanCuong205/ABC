const encoder = new TextEncoder()

async function sha256(bytes) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
}

const concat = (a, b) => {
  const out = new Uint8Array(a.length + b.length)
  out.set(a)
  out.set(b, a.length)
  return out
}

/** Dựng toàn bộ các tầng của cây; tầng 0 là lá, tầng cuối là gốc. */
export async function buildTree(values) {
  if (values.length === 0) throw new Error('Cần ít nhất một lá')
  let level = await Promise.all(values.map((value) => sha256(encoder.encode(value))))
  const levels = [level]
  while (level.length > 1) {
    const next = []
    for (let i = 0; i < level.length; i += 2) {
      // Số lá lẻ: nhân đôi nút cuối
      next.push(await sha256(concat(level[i], level[i + 1] ?? level[i])))
    }
    level = next
    levels.push(level)
  }
  return levels
}

/** Bằng chứng cho lá thứ `index`: danh sách nút anh em từ lá lên gốc. */
export function proofFor(levels, index) {
  const proof = []
  for (let depth = 0; depth < levels.length - 1; depth++) {
    const level = levels[depth]
    const sibling = index % 2 === 0 ? index + 1 : index - 1
    proof.push({ hash: level[sibling] ?? level[index], left: index % 2 === 1 })
    index = Math.floor(index / 2)
  }
  return proof
}

export async function verify(value, proof, root) {
  let hash = await sha256(encoder.encode(value))
  for (const step of proof) {
    hash = await sha256(step.left ? concat(step.hash, hash) : concat(hash, step.hash))
  }
  return hash.every((byte, i) => byte === root[i])
}
