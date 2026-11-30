import assert from 'node:assert/strict'
import { normalizeCreditsSummary } from '../lib/upstream.js'
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAccountStore, importAccountTransfer, exportAccountTransfer, parseAccountTransfer, ACCOUNT_TRANSFER_MAX_BYTES } from '../lib/accounts.js'

const root = mkdtempSync(join(tmpdir(), 'wb-transfer-test-'))
let passed = 0
async function test(name, fn) { await fn(); passed++; console.log(`ok ${name}`) }
const row = (uid, extra = {}) => ({ uid, nickname: `Mock ${uid}`, email: `${uid}@example.invalid`, enterprise_id: 'mock-org', access_token: `mock-access-${uid}`, refresh_token: `mock-refresh-${uid}`, token_expires_at: 2000000000, domain: 'www.codebuddy.cn', enabled: true, ...extra })
const doc = (...accounts) => ({ channel: 'codebuddy', accounts })
try {
  const cn = createAccountStore({ realm: 'cn', dataDir: root })
  const global = createAccountStore({ realm: 'global', dataDir: root })
  await test('example import and same-structure export preserve metadata and seconds', async () => {
    assert.deepEqual(await importAccountTransfer(cn, doc(row('one'))), { imported: 1, added: 1, updated: 0 })
    assert.deepEqual(await exportAccountTransfer(cn), doc(row('one')))
    assert.equal((await cn.active()).uid, 'one')
  })
  await test('deduplicate last row, update existing and preserve active', async () => {
    const result = await importAccountTransfer(cn, doc(row('two'), row('one', { access_token: 'mock-updated' }), row('two', { nickname: 'last' })))
    assert.deepEqual(result, { imported: 2, added: 1, updated: 1 })
    assert.equal((await cn.active()).uid, 'one')
    assert.equal((await cn.active()).accessToken, 'mock-updated')
    assert.equal((await cn.list()).length, 2)
    assert.equal((await cn.credential('two')).nickname, 'last')
  })
  await test('whole-batch validation writes nothing on later error', async () => {
    const before = await exportAccountTransfer(cn)
    await assert.rejects(() => importAccountTransfer(cn, doc(row('three'), row('bad', { access_token: '' }))), /account 2/)
    assert.deepEqual(await exportAccountTransfer(cn), before)
  })
  await test('strict realm, channel, hostname and field validation', async () => {
    for (const invalid of [doc(row('bad', { domain: 'www.workbuddy.ai' })), { channel: 'workbuddy-ai', accounts: [row('bad')] }, doc(row('bad', { domain: 'evil.example' })), doc(row('bad', { domain: 'codebuddy.cn.evil.example' })), doc(row('bad', { enabled: 'false' })), doc(row('bad', { token_expires_at: '2000000000' })), doc(row('bad', { token_expires_at: 2000000000000 }))]) {
      assert.throws(() => parseAccountTransfer(invalid, 'cn'))
    }
    assert.equal((await global.list()).length, 0)
    assert.throws(() => parseAccountTransfer('{not JSON', 'cn'), /invalid account JSON/)
    assert.throws(() => parseAccountTransfer(' '.repeat(ACCOUNT_TRANSFER_MAX_BYTES + 1), 'cn'), /4 MB/)
  })
  await test('disabled remains readable/exportable, cannot activate or auto-promote', async () => {
    await importAccountTransfer(cn, doc(row('one', { enabled: false }), row('two', { enabled: false })))
    assert.equal((await cn.active()).uid, 'one')
    assert.equal((await cn.active()).enabled, false)
    assert.equal((await cn.list()).every(a => a.enabled === false), true)
    await assert.rejects(() => cn.activate('two'), /disabled/)
    await cn.remove('one')
    assert.equal(await cn.active(), undefined)
    assert.equal((await exportAccountTransfer(cn)).accounts[0].enabled, false)
  })
  await test('disabled-only new store never selects automatically', async () => {
    const isolated = createAccountStore({ realm: 'cn', dataDir: join(root, 'disabled-only') })
    await importAccountTransfer(isolated, doc(row('off', { enabled: false })))
    assert.equal(await isolated.activeHash(), undefined)
    assert.equal((await isolated.list()).length, 1)
  })
  await test('save activate:false preserves pointer and refresh preserves email/enabled', async () => {
    await cn.save({ uid: 'chosen', accessToken: 'mock-token', refreshToken: '', domain: 'www.codebuddy.cn', expiresAtMs: 2000000000000 })
    await cn.save({ uid: 'two', accessToken: 'mock-refreshed', refreshToken: '', domain: 'www.codebuddy.cn', expiresAtMs: 2000000000000 }, { activate: false })
    assert.equal((await cn.active()).uid, 'chosen')
    assert.equal((await cn.credential('two')).enabled, false)
    assert.equal((await cn.credential('two')).email, 'two@example.invalid')
  })
  await test('international and plugin credential documents round-trip safely', async () => {
    const international = { channel: 'workbuddy-ai', accounts: [row('world', { domain: 'www.workbuddy.ai' })] }
    await importAccountTransfer(global, international)
    assert.deepEqual(await exportAccountTransfer(global), international)
    await importAccountTransfer(cn, { version: 1, region: 'cn', enabled: false, auth: { accessToken: 'mock-own', refreshToken: '', expiresAt: 2000000000, domain: 'www.codebuddy.cn', realm: 'cn' }, account: { uid: 'own', email: 'own@example.invalid' } })
    assert.equal((await cn.credential('own')).enabled, false)
    assert.equal((await cn.credential('own')).email, 'own@example.invalid')
    await assert.rejects(() => importAccountTransfer(global, { region: 'cn', auth: { accessToken: 'mock', domain: 'www.workbuddy.ai', expiresAt: 2000000000 }, account: { uid: 'mismatch' } }), /realm mismatch/)
  })
  await test('runtime credit refresh caches every enabled account without changing active', async () => {
    const host = readFileSync(new URL('../lib/index.js', import.meta.url), 'utf8')
    const methods = host.slice(host.indexOf('  clearAccountCredits(hash)'), host.lastIndexOf('  /**', host.indexOf('   * The status document')))
    const helpers = new Function('safeMessage', `return new (class {${methods}})()`)(error => error.message)
    const { refreshCredits } = helpers
    const calls = [], noted = []
    const runtime = {
      accountCredits: new Map(),
      creditsRefreshes: new Map(),
      creditsVersions: new Map(),
      clearAccountCredits: helpers.clearAccountCredits,
      store: {
        accounts: { credential: async hash => ({ uid: hash, enabled: hash !== 'off' }) },
        accountPool: async () => [{ hash: 'a', enabled: true }, { hash: 'b', enabled: true }, { hash: 'off', enabled: false }],
        resolveAccount: async hash => { calls.push(hash); return { uid: hash } },
        noteCreditBalance: (uid, credits) => noted.push([uid, credits.total]),
      },
      client: { fetchCredits: async credential => normalizeCreditsSummary({ TotalCredits: credential.uid === 'a' ? 0 : 20 }) },
    }
    await Promise.all([refreshCredits.call(runtime), refreshCredits.call(runtime)])
    assert.deepEqual(calls, ['a', 'b'])
    assert.deepEqual(noted, [['a', 0], ['b', 20]])
    assert.equal(runtime.accountCredits.has('off'), false)
    assert.equal(runtime.credits, undefined)
    assert.equal(runtime.accountCredits.get('a').credits.total, 0)
    assert.equal(runtime.accountCredits.get('b').credits.total, 20)
    assert.ok(runtime.accountCredits.get('b').creditsUpdatedAtMs > 0)
    runtime.client.fetchCredits = async () => { throw new Error('mock service unavailable') }
    await refreshCredits.call(runtime)
    assert.equal(runtime.accountCredits.get('b').credits.total, 20)
    assert.equal(runtime.accountCredits.get('b').creditsError, 'mock service unavailable')
  })
  await test('valid near-limit JSON remains within route envelope after UI object transport', async () => {
    const text = JSON.stringify(doc(row('large', { nickname: '"'.repeat(2000000) })))
    assert.ok(Buffer.byteLength(text) < ACCOUNT_TRANSFER_MAX_BYTES)
    const document = JSON.parse(text)
    assert.ok(Buffer.byteLength(JSON.stringify({ action: 'import-json', provider: 'workbuddy', document })) < ACCOUNT_TRANSFER_MAX_BYTES + 65536)
    assert.equal(parseAccountTransfer(document, 'cn').length, 1)
  })
  await test('enable and disable preserve accounts and select enabled replacements', async () => {
    const pool = createAccountStore({ realm: 'cn', dataDir: join(root, 'enabled-toggle') })
    await importAccountTransfer(pool, doc(row('a'), row('b')))
    await pool.setEnabled('a', false)
    assert.equal((await pool.active()).uid, 'b')
    await pool.setEnabled('b', false)
    assert.equal((await pool.list()).length, 2)
    assert.equal((await pool.list()).every(a => !a.enabled), true)
    assert.equal(await pool.active(), undefined)
    await pool.setEnabled('a', true)
    assert.equal((await pool.active()).uid, 'a')
    assert.equal((await pool.credential('b')).enabled, false)
    await assert.rejects(() => pool.setEnabled('a', 'true'), /boolean/)
  })
  await test('route and UI security/error/cache wiring', async () => {
    const host = readFileSync(new URL('../lib/index.js', import.meta.url), 'utf8')
    const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
    const route = host.slice(host.indexOf('const accountsHandler'), host.indexOf('const checkInHandler'))
    assert.match(route, /req.method !== 'POST' \|\| !routeGuard\(req, accountsKey\)/)
    assert.match(route, /setHeader\('cache-control', 'no-store'\)/)
    assert.match(route, /readRouteBody\(req, ACCOUNT_TRANSFER_MAX_BYTES/)
    assert.match(route, /'import-json'/); assert.match(route, /'export-json'/)
    assert.match(client, /type: "file"/); assert.match(client, /URL.revokeObjectURL/)
    assert.match(client, /window.confirm\(L.exportConfirm\)/)
    assert.match(client, /doc\?\.ok === false/)
    assert.match(host, /resolveAccount\(account.hash\)/)
    assert.match(host, /noteCreditBalance\(credential.uid, credits\)/)
    assert.match(client, /L.allCredits/)
    assert.match(client, /action: "set-enabled"/)
    assert.match(route, /accounts\.setEnabled\(action.hash, action.enabled\)/)
    assert.doesNotMatch(client, /totalRemain|switchAccount/)
    assert.match(client, /h\("details", \{ className: "wb-section", open: true \}/)
    assert.match(client, /L.modelsAndContext/)
    assert.match(client, /role: "switch"/)
    assert.doesNotMatch(client, /h\("span", null, account.enabled === false \? L.accountDisabled : L.accountEnabled\)/)
    assert.match(client, /hash: account.hash \}, status\?\.accountsKey, account.hash/)
    assert.match(client, /load\(\{ silent: !!hash \}\)/)
    const toneBody = client.slice(client.indexOf('const creditTone ='), client.indexOf('const timeText ='))
    const creditTone = new Function(`${toneBody}; return creditTone`)()
    assert.equal(creditTone({ credits: normalizeCreditsSummary({ TotalCredits: 0 }) }), 'empty')
    assert.equal(creditTone({ credits: { total: 5, totalSize: 100 } }), 'low')
    assert.equal(creditTone({ credits: { total: 50, totalSize: 100 } }), 'ready')
    assert.equal(creditTone({ enabled: false, credits: { total: 50 } }), 'muted')
    assert.equal(creditTone({ creditsError: 'mock error', credits: { total: 50 } }), 'error')
    assert.match(client, /"aria-checked": account.enabled !== false/)
    assert.match(client, /action: "logout-account"/)
    assert.doesNotMatch(client, /account\.active|L\.accountActive|auth\.nickname/)
    assert.match(client, /accounts.map\(\(account\) => h\("div"/)
    assert.match(client, /setAccountEnabled\(account.hash, event.target.checked\)/)
  })
  console.log(`${passed} account transfer tests passed (mock credentials only)`)
} finally {
  assert.ok(root.startsWith(join(tmpdir(), 'wb-transfer-test-')))
  rmSync(root, { recursive: true, force: true })
  assert.equal(existsSync(root), false)
}
