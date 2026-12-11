import { afterEach, describe, expect, it } from 'vitest'
import { Prawnwire, PrawnwireError, type FetchLike, type PrawnwireOptions } from '../src/index'
import { startMock, type Mock, type Recorded, type Reply } from './mock-server'

const KEY = 'pw_test_unit-test-key'
const ADDRESS = 'walk-3@example.com'

let mock: Mock | undefined
afterEach(async () => {
  await mock?.close()
  mock = undefined
})

async function setup(reply: (request: Recorded, index: number) => Reply, options: PrawnwireOptions = {}) {
  mock = await startMock(reply)
  return new Prawnwire(KEY, { baseUrl: mock.url, ...options })
}

async function failure(promise: Promise<unknown>): Promise<PrawnwireError> {
  try {
    await promise
  } catch (error) {
    expect(error).toBeInstanceOf(PrawnwireError)
    return error as PrawnwireError
  }
  throw new Error('expected the call to reject')
}

const wireMailbox = {
  address: ADDRESS,
  name: 'Sign-up walk 3',
  kind: 'throwaway',
  status: 'ready',
  paused: false,
  expires_at: '2026-12-10T10:30:00.000Z',
  created_at: '2026-12-10T09:30:00.000Z',
}
const mailbox = {
  address: ADDRESS,
  name: 'Sign-up walk 3',
  kind: 'throwaway',
  status: 'ready',
  paused: false,
  expiresAt: '2026-12-10T10:30:00.000Z',
  createdAt: '2026-12-10T09:30:00.000Z',
}
const wireMessage = {
  id: 'aW5ib3g6MTc2NDQ5ODAwMDoxMjM',
  thread_id: 'dGhyZWFk',
  folder: 'inbox',
  from: [{ name: 'Example App', address: 'no-reply@example.net' }],
  to: [{ name: null, address: ADDRESS }],
  subject: 'Confirm your email',
  date: '2026-12-10T09:31:02.000Z',
  received_at: '2026-12-10T09:31:04.000Z',
  snippet: 'Use the link below.',
  labels: [],
}
const message = {
  id: 'aW5ib3g6MTc2NDQ5ODAwMDoxMjM',
  threadId: 'dGhyZWFk',
  folder: 'inbox',
  from: [{ name: 'Example App', address: 'no-reply@example.net' }],
  to: [{ name: null, address: ADDRESS }],
  subject: 'Confirm your email',
  date: '2026-12-10T09:31:02.000Z',
  receivedAt: '2026-12-10T09:31:04.000Z',
  snippet: 'Use the link below.',
  labels: [],
}
const wireEndpoint = {
  id: '5f0e2a52-0c1c-4c52-9d6e-3a8a7f1f6b22',
  url: 'https://example.com/hooks',
  description: null,
  events: ['agent.message.received'],
  mailboxes: 'own',
  enabled: true,
  disabled_reason: null,
  secret_hint: 'x9Qa',
  created_at: '2026-12-10T09:30:00.000Z',
}
const endpoint = {
  id: wireEndpoint.id,
  url: 'https://example.com/hooks',
  description: null,
  events: ['agent.message.received'],
  mailboxes: 'own',
  enabled: true,
  disabledReason: null,
  secretHint: 'x9Qa',
  createdAt: '2026-12-10T09:30:00.000Z',
}
const wireDelivery = {
  id: 'd1',
  event: 'agent.message.received',
  status: 'delivered',
  attempts: 1,
  last_status: 200,
  last_error: null,
  last_attempt_at: '2026-12-10T09:31:06.000Z',
  next_attempt_at: null,
  delivered_at: '2026-12-10T09:31:06.000Z',
  created_at: '2026-12-10T09:31:05.000Z',
}
const delivery = {
  id: 'd1',
  event: 'agent.message.received',
  status: 'delivered',
  attempts: 1,
  lastStatus: 200,
  lastError: null,
  lastAttemptAt: '2026-12-10T09:31:06.000Z',
  nextAttemptAt: null,
  deliveredAt: '2026-12-10T09:31:06.000Z',
  createdAt: '2026-12-10T09:31:05.000Z',
}

