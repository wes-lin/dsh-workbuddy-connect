import assert from 'node:assert/strict'
import { normalizeCreditsSummary } from '../lib/upstream.js'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WorkBuddyCredentialStore } from '../lib/auth.js'
import { createWorkBuddyShim } from '../lib/shim.js'
// The runtime itself needs no DSH/pi-ai services; omit only the unused adapter
// import so these regressions run in a dependency-free source checkout.
const runtimeSource = readFileSync(new URL('../lib/index.js', import.meta.url), 'utf8')
  .replace("import { createWorkBuddyAdapter } from './adapter.js'", 'const createWorkBuddyAdapter = undefined')
  .replace(/from '(\.\/[^']+)'/g, (_, path) => `from '${new URL(`../lib/${path.slice(2)}`, import.meta.url).href}'`)
const { VariantRuntime, variantFor } = await import(`data:text/javascript;base64,${Buffer.from(runtimeSource).toString('base64')}`)
const dirs = []
const makeStore = (refresh = async () => { throw new Error('unexpected refresh') }) => {
  const dataDir = mkdtempSync(join(tmpdir(), 'wb-rotation-')); dirs.push(dataDir)
  return new WorkBuddyCredentialStore({ dataDir, refresh })
}
const credential = (uid, extra = {}) => ({ uid, accessToken: `token-${uid}`, refreshToken: 'refresh', expiresAtMs: Date.now() + 3600_000, domain: 'www.codebuddy.cn', ...extra })
const success = () => ({ ok: true, response: new Response('data: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: [DONE]\n\n') })
async function request(shim) {
  assert.equal(await shim.ready, true)
  const res = await fetch(`${shim.baseUrl()}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${shim.token()}` }, body: JSON.stringify({ model: 'test', messages: [], stream: false }) })
  return { status: res.status, body: await res.json() }
}
try {
  const store = makeStore()
  await store.save(credential('a')); await store.save(credential('b')); await store.accounts.activate('a')
  const calls = []
  const shim = createWorkBuddyShim({ store, catalog: { current: () => [] }, client: { async chatStream(c) { calls.push(c.uid); return c.uid === 'a' ? { ok: false, kind: 'hard_credit', status: 402, message: 'insufficient credits' } : success() } } })
  try {
    const res = await request(shim)
    assert.equal(res.status, 200); assert.equal(res.body.choices[0].message.content, 'ok')
    assert.deepEqual(calls, ['a', 'b']); assert.equal((await store.accounts.active()).uid, 'a')
    assert.equal(store.creditBlocked('a'), true)
    store.noteCreditBalance('a', normalizeCreditsSummary({ TotalCredits: 0 })); assert.equal(store.creditBlocked('a'), true)
    store.noteCreditBalance('a', normalizeCreditsSummary({ TotalCredits: 1 })); assert.equal(store.creditBlocked('a'), false)
  } finally { await shim.close() }
  console.log('ok: hard-credit refusal retries another account and recovers on balance refresh')

  const all = makeStore(); await all.save(credential('a')); await all.save(credential('b'))
  await all.accounts.save(credential('disabled', { enabled: false }), { activate: false })
  const tried = []
  const exhausted = createWorkBuddyShim({ store: all, catalog: { current: () => [] }, client: { async chatStream(c) { tried.push(c.uid); return { ok: false, kind: 'hard_credit', status: 402, message: 'no credits' } } } })
  try {
    assert.equal((await request(exhausted)).status, 402)
    assert.equal(tried.length, 2); assert.equal(new Set(tried).size, 2)
    assert.equal((await request(exhausted)).status, 402); assert.equal(tried.length, 2)
  } finally { await exhausted.close() }
  console.log('ok: exhausted pool is bounded and disabled accounts never participate')

  const rate = makeStore(); await rate.save(credential('a')); await rate.save(credential('b'))
  let count = 0
  const limited = createWorkBuddyShim({ store: rate, catalog: { current: () => [] }, client: { async chatStream() { count++; return { ok: false, kind: 'soft_rate', status: 429, message: 'rate limited' } } } })
  try { assert.equal((await request(limited)).status, 429); assert.equal(count, 1) } finally { await limited.close() }
  console.log('ok: rate limits do not trigger credit rotation')

  let release
  const gate = new Promise(resolve => { release = resolve })
  const background = makeStore(async c => { await gate; return { accessToken: `new-${c.uid}`, expiresInSec: 3600 } })
  await background.save(credential('old', { expiresAtMs: Date.now() - 1 }))
  await background.save(credential('active'))
  const one = background.resolveAccount('old'); const two = background.resolveAccount('old')
  release(); assert.equal((await one).accessToken, 'new-old'); assert.equal((await two).accessToken, 'new-old')
  assert.equal((await background.accounts.active()).uid, 'active')
  console.log('ok: per-account refresh never steals the active slot')

  const disabledOnly = makeStore()
  await disabledOnly.save(credential('removed'))
  await disabledOnly.accounts.save(credential('disabled', { enabled: false }), { activate: false })
  await disabledOnly.accounts.remove('removed')
  assert.equal(await disabledOnly.current(), undefined)
  assert.equal((await disabledOnly.accounts.list()).length, 1)
  await assert.rejects(() => disabledOnly.resolve(), /not signed in/)
  console.log('ok: disabled-only pool never resurrects a removed legacy account')

  const skips = makeStore()
  await skips.save(credential('a-expired', { expiresAtMs: Date.now() - 1 }))
  await skips.save(credential('b-healthy'))
  const selected = await skips.nextAccount(new Set())
  assert.equal(selected.uid, 'b-healthy')
  console.log('ok: an unrefreshable backup does not block the next healthy account')

  let finishRefresh
  const removedRefresh = makeStore(() => new Promise(resolve => { finishRefresh = resolve }))
  await removedRefresh.save(credential('pending', { expiresAtMs: Date.now() - 1 }))
  const pending = removedRefresh.resolveAccount('pending')
  // Let the asynchronous credential read enter the upstream refresh callback.
  await new Promise(resolve => setImmediate(resolve))
  await removedRefresh.accounts.remove('pending')
  finishRefresh({ accessToken: 'must-not-resurrect', expiresInSec: 3600 })
  await assert.rejects(() => pending, /refresh failed/)
  assert.deepEqual(await removedRefresh.accounts.list(), [])
  console.log('ok: an in-flight refresh cannot resurrect a removed account')

  let finishImportRace
  const importRace = makeStore(() => new Promise(resolve => { finishImportRace = resolve }))
  await importRace.save(credential('race', { expiresAtMs: Date.now() - 1 }))
  const race = importRace.resolveAccount('race')
  await new Promise(resolve => setImmediate(resolve))
  await importRace.accounts.save(credential('race', { refreshToken: 'imported-refresh', nickname: 'imported' }), { activate: false })
  finishImportRace({ accessToken: 'stale-refresh-result', expiresInSec: 3600 })
  assert.equal((await race).refreshToken, 'imported-refresh')
  assert.equal((await importRace.accounts.credential('race')).nickname, 'imported')
  console.log('ok: a pending refresh cannot overwrite newer imported credentials')

  const toggled = makeStore()
  await toggled.save(credential('toggle-a'))
  await toggled.save(credential('toggle-b'))
  await toggled.accounts.setEnabled('toggle-b', false)
  assert.equal((await toggled.resolve()).uid, 'toggle-a')
  await toggled.accounts.setEnabled('toggle-a', false)
  assert.equal((await toggled.status()).state, 'signed-out')
  await assert.rejects(() => toggled.resolve(), /not signed in/)
  await toggled.accounts.setEnabled('toggle-b', true)
  assert.equal((await toggled.resolve()).uid, 'toggle-b')
  console.log('ok: disabling every account hides auth availability without losing credentials')

  const pointerless = makeStore()
  await pointerless.save(credential('first', { nickname: 'not-global' }))
  await pointerless.save(credential('second'))
  const pointerPath = pointerless.accounts.pointerPath()
  rmSync(pointerPath, { force: true })
  assert.equal((await pointerless.resolve()).uid, 'first')
  assert.equal((await pointerless.resolve()).uid, 'second')
  writeFileSync(pointerPath, '{broken')
  assert.equal((await pointerless.resolve()).uid, 'first')
  assert.equal((await pointerless.resolve()).uid, 'second')
  await pointerless.accounts.activate('first')
  assert.equal((await pointerless.resolve()).uid, 'first')
  assert.equal((await pointerless.resolve()).uid, 'second')
  const parallel = await Promise.all(Array.from({ length: 8 }, () => pointerless.resolve()))
  assert.deepEqual(parallel.map(c => c.uid), ['first', 'second', 'first', 'second', 'first', 'second', 'first', 'second'])
  assert.deepEqual(await pointerless.status(), { state: 'signed-in', totalAccounts: 2, enabledAccounts: 2, disabledAccounts: 0 })
  console.log('ok: missing, corrupt, or changed legacy pointer cannot affect fair sequential/parallel pool routing')

  const realm = variantFor('workbuddy')
  const runtimeDir = mkdtempSync(join(tmpdir(), 'wb-pool-runtime-')); dirs.push(runtimeDir)
  const runtime = new VariantRuntime(realm, {
    dataDir: runtimeDir, stateDir: runtimeDir,
    client: {
      async refreshToken(c) { return { accessToken: `fresh-${c.uid}`, expiresInSec: 3600 } },
      async fetchCredits() { return { total: 12 } },
      async fetchModels() { return [] },
    },
  })
  await runtime.store.save(credential('a', { expiresAtMs: Date.now() - 1, nickname: 'not-global' }))
  await runtime.store.save(credential('b'))
  assert.equal((await runtime.store.resolve()).uid, 'a')
  await runtime.refreshCredits()
  await runtime.refreshCatalog()
  await runtime.store.resolveAccount('a')
  assert.equal((await runtime.store.resolve()).uid, 'b')
  const status = await runtime.status()
  assert.equal('nickname' in status.auth, false)
  assert.equal('domain' in status.auth, false)
  assert.equal(status.accounts.some(account => 'active' in account), false)
  assert.deepEqual(status.pool, { totalAccounts: 2, enabledAccounts: 2, disabledAccounts: 0 })
  console.log('ok: background credits/catalog/token resolution never consumes routing turns; status exposes pool counts, not active identity')

  const exits = makeStore()
  await exits.save(credential('a-disabled', { enabled: false }))
  await exits.save(credential('b-exit'))
  await exits.save(credential('c-keep'))
  await exits.removeAccount('b-exit')
  assert.equal((await exits.resolve()).uid, 'c-keep')
  assert.equal((await exits.accounts.credential('a-disabled')).enabled, false)
  await exits.removeAccount('c-keep')
  assert.equal(existsSync(exits.ownAuthPath()), false)
  assert.equal((await exits.accounts.list()).length, 1)
  assert.deepEqual(await exits.status(), { state: 'signed-out', totalAccounts: 1, enabledAccounts: 0, disabledAccounts: 1 })
  await assert.rejects(() => exits.resolve(), /not signed in/)
  await exits.removeAccount('a-disabled')
  assert.deepEqual(await exits.accounts.list(), [])
  assert.equal(await exits.current(), undefined)
  console.log('ok: per-account exit preserves other accounts/all-disabled state and never resurrects legacy credentials')

  let finishDisabled
  const disableRace = makeStore(() => new Promise(resolve => { finishDisabled = resolve }))
  await disableRace.save(credential('disable-pending', { expiresAtMs: Date.now() - 1 }))
  const disabledPending = disableRace.resolveAccount('disable-pending')
  await new Promise(resolve => setImmediate(resolve))
  await disableRace.accounts.setEnabled('disable-pending', false)
  finishDisabled({ accessToken: 'must-not-enable', expiresInSec: 3600 })
  await assert.rejects(() => disabledPending, /refresh failed/)
  assert.equal((await disableRace.accounts.credential('disable-pending')).enabled, false)
  console.log('ok: an in-flight background refresh cannot re-enable a disabled account')

  // Exercise the actual runtime and actual account route, using only synthetic credentials.
  const scopeDir = mkdtempSync(join(tmpdir(), 'wb-credit-scope-')); dirs.push(scopeDir)
  const creditCalls = []; const catalogCalls = []; const creditGates = new Map()
  const scoped = new VariantRuntime(realm, {
    dataDir: scopeDir, stateDir: scopeDir,
    client: {
      async fetchCredits(c) {
        creditCalls.push(c.uid)
        if (creditGates.has(c.uid)) return creditGates.get(c.uid).promise
        return { total: c.uid === 'scope-a' ? 10 : 20 }
      },
      async fetchModels(c) { catalogCalls.push(c.uid); return [] },
    },
  })
  await scoped.store.save(credential('scope-a')); await scoped.store.save(credential('scope-b'))
  const pool = await scoped.store.accountPool()
  // Hashes are intentionally opaque; map them back using the synthetic local store.
  const hashes = {}
  for (const account of pool) hashes[(await scoped.store.accounts.credential(account.hash)).uid] = account.hash
  const ah = hashes['scope-a']; const bh = hashes['scope-b']
  await scoped.refreshCredits(ah)
  assert.deepEqual(creditCalls, ['scope-a']); assert.equal(scoped.accountCredits.has(bh), false)
  await scoped.refreshCredits()
  assert.deepEqual(creditCalls, ['scope-a', 'scope-a', 'scope-b'])
  console.log('ok: single-account credits refresh touches only its hash; omitted handle refreshes the whole enabled pool')

  const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
  creditCalls.length = 0
  creditGates.set('scope-a', deferred()); creditGates.set('scope-b', deferred())
  const single = scoped.refreshCredits(ah)
  const full = scoped.refreshCredits()
  const singleB = scoped.refreshCredits(bh)
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual([...creditCalls].sort(), ['scope-a', 'scope-b'])
  creditGates.get('scope-a').resolve({ total: 31 }); creditGates.get('scope-b').resolve({ total: 32 })
  await Promise.all([single, full, singleB]); assert.equal(scoped.creditsRefreshes.size, 0)
  console.log('ok: overlapping full and single-account refreshes share per-hash flights without serializing different accounts')

  for (const [uid, hash, failure] of [['scope-a', ah, false], ['scope-b', bh, true]]) {
    creditGates.set(uid, deferred())
    const pending = scoped.refreshCredits(hash)
    await new Promise(resolve => setImmediate(resolve))
    if (failure) await scoped.store.removeAccount(hash)
    else await scoped.store.accounts.setEnabled(hash, false)
    // Direct store mutation also has to be safe, without a route's explicit invalidation.
    scoped.accountCredits.delete(hash)
    if (failure) creditGates.get(uid).reject(new Error('stale failure'))
    else creditGates.get(uid).resolve({ total: 999 })
    await pending
    assert.equal(scoped.accountCredits.has(hash), false)
  }
  creditGates.clear()
  console.log('ok: disabled success and removed failure responses cannot repopulate account credit caches')

  await scoped.store.accounts.setEnabled(ah, true)
  creditGates.set('scope-a', deferred())
  const staleFlight = scoped.refreshCredits(ah)
  await new Promise(resolve => setImmediate(resolve))
  await scoped.store.accounts.setEnabled(ah, false)
  scoped.clearAccountCredits(ah)
  await scoped.store.accounts.setEnabled(ah, true)
  const oldGate = creditGates.get('scope-a')
  creditGates.delete('scope-a')
  await scoped.refreshCredits(ah)
  oldGate.resolve({ total: 999 })
  await staleFlight
  assert.equal(scoped.accountCredits.get(ah).credits.total, 10)
  console.log('ok: disabling and re-enabling starts a fresh flight and invalidates the older successful response')
  await scoped.store.save(credential('scope-b'))
  const routeSource = runtimeSource.slice(runtimeSource.indexOf('  const accountsHandler ='), runtimeSource.lastIndexOf('  /**', runtimeSource.indexOf('   * Check-in settings')))
  const makeHandler = new Function('runtimes', 'accountsKey', 'routeGuard', 'readRouteBody', 'ACCOUNT_TRANSFER_MAX_BYTES', 'refresh', 'safeMessage', `${routeSource}\nreturn accountsHandler`)
  const handler = makeHandler(new Map([[realm.id, scoped]]), 'test-key', () => true, async req => JSON.stringify(req.action), 4 * 1024 * 1024, () => {}, e => String(e))
  const route = async action => {
    const res = { setHeader() {}, writeHead(status) { this.statusCode = status }, end(text) { this.body = text ? JSON.parse(text) : undefined } }
    await handler({ method: 'POST', action: { provider: realm.id, ...action } }, res)
    assert.equal(res.body?.ok, true)
    return res
  }
  creditCalls.length = 0; catalogCalls.length = 0
  await route({ action: 'set-enabled', hash: bh, enabled: false })
  assert.deepEqual(creditCalls, []); assert.deepEqual(catalogCalls, [])
  await route({ action: 'set-enabled', hash: bh, enabled: true })
  assert.deepEqual(creditCalls, ['scope-b']); assert.deepEqual(catalogCalls, ['scope-b'])
  creditCalls.length = 0; catalogCalls.length = 0
  await route({ action: 'refresh-credits', hash: ah })
  assert.deepEqual(creditCalls, ['scope-a'])
  creditCalls.length = 0
  await route({ action: 'refresh-credits' })
  assert.deepEqual([...creditCalls].sort(), ['scope-a', 'scope-b'])
  creditCalls.length = 0
  await route({ action: 'logout-account', hash: bh })
  assert.deepEqual(creditCalls, []); assert.deepEqual(catalogCalls, [])
  assert.equal(scoped.accountCredits.has(bh), false); assert.equal(scoped.accountCredits.has(ah), true)
  await route({ action: 'set-enabled', hash: ah, enabled: false })
  assert.equal(scoped.catalog.visible, false)
  await route({ action: 'set-enabled', hash: ah, enabled: true })
  assert.equal(scoped.catalog.visible, true)
  assert.deepEqual(creditCalls, ['scope-a']); assert.deepEqual(catalogCalls, ['scope-a'])
  await route({ action: 'clear' })
  assert.equal(scoped.accountCredits.size, 0)
  console.log('ok: real account routes scope enable/refresh, disable/logout do no upstream work, and 0-to-1 enable restores catalog availability')

  const staleLegacy = makeStore()
  await staleLegacy.save(credential('exited'))
  await staleLegacy.accounts.remove('exited')
  assert.equal(existsSync(staleLegacy.ownAuthPath()), true)
  assert.equal(await staleLegacy.current(), undefined)
  await assert.rejects(() => staleLegacy.resolve(), /not signed in/)
  console.log('ok: an initialized empty pool never migrates a stale downgrade copy back in')
} finally {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true })
}
