import { listRows } from '@/data/local-store'

/**
 * 版式核看领域逻辑。
 *
 * 白名单许可按「稿件标识」隔离：只有本稿件下已确认的白名单项才能形成浏览器元素，
 * 别的稿件获准的标签不影响本稿。未获准的标签只剥除标签本身，其中的词语仍然可读。
 */

export interface LayoutRule {
  tag: string
  attrs: string[]
}

export interface StrippedElement {
  tag: string
  reason: string
  textKept: boolean
}

export interface StrippedAttribute {
  tag: string
  attr: string
  reason: string
}

export interface LayoutBuild {
  draft: string
  /** 按本稿已确认白名单净化后、可直接渲染的版式 HTML */
  html: string
  /** 剥除未获准标签后仍可阅读的词语 */
  text: string
  /** 本次实际采用的规则（该稿已确认白名单的快照口径） */
  rules: LayoutRule[]
  retainedTags: string[]
  strippedElements: StrippedElement[]
  strippedAttributes: StrippedAttribute[]
  /** 完整版式：所有出现过的元素与属性都实际获准，没有剥除项 */
  complete: boolean
  builtAt: string
}

export interface LayoutSnapshot extends LayoutBuild {
  source: { module: string; row: number }
  /** 原始输入 */
  input: string
  /** 登记的净化结果 */
  registeredResult: string
  frozenAt: string
}

export type RuleState = '有效' | '已撤回' | '许可收窄'

export interface RuleEvaluation {
  rule: LayoutRule
  state: RuleState
  missingAttrs: string[]
  note: string
}

export interface SnapshotEvaluation {
  draft: string
  rules: RuleEvaluation[]
  /** 核发之后新增的许可：只作提示，不会并入已冻结的发布副本 */
  newPermissions: LayoutRule[]
  hasConflict: boolean
  checkedAt: string
}

const DANGEROUS_PROTOCOL = /^\s*(?:javascript|vbscript|data)\s*:/i

/** 读取某份稿件当前已确认的白名单许可，严格按稿件标识隔离。 */
export function draftRules(draft: string): LayoutRule[] {
  const key = draft.trim()
  if (!key) return []
  return listRows('whitelist')
    .filter((row) => row.status === '已确认' && String(row['稿件标识'] ?? '').trim() === key)
    .map((row) => ({
      tag: String(row['标签名称'] ?? '').trim().toLowerCase(),
      attrs: String(row['允许属性'] ?? '')
        .split(',')
        .map((attr) => attr.trim().toLowerCase())
        .filter(Boolean),
    }))
    .filter((rule) => rule.tag)
}

/** 某份稿件的全部白名单登记（含待确认、已撤回），供核看页说明许可来源。 */
export function draftWhitelistRows(draft: string) {
  const key = draft.trim()
  if (!key) return []
  return listRows('whitelist').filter((row) => String(row['稿件标识'] ?? '').trim() === key)
}

function attrAllowed(attr: string, rule: LayoutRule): boolean {
  const name = attr.toLowerCase()
  return rule.attrs.some((allowed) =>
    allowed.endsWith('*') ? name.startsWith(allowed.slice(0, -1)) : name === allowed,
  )
}

/**
 * 按本稿已确认白名单构建可渲染版式。
 * - 获准标签保留为真实浏览器元素，未获准标签剥除但保留其子节点（词语可读）；
 * - 未获准属性、不安全协议属性一律移除；
 * - 注释等非文本、非元素节点丢弃。
 */
export function buildLayout(htmlText: string, draft: string): LayoutBuild {
  const rules = draftRules(draft)
  const doc = new DOMParser().parseFromString(`<body>${htmlText}</body>`, 'text/html')
  const body = doc.body
  const strippedElements: StrippedElement[] = []
  const strippedAttributes: StrippedAttribute[] = []
  const retainedTags: string[] = []

  function process(node: Node): Node | Node[] {
    if (node.nodeType === Node.TEXT_NODE) return node
    if (node.nodeType !== Node.ELEMENT_NODE) return []
    const el = node as Element
    const tag = el.localName.toLowerCase()

    for (const child of Array.from(el.childNodes)) {
      const outcome = process(child)
      if (Array.isArray(outcome)) child.replaceWith(...outcome)
    }

    const rule = rules.find((item) => item.tag === tag)
    if (!rule) {
      strippedElements.push({ tag, reason: '该稿件没有已确认的标签许可', textKept: true })
      return Array.from(el.childNodes)
    }

    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase()
      if (!attrAllowed(name, rule)) {
        strippedAttributes.push({ tag, attr: name, reason: '不在该标签的允许属性内' })
        el.removeAttribute(attr.name)
        continue
      }
      if ((name === 'href' || name === 'src') && DANGEROUS_PROTOCOL.test(attr.value)) {
        strippedAttributes.push({ tag, attr: name, reason: '属性值含不安全协议' })
        el.removeAttribute(attr.name)
      }
    }
    retainedTags.push(tag)
    return el
  }

  for (const child of Array.from(body.childNodes)) {
    const outcome = process(child)
    if (Array.isArray(outcome)) child.replaceWith(...outcome)
  }

  return {
    draft: draft.trim(),
    html: body.innerHTML,
    text: body.textContent ?? '',
    rules,
    retainedTags: Array.from(new Set(retainedTags)),
    strippedElements,
    strippedAttributes,
    complete: strippedElements.length === 0 && strippedAttributes.length === 0,
    builtAt: new Date().toISOString(),
  }
}

/** 以净化记录为来源，生成核发时冻结的版式快照。 */
export function sanitizeSnapshot(rowId: number): LayoutSnapshot {
  const row = listRows('sanitize').find((item) => Number(item.id) === rowId)
  if (!row) throw new Error('来源净化记录不存在，无法核看版式')
  const draft = String(row['稿件标识'] ?? '').trim()
  const registeredResult = String(row['净化结果'] ?? '')
  const build = buildLayout(registeredResult, draft)
  return {
    ...build,
    source: { module: 'sanitize', row: rowId },
    input: String(row['输入片段'] ?? ''),
    registeredResult,
    frozenAt: new Date().toISOString(),
  }
}

/**
 * 把冻结快照里的规则与该稿件当前的白名单状态逐项对照。
 * 只用于提示凭据有效范围的变化，不改变快照本身。
 */
export function evaluateSnapshot(snapshot: LayoutSnapshot): SnapshotEvaluation {
  const current = draftRules(snapshot.draft)
  const rules: RuleEvaluation[] = snapshot.rules.map((rule) => {
    const live = current.find((item) => item.tag === rule.tag)
    if (!live) {
      return { rule, state: '已撤回', missingAttrs: [], note: '当前稿件已无此标签的确认许可' }
    }
    const missingAttrs = rule.attrs.filter((attr) => !attrAllowed(attr, live))
    if (missingAttrs.length) {
      return { rule, state: '许可收窄', missingAttrs, note: '现行许可不再覆盖冻结时的属性' }
    }
    return { rule, state: '有效', missingAttrs: [], note: '冻结规则与现行确认一致' }
  })
  const frozenTags = new Set(snapshot.rules.map((rule) => rule.tag))
  const newPermissions = current.filter((rule) => !frozenTags.has(rule.tag))
  return {
    draft: snapshot.draft,
    rules,
    newPermissions,
    hasConflict: rules.some((item) => item.state !== '有效'),
    checkedAt: new Date().toISOString(),
  }
}
