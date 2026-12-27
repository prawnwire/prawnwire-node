import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Prawnwire, PrawnwireError, webhooks, type PrawnwireOptions } from '../src/index'
import { ConformanceMock, deepEqual, type ExpectedRequest, type PlannedResponse } from './conformance-mock'

// Runs every case and every webhook vector of test/conformance/cases.json (a copy of the shared contract suite,
// see conformance/README.md in the contract repository) against a local mock HTTP server.

interface Case {
  id: string
  description: string
  client?: { apiKey?: string | null; env?: Record<string, string>; baseUrl?: string; timeoutMs?: number }
  operation: string
  /** The path parameters of a Templates or Newsletters case, in order. The other inputs are the payload. */
  pathParams?: string[]
  input: Record<string, any>
  request: ExpectedRequest | null
  response: PlannedResponse | null
  expect: {
    result?: unknown
    error?: { status: number; code: string | number; message: string; messageExact?: boolean; retryAfter: number | null }
    requestCount?: number
    absentKeys?: string[]
  }
}

interface SignatureCase {
  id: string
  description: string
  secret: string
  payload: string
  header: string
  now: number
  toleranceSeconds: number
  valid: boolean
}

const suite = JSON.parse(readFileSync(new URL('./conformance/cases.json', import.meta.url), 'utf8')) as {
  constants: { apiKey: string }
  cases: Case[]
  webhookSignatureCases: SignatureCase[]
}

/** `{"$bytesBase64"}` and `{"$datetime"}` markers become real bytes and dates. */
function revive(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(revive)
  if (typeof value !== 'object' || value === null) return value
  const record = value as Record<string, unknown>
  if (typeof record.$bytesBase64 === 'string') return new Uint8Array(Buffer.from(record.$bytesBase64, 'base64'))
  if (typeof record.$datetime === 'string') return new Date(record.$datetime)
  return Object.fromEntries(Object.entries(record).map(([key, item]) => [key, revive(item)]))
}

type Input = Record<string, any>
const split = <K extends string>(input: Input, ...keys: K[]) => {
  const { [keys[0] as K]: first, ...rest } = input as Record<K, any>
  return [first, rest] as const
}