describe('agentMailboxes', () => {
  it('create maps the input to the API field names and returns the mailbox key when one was asked for', async () => {
    const client = await setup(() => ({
      status: 201,
      body: { ...wireMailbox, mailbox_key: { id: 'pwk_1', key: 'pwmk_secret', access: 'read', expires_at: '2026-12-11T09:30:00.000Z' } },
    }))
    const created = await client.agentMailboxes.create({
      localPart: 'walk-3',
      domain: 'example.com',
      name: 'Sign-up walk 3',
      kind: 'throwaway',
      expiresIn: 3600,
      mailboxKey: { access: 'read', days: 1 },
    })
    const request = mock!.requests[0]!
    expect([request.method, request.url]).toEqual(['POST', '/v1/agent-mailboxes'])
    expect(request.json).toEqual({
      local_part: 'walk-3',
      domain: 'example.com',
      name: 'Sign-up walk 3',
      kind: 'throwaway',
      expires_in: 3600,
      mailbox_key: { access: 'read', days: 1 },
    })
    expect(created).toStrictEqual({
      ...mailbox,
      mailboxKey: { id: 'pwk_1', key: 'pwmk_secret', access: 'read', expiresAt: '2026-12-11T09:30:00.000Z' },
    })
  })

  it('create leaves mailboxKey out when none was asked for, and reports a mailbox that is still being created', async () => {
    const client = await setup(() => ({ status: 202, body: { ...wireMailbox, status: 'creating' } }))
    const created = await client.agentMailboxes.create({ localPart: 'walk-3', domain: 'example.com', name: 'Walk', kind: 'kept' })
    expect(created).toStrictEqual({ ...mailbox, status: 'creating' })
    expect(mock!.requests[0]!.json).toEqual({ local_part: 'walk-3', domain: 'example.com', name: 'Walk', kind: 'kept' })
  })

  it('throws the API code when a limit refuses the mailbox', async () => {
    const client = await setup(() => ({ status: 403, body: { error: { code: 'quota_throwaways', message: 'Delete one you no longer need.' } } }))
    const error = await failure(client.agentMailboxes.create({ localPart: 'walk-4', domain: 'example.com', name: 'Walk', kind: 'throwaway' }))
    expect([error.status, error.code]).toEqual([403, 'quota_throwaways'])
  })

  it('list unwraps the page and passes the cursor', async () => {
    const client = await setup(() => ({ body: { data: [wireMailbox], next_cursor: 'abc' } }))
    expect(await client.agentMailboxes.list({ limit: 20, cursor: 'prev' })).toStrictEqual({ mailboxes: [mailbox], nextCursor: 'abc' })
    expect(Object.fromEntries(new URL(mock!.requests[0]!.url, 'http://x').searchParams)).toEqual({ limit: '20', cursor: 'prev' })
  })

  it('get, update and delete use the address in the path, encoded', async () => {
    const client = await setup((request) => ({ status: request.method === 'DELETE' ? 202 : 200, body: wireMailbox }))
    await client.agentMailboxes.get('a+b@example.com')
    await client.agentMailboxes.update(ADDRESS, { name: 'Renamed', expiresIn: 7200 })
    const deleted = await client.agentMailboxes.delete(ADDRESS)
    expect(mock!.requests.map((r) => [r.method, r.url])).toEqual([
      ['GET', '/v1/agent-mailboxes/a%2Bb%40example.com'],
      ['PATCH', '/v1/agent-mailboxes/walk-3%40example.com'],
      ['DELETE', '/v1/agent-mailboxes/walk-3%40example.com'],
    ])
    expect(mock!.requests[1]!.json).toEqual({ name: 'Renamed', expires_in: 7200 })
    expect(deleted).toStrictEqual(mailbox)
  })

  it('createKey posts the options and returns the key once', async () => {
    const client = await setup(() => ({ status: 201, body: { id: 'pwk_2', key: 'pwmk_abc', access: 'act', expires_at: '2027-01-09T09:30:00.000Z' } }))
    const key = await client.agentMailboxes.createKey(ADDRESS, { access: 'act', days: 30, name: 'Claude Code' })
    expect(mock!.requests[0]!.url).toBe('/v1/agent-mailboxes/walk-3%40example.com/keys')
    expect(mock!.requests[0]!.json).toEqual({ access: 'act', days: 30, name: 'Claude Code' })
    expect(key).toStrictEqual({ id: 'pwk_2', key: 'pwmk_abc', access: 'act', expiresAt: '2027-01-09T09:30:00.000Z' })
  })

  it('reads and changes the policy and replaces rules', async () => {
    const wirePolicy = {
      can_send: true,
      paused: false,
      send_daily_cap: 500,
      sent_today: 3,
      thread_reply_cap: 10,
      reply_to_automated: false,
      rules: { inbound: { allow: [], block: ['spam.example.net'] }, outbound: { allow: ['example.com'], block: [] } },
    }
    const client = await setup(() => ({ body: wirePolicy }))
    const policy = await client.agentMailboxes.getPolicy(ADDRESS)
    await client.agentMailboxes.updatePolicy(ADDRESS, { sendDailyCap: 500, paused: false })
    await client.agentMailboxes.replaceRules(ADDRESS, { outbound: { allow: ['example.com'] } })
    expect(policy).toStrictEqual({
      canSend: true,
      paused: false,
      sendDailyCap: 500,
      sentToday: 3,
      threadReplyCap: 10,
      replyToAutomated: false,
      rules: { inbound: { allow: [], block: ['spam.example.net'] }, outbound: { allow: ['example.com'], block: [] } },
    })
    expect(mock!.requests.map((r) => [r.method, r.url])).toEqual([
      ['GET', '/v1/agent-mailboxes/walk-3%40example.com/policy'],
      ['PATCH', '/v1/agent-mailboxes/walk-3%40example.com/policy'],
      ['PUT', '/v1/agent-mailboxes/walk-3%40example.com/rules'],
    ])
    expect(mock!.requests[1]!.json).toEqual({ send_daily_cap: 500, paused: false })
    expect(mock!.requests[2]!.json).toEqual({ outbound: { allow: ['example.com'] } })
  })
})

