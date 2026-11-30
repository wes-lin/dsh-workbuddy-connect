/**
 * More than one account per realm.
 *
 * The plugin used to hold exactly one credential per variant, in one file at the
 * data dir root. That is the common case and stays the common case — but the
 * upstream lets one person have several accounts, and swapping between them meant
 * signing out and back in through a device-authorization flow each time.
 *
 * Layout: one directory per realm, one file per account, one pointer naming the
 * active one.
 *
 *     <dataDir>/accounts/cn/<uidHash>.json
 *     <dataDir>/accounts/cn/active.json      -> { "uidHash": "…" }
 *     <dataDir>/accounts/global/…
 *
 * The file name is a hash of the uid rather than the uid itself: a directory
 * listing is cheap to leak (a screenshot, a bug report paste) and a uid is a
 * stable account identifier. The hash is not a secret — it is derived from the
 * uid, which is why the uid is still stored *inside* the file where it is
 * needed.
 *
 * The realm split is a safety property, not tidiness: the two products' tokens
 * are not interchangeable, and a CN token offered to the international gateway
 * fails at request time, far from the point where the wrong account was picked.
 *
 * @module dsh-workbuddy-connect/accounts
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { parseWorkBuddyAuth, readJsonFile, writeJsonAtomic } from './auth.js'
import { realmOf } from './upstream.js'

/** Directory name under the plugin data dir. */
const ACCOUNTS_DIR_NAME = 'accounts'

/** The pointer file naming the active account, per realm. */
const POINTER_FILENAME = 'active.json'

/** Characters a uid hash may use, so a hostile uid cannot escape the directory. */
const UID_HASH_PATTERN = /^[0-9a-f]{16}$/

/**
 * Hash a uid into a file name.
 *
 * Truncated to 16 hex characters (64 bits): this is a file name, not a security
 * boundary, and a collision would need two real accounts sharing a truncated
 * digest to matter. The full uid is preserved inside the file.
 */
export function uidHashOf(uid) {
  return createHash('sha256').update(`workbuddy-account:${uid}`).digest('hex').slice(0, 16)
}

/** Refuse a uid that yields no usable hash, rather than writing to `undefined`. */
function requireHash(uid) {
  if (typeof uid !== 'string' || uid === '') throw new Error('workbuddy: account has no uid; cannot store it')
  const hash = uidHashOf(uid)
  if (!UID_HASH_PATTERN.test(hash)) throw new Error('workbuddy: account uid did not produce a usable file name')
  return hash
}

/**
 * One realm's account list.
 *
 * Stateless apart from its directory: every method reads the disk. That is what
 * lets a switch take effect for the very next request without restarting, and it
 * means a stale in-memory copy can never disagree with what is stored.
 */
export class WorkBuddyAccountStore {
  /**
   * @param {object} options
   * @param {'cn'|'global'} options.realm Which product's accounts these are.
   * @param {string} options.dataDir The plugin data directory.
   */
  constructor(options) {
    this.realm = options.realm
    this.dir = join(options.dataDir, ACCOUNTS_DIR_NAME, options.realm)
  }

  pointerPath() {
    return join(this.dir, POINTER_FILENAME)
  }

