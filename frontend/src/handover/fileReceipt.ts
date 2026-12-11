import type { LayoutSnapshot } from '@/domain/layout'

export type ReceiptDocument = {
  materialTitle: string
  body: string
  revision: number
  receivedAt: string
  layout?: LayoutSnapshot
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function readSnapshot(value: unknown): LayoutSnapshot | undefined {
  if (value === undefined) return undefined
  // 回执来自本地下载文件：确认是带 html 与 rules 的对象后整体采用，作为冻结快照不做二次改写。
  if (!record(value) || typeof value.html !== 'string' || !Array.isArray(value.rules)) {
    throw new Error('回执中的版式快照无法识别')
  }
  return value as unknown as LayoutSnapshot
}

export async function readReceipt(file: File): Promise<ReceiptDocument> {
  if (file.size > 1024 * 1024) throw new Error('回执文件不能超过 1 MiB')
  let value: unknown
  try { value = JSON.parse(await file.text()) }
  catch { throw new Error('回执文件内容无法读取为 JSON') }
  if (!record(value) || value.version !== 1 || !record(value.receipt)) throw new Error('未识别的回执格式')
  const { materialTitle, body, revision, receivedAt, layout } = value.receipt
  if (typeof materialTitle !== 'string' || !materialTitle.trim() || materialTitle.length > 80
      || typeof body !== 'string' || !body.trim() || body.length > 60000
      || typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1
      || typeof receivedAt !== 'string' || !Number.isFinite(Date.parse(receivedAt))) {
    throw new Error('回执缺少有效标题、正文、版本或领取时间')
  }
  return { materialTitle, body, revision, receivedAt, layout: readSnapshot(layout) }
}