describe('agentMailboxes.messages', () => {
  it('list sends since as an ISO time and maps the page to camelCase', async () => {
    const client = await setup(() => ({ body: { data: [wireMessage], next_cursor: null } }))
    const page = await client.agentMailboxes.messages.list(ADDRESS, { since: new Date('2026-12-10T09:30:00Z'), subject: 'Confirm', limit: 5 })
    const url = new URL(mock!.requests[0]!.url, 'http://x')
    expect(url.pathname).toBe('/v1/agent-mailboxes/walk-3%40example.com/messages')
    expect(Object.fromEntries(url.searchParams)).toEqual({ since: '2026-12-10T09:30:00.000Z', subject: 'Confirm', limit: '5' })
    expect(page).toStrictEqual({ messages: [message], nextCursor: null })
  })

  it('get returns the text, links and attachments', async () => {
    const client = await setup(() => ({
      body: {
        ...wireMessage,
        cc: [],
        text: 'Confirm: https://app.example.net/confirm?token=abc&user=42',
        html: null,
        links: [{ url: 'https://app.example.net/confirm?token=abc&user=42', text: 'Confirm' }],
        attachments: [{ id: 'Mg', filename: 'terms.pdf', content_type: 'application/pdf', size: 2048 }],
      },
    }))
    const read = await client.agentMailboxes.messages.get(ADDRESS, 'id/with slash')
    expect(mock!.requests[0]!.url).toBe('/v1/agent-mailboxes/walk-3%40example.com/messages/id%2Fwith%20slash')
    expect(read).toStrictEqual({
      ...message,
      cc: [],
      text: 'Confirm: https://app.example.net/confirm?token=abc&user=42',
      html: null,
      links: [{ url: 'https://app.example.net/confirm?token=abc&user=42', text: 'Confirm' }],
      attachments: [{ id: 'Mg', filename: 'terms.pdf', contentType: 'application/pdf', size: 2048 }],
    })
  })

  it('send accepts one recipient or several, and names the message being answered', async () => {
    const client = await setup(() => ({ status: 202, body: { message_id: '<m1@example.com>', thread_key: '<t1@example.com>', to: ['ada@example.com', 'cc@example.org'] } }))
    const sent = await client.agentMailboxes.messages.send('support-agent@example.com', {
      to: { name: 'Ada', address: 'ada@example.com' },
      cc: ['cc@example.org'],
      text: 'Thanks, we are looking into it.',
      replyToMessageId: 'MESSAGE_ID',
    })
    expect(mock!.requests[0]!.url).toBe('/v1/agent-mailboxes/support-agent%40example.com/messages')
    expect(mock!.requests[0]!.json).toEqual({
      to: [{ name: 'Ada', address: 'ada@example.com' }],
      cc: ['cc@example.org'],
      text: 'Thanks, we are looking into it.',
      reply_to: 'MESSAGE_ID',
    })
    expect(sent).toStrictEqual({ messageId: '<m1@example.com>', threadKey: '<t1@example.com>', to: ['ada@example.com', 'cc@example.org'] })
  })

  it('send throws the code of the limit that refused it', async () => {
    const client = await setup(() => ({ status: 429, body: { error: { code: 'allowance', message: 'The monthly allowance is used up.' } } }))
    const error = await failure(client.agentMailboxes.messages.send(ADDRESS, { to: 'ada@example.com', subject: 'Hi', text: 'Hi' }))
    expect([error.status, error.code]).toEqual([429, 'allowance'])
  })

  it('downloadAttachment returns the bytes with the type and file name', async () => {
    const client = await setup(() => ({
      raw: 'hello',
      headers: { 'content-type': 'text/plain', 'content-disposition': `attachment; filename="plain.txt"; filename*=UTF-8''r%C3%A9sum%C3%A9.txt` },
    }))
    const file = await client.agentMailboxes.messages.downloadAttachment(ADDRESS, 'm1', 'Mg')
    expect(mock!.requests[0]!.url).toBe('/v1/agent-mailboxes/walk-3%40example.com/messages/m1/attachments/Mg')
    expect(new TextDecoder().decode(file.content)).toBe('hello')
    expect([file.contentType, file.filename]).toEqual(['text/plain', 'résumé.txt'])
  })

  it('downloadAttachment reads the API error of a refusal, and says so when fetch cannot read bytes', async () => {
    const client = await setup(() => ({ status: 413, body: { error: { code: 'attachment_too_large', message: 'Larger than 25 MB.' } } }))
    const error = await failure(client.agentMailboxes.messages.downloadAttachment(ADDRESS, 'm1', 'Mg'))
    expect([error.status, error.code]).toEqual([413, 'attachment_too_large'])

    const textOnly: FetchLike = async () => ({ status: 200, headers: { get: () => null }, text: async () => 'x' })
    const limited = new Prawnwire(KEY, { baseUrl: 'https://example.test/v1', fetch: textOnly })
    expect((await failure(limited.agentMailboxes.messages.downloadAttachment(ADDRESS, 'm1', 'Mg'))).code).toBe('invalid_response')
  })

  it('move and setLabels post to the message and return its new state', async () => {
    const client = await setup((request) => ({ body: request.url.endsWith('/move') ? { id: 'new-id', folder: 'archive' } : { id: 'm1', labels: ['handled'] } }))
    expect(await client.agentMailboxes.messages.move(ADDRESS, 'm1', 'archive')).toStrictEqual({ id: 'new-id', folder: 'archive' })
    expect(await client.agentMailboxes.messages.setLabels(ADDRESS, 'm1', { add: ['handled'], remove: ['todo'] })).toStrictEqual({ id: 'm1', labels: ['handled'] })
    expect(mock!.requests.map((r) => [r.method, r.url, r.json])).toEqual([
      ['POST', '/v1/agent-mailboxes/walk-3%40example.com/messages/m1/move', { folder: 'archive' }],
      ['POST', '/v1/agent-mailboxes/walk-3%40example.com/messages/m1/labels', { add: ['handled'], remove: ['todo'] }],
    ])
  })
})