/** The SDK call for each neutral operation name. */
const operations: Record<string, (c: Prawnwire, input: Input) => Promise<unknown>> = {
  me: (c) => c.me(),
  'domains.list': (c) => c.domains.list(),
  'members.list': (c) => c.members.list(),
  'plans.list': (c) => c.plans.list(),
  'emails.send': (c, i) => c.emails.send(i as any),
  'emails.sendBatch': (c, i) => c.emails.sendBatch(i.messages),
  'emails.list': (c, i) => c.emails.list(i),
  'emails.get': (c, i) => c.emails.get(i.id),
  'suppressions.list': (c, i) => c.suppressions.list(i),
  'suppressions.create': (c, i) => c.suppressions.create(i.addresses),
  'suppressions.delete': (c, i) => c.suppressions.delete(i.addresses),
  'contacts.upsert': (c, i) => c.contacts.upsert(i as any),
  'contacts.list': (c, i) => c.contacts.list(i),
  'contacts.recent': (c, i) => c.contacts.recent(i as any),
  'contacts.get': (c, i) => c.contacts.get(i.contactId),
  'contacts.addTag': (c, i) => c.contacts.addTag(i as any),
  'contacts.removeTag': (c, i) => c.contacts.removeTag(i as any),
  'lists.list': (c) => c.lists.list(),
  'fields.list': (c) => c.fields.list(),
  'tags.list': (c) => c.tags.list(),
  'hooks.create': (c, i) => c.hooks.create(i as any),
  'hooks.delete': (c, i) => c.hooks.delete(i.hookId),
  'agentMailboxes.create': (c, i) => c.agentMailboxes.create(i as any),
  'agentMailboxes.list': (c, i) => c.agentMailboxes.list(i),
  'agentMailboxes.get': (c, i) => c.agentMailboxes.get(i.address),
  'agentMailboxes.delete': (c, i) => c.agentMailboxes.delete(i.address),
  'agentMailboxes.update': (c, i) => c.agentMailboxes.update(i.address, i.changes),
  'agentMailboxes.createKey': (c, i) => c.agentMailboxes.createKey(i.address, i.options),
  'agentMailboxes.getPolicy': (c, i) => c.agentMailboxes.getPolicy(i.address),
  'agentMailboxes.updatePolicy': (c, i) => c.agentMailboxes.updatePolicy(i.address, i.changes),
  'agentMailboxes.replaceRules': (c, i) => c.agentMailboxes.replaceRules(i.address, i.rules),
  'agentMailboxes.messages.list': (c, i) => c.agentMailboxes.messages.list(...split(i, 'address')),
  'agentMailboxes.messages.get': (c, i) => c.agentMailboxes.messages.get(i.address, i.id),
  'agentMailboxes.messages.send': (c, i) => c.agentMailboxes.messages.send(...split(i, 'address')),
  'agentMailboxes.messages.downloadAttachment': async (c, i) => {
    const download = await c.agentMailboxes.messages.downloadAttachment(i.address, i.id, i.attachmentId)
    return { contentBase64: Buffer.from(download.content).toString('base64'), contentType: download.contentType, filename: download.filename }
  },
  'agentMailboxes.messages.move': (c, i) => c.agentMailboxes.messages.move(i.address, i.id, i.folder),
  'agentMailboxes.messages.setLabels': (c, i) => c.agentMailboxes.messages.setLabels(i.address, i.id, i.changes),
  'agentMailboxes.threads.list': (c, i) => c.agentMailboxes.threads.list(...split(i, 'address')),
  'agentMailboxes.threads.get': (c, i) => c.agentMailboxes.threads.get(i.address, i.threadId),
  'agentWebhooks.create': (c, i) => c.agentWebhooks.create(i as any),
  'agentWebhooks.list': (c) => c.agentWebhooks.list(),
  'agentWebhooks.get': (c, i) => c.agentWebhooks.get(i.id),
  'agentWebhooks.delete': (c, i) => c.agentWebhooks.delete(i.id),
  'agentWebhooks.deliveries': (c, i) => c.agentWebhooks.deliveries(...split(i, 'id')),
  'agentWebhooks.test': (c, i) => c.agentWebhooks.test(i.id),
  'agentWebhooks.resend': (c, i) => c.agentWebhooks.resend(i.id, i.deliveryId),
}

/** The Templates and Newsletters operations share one shape (conformance README, 2.1): path parameters first, then the rest as one object. */
function generic(operation: string, pathParams: string[]): (c: Prawnwire, input: Input) => Promise<unknown> {
  const [namespace, method] = operation.split('.') as [string, string]
  return (c, input) => {
    const payload = Object.fromEntries(Object.entries(input).filter(([key]) => !pathParams.includes(key)))
    const keys = Object.keys(payload)
    const batch = keys.length === 1 && ['contacts', 'events', 'messages'].includes(keys[0]!) ? payload[keys[0]!] : payload
    const args = [...pathParams.map((key) => input[key]), ...(keys.length ? [batch] : [])]
    const resource = (c as unknown as Record<string, Record<string, (...a: unknown[]) => Promise<unknown>>>)[namespace]!
    return resource[method]!(...args)
  }
}

/** The neutral JSON form of a result: absent and `undefined` both mean "no value" and become `null` at the top. */
const neutral = (value: unknown): unknown => (value === undefined ? null : JSON.parse(JSON.stringify(value)))

