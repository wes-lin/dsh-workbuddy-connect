import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inspect } from 'node:util'
import { WorkBuddyCredentialStore } from '../lib/auth.js'
import { uidHashOf } from '../lib/accounts.js'
import { createWorkBuddyShim } from '../lib/shim.js'

// Only synthetic credentials in test-owned temporary directories. All upstream
// activity is mocked; HTTP is confined to the authenticated loopback shim.
const dirs = []
const modelId = 'synthetic-model'
const tests = []
const test = (name, run) => tests.push({ name, run })
const secret = 'SYNTHETIC-SECRET-DO-NOT-ECHO'
const credential = (uid, extra = {}) => ({
  uid, accessToken: `${secret}-access-${uid}`, refreshToken: `${secret}-refresh-${uid}`,
  expiresAtMs: Date.now() + 3600_000, domain: 'www.codebuddy.cn', ...extra,
})
async function pool(rows) {
  const dataDir = mkdtempSync(join(tmpdir(), 'wb-pool-errors-'))
  dirs.push(dataDir)
  const refreshCalls = []
  const store = new WorkBuddyCredentialStore({
    dataDir,
    refresh: async saved => {
      refreshCalls.push(saved.uid)
      throw new Error(`refresh rejected ${secret} uid=${saved.uid} accessToken=${saved.accessToken} refreshToken=${saved.refreshToken}`)
    },
  })
  for (const row of rows) await store.save(typeof row === 'string' ? credential(row) : row)
  return { store, refreshCalls }
}
const summary = (enabled, rateLimited = 0, creditExhausted = 0, credentialUnavailable = 0, otherUnavailable = 0) =>
  ({ enabled, rateLimited, creditExhausted, credentialUnavailable, otherUnavailable })
function privateMessage(message, uids) {
  assert.equal(typeof message, 'string')
  for (const value of [secret, ...uids]) assert.ok(!message.includes(value), `public message leaked ${value}`)
  assert.doesNotMatch(message, /accessToken|refreshToken/)
}
function classification(error, kind, expectedSummary, uids = []) {
  assert.ok(error instanceof Error)
  assert.equal(error.kind, kind)
  assert.deepEqual(error.poolSummary, expectedSummary)
  if (kind !== 'soft_rate') assert.equal(error.resetAtMs, undefined, 'mixed/credential/credit errors must not promise a rate retry time')
  privateMessage(error.message, uids)
}
async function rejected(store, kind, expectedSummary, uids = [], requestedModel) {
  let caught
  await assert.rejects(() => store.resolve(requestedModel), error => {
    caught = error
    classification(error, kind, expectedSummary, uids)
    return true
  })
  return caught
}
function rateMessage(error, earliest) {
  assert.equal(error.resetAtMs, earliest)
  assert.match(error.message, /[\u4e00-\u9fff]/, 'rate explanation should be Chinese')
  assert.match(error.message, /UTC\+8/)
  const local = new Date(earliest + 8 * 3600_000).toISOString()
  assert.ok(error.message.includes(local.slice(0, 10)), 'retry date is explicitly UTC+8')
  assert.ok(error.message.includes(local.slice(11, 19)), 'retry clock uses earliest cooldown, not latest')
  assert.match(error.message, /最早/)
  assert.match(error.message, /重试/)
  assert.match(error.message, /仅.*限流|只.*限流/)
  assert.match(error.message, /不保证|无法保证|并不保证/)
}
const rate = reset => ({ ok: false, kind: 'soft_rate', status: 429,
  message: JSON.stringify({ code: 6004, msg: `${secret} account rate refused`, resetAt: reset / 1000 }) })
const credit = { ok: false, kind: 'hard_credit', status: 402, message: `${secret} last account credit refusal` }
async function request(shim) {
  assert.equal(await shim.ready, true)
  const response = await fetch(`${shim.baseUrl()}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${shim.token()}` },
    body: JSON.stringify({ model: modelId, messages: [], stream: false }),
    signal: AbortSignal.timeout(5000),
  })
  return { status: response.status, body: await response.json(), retryAfter: response.headers.get('retry-after') }
}
async function withShim(store, chatStream, run) {
  const shim = createWorkBuddyShim({ store, catalog: { current: () => [] }, client: { chatStream } })
  try { await run(shim) } finally { await shim.close() }
}