  /** Every stored credential file, ignoring the pointer. */
  #credentialFiles() {
    let entries
    try {
      entries = readdirSync(this.dir)
    } catch {
      return []
    }
    return entries
      .filter(name => name.endsWith('.json') && name !== POINTER_FILENAME)
      .map(name => join(this.dir, name))
  }

  #readCredential(path) {
    try {
      return parseWorkBuddyAuth(readFileSync(path, 'utf8'))
    } catch {
      return undefined
    }
  }

  /** The active account's uid hash, or undefined when nothing is active. */
  async activeHash() {
    const pointer = readJsonFile(this.pointerPath())
    const hash = pointer?.['uidHash']
    if (typeof hash !== 'string' || !UID_HASH_PATTERN.test(hash)) return undefined
    // A pointer to a file that no longer exists is the same as no pointer: the
    // honest answer is "nothing is active", not a broken credential.
    return existsSync(join(this.dir, `${hash}.json`)) ? hash : undefined
  }

  /**
   * One stored credential by its handle, or undefined.
   *
   * The card only ever sees hashes, so the scheduler identifies each account the
   * same way. The realm check is repeated here: a record in this realm's
   * directory that names the other product must never be sent to this gateway.
   */
  async credential(handle) {
    const hash = await this.#resolveHandle(handle)
    const credential = this.#readCredential(join(this.dir, `${hash}.json`))
    if (credential === undefined || realmOf(credential) !== this.realm) return undefined
    return credential
  }

  /**
   * The active credential, or undefined.
   *
   * Verified against this realm on the way out. A credential that names another
   * realm is not returned: it would be sent to the wrong gateway.
   */
  async active() {
    const hash = await this.activeHash()
    if (hash === undefined) return undefined
    const credential = this.#readCredential(join(this.dir, `${hash}.json`))
    if (credential === undefined) return undefined
    if (realmOf(credential) !== this.realm) return undefined
    return credential
  }

  /**
   * Import the single credential file this plugin used to keep, once.
   *
   * Every existing install has exactly one credential at the data dir root, and
   * an upgrade must not look like a sign-out. The import is additive: the legacy
   * file is left in place, because it is also what an older version of the plugin
   * would read after a downgrade, and deleting the user's only credential to
   * tidy up is not worth that risk.
   *
   * Idempotent: importing the same file twice updates one account.
   *
   * @param {string} legacyPath The single-file credential path.
   * @returns {Promise<boolean>} Whether anything was imported.
   */
  async importLegacyFile(legacyPath) {
    let text
    try {
      text = readFileSync(legacyPath, 'utf8')
    } catch {
      return false
    }
    const credential = parseWorkBuddyAuth(text)
    if (credential === undefined) return false
    if (realmOf(credential) !== this.realm) return false
    if (typeof credential.uid !== 'string' || credential.uid === '') return false
    const hash = uidHashOf(credential.uid)
    const target = join(this.dir, `${hash}.json`)
    // Never overwrite a newer stored copy with the legacy one: after the first
    // import the account file is the one that gets refreshed, so the legacy file
    // is progressively staler.
    if (!existsSync(target)) {
      writeJsonAtomic(target, credentialDocument(credential))
    }
    // Only claim the active slot if nothing holds it yet, so an upgrade does not
    // silently switch away from an account the user chose afterwards.
    if (await this.activeHash() === undefined && credential.enabled !== false) {
      writeJsonAtomic(this.pointerPath(), { version: 1, uidHash: hash })
    }
    return true
  }

  /**
   * Store a credential and make it the active one.
   *
   * Saving is "use this account now": the caller has just signed in or imported
   * it, and a save that left some other account active would look like the
   * sign-in had not worked.
   */
  async save(input, { activate = true } = {}) {
    // Accepts either a parsed credential or the document shape that lives on
    // disk. Both arrive in practice: a sign-in produces the former, and importing
    // an existing file (or migrating the single-file layout) produces the latter.
    const credential = normalizeCredential(input)
    if (credential === undefined) throw new Error('workbuddy: refusing to store an unreadable credential')
    const realm = realmOf(credential)
    if (realm !== this.realm) {
      throw new Error(
        `refusing to store a ${realm === 'cn' ? 'WorkBuddy (CN)' : 'WorkBuddy AI'} credential`
        + ` in the ${this.realm === 'cn' ? 'WorkBuddy (CN)' : 'WorkBuddy AI'} account list`,
      )
    }
    const hash = requireHash(credential.uid)
    const previous = this.#readCredential(join(this.dir, `${hash}.json`))
    credential.enabled ??= previous?.enabled ?? true
    credential.email ??= previous?.email
    writeJsonAtomic(join(this.dir, `${hash}.json`), credentialDocument(credential))
    if (activate && credential.enabled !== false) writeJsonAtomic(this.pointerPath(), { version: 1, uidHash: hash })
  }

  /**
   * Make an existing account active.
   *
   * Throws when the uid is not stored. Falling back to "no account" would sign
   * the user out, and falling back to a different account would send their
   * requests to somebody else's — both worse than an error the card can show.
   */
  async activate(handle) {
    const hash = await this.#resolveHandle(handle)
    const credential = await this.credential(hash)
    if (credential === undefined || credential.enabled === false) throw new Error('workbuddy: account is disabled or unavailable')
    writeJsonAtomic(this.pointerPath(), { version: 1, uidHash: hash })
  }

  /** Persist account availability and promote an enabled replacement if needed. */
  async setEnabled(handle, enabled) {
    if (typeof enabled !== 'boolean') throw new Error('workbuddy: enabled must be a boolean')
    const hash = await this.#resolveHandle(handle)
    const credential = await this.credential(hash)
    if (credential === undefined) throw new Error('workbuddy: account is unavailable')
    await this.save({ ...credential, enabled }, { activate: false })
    const active = await this.active()
    if (active?.enabled !== false && active !== undefined) return
    const replacement = (await this.list()).find(account => account.enabled !== false)
    if (replacement !== undefined) await this.activate(replacement.hash)
    else rmSync(this.pointerPath(), { force: true })
  }

  /**
   * Turn a handle into a stored account's hash.
   *
   * A handle is the uid hash the list handed out, or a full uid when the caller
   * already has one (a sign-in does). Callers that only ever saw the list must
   * use the hash: the list deliberately does not carry the full uid.
   */
  async #resolveHandle(handle) {
    if (typeof handle !== 'string' || handle === '') {
      throw new Error('workbuddy: an account handle is required')
    }
    const direct = UID_HASH_PATTERN.test(handle) ? handle : undefined
    if (direct !== undefined && existsSync(join(this.dir, `${direct}.json`))) return direct
    const hash = requireHash(handle)
    if (!existsSync(join(this.dir, `${hash}.json`))) {
      throw new Error(`workbuddy: unknown account ${JSON.stringify(handle.slice(0, 8))}; add it first`)
    }
    return hash
  }

  /**
   * Forget one account.
   *
   * When the removed account was the active one, another is promoted rather
   * than leaving the variant signed out while a usable credential is still on
   * disk. When it was the last one, nothing is promoted and the variant is
   * genuinely signed out.
   */
  async remove(handle) {
    const hash = await this.#resolveHandle(handle)
    // Read the pointer BEFORE deleting the file. `activeHash()` treats a pointer
    // to a missing file as "nothing active", so asking afterwards would always
    // look like this account was not the active one and the promotion below
    // would never run.
    const wasActive = await this.activeHash() === hash
    const target = join(this.dir, `${hash}.json`)
    if (existsSync(target)) rmSync(target, { force: true })
    if (!wasActive) return
    rmSync(this.pointerPath(), { force: true })
    const remaining = (await this.list()).filter(account => account.hash !== hash && account.enabled !== false)
    // `remaining` is already ordered oldest-first by uid, which is stable and
    // predictable; the point is only that *something* usable becomes active.
    if (remaining.length > 0) await this.activate(remaining[0].hash)
  }

  /**
   * Forget every account in this realm.
   *
   * Clearing is deliberately a whole-realm operation: the two products' tokens
   * are not interchangeable, so "clear all" in the CN row must not touch the
   * international accounts. The credential store's single-file copy is left to
   * its own logout path — this method owns only the account list.
   */
  async clear() {
    for (const path of this.#credentialFiles()) {
      try {
        rmSync(path, { force: true })
      } catch {
        // A file that cannot be removed is not worth failing the whole clear.
      }
    }
    try {
      rmSync(this.pointerPath(), { force: true })
    } catch {
      // As above: idempotent, safe to call when nothing is there.
    }
  }

  /**
   * The accounts this realm holds, oldest name first.
   *
   * Deliberately a summary: the page renders this, so it carries no token and no
   * full uid. `expired` is reported rather than filtered — an expired account is
   * precisely the one the user needs to see, so they know to sign in again.
   */
  async list() {
    const activeHash = await this.activeHash()
    const accounts = []
    for (const path of this.#credentialFiles()) {
      const credential = this.#readCredential(path)
      if (credential === undefined) continue
      if (realmOf(credential) !== this.realm) continue
      if (typeof credential.uid !== 'string' || credential.uid === '') continue
      const hash = uidHashOf(credential.uid)
      accounts.push({
        // NOT the full uid: the handle is the hash, and the short prefix is
        // enough for a human to tell two accounts apart. A screenshot of the
        // card should not be a copy of a stable account identifier.
        uidShort: credential.uid.slice(0, 8),
        hash,
        ...credential.nickname === undefined ? {} : { nickname: credential.nickname },
        enabled: credential.enabled !== false,
        expiresAtMs: credential.expiresAtMs,
        expired: !(credential.expiresAtMs > Date.now()),
        active: hash === activeHash,
      })
    }
    accounts.sort((a, b) => a.uidShort.localeCompare(b.uidShort))
    return accounts
  }
}

