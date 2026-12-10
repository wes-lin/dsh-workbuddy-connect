import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WorkBuddyCredentialStore } from '../lib/auth.js'
import { uidHashOf } from '../lib/accounts.js'
import { createWorkBuddyShim } from '../lib/shim.js'
import { normalizeCreditsSummary } from '../lib/upstream.js'

// All credentials are synthetic, all persistence is in unique temporary roots,
// and the only HTTP traffic is to the shim's authenticated loopback listener.
const dirs = []
const tests = []
const test = (name, run) => tests.push({ name, run })
const MODEL_A = 'synthetic-model-a'
const MODEL_B = 'synthetic-model-b'
const credential = (uid, extra = {}) => ({
  uid, accessToken: `synthetic-token-${uid}`, refreshToken: 'synthetic-refresh',
  expiresAtMs: Date.now() + 3600_000, domain: 'www.codebuddy.cn', ...extra,
})
function makeStore(extra = {}) {
  const dataDir = extra.dataDir ?? mkdtempSync(join(tmpdir(), 'wb-model-rate-'))
  if (extra.dataDir === undefined) dirs.push(dataDir)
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
const rate = resetSeconds => ({
  ok: false, kind: 'soft_rate', status: 429,
  message: JSON.stringify({ code: 6004, msg: '请求量已达上限，请稍后重试', extra: { resetAt: resetSeconds } }),
})
async function request(shim, model) {
  assert.equal(await shim.ready, true)
  const response = await fetch(`${shim.baseUrl()}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${shim.token()}` },
    body: JSON.stringify({ model, messages: [], stream: false }),
    signal: AbortSignal.timeout(5000),
  })
  const text = await response.text()
  return { status: response.status, text, body: JSON.parse(text), retryAfter: response.headers.get('retry-after') }
}
async function withShim(store, chatStream, run) {
  const shim = createWorkBuddyShim({ store, catalog: { current: () => [] }, client: { chatStream } })
  try { await run(shim) } finally { await shim.close() }
}
function deadline(store, uid, model) {
  assert.ok(store.modelRateCooldowns instanceof Map, 'model cooldowns are separate from legacy global cooldowns')
  assert.ok(store.modelRateCooldowns.get(uid) instanceof Map)
  return store.modelRateCooldowns.get(uid).get(model)
}

for (const count of [1, 3]) {
  test(`${count}-account pool: A exhausts with 6004, repeat A is local 429, B still succeeds`, async () => {
    const uids = Array.from({ length: count }, (_, i) => `account-${i}`)
    const store = await pool(...uids)
    const seconds = Math.floor(Date.now() / 1000) + 300
    const calls = []
    await withShim(store, async (c, raw) => {
      const model = JSON.parse(raw).model
      calls.push({ uid: c.uid, model })
      return model === MODEL_A ? rate(seconds) : success()
    }, async shim => {
      const first = await request(shim, MODEL_A)
      assert.equal(first.status, 429)
      assert.equal(first.body.error.type, 'soft_rate')
      assert.match(first.body.error.message, /当前请求模型/)
      assert.ok(Number(first.retryAfter) > 0)
      assert.deepEqual(new Set(calls.map(c => c.uid)), new Set(uids))
      assert.equal(calls.length, count, 'one bounded pass, no account replay')
      for (const uid of uids) {
        assert.equal(deadline(store, uid, MODEL_A), seconds * 1000)
        assert.equal(store.rateBlocked(uid, MODEL_A), true)
        assert.equal(store.rateBlocked(uid, MODEL_B), false)
        assert.equal(store.rateBlocked(uid), false, 'model cooldown must not become a legacy account-wide cooldown')
      }
      assert.equal(store.rateCooldowns.size, 0, 'new 6004 writes only modelRateCooldowns')
      const second = await request(shim, MODEL_A)
      assert.equal(second.status, 429)
      assert.equal(second.body.error.type, 'soft_rate')
      assert.equal(calls.length, count, 'repeated cooled model never reaches upstream')
      await assert.rejects(() => store.resolve(MODEL_A), error => {
        assert.equal(error.kind, 'soft_rate')
        assert.equal(error.resetAtMs, seconds * 1000)
        assert.equal(error.poolSummary.rateLimited, count)
        return true
      })
      assert.equal((await request(shim, MODEL_B)).status, 200)
      assert.equal(calls.length, count + 1)
      assert.equal(calls.at(-1).model, MODEL_B)
    })
  })
}