test('three rate-limited accounts expose only the earliest retry and a cautious UTC+8 message', async () => {
  const uids = ['rate-only-private-a', 'rate-only-private-b', 'rate-only-private-c']
  const { store } = await pool(uids)
  const earliest = Math.floor(Date.now() / 1000) * 1000 + 180_000
  uids.forEach((uid, i) => store.markRateLimited(uid, earliest + i * 60_000))
  assert.equal(typeof store.poolUnavailableError, 'function')
  const direct = await store.poolUnavailableError()
  classification(direct, 'soft_rate', summary(3, 3), uids)
  rateMessage(direct, earliest)
  rateMessage(await rejected(store, 'soft_rate', summary(3, 3), uids), earliest)
})

test('multiple rate cooldowns plus a credit cooldown are mixed, never merely rate', async () => {
  const uids = ['mixed-private-a', 'mixed-private-b', 'mixed-private-c']
  const { store } = await pool(uids)
  store.markRateLimited(uids[0], Date.now() + 180_000)
  store.markRateLimited(uids[1], Date.now() + 240_000)
  store.markCreditExhausted(uids[2])
  await rejected(store, 'pool_unavailable', summary(3, 2, 1), uids)
})

test('all-credit pool is hard_credit without a rate reset', async () => {
  const uids = ['credit-only-private-a', 'credit-only-private-b']
  const { store } = await pool(uids)
  uids.forEach(uid => store.markCreditExhausted(uid))
  await rejected(store, 'hard_credit', summary(2, 0, 2), uids)
})

test('rate plus expired failed refresh reports mixed and records only hash-keyed sanitized failures', async () => {
  const uids = ['rate-expired-private-a', 'rate-expired-private-b']
  const { store, refreshCalls } = await pool([credential(uids[0]), credential(uids[1], { expiresAtMs: Date.now() - 60_000 })])
  store.markRateLimited(uids[0], Date.now() + 180_000)
  const tried = new Set()
  const failures = new Map()
  assert.equal(await store.nextAccount(tried, failures), undefined)
  assert.deepEqual(refreshCalls, [uids[1]])
  assert.deepEqual([...failures.keys()], [uidHashOf(uids[1])])
  assert.ok(![...failures.values()].some(value => value instanceof Error), 'do not retain upstream Error objects')
  privateMessage(inspect([...failures]), uids)
  classification(await store.poolUnavailableError(failures), 'pool_unavailable', summary(2, 1, 0, 1), uids)
  await rejected(store, 'pool_unavailable', summary(2, 1, 0, 1), uids)
})

test('pure expired failed refresh is session_dead, not a made-up credit exhaustion', async () => {
  const uids = ['expired-only-private-a', 'expired-only-private-b']
  const { store, refreshCalls } = await pool(uids.map(uid => credential(uid, { expiresAtMs: Date.now() - 60_000 })))
  await rejected(store, 'session_dead', summary(2, 0, 0, 2), uids)
  assert.deepEqual([...refreshCalls].sort(), [...uids].sort())
  await withShim(store, async () => { throw new Error('expired credentials must not reach chat') }, async shim => {
    const result = await request(shim)
    assert.equal(result.status, 401)
    assert.notEqual(result.status, 402)
    assert.equal(result.body.error.type, 'session_dead')
    assert.equal(result.retryAfter, null)
    privateMessage(result.body.error.message, uids)
  })
})

test('shim rate plus expired refresh failure is mixed on first and second exhaustion', async () => {
  const uids = ['a-shim-mixed-rate-private', 'b-shim-mixed-expired-private']
  const { store } = await pool([credential(uids[0]), credential(uids[1], { expiresAtMs: Date.now() - 60_000 })])
  const calls = []
  const until = Math.floor(Date.now() / 1000) * 1000 + 180_000
  await withShim(store, async saved => { calls.push(saved.uid); return rate(until) }, async shim => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await request(shim)
      assert.equal(result.status, 409)
      assert.equal(result.body.error.type, 'pool_unavailable')
      assert.equal(result.retryAfter, null)
      privateMessage(result.body.error.message, uids)
      assert.deepEqual(calls, [uids[0]])
    }
    await rejected(store, 'pool_unavailable', summary(2, 1, 0, 1), uids, modelId)
  })
})