/**
 * Serialize in the cross-tool layout the store already writes.
 *
 * Duplicated from auth.js's private `ownDocument` on purpose: that one is not
 * exported, and widening its export would tempt other modules to depend on the
 * single-file layout this module exists to move past. The format itself must
 * stay identical — the same file is read by other tools.
 */
function normalizeCredential(input) {
  if (typeof input !== 'object' || input === null) return undefined
  if (typeof input.accessToken === 'string') return input
  // A document: parse it through the same reader the store uses for its own
  // files, so the two shapes cannot drift.
  return parseWorkBuddyAuth(JSON.stringify(input))
}

function credentialDocument(credential) {
  const region = realmOf(credential)
  return {
    version: 1,
    region,
    enabled: credential.enabled !== false,
    auth: {
      accessToken: credential.accessToken,
      refreshToken: credential.refreshToken,
      expiresAt: Math.floor(credential.expiresAtMs / 1000),
      ...credential.refreshExpiresAtMs === undefined ? {} : { refreshExpiresAt: Math.floor(credential.refreshExpiresAtMs / 1000) },
      domain: credential.domain,
      realm: region,
    },
    account: {
      uid: credential.uid,
      ...credential.enterpriseId === undefined ? {} : { enterpriseId: credential.enterpriseId },
      ...credential.nickname === undefined ? {} : { nickname: credential.nickname },
      ...credential.email === undefined ? {} : { email: credential.email },
    },
  }
}