test('B receiving 6004 neither extends nor replaces any A deadline', async () => {
  const store = await pool('a', 'b')
  const aSeconds = Math.floor(Date.now() / 1000) + 180
  const bSeconds = aSeconds + 600
  const calls = []
  await withShim(store, async (c, raw) => {
    const model = JSON.parse(raw).model
    calls.push([c.uid, model])
    return rate(model === MODEL_A ? aSeconds : bSeconds)
  }, async shim => {
    assert.equal((await request(shim, MODEL_A)).status, 429)
    const aDeadlines = ['a', 'b'].map(uid => deadline(store, uid, MODEL_A))
    assert.equal((await request(shim, MODEL_B)).status, 429)
    assert.equal(calls.length, 4)
    assert.equal(new Set(calls.map(c => JSON.stringify(c))).size, 4)
    assert.deepEqual(['a', 'b'].map(uid => deadline(store, uid, MODEL_A)), aDeadlines)
    for (const uid of ['a', 'b']) {
      assert.equal(store.rateDeadline(uid, MODEL_A), aSeconds * 1000)
      assert.equal(store.rateDeadline(uid, MODEL_B), bSeconds * 1000)
    }
    const errorA = await store.poolUnavailableError(new Map(), MODEL_A)
    const errorB = await store.poolUnavailableError(new Map(), MODEL_B)
    assert.equal(errorA.resetAtMs, aSeconds * 1000)
    assert.equal(errorB.resetAtMs, bSeconds * 1000)
    assert.equal((await request(shim, MODEL_A)).status, 429)
    assert.equal((await request(shim, MODEL_B)).status, 429)
    assert.equal(calls.length, 4)
    assert.equal(store.rateCooldowns.size, 0)
  })
})

test('legacy explicit no-model limits remain account-wide; deadline is global/model maximum', async () => {
  const store = await pool('a')
  const globalUntil = Date.now() + 120_000
  const aUntil = globalUntil + 120_000
  store.markRateLimited('a', globalUntil)
  store.markRateLimited('a', aUntil, MODEL_A)
  store.markRateLimited('a', globalUntil - 30_000, MODEL_B)
  assert.equal(store.rateCooldowns.get('a'), globalUntil)
  assert.equal(store.rateDeadline('a'), globalUntil)
  assert.equal(store.rateDeadline('a', MODEL_A), aUntil)
  assert.equal(store.rateDeadline('a', MODEL_B), globalUntil)
  assert.equal(store.rateDeadline('a', 'unseen-model'), globalUntil)
  store.markRateLimited('a', aUntil - 10_000, MODEL_A)
  assert.equal(deadline(store, 'a', MODEL_A), aUntil, 'a shorter repeat cooldown never shortens the existing deadline')
  const calls = []
  await withShim(store, async c => { calls.push(c.uid); return success() }, async shim => {
    for (const model of [MODEL_A, MODEL_B, 'unseen-model']) assert.equal((await request(shim, model)).status, 429)
    assert.deepEqual(calls, [])
    store.rateCooldowns.set('a', Date.now() - 1)
    assert.equal((await request(shim, 'unseen-model')).status, 200)
    assert.equal(store.rateCooldowns.has('a'), false)
    assert.equal(store.rateDeadline('a', MODEL_A), aUntil)
  })
})

test('positive balance clears only credit cooldown, never either model cooldown', async () => {
  const store = await pool('a')
  const until = Date.now() + 240_000
  store.markRateLimited('a', until, MODEL_A)
  store.markRateLimited('a', until + 60_000, MODEL_B)
  store.markCreditExhausted('a')
  store.noteCreditBalance('a', normalizeCreditsSummary({ TotalCredits: 10 }))
  assert.equal(store.creditBlocked('a'), false)
  assert.equal(store.rateBlocked('a', MODEL_A), true)
  assert.equal(store.rateBlocked('a', MODEL_B), true)
  assert.equal(deadline(store, 'a', MODEL_A), until)
  assert.equal(deadline(store, 'a', MODEL_B), until + 60_000)
  const calls = []
  await withShim(store, async c => { calls.push(c.uid); return success() }, async shim => {
    assert.equal((await request(shim, MODEL_A)).status, 429)
    assert.equal((await request(shim, MODEL_B)).status, 429)
    assert.deepEqual(calls, [])
    assert.equal((await request(shim, 'uncooled-model')).status, 200)
  })
})