describe('agentMailboxes.threads', () => {
  const wireThread = {
    id: 't1',
    subject: 'Confirm your email',
    participants: [{ name: null, address: 'no-reply@example.net' }],
    message_count: 2,
    last_message_at: '2026-12-10T09:40:00.000Z',
    labels: [],
  }
  const thread = {
    id: 't1',
    subject: 'Confirm your email',
    participants: [{ name: null, address: 'no-reply@example.net' }],
    messageCount: 2,
    lastMessageAt: '2026-12-10T09:40:00.000Z',
    labels: [],
  }

  it('list and get map threads and their messages', async () => {
    const client = await setup((request) => ({
      body: request.url.includes('/threads/') ? { ...wireThread, messages: [wireMessage] } : { data: [{ ...wireThread, snippet: 'Use the link.' }], next_cursor: null },
    }))
    expect(await client.agentMailboxes.threads.list(ADDRESS, { limit: 10 })).toStrictEqual({ threads: [{ ...thread, snippet: 'Use the link.' }], nextCursor: null })
    expect(await client.agentMailboxes.threads.get(ADDRESS, 't1')).toStrictEqual({ ...thread, messages: [message] })
    expect(mock!.requests.map((r) => r.url)).toEqual([
      '/v1/agent-mailboxes/walk-3%40example.com/threads?limit=10',
      '/v1/agent-mailboxes/walk-3%40example.com/threads/t1',
    ])
  })
})