/** Every key of `expected` is in `actual` with an equal value. Extra keys in `actual` are allowed (section 4). */
function contains(expected: unknown, actual: unknown, path = 'result'): string | undefined {
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) return `${path}: expected an array of ${expected.length}`
    for (const [i, item] of expected.entries()) {
      const difference = contains(item, actual[i], `${path}[${i}]`)
      if (difference) return difference
    }
    return undefined
  }
  if (typeof expected === 'object' && expected !== null) {
    if (typeof actual !== 'object' || actual === null || Array.isArray(actual)) return `${path}: expected an object`
    for (const [key, value] of Object.entries(expected)) {
      if (!(key in actual)) return `${path}.${key} is missing`
      const difference = contains(value, (actual as Record<string, unknown>)[key], `${path}.${key}`)
      if (difference) return difference
    }
    return undefined
  }
  return deepEqual(expected, actual) ? undefined : `${path}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
}

let mock: ConformanceMock
let executed = 0

beforeAll(async () => {
  mock = await ConformanceMock.start()
})
afterAll(async () => {
  await mock.close()
})

describe('conformance cases', () => {
  for (const testCase of suite.cases) {
    it(`${testCase.id}: ${testCase.description}`, async () => {
      mock.arm(testCase.request, testCase.response)
      const options: PrawnwireOptions = { baseUrl: (testCase.client?.baseUrl ?? '{MOCK_BASE}').replace('{MOCK_BASE}', mock.baseUrl) }
      if (testCase.client?.timeoutMs !== undefined) options.timeoutMs = testCase.client.timeoutMs
      const apiKey = testCase.client && 'apiKey' in testCase.client ? testCase.client.apiKey : suite.constants.apiKey

      const saved = process.env.PRAWNWIRE_API_KEY
      delete process.env.PRAWNWIRE_API_KEY
      Object.assign(process.env, testCase.client?.env ?? {})
      let outcome: { result: unknown } | { error: unknown }
      try {
        const client = new Prawnwire(apiKey ?? undefined, options)
        const call = testCase.pathParams ? generic(testCase.operation, testCase.pathParams) : operations[testCase.operation]
        outcome = testCase.operation === 'client.construct' ? { result: null } : { result: neutral(await call!(client, revive(testCase.input) as Input)) }
      } catch (error) {
        outcome = { error }
      } finally {
        if (saved === undefined) delete process.env.PRAWNWIRE_API_KEY
        else process.env.PRAWNWIRE_API_KEY = saved
      }

      expect(testCase.operation === 'client.construct' || testCase.pathParams !== undefined || testCase.operation in operations, `no SDK call for ${testCase.operation}`).toBe(true)
      expect(mock.mismatches, 'the request the mock saw').toEqual([])
      expect(mock.requestCount, 'request count').toBe(testCase.expect.requestCount ?? (testCase.operation === 'client.construct' ? 0 : 1))

      if ('error' in outcome) {
        const expected = testCase.expect.error
        expect(expected, `unexpected failure: ${String(outcome.error)}`).toBeDefined()
        expect(outcome.error).toBeInstanceOf(PrawnwireError)
        const error = outcome.error as PrawnwireError
        expect(error.status).toBe(expected!.status)
        expect(error.code).toBe(expected!.code)
        if (expected!.messageExact === false) expect(error.message.startsWith(expected!.message)).toBe(true)
        else expect(error.message).toBe(expected!.message)
        expect(error.retryAfter ?? null).toBe(expected!.retryAfter)
      } else {
        expect(testCase.expect.error, 'the call should have failed').toBeUndefined()
        const result = outcome.result
        expect(contains(testCase.expect.result, result)).toBeUndefined()
        for (const key of testCase.expect.absentKeys ?? []) expect(result).not.toHaveProperty(key)
      }
      executed += 1
    })
  }

  it('ran every case in the file', () => {
    expect(suite.cases.length).toBeGreaterThan(0)
    expect(executed).toBe(suite.cases.length)
  })
})

describe('webhook signature vectors', () => {
  let verified = 0
  for (const vector of suite.webhookSignatureCases) {
    it(`${vector.id}: ${vector.description}`, () => {
      const options = { toleranceSeconds: vector.toleranceSeconds, now: vector.now }
      expect(webhooks.verifySignature(vector.payload, vector.header, vector.secret, options)).toBe(vector.valid)
      expect(webhooks.verifySignature(new TextEncoder().encode(vector.payload), vector.header, vector.secret, options)).toBe(vector.valid)
      verified += 1
    })
  }

  it('ran every vector in the file', () => {
    expect(suite.webhookSignatureCases.length).toBeGreaterThan(0)
    expect(verified).toBe(suite.webhookSignatureCases.length)
  })
})