test('disabled accounts are excluded from every summary category and never refreshed', async () => {
  const enabled = 'enabled-private-rate'
  const disabled = 'disabled-private-expired'
  const { store, refreshCalls } = await pool([credential(enabled), credential(disabled, { enabled: false, expiresAtMs: Date.now() - 60_000 })])
  const earliest = Math.floor(Date.now() / 1000) * 1000 + 180_000
  store.markRateLimited(enabled, earliest)
  store.markRateLimited(disabled, earliest - 60_000)
  store.markCreditExhausted(disabled)
  rateMessage(await rejected(store, 'soft_rate', summary(1, 1), [enabled, disabled]), earliest)
  assert.deepEqual(refreshCalls, [])
})

test('one account with both cooldowns counts in both and is mixed', async () => {
  const uid = 'dual-cooldown-private'
  const { store } = await pool([uid])
  store.markRateLimited(uid, Date.now() + 180_000)
  store.markCreditExhausted(uid)
  await rejected(store, 'pool_unavailable', summary(1, 1, 1), [uid])
})

for (const firstKind of ['soft_rate', 'hard_credit']) {
  test(`shim mixed exhaustion (${firstKind} first) agrees on first and second request without leaking last-account text`, async () => {
    const uids = [`a-shim-${firstKind}-private`, `b-shim-${firstKind}-private`, `c-shim-${firstKind}-private`]
    const { store } = await pool(uids)
    const calls = []
    const until = Math.floor(Date.now() / 1000) * 1000 + 180_000
    await withShim(store, async saved => {
      calls.push(saved.uid)
      const isCredit = firstKind === 'hard_credit' ? saved.uid === uids[0] : saved.uid === uids[2]
      return isCredit ? credit : rate(until)
    }, async shim => {
      for (let attempt = 0; attempt < 2; attempt++) {
        const result = await request(shim)
        assert.equal(result.status, 409)
        assert.equal(result.body.error.type, 'pool_unavailable')
        assert.equal(result.retryAfter, null, 'mixed pools must not advertise Retry-After')
        privateMessage(result.body.error.message, uids)
        assert.equal(calls.length, 3, 'second request must not hit cooled upstream accounts')
      }
      assert.deepEqual(calls, uids)
      await rejected(store, 'pool_unavailable', summary(3, 2, 1), uids, modelId)
    })
  })
}

test('shim all-rate attempt exhaustion and later resolution both use the aggregate rate explanation', async () => {
  const uids = ['a-shim-rate-private', 'b-shim-rate-private', 'c-shim-rate-private']
  const { store } = await pool(uids)
  const earliest = Math.floor(Date.now() / 1000) * 1000 + 180_000
  const calls = []
  await withShim(store, async saved => {
    calls.push(saved.uid)
    return rate(earliest + uids.indexOf(saved.uid) * 60_000)
  }, async shim => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await request(shim)
      assert.equal(result.status, 429)
      assert.equal(result.body.error.type, 'soft_rate')
      assert.ok(Number(result.retryAfter) > 0)
      rateMessage({ message: result.body.error.message, resetAtMs: earliest }, earliest)
      privateMessage(result.body.error.message, uids)
      assert.equal(calls.length, 3)
    }
    assert.deepEqual(calls, uids)
  })
})

let failures = 0
try {
  for (const { name, run } of tests) {
    try { await run(); console.log(`ok: ${name}`) }
    catch (error) { failures++; console.error(`not ok: ${name}`); console.error(error) }
  }
} finally {
  // Every absolute path here came directly from this process's mkdtempSync.
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true })
}
if (failures) {
  console.error(`${failures}/${tests.length} pool-error regressions failed`)
  process.exitCode = 1
} else console.log(`ok: all ${tests.length} pool-error regressions passed`)
