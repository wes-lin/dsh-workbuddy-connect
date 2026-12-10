import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WorkBuddyCredentialStore } from '../lib/auth.js'
import { uidHashOf } from '../lib/accounts.js'
import { createWorkBuddyShim } from '../lib/shim.js'
import * as upstream from '../lib/upstream.js'

// Synthetic accounts and mocked upstream only. HTTP never leaves the shim's
// authenticated 127.0.0.1 listener, and all credentials live under tmpdir().
const dirs = []
const modelId = 'synthetic-model'
const tests = []
const test = (name, run) => tests.push({ name, run })
const credential = (uid, extra = {}) => ({
  uid, accessToken: `synthetic-token-${uid}`, refreshToken: 'synthetic-refresh',
  expiresAtMs: Date.now() + 3600_000, domain: 'www.codebuddy.cn', ...extra,
})
function makeStore(extra = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), 'wb-rate-rotation-'))
  dirs.push(dataDir)
  return new WorkBuddyCredentialStore({
    dataDir, refresh: async () => { throw new Error('unexpected upstream refresh') }, ...extra,
  })
}
async function pool(...uids) {
  const store = makeStore()
  for (const uid of uids) await store.save(credential(uid))
  return store
}
const success = () => ({
  ok: true,
  response: new Response('data: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: [DONE]\n\n'),
})
const rate = (envelope = { code: 6004, msg: '账号请求量超限' }, extra = {}) => ({
  ok: false, kind: 'soft_rate', status: 429, message: JSON.stringify(envelope), ...extra,
})
async function request(shim, stream = false) {
  assert.equal(await shim.ready, true)
  const response = await fetch(`${shim.baseUrl()}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${shim.token()}` },
    body: JSON.stringify({ model: modelId, messages: [], stream }),
    signal: AbortSignal.timeout(5000),
  })
  const text = await response.text()
  return { status: response.status, text, body: stream ? undefined : JSON.parse(text) }
}
async function withShim(store, chatStream, run) {
  const shim = createWorkBuddyShim({ store, catalog: { current: () => [] }, client: { chatStream } })
  try { await run(shim) } finally { await shim.close() }
}
function resetAt(result, now) {
  assert.equal(typeof upstream.accountRateLimitResetAt, 'function', 'upstream must export accountRateLimitResetAt')
  return upstream.accountRateLimitResetAt(result, now)
}

for (const placement of ['root', 'extra']) {
  test(`6004 user sample ${placement} resetAt rotates and keeps exact Unix-second cooldown`, async () => {
    const store = await pool('a', 'b')
    const resetSeconds = Math.floor(Date.now() / 1000) + 180
    const envelope = { code: 6004, msg: '请求量已达上限，请稍后重试',
      ...placement === 'root' ? { resetAt: resetSeconds } : { extra: { resetAt: resetSeconds } } }
    const calls = []
    await withShim(store, async c => {
      calls.push(c.uid)
      return c.uid === 'a' ? rate(envelope) : success()
    }, async shim => {
      const result = await request(shim)
      assert.equal(result.status, 200)
      assert.equal(result.body.choices[0].message.content, 'ok')
      assert.deepEqual(calls, ['a', 'b'])
      assert.ok(store.modelRateCooldowns instanceof Map)
      assert.ok(store.modelRateCooldowns.get('a') instanceof Map)
      assert.equal(store.modelRateCooldowns.get('a').get(modelId), resetSeconds * 1000)
      assert.equal(store.rateDeadline('a', modelId), resetSeconds * 1000)
      assert.equal(store.rateBlocked('a', modelId), true)
      assert.equal(store.rateBlocked('a'), false, 'shim model cooldown is not global')
      assert.equal(store.rateCooldowns.has('a'), false)
      assert.equal(store.creditBlocked('a'), false)
      assert.equal(store.rateBlocked('b', modelId), false)
    })
    assert.equal(resetAt(rate(envelope), 1700000000000), resetSeconds * 1000)
  })
}

test('6004 reset parser: missing, expired, invalid resetAt uses exactly 60 seconds', async () => {
  const now = 1700000000000
  for (const value of [undefined, null, 0, -1, now / 1000, now / 1000 - 1, 'invalid', {}, []]) {
    for (const placement of ['root', 'extra']) {
      const envelope = { code: 6004, ...placement === 'root' ? { resetAt: value } : { extra: { resetAt: value } } }
      assert.equal(resetAt(rate(envelope), now), now + 60_000, `${placement}: ${JSON.stringify(value)}`)
    }
  }
  assert.equal(resetAt(rate({ code: 6004, resetAt: (now + 123_000) / 1000 }), now), now + 123_000)
  assert.equal(resetAt(rate({ code: 6004, extra: { resetAt: (now + 123_000) / 1000 } }), now), now + 123_000)
})