export const ACCOUNT_TRANSFER_MAX_BYTES = 4 * 1024 * 1024

const CHANNEL_REALMS = { codebuddy: 'cn', 'workbuddy-ai': 'global', 'codebuddy-ai': 'global' }
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)

/** Strict transfer validation: never infer a realm from an unknown host. */
function transferDomain(domain, realm) {
  if (typeof domain !== 'string' || domain !== domain.trim() || !/^(?:[a-z0-9-]+\.)*(?:codebuddy|workbuddy)\.(?:cn|ai)$/i.test(domain)) {
    throw new Error('account domain must be a CodeBuddy/WorkBuddy hostname')
  }
  const domainRealm = domain.toLowerCase().endsWith('.ai') ? 'global' : 'cn'
  if (domainRealm !== realm) throw new Error('account domain belongs to a different realm')
  return domain.toLowerCase()
}

/** Validate every row before the first write; errors never echo credential values. */
export function parseAccountTransfer(input, realm) {
  if (realm !== 'cn' && realm !== 'global') throw new Error('unknown account realm')
  if (typeof input === 'string') {
    if (Buffer.byteLength(input, 'utf8') > ACCOUNT_TRANSFER_MAX_BYTES) throw new Error('account JSON exceeds 4 MB')
    try { input = JSON.parse(input) } catch { throw new Error('invalid account JSON') }
  }
  if (!isObject(input)) throw new Error('expected an account JSON object')
  if (Buffer.byteLength(JSON.stringify(input), 'utf8') > ACCOUNT_TRANSFER_MAX_BYTES) throw new Error('account JSON exceeds 4 MB')
  let rows
  if (Array.isArray(input.accounts)) {
    if (CHANNEL_REALMS[input.channel] !== realm) throw new Error('channel does not match the selected edition')
    rows = input.accounts
  } else if (isObject(input.auth)) {
    rows = [input]
  } else throw new Error('expected channel and accounts, or a plugin credential document')
  if (rows.length === 0 || rows.length > 10000) throw new Error('accounts must contain 1–10000 entries')
  const unique = new Map()
  rows.forEach((row, index) => {
    try {
      if (!isObject(row)) throw new Error('expected an account object')
      let credential
      if (isObject(row.auth)) {
        credential = normalizeCredential(row)
        if (credential === undefined) throw new Error('invalid plugin credential')
        if (row.region !== undefined && row.region !== realm) throw new Error('credential realm mismatch')
        if (row.auth.realm !== undefined && row.auth.realm !== realm) throw new Error('credential realm mismatch')
        credential.enabled = row.enabled === undefined ? true : row.enabled
        credential.email = row.account?.email
      } else {
        credential = {
          uid: row.uid, nickname: row.nickname, email: row.email,
          enterpriseId: row.enterprise_id, accessToken: row.access_token,
          refreshToken: row.refresh_token ?? '', expiresAtMs: row.token_expires_at * 1000,
          domain: row.domain, region: realm, enabled: row.enabled === undefined ? true : row.enabled,
        }
        if (!Number.isSafeInteger(row.token_expires_at) || row.token_expires_at < 0 || row.token_expires_at > 253402300799) {
          throw new Error('token_expires_at must be Unix seconds')
        }
      }
      if (typeof credential.uid !== 'string' || credential.uid.trim() === '') throw new Error('uid is required')
      if (typeof credential.accessToken !== 'string' || credential.accessToken.trim() === '') throw new Error('access_token is required')
      if (typeof credential.refreshToken !== 'string') throw new Error('refresh_token must be a string')
      if (!Number.isFinite(credential.expiresAtMs) || credential.expiresAtMs < 0) throw new Error('invalid token expiry')
      if (typeof credential.enabled !== 'boolean') throw new Error('enabled must be a boolean')
      for (const key of ['nickname', 'email', 'enterpriseId']) {
        if (credential[key] !== undefined && typeof credential[key] !== 'string') throw new Error(`${key} must be a string`)
      }
      credential.domain = transferDomain(credential.domain, realm)
      credential.region = realm
      unique.set(credential.uid, credential) // duplicate uid: last validated row wins
    } catch (error) { throw new Error(`account ${index + 1}: ${error.message}`) }
  })
  return [...unique.values()]
}