test('model expiry restores routing immediately without clearing another model', async () => {
  const store = await pool('recover')
  const until = Date.now() + 240_000
  store.markRateLimited('recover', until, MODEL_A)
  store.markRateLimited('recover', until + 60_000, MODEL_B)
  const calls = []
  await withShim(store, async c => { calls.push(c.uid); return success() }, async shim => {
    assert.equal((await request(shim, MODEL_A)).status, 429)
    assert.deepEqual(calls, [])
    store.modelRateCooldowns.get('recover').set(MODEL_A, Date.now() - 1)
    assert.equal((await request(shim, MODEL_A)).status, 200)
    assert.deepEqual(calls, ['recover'])
    assert.equal(store.modelRateCooldowns.get('recover')?.has(MODEL_A) ?? false, false)
    assert.equal(deadline(store, 'recover', MODEL_B), until + 60_000)
    assert.equal((await request(shim, MODEL_B)).status, 429)
    assert.deepEqual(calls, ['recover'])
  })
})

test('removeAccount and logout erase model cooldowns without erasing another account prematurely', async () => {
  const store = await pool('a', 'b')
  const until = Date.now() + 240_000
  for (const uid of ['a', 'b']) {
    store.markRateLimited(uid, until, MODEL_A)
    store.markRateLimited(uid, until + 60_000, MODEL_B)
  }
  await store.removeAccount('a')
  assert.equal(store.modelRateCooldowns.has('a'), false)
  assert.equal(deadline(store, 'b', MODEL_A), until)
  await store.save(credential('a'))
  assert.equal(store.rateBlocked('a', MODEL_A), false, 're-login does not inherit a removed account cooldown')
  store.markRateLimited('a', until, MODEL_A)
  await store.logout()
  assert.equal(store.modelRateCooldowns.size, 0)
  assert.equal(store.rateCooldowns.size, 0)
  assert.equal((await store.accountPool()).length, 0)
})

for (const operation of ['removeAccount', 'logout']) {
  for (const reloginBeforeReply of [false, true]) {
    test(`in-flight ${operation}: late 6004 cannot cool a same-UID/token login ${reloginBeforeReply ? 'before' : 'after'} the reply`, async () => {
      const store = await pool('inflight-account')
      const original = await store.accounts.credential('inflight-account')
      const seconds = Math.floor(Date.now() / 1000) + 300
      let entered
      let release
      const started = new Promise(resolve => { entered = resolve })
      const replyGate = new Promise(resolve => { release = resolve })
      let calls = 0
      await withShim(store, async c => {
        assert.equal(c.uid, original.uid)
        assert.equal(c.accessToken, original.accessToken)
        calls++
        if (calls !== 1) return success()
        entered()
        await replyGate
        return rate(seconds)
      }, async shim => {
        // Attach rejection handling immediately; always release/collect this
        // request even if a lifecycle assertion fails.
        const pending = request(shim, MODEL_A)
        pending.catch(() => {})
        try {
          await Promise.race([
            started,
            pending.then(() => { throw new Error('request ended before mock upstream was entered') }),
          ])
          if (operation === 'removeAccount') await store.removeAccount(original.uid)
          else await store.logout()
          assert.equal(store.modelRateCooldowns.has(original.uid), false)
          assert.equal(store.rateCooldowns.has(original.uid), false)
          if (reloginBeforeReply) await store.save(original)
          release()
          await pending
          assert.equal(store.modelRateCooldowns.has(original.uid), false, 'old response must not resurrect a removed lifecycle cooldown')
          assert.equal(store.rateCooldowns.has(original.uid), false)
          assert.equal(store.creditBlocked(original.uid), false)
          if (!reloginBeforeReply) await store.save(original)
          assert.equal((await request(shim, MODEL_A)).status, 200)
          assert.equal(calls, 2, 're-login must reach upstream instead of receiving a local cooldown')
          assert.equal(store.rateBlocked(original.uid, MODEL_A), false)
        } finally {
          release()
          await pending.catch(() => {})
        }
      })
    })
  }
}