test('6004 without resetAt rotates and parks account for default 60 seconds', async () => {
  const store = await pool('a', 'b')
  const calls = []
  await withShim(store, async c => {
    calls.push(c.uid)
    return c.uid === 'a' ? rate() : success()
  }, async shim => {
    const before = Date.now()
    assert.equal((await request(shim)).status, 200)
    const after = Date.now()
    assert.deepEqual(calls, ['a', 'b'])
    assert.ok(store.modelRateCooldowns.get('a').get(modelId) >= before + 60_000)
    assert.ok(store.modelRateCooldowns.get('a').get(modelId) <= after + 60_000)
  })
})

test('explicit result.code=6004 also rotates with a default cooldown', async () => {
  const store = await pool('a', 'b')
  const calls = []
  const result = { ok: false, kind: 'soft_rate', status: 429, code: 6004, message: 'account volume limited' }
  const now = 1700000000000
  assert.equal(resetAt(result, now), now + 60_000)
  await withShim(store, async c => {
    calls.push(c.uid)
    return c.uid === 'a' ? result : success()
  }, async shim => {
    assert.equal((await request(shim)).status, 200)
    assert.deepEqual(calls, ['a', 'b'])
    assert.equal(store.rateBlocked('a', modelId), true)
  })
})

test('ordinary 429, model code 14003, malformed JSON and non-soft-rate 6004 never rotate', async () => {
  const cases = [
    { ok: false, kind: 'soft_rate', status: 429, message: 'too many requests' },
    { ok: false, kind: 'soft_rate', status: 429, message: 'account 6004 is temporarily busy' },
    rate({ code: 14003, msg: 'model rate limit', resetAt: 2000000000 }),
    rate({ msg: 'text mentions 6004 but is not its business code' }),
    { ok: false, kind: 'soft_rate', status: 429, message: '{"code":6004' },
    { ok: false, kind: 'client', status: 400, message: '{"code":6004}' },
  ]
  assert.equal(resetAt({ ok: true, kind: 'soft_rate', message: '{"code":6004}' }, 1700000000000), undefined)
  for (const result of cases) {
    assert.equal(resetAt(result, 1700000000000), undefined)
    const store = await pool('a', 'b')
    const calls = []
    await withShim(store, async c => { calls.push(c.uid); return result }, async shim => {
      assert.equal((await request(shim)).status, result.kind === 'client' ? 400 : 429)
      assert.deepEqual(calls, ['a'])
      assert.equal(store.rateBlocked('a', modelId), false)
    })
  }
})

test('all-rate pool is bounded per request; second request is 429 without upstream', async () => {
  const store = await pool('a', 'b', 'c')
  const seconds = Math.floor(Date.now() / 1000) + 240
  const calls = []
  await withShim(store, async c => {
    calls.push(c.uid)
    return rate({ code: 6004, extra: { resetAt: seconds + (c.uid === 'a' ? 0 : 60) } })
  }, async shim => {
    assert.equal((await request(shim)).status, 429)
    assert.deepEqual(calls, ['a', 'b', 'c'])
    assert.equal(new Set(calls).size, calls.length, 'each account may be attempted at most once')
    await assert.rejects(() => store.resolve(modelId), error => {
      assert.equal(error.kind, 'soft_rate')
      assert.equal(error.resetAtMs, seconds * 1000, 'earliest usable rate cooldown is exposed')
      return true
    })
    const result = await request(shim)
    assert.equal(result.status, 429)
    assert.equal(result.body.error.type, 'soft_rate')
    assert.deepEqual(calls, ['a', 'b', 'c'], 'a fully cooled pool must not hit upstream again')
  })
})

test('positive balance clears credit cooldown but never rate cooldown; expired rate resumes routing', async () => {
  const store = await pool('a', 'b', 'c')
  const until = Date.now() + 120_000
  store.markRateLimited('a', until)
  store.markCreditExhausted('a')
  store.noteCreditBalance('a', upstream.normalizeCreditsSummary({ TotalCredits: 10 }))
  assert.equal(store.creditBlocked('a'), false)
  assert.equal(store.rateBlocked('a'), true)
  assert.equal(store.rateCooldowns.get('a'), until)
  store.markCreditExhausted('b')
  assert.equal((await store.nextAccount(new Set())).uid, 'c', 'nextAccount skips both kinds of cooldown')
  assert.equal(await store.nextAccount(new Set(['c'])), undefined, 'tried accounts are not replayed')
  // Deterministic expiration without sleeping or altering process-global time.
  store.rateCooldowns.set('a', Date.now() - 1)
  assert.equal(store.rateBlocked('a'), false)
  assert.equal(store.rateCooldowns.has('a'), false)
  assert.equal((await store.nextAccount(new Set(['c']))).uid, 'a')
  const calls = []
  await withShim(store, async c => { calls.push(c.uid); return success() }, async shim => {
    assert.equal((await request(shim)).status, 200)
    assert.equal(calls.length, 1)
    assert.ok(['a', 'c'].includes(calls[0]))
  })
})