export async function importAccountTransfer(store, input) {
  const credentials = parseAccountTransfer(input, store.realm)
  const active = await store.activeHash()
  const existing = new Set((await store.list()).map(account => account.hash))
  let added = 0
  for (const credential of credentials) {
    if (!existing.has(uidHashOf(credential.uid))) added++
    await store.save(credential, { activate: false })
  }
  // An existing pointer (including a deliberately disabled current account) is
  // never stolen. Only a previously empty store selects its first enabled row.
  if (active === undefined) {
    const first = credentials.find(credential => credential.enabled !== false)
    if (first !== undefined) await store.activate(first.uid)
  }
  return { imported: credentials.length, added, updated: credentials.length - added }
}

export async function exportAccountTransfer(store) {
  const accounts = []
  for (const summary of await store.list()) {
    const credential = await store.credential(summary.hash)
    if (credential === undefined) throw new Error('account changed during export; retry')
    accounts.push({
      uid: credential.uid,
      nickname: credential.nickname ?? '', email: credential.email ?? '',
      enterprise_id: credential.enterpriseId ?? '',
      access_token: credential.accessToken, refresh_token: credential.refreshToken,
      token_expires_at: Math.floor(credential.expiresAtMs / 1000),
      domain: transferDomain(credential.domain, store.realm), enabled: credential.enabled !== false,
    })
  }
  const result = { channel: store.realm === 'cn' ? 'codebuddy' : 'workbuddy-ai', accounts }
  if (Buffer.byteLength(JSON.stringify(result), 'utf8') > ACCOUNT_TRANSFER_MAX_BYTES) throw new Error('account export exceeds 4 MB')
  return result
}

/** Create the store for one realm. */
export function createAccountStore(options) {
  return new WorkBuddyAccountStore(options)
}

/** The accounts directory for one realm, for diagnostics. */
export function accountsDirOf(dataDir, realm) {
  return join(dataDir, ACCOUNTS_DIR_NAME, realm)
}

/** Create it if absent (mode 0700: it holds credentials). */
export function ensureAccountsDir(dataDir, realm) {
  const dir = accountsDirOf(dataDir, realm)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  return dir
}