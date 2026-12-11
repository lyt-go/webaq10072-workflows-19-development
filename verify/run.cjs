const esbuild = require('/workspace/frontend/node_modules/esbuild')
const path = require('path')

const FRONT = '/workspace/frontend/src'

;(async () => {
  const result = await esbuild.build({
    entryPoints: [path.join(__dirname, 'entry.ts')],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    alias: { '@': FRONT },
  })
  const code = result.outputFiles[0].text

  const { JSDOM } = require('jsdom')
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' })
  const { window } = dom
  globalThis.window = window
  globalThis.document = window.document
  globalThis.DOMParser = window.DOMParser
  globalThis.Node = window.Node
  globalThis.localStorage = window.localStorage
  globalThis.crypto = globalThis.crypto ?? window.crypto

  const { store, layout, ledger, fileReceipt } = await import('data:text/javascript,' + encodeURIComponent(code))

  const assert = (cond, msg) => {
    if (!cond) { console.error('✗ ' + msg); process.exitCode = 1 }
    else console.log('✓ ' + msg)
  }

  // ---------- 场景一：版式核看按本稿白名单渲染 ----------
  const sanitizeRows = store.listRows('sanitize')
  const target = sanitizeRows.find(r => String(r['稿件标识']) === 'DOC-200')
  assert(!!target, '示例数据含 DOC-200 的普通纸品目录（净化记录）')

  const built = layout.buildLayout(String(target['净化结果']), 'DOC-200')
  const rendered = new window.DOMParser().parseFromString(`<body>${built.html}</body>`, 'text/html').body
  const strongs = rendered.querySelectorAll('strong')
  assert(strongs.length === 1 && strongs[0].getAttribute('title') === '要点', '获准的 strong 形成浏览器元素且 title 生效')
  assert(rendered.querySelectorAll('p').length === 1, '获准的 p 形成浏览器元素')
  assert(rendered.querySelectorAll('span').length === 0, '同稿尚未确认的 span 不形成浏览器元素')
  assert(rendered.textContent.includes('附加说明'), 'span 标签剥除后词语仍可阅读')
  assert(built.text === '导语 重点词语附加说明', `剥标签后的可读词语正确：${built.text}`)
  assert(built.complete === false, '存在未获准项时不是完整版式')
  assert(built.rules.some(r => r.tag === 'strong') && !built.rules.some(r => r.tag === 'em'),
    '规则只取本稿已确认白名单')

  const other = layout.buildLayout('<em>别稿词</em><strong>本稿未获准加粗</strong>', 'DOC-201')
  const otherDom = new window.DOMParser().parseFromString(`<body>${other.html}</body>`, 'text/html').body
  assert(otherDom.querySelectorAll('em').length === 1 && otherDom.querySelectorAll('strong').length === 0,
    '别的稿件获准的 em 不影响 DOC-200；DOC-201 自己的 em 可用、strong 不可用')
  assert(other.text.includes('本稿未获准加粗'), '未获准标签的词语依旧可读')

  const snapshot = layout.sanitizeSnapshot(Number(target.id))
  assert(snapshot.input === String(target['输入片段']), '快照保留原始输入')
  assert(snapshot.registeredResult === String(target['净化结果']), '快照保留登记的净化结果')

  // ---------- 场景二：核发冻结、发布目录只采用冻结副本 ----------
  window.localStorage.removeItem('inject-filter-desk:handover:v1')
  const sourceRecord = ledger.listSourceRecords().find(r => r.module === 'sanitize' && r.row === Number(target.id))
  const materialId = ledger.registerMaterial('离线摘录·版式测试', '离线摘录', String(target['净化结果']),
    { module: 'sanitize', row: Number(target.id), title: sourceRecord.title, state: sourceRecord.state })
  ledger.changeRelease(materialId, 1, '已核发')
  const afterRelease = ledger.readLedger()
  const rev = afterRelease.materials[0].revisions[0]
  assert(!!rev.layout && rev.layout.html === snapshot.html, '核发时冻结实际获准版式与规则快照')
  assert(rev.layout.complete === false, '含未获准 span 的快照不是完整版式')
  assert(ledger.publicCatalog(afterRelease).every(c => c.title !== '离线摘录·版式测试'),
    '非完整版式不能进入发布目录')

  const desk = '发布值守'
  const handoverId = ledger.dispatchMaterial(materialId, 1, desk)
  ledger.receiveHandover(handoverId)
  const received = ledger.readLedger().handovers[0]
  assert(received.receipt.layout.html === rev.layout.html, '接班领取到的凭据携带同一冻结副本')

  // ---------- 场景三：许可撤回/新增后的凭据冲突与不可拼接 ----------
  const rows = store.listRows('whitelist')
  const strongRow = rows.find(r => String(r['稿件标识']) === 'DOC-200' && r['标签名称'] === 'strong')
  store.saveRows('whitelist', rows.map(r => r.id === strongRow.id ? { ...r, status: '已撤回', abnormal: true } : r))
  const spanRow = store.listRows('whitelist').find(r => String(r['稿件标识']) === 'DOC-200' && r['标签名称'] === 'span')
  store.saveRows('whitelist', store.listRows('whitelist').map(r => r.id === spanRow.id ? { ...r, status: '已确认', pending: false } : r))

  const evalAfter = layout.evaluateSnapshot(received.receipt.layout)
  assert(evalAfter.hasConflict === true, '两份可读凭据的有效范围发生冲突时给出冲突提示')
  assert(evalAfter.rules.find(r => r.rule.tag === 'strong').state === '已撤回', 'strong 许可撤回被识别为已撤回')
  assert(evalAfter.newPermissions.some(r => r.tag === 'span'), '核发后新增的 span 许可被识别但只作提示')

  const frozenAgain = ledger.readLedger().handovers[0].receipt.layout
  assert(frozenAgain.html === rev.layout.html, '之后的许可变化不改写已经确认的交接快照')
  assert(!frozenAgain.html.includes('<span'), '新规则许可没有与旧版式拼在一起')
  assert(ledger.publicCatalog(ledger.readLedger()).every(c => c.title !== '离线摘录·版式测试'),
    '冲突后该非完整版式仍不进入发布目录')

  // ---------- 场景四：退回后原接班申请可继续办理 ----------
  ledger.resolveHandover(handoverId, '已退回', '需重核许可范围')
  assert(ledger.readLedger().handovers[0].state === '已退回', '交接可退回等待重核')
  ledger.receiveHandover(handoverId)
  assert(ledger.readLedger().handovers[0].state === '已领取', '退回的原接班申请能够重新领取继续办理')
  ledger.resolveHandover(handoverId, '已办结', '合格版式按冻结副本采用')
  assert(ledger.readLedger().handovers[0].state === '已办结', '重核后可以办结')

  // ---------- 场景五：完整版式（全部标签实际获准）才能进发布目录 ----------
  // strong 撤回期间，同一片段无法形成完整版式
  assert(layout.buildLayout(String(target['净化结果']), 'DOC-200').complete === false,
    'strong 许可撤回期间，含 strong 的片段不能构成完整版式')
  // 编辑重新确认 strong 许可（新规则），当前规则已覆盖 p/strong/span
  store.saveRows('whitelist', store.listRows('whitelist').map(r => r.id === strongRow.id ? { ...r, status: '已确认', abnormal: false } : r))
  const completeBuild = layout.buildLayout(String(target['净化结果']), 'DOC-200')
  assert(completeBuild.complete === true && completeBuild.html.includes('<span class="hl">')
    && completeBuild.html.includes('<strong title="要点">'),
    '全部标签获准后重新核看为完整版式（按当前规则构建）')
  const materialId2 = ledger.registerMaterial('发布清单·完整测试', '发布清单', String(target['净化结果']),
    { module: 'sanitize', row: Number(target.id), title: sourceRecord.title, state: sourceRecord.state })
  ledger.changeRelease(materialId2, 1, '已核发')
  const catalog = ledger.publicCatalog(ledger.readLedger())
  const published = catalog.find(c => c.title === '发布清单·完整测试')
  assert(!!published && published.layout.complete === true, '实际获准的完整版式进入发布目录')
  const pubDom = new window.DOMParser().parseFromString(`<body>${published.layout.html}</body>`, 'text/html').body
  assert(pubDom.querySelectorAll('strong[title="要点"]').length === 1 && pubDom.querySelectorAll('span').length === 1,
    '发布目录的实际副本中获准加粗、title 与 span 均形成元素（非标签文字）')

  // 旧材料快照仍保持核发当时口径，不被新许可拼接
  const oldMaterial = ledger.readLedger().materials.find(m => m.id === materialId)
  assert(!oldMaterial.revisions[0].layout.html.includes('<span'), '再次查看旧交接时采用的仍是冻结版式')
  assert(oldMaterial.revisions[0].layout.rules.find(r => r.tag === 'strong').attrs.includes('title'),
    '旧交接仍可核对冻结时实际采用的规则（strong 带 title）')
  assert(!oldMaterial.revisions[0].layout.rules.some(r => r.tag === 'span'),
    '核发后才获准的 span 没有被并入旧交接的规则快照')

  // ---------- 场景六：内部回执文件往返 ----------
  const receiptDoc = await fileReceipt.readReceipt(new window.File(
    [JSON.stringify(ledger.internalReceipt(ledger.readLedger(), handoverId))],
    'handover-receipt.json', { type: 'application/json' }))
  assert(!!receiptDoc.layout && receiptDoc.layout.html === oldMaterial.revisions[0].layout.html,
    '下载再打开的内部回执仍带冻结版式，可离线核对实际采用的版式与规则')

  // ---------- 场景七：危险属性不进入版式 ----------
  const danger = layout.buildLayout('<p title="ok" onclick="alert(1)"><strong title="保留">文本</strong></p>', 'DOC-200')
  const dangerDom = new window.DOMParser().parseFromString(`<body>${danger.html}</body>`, 'text/html').body
  assert(dangerDom.querySelectorAll('p').length === 1 && !dangerDom.querySelector('p').hasAttribute('onclick'),
    '不在允许属性内的事件属性被移除')
  assert(!dangerDom.querySelector('p').hasAttribute('title'), 'p 未获准 title，该属性被移除')
  assert(dangerDom.querySelector('strong').getAttribute('title') === '保留', 'strong 获准的 title 属性保留')

  console.log(process.exitCode ? '\n存在失败断言' : '\n全部场景通过')
})().catch(err => { console.error(err); process.exit(1) })