test('a single cooled account becomes routable again immediately after cooldown expiry', async () => {
  const store = await pool('recover')
  store.markRateLimited('recover', Date.now() + 60_000)
  const calls = []
  await withShim(store, async c => { calls.push(c.uid); return success() }, async shim => {
    assert.equal((await request(shim)).status, 429)
    assert.deepEqual(calls, [])
    store.rateCooldowns.set('recover', Date.now() - 1)
    assert.equal((await request(shim)).status, 200)
    assert.deepEqual(calls, ['recover'])
    assert.equal(store.rateCooldowns.has('recover'), false)
  })
})

test('rate rotation skips disabled and foreign-realm credentials, including poisoned local file', async () => {
  const store = await pool('a', 'b')
  await store.accounts.save(credential('disabled', { enabled: false }), { activate: false })
  const foreign = makeStore({ variant: { region: 'global', authFilename: '.global-test-auth.json', displayName: 'Test global', appName: 'Test global' }, dataDir: store.dataDir })
  await foreign.save(credential('foreign', { region: 'global', domain: 'www.workbuddy.ai' }))
  // Simulate a malformed/manual import in CN's directory, not a valid save.
  writeFileSync(join(store.accounts.dir, `${uidHashOf('poison')}.json`), JSON.stringify({
    ...credential('poison', { region: 'global', domain: 'www.workbuddy.ai' }),
  }))
  const calls = []
  await withShim(store, async c => {
    calls.push(c.uid)
    return c.uid === 'a' ? rate() : success()
  }, async shim => {
    assert.equal((await request(shim)).status, 200)
    assert.deepEqual(calls, ['a', 'b'])
    assert.equal((await request(shim)).status, 200)
    assert.deepEqual(calls, ['a', 'b', 'b'])
  })
  assert.equal(await store.accounts.credential('poison'), undefined)
  assert.equal((await foreign.resolve()).uid, 'foreign', 'CN cooldown never affects the other realm')
  assert.equal(foreign.rateBlocked('a', modelId), false)
})

for (const first of ['hard_credit', 'soft_rate']) {
  test(`mixed hard/rate exhaustion (${first} first) never becomes an authentication error`, async () => {
    const store = await pool('a', 'b')
    const calls = []
    await withShim(store, async c => {
      calls.push(c.uid)
      const hard = c.uid === (first === 'hard_credit' ? 'a' : 'b')
      return hard ? { ok: false, kind: 'hard_credit', status: 402, message: 'insufficient credits' } : rate()
    }, async shim => {
      const initial = await request(shim)
      assert.equal(initial.status, 409)
      assert.deepEqual(calls, ['a', 'b'])
      const again = await request(shim)
      assert.equal(again.status, 409)
      assert.equal(again.body.error.type, 'pool_unavailable')
      assert.deepEqual(calls, ['a', 'b'])
      await assert.rejects(() => store.resolve(modelId), error => error.kind === 'pool_unavailable')
    })
  })
}

test('partial assistant/tool stream followed by 6004 and transport failure is never replayed', async () => {
  const store = await pool('a', 'b')
  const calls = []
  const encoder = new TextEncoder()
  const first = 'data: {"choices":[{"delta":{"content":"partial","tool_calls":[{"index":0,"id":"call-one","type":"function","function":{"name":"tool","arguments":"{"}}]}}]}\n\n'
  await withShim(store, async c => {
    calls.push(c.uid)
    let pull = 0
    const body = new ReadableStream({
      pull(controller) {
        if (pull++ === 0) controller.enqueue(encoder.encode(first))
        else if (pull === 2) controller.enqueue(encoder.encode('data: {"error":{"code":6004,"message":"account rate limited"}}\n\n'))
        else controller.error(new Error('synthetic stream failure: 6004'))
      },
    })
    return { ok: true, response: new Response(body) }
  }, async shim => {
    const result = await request(shim, true)
    assert.equal(result.status, 200)
    assert.match(result.text, /partial/)
    assert.match(result.text, /call-one/)
    assert.match(result.text, /6004/)
    assert.equal(result.text.split('call-one').length - 1, 1)
    assert.deepEqual(calls, ['a'])
    assert.equal(store.rateBlocked('a', modelId), false, 'an already accepted stream is not a pre-stream refusal')
  })
})

let failures = 0
try {
  for (const { name, run } of tests) {
    try { await run(); console.log(`ok: ${name}`) }
    catch (error) { failures++; console.error(`not ok: ${name}`); console.error(error) }
  }
} finally {
  // Every entry is a verified mkdtemp result created by this test itself.
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true })
}
if (failures) {
  console.error(`${failures}/${tests.length} rate-rotation regressions failed`)
  process.exitCode = 1
} else console.log(`ok: all ${tests.length} rate-rotation regressions passed`)