test('model-specific pool summaries use a generic label and never echo an untrusted model secret', async () => {
  const store = await pool('a', 'b')
  const secretModel = 'model-secret-Bearer-SYNTHETIC-DO-NOT-ECHO-\\"-\n'
  const seconds = Math.floor(Date.now() / 1000) + 240
  let calls = 0
  await withShim(store, async () => { calls++; return rate(seconds) }, async shim => {
    for (let i = 0; i < 2; i++) {
      const result = await request(shim, secretModel)
      assert.equal(result.status, 429)
      assert.match(result.body.error.message, /当前请求模型/)
      assert.equal(result.text.includes(secretModel), false)
      assert.equal(result.text.includes('SYNTHETIC-DO-NOT-ECHO'), false)
      assert.ok(Number(result.retryAfter) > 0)
    }
    assert.equal(calls, 2, 'only the initial bounded pass reaches upstream')
    const error = await store.poolUnavailableError(new Map(), secretModel)
    assert.match(error.message, /当前请求模型/)
    assert.equal(error.message.includes('SYNTHETIC-DO-NOT-ECHO'), false)
    assert.equal(JSON.stringify(error.poolSummary).includes('SYNTHETIC-DO-NOT-ECHO'), false)
  })
})

test('hard-credit fallback also passes the model, skipping its already-cooled account', async () => {
  const store = await pool('a', 'b', 'c')
  store.markRateLimited('b', Date.now() + 240_000, MODEL_A)
  const calls = []
  await withShim(store, async (c, raw) => {
    calls.push([c.uid, JSON.parse(raw).model])
    return c.uid === 'a' ? { ok: false, kind: 'hard_credit', status: 402, message: 'insufficient credits' } : success()
  }, async shim => {
    assert.equal((await request(shim, MODEL_A)).status, 200)
    assert.deepEqual(calls, [['a', MODEL_A], ['c', MODEL_A]])
    assert.equal(store.creditBlocked('a'), true)
    assert.equal(store.rateBlocked('b', MODEL_A), true)
    assert.equal(store.rateBlocked('b', MODEL_B), false)
  })
})

test('model routing continues to isolate disabled accounts and cross-realm credentials', async () => {
  const store = await pool('a', 'b')
  await store.accounts.save(credential('disabled', { enabled: false }), { activate: false })
  const foreign = makeStore({
    dataDir: store.dataDir,
    variant: { region: 'global', authFilename: '.global-test-auth.json', displayName: 'Test global', appName: 'Test global' },
  })
  await foreign.save(credential('a', { region: 'global', domain: 'www.workbuddy.ai' }))
  // A manually poisoned file must never make another realm's token routable.
  writeFileSync(join(store.accounts.dir, `${uidHashOf('poison')}.json`), JSON.stringify(
    credential('poison', { region: 'global', domain: 'www.workbuddy.ai' }),
  ))
  const seconds = Math.floor(Date.now() / 1000) + 240
  const calls = []
  await withShim(store, async (c, raw) => {
    const model = JSON.parse(raw).model
    calls.push([c.uid, model])
    return model === MODEL_A ? rate(seconds) : success()
  }, async shim => {
    assert.equal((await request(shim, MODEL_A)).status, 429)
    assert.deepEqual(calls, [['a', MODEL_A], ['b', MODEL_A]])
    assert.equal((await request(shim, MODEL_B)).status, 200)
    assert.equal(calls.length, 3)
    assert.ok(['a', 'b'].includes(calls.at(-1)[0]))
    const error = await store.poolUnavailableError(new Map(), MODEL_A)
    assert.equal(error.poolSummary.enabled, 2, 'disabled and foreign accounts do not inflate the pool summary')
    assert.equal(error.poolSummary.rateLimited, 2)
  })
  assert.equal(await store.accounts.credential('poison'), undefined)
  assert.equal(foreign.rateBlocked('a', MODEL_A), false, 'same uid in the other realm has independent cooldowns')
  const foreignCalls = []
  await withShim(foreign, async c => {
    foreignCalls.push(c.uid)
    assert.equal(c.domain, 'www.workbuddy.ai')
    return success()
  }, async shim => assert.equal((await request(shim, MODEL_A)).status, 200))
  assert.deepEqual(foreignCalls, ['a'])
})

let failures = 0
try {
  for (const { name, run } of tests) {
    try { await run(); console.log(`ok: ${name}`) }
    catch (error) { failures++; console.error(`not ok: ${name}`); console.error(error) }
  }
} finally {
  // Every root is the exact, verified mkdtemp result created above.
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true })
}
if (failures) {
  console.error(`${failures}/${tests.length} model-rate regressions failed`)
  process.exitCode = 1
} else console.log(`ok: all ${tests.length} model-rate regressions passed`)