describe('agentWebhooks', () => {
  it('create returns the signing secret once', async () => {
    const client = await setup(() => ({ status: 201, body: { ...wireEndpoint, secret: 'whsec_abc' } }))
    const created = await client.agentWebhooks.create({ url: 'https://example.com/hooks', events: ['agent.message.received'] })
    expect(mock!.requests[0]!.json).toEqual({ url: 'https://example.com/hooks', events: ['agent.message.received'] })
    expect(created).toStrictEqual({ ...endpoint, secret: 'whsec_abc' })
  })

  it('list unwraps data, and get and delete use the endpoint id', async () => {
    const client = await setup((request) => ({ body: request.method === 'DELETE' ? { deleted: true } : request.url.endsWith('webhooks') ? { data: [wireEndpoint] } : wireEndpoint }))
    expect(await client.agentWebhooks.list()).toStrictEqual([endpoint])
    expect(await client.agentWebhooks.get(wireEndpoint.id)).toStrictEqual(endpoint)
    expect(await client.agentWebhooks.delete(wireEndpoint.id)).toBeUndefined()
    expect(mock!.requests.map((r) => [r.method, r.url])).toEqual([
      ['GET', '/v1/agent-webhooks'],
      ['GET', `/v1/agent-webhooks/${wireEndpoint.id}`],
      ['DELETE', `/v1/agent-webhooks/${wireEndpoint.id}`],
    ])
  })

  it('deliveries, test and resend map the delivery log', async () => {
    const client = await setup((request) => ({ status: request.method === 'POST' ? 202 : 200, body: request.method === 'GET' ? { data: [wireDelivery], total: 1 } : wireDelivery }))
    expect(await client.agentWebhooks.deliveries('e1', { limit: 10, offset: 20 })).toStrictEqual({ deliveries: [delivery], total: 1 })
    expect(await client.agentWebhooks.test('e1')).toStrictEqual(delivery)
    expect(await client.agentWebhooks.resend('e1', 'd1')).toStrictEqual(delivery)
    expect(mock!.requests.map((r) => [r.method, r.url])).toEqual([
      ['GET', '/v1/agent-webhooks/e1/deliveries?limit=10&offset=20'],
      ['POST', '/v1/agent-webhooks/e1/test'],
      ['POST', '/v1/agent-webhooks/e1/deliveries/d1/resend'],
    ])
  })

  it('throws webhook_disabled for an endpoint Prawnwire turned off', async () => {
    const client = await setup(() => ({ status: 409, body: { error: { code: 'webhook_disabled', message: 'Turned off.' } } }))
    expect((await failure(client.agentWebhooks.test('e1'))).code).toBe('webhook_disabled')
  })
})
