import { fromWire, toWire, unwrapData, wireFromCamel, type WireStyle } from './convert'
import { PrawnwireError } from './errors'
import {
  agentLabelledFromWire,
  agentMailboxFromWire,
  agentMailboxListFromWire,
  agentMessageFromWire,
  agentMessageListFromWire,
  agentMovedFromWire,
  agentPolicyFromWire,
  agentPolicyToWire,
  agentRulesToWire,
  agentSendResultFromWire,
  agentThreadFromWire,
  agentThreadListFromWire,
  agentWebhookFromWire,
  batchFromWire,
  contactFieldFromWire,
  contactFromWire,
  contactListFromWire,
  contactListOptionsToQuery,
  hookFromWire,
  hookToWire,
  mailingListFromWire,
  meFromWire,
  plansFromWire,
  recentContactsToQuery,
  suppressionFiltersToQuery,
  suppressionRequestToWire,
  templateMessageToWire,
  tagCountFromWire,
  upsertContactFromWire,
  upsertContactToWire,
  createAgentMailboxToWire,
  createdAgentMailboxFromWire,
  createdAgentWebhookFromWire,
  deletionFromWire,
  deliveryOptionsToQuery,
  detailsFromWire,
  domainFromWire,
  filenameFromDisposition,
  filtersToQuery,
  labelChangesToWire,
  listFromWire,
  listOptionsToQuery,
  mailboxKeyFromWire,
  mailboxKeyOptionsToWire,
  memberFromWire,
  messageOptionsToQuery,
  messageToWire,
  sendAgentMessageToWire,
  sendFromWire,
  suppressionFromWire,
  updateAgentMailboxToWire,
  webhookDeliveryFromWire,
  webhookDeliveryListFromWire,
} from './map'
import {
  AssetsResource,
  CampaignsResource,
  ComponentsResource,
  EventsResource,
  FlowsResource,
  FoldersResource,
  FootersResource,
  FormsResource,
  GoalsResource,
  NewslettersResource,
  SegmentsResource,
  SendingAddressesResource,
  TemplatesResource,
  ThemesResource,
} from './resources'
import { VERSION } from './version'
import { webhooks } from './webhooks'
import type {
  AgentAttachmentDownload,
  AgentLabelChanges,
  AgentLabelled,
  AgentMailbox,
  AgentMailboxList,
  AgentMessage,
  AgentMessageList,
  AgentMoved,
  AgentMoveFolder,
  AgentPolicy,
  AgentRulesInput,
  AgentSendResult,
  AgentThreadDetails,
  AgentThreadList,
  AgentWebhookEndpoint,
  BatchResult,
  Contact,
  ContactField,
  ContactList,
  ContactTagInput,
  CreateAgentMailboxInput,
  CreateAgentWebhookInput,
  CreateHookInput,
  CreatedAgentMailbox,
  CreatedAgentWebhookEndpoint,
  Domain,
  Entity,
  EmailDetails,
  EmailList,
  EmailMessage,
  FetchLike,
  FetchResponseLike,
  Hook,
  ListAgentMailboxesOptions,
  ListAgentMessagesOptions,
  ListAgentThreadsOptions,
  ListContactsOptions,
  ListEmailsFilters,
  ListSuppressionsFilters,
  ListWebhookDeliveriesOptions,
  MailboxKey,
  MailboxKeyOptions,
  MailingList,
  Me,
  Member,
  Plans,
  PrawnwireOptions,
  RecentContactsOptions,
  SendAgentMessageInput,
  SendResult,
  Suppression,
  SuppressionDeletion,
  TagCount,
  TemplateMessage,
  UpdateAgentMailboxInput,
  UpdateAgentPolicyInput,
  UpsertContactInput,
  UpsertContactResult,
  WebhookDelivery,
  WebhookDeliveryList,
} from './types'

const DEFAULT_BASE_URL = 'https://api.prawnwire.com/v1'
const DEFAULT_TIMEOUT_MS = 30_000

type Json = Record<string, unknown>

const isRecord = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)

function envApiKey(): string | undefined {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
  return proc?.env?.PRAWNWIRE_API_KEY
}

function parseRetryAfter(header: string | null): number | undefined {
  if (!header) return undefined
  const value = header.trim()
  if (/^\d+$/.test(value)) return Number(value)
  const date = Date.parse(value)
  return Number.isNaN(date) ? undefined : Math.max(0, Math.ceil((date - Date.now()) / 1000))
}

function tryParse(text: string): { value: unknown } | undefined {
  try {
    return { value: JSON.parse(text) as unknown }
  } catch {
    return undefined
  }
}

/** The error for a non-2xx answer: Postmark's { ErrorCode, Message } or the API's { error: { code, message } }. */
function responseError(status: number, text: string, retryAfterHeader: string | null): PrawnwireError {
  const body = tryParse(text)?.value
  let code: string | number = 'http_error'
  let message = `Request failed with status ${status}.`
  if (isRecord(body)) {
    if (typeof body.ErrorCode === 'number') {
      code = body.ErrorCode
      if (typeof body.Message === 'string') message = body.Message
    } else if (isRecord(body.error)) {
      if (typeof body.error.code === 'string') code = body.error.code
      if (typeof body.error.message === 'string') message = body.error.message
    }
  }
  return new PrawnwireError({
    status,
    code,
    message,
    retryAfter: status === 429 ? parseRetryAfter(retryAfterHeader) : undefined,
  })
}

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
type RequestOptions = { query?: Record<string, string>; body?: unknown; accept?: string; headers?: Record<string, string> }
type CallOptions = { style?: WireStyle; query?: object; body?: unknown; headers?: Record<string, string> }

/** @internal */
export class Transport {
  readonly #apiKey: string
  readonly #baseUrl: string
  readonly #timeoutMs: number
  readonly #fetch: FetchLike

  constructor(apiKey: string, baseUrl: string, timeoutMs: number, fetchImpl: FetchLike | undefined) {
    this.#apiKey = apiKey
    this.#baseUrl = baseUrl.replace(/\/+$/, '')
    this.#timeoutMs = timeoutMs
    // Called as a bare function so Workers and browsers do not see a foreign `this`.
    this.#fetch = fetchImpl ?? ((url, init) => globalThis.fetch(url, init))
  }

  /** One round trip. A timeout or a network failure becomes a PrawnwireError; `read` takes what it needs from the response. */
  async #exchange<R>(
    method: Method,
    path: string,
    options: RequestOptions,
    read: (response: FetchResponseLike) => Promise<R>,
  ): Promise<{ status: number; retryAfter: string | null; value: R }> {
    const query = options.query && Object.keys(options.query).length ? `?${new URLSearchParams(options.query).toString()}` : ''
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.#apiKey}`,
      Accept: options.accept ?? 'application/json',
      'User-Agent': `prawnwire-node/${VERSION}`,
      ...options.headers,
    }
    const init: Parameters<FetchLike>[1] = { method, headers }
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json'
      init.body = JSON.stringify(options.body)
    }

    const controller = new AbortController()
    init.signal = controller.signal
    let timedOut = false
    const timer =
      this.#timeoutMs > 0 && Number.isFinite(this.#timeoutMs)
        ? setTimeout(() => {
            timedOut = true
            controller.abort()
          }, this.#timeoutMs)
        : undefined

    try {
      const response = await this.#fetch(`${this.#baseUrl}${path}${query}`, init)
      const retryAfter = response.headers.get('retry-after')
      return { status: response.status, retryAfter, value: await read(response) }
    } catch (cause) {
      if (timedOut) {
        throw new PrawnwireError({ status: 0, code: 'timeout', message: `The request timed out after ${this.#timeoutMs} ms.`, cause })
      }
      const reason = cause instanceof Error && cause.message ? `: ${cause.message}` : ''
      throw new PrawnwireError({ status: 0, code: 'network_error', message: `Could not reach the Prawnwire API${reason}`, cause })
    } finally {
      if (timer !== undefined) clearTimeout(timer)
    }
  }

  async request<T>(method: Method, path: string, options: RequestOptions = {}): Promise<T> {
    const { status, retryAfter, value: text } = await this.#exchange(method, path, options, (response) => response.text())
    if (status < 200 || status >= 300) throw responseError(status, text, retryAfter)
    const parsed = tryParse(text)
    if (!parsed) {
      throw new PrawnwireError({ status, code: 'invalid_response', message: 'The API answered with a body that is not valid JSON.' })
    }
    return parsed.value as T
  }

  /**
   * A call under the shared naming rules (see `convert.ts`): the body and the query go out in the wire's names, and the answer
   * comes back in lowerCamelCase with a lone `data` unwrapped.
   */
  async call<T>(method: Method, path: string, options: CallOptions = {}): Promise<T> {
    const style = options.style ?? 'snake'
    const query: Record<string, string> = {}
    for (const [key, value] of Object.entries(options.query ?? {})) if (value !== undefined) query[wireFromCamel(key, style)] = String(value)
    const body = options.body === undefined ? undefined : toWire(options.body, style)
    const wire = await this.request<unknown>(method, path, { query, body, headers: options.headers })
    return unwrapData(fromWire(wire, style)) as T
  }

  /** A binary answer, such as an attachment. A refusal is still the API's JSON error. */
  async download(path: string): Promise<AgentAttachmentDownload> {
    type Read =
      | { kind: 'refused'; text: string }
      | { kind: 'unreadable' }
      | { kind: 'bytes'; content: Uint8Array; contentType: string | null; disposition: string | null }
    const { status, retryAfter, value } = await this.#exchange<Read>('GET', path, { accept: '*/*' }, async (response) => {
      if (response.status < 200 || response.status >= 300) return { kind: 'refused', text: await response.text() }
      if (!response.arrayBuffer) return { kind: 'unreadable' }
      return {
        kind: 'bytes',
        content: new Uint8Array(await response.arrayBuffer()),
        contentType: response.headers.get('content-type'),
        disposition: response.headers.get('content-disposition'),
      }
    })
    if (value.kind === 'refused') throw responseError(status, value.text, retryAfter)
    if (value.kind === 'unreadable') {
      throw new PrawnwireError({ status, code: 'invalid_response', message: 'The fetch implementation cannot read a binary body.' })
    }
    return { content: value.content, contentType: value.contentType, filename: filenameFromDisposition(value.disposition) }
  }
}

/** Sending, and reading message activity. */
export class EmailsResource {
  readonly #t: Transport

  /** @internal */
  constructor(transport: Transport) {
    this.#t = transport
  }

  /**
   * Send one message. Resolves when the API has accepted it for delivery.
   *
   * @throws {PrawnwireError} When the API refuses the message (HTTP 422, with the Postmark
   * `ErrorCode` as `code`), the key is invalid or lacks the `email:send` scope, or the request fails.
   *
   * @example
   * const { messageId } = await prawnwire.emails.send({
   *   from: 'Ada <ada@example.com>',
   *   to: 'grace@example.org',
   *   subject: 'Hello',
   *   text: 'Hi Grace.',
   * })
   */
  async send(message: EmailMessage): Promise<SendResult> {
    return sendFromWire(await this.#t.request('POST', '/email', { body: messageToWire(message) }))
  }

  /**
   * Send up to 500 messages in one request. Resolves with one result per message, in order. A
   * message the API refuses comes back as `{ ok: false, errorCode, message }` instead of throwing.
   *
   * @throws {PrawnwireError} When the whole request fails: invalid key, rate limit, more than 500
   * messages, or a network error.
   */
  async sendBatch(messages: readonly EmailMessage[]): Promise<BatchResult[]> {
    const wire = await this.#t.request<Parameters<typeof batchFromWire>[0][]>('POST', '/email/batch', {
      body: messages.map(messageToWire),
    })
    return wire.map(batchFromWire)
  }

  /**
   * Send one message with a template. Give `templateId` or `templateAlias`, and a `templateModel` with the values the template writes.
   * A value written outside any section is required: a model without it is refused.
   *
   * @throws {PrawnwireError} With code `1120` when the model lacks a value the template needs, `1121` for a list over 100 items, and
   * the codes of `send`. Needs the `email:send` scope.
   *
   * @example
   * await prawnwire.emails.sendWithTemplate({
   *   from: 'Northwind <billing@example.com>',
   *   to: 'ada@example.com',
   *   templateAlias: 'receipt',
   *   templateModel: { name: 'Ada', receipt_id: 'R-7' },
   * })
   */
  async sendWithTemplate(message: TemplateMessage): Promise<SendResult> {
    return sendFromWire(await this.#t.request('POST', '/email/withTemplate', { body: templateMessageToWire(message) }))
  }

  /**
   * Send up to 500 template messages in one request. Resolves with one result per message, in order, like `sendBatch`.
   *
   * @throws {PrawnwireError} When the whole request fails.
   */
  async sendBatchWithTemplates(messages: readonly TemplateMessage[]): Promise<BatchResult[]> {
    const wire = await this.#t.request<Parameters<typeof batchFromWire>[0][]>('POST', '/email/batchWithTemplates', {
      body: { Messages: messages.map(templateMessageToWire) },
    })
    return wire.map(batchFromWire)
  }

  /**
   * List sent and queued messages, newest first. Needs the `email:read` scope.
   *
   * @example
   * const { totalCount, messages } = await prawnwire.emails.list({ status: 'failed', count: 20 })
   */
  async list(filters: ListEmailsFilters = {}): Promise<EmailList> {
    return listFromWire(await this.#t.request('GET', '/messages/outbound', { query: filtersToQuery(filters) }))
  }

  /**
   * One message with its bodies and delivery events. Needs the `email:read` scope.
   *
   * @throws {PrawnwireError} With code `701` when no message has this id. Test keys queue nothing, so
   * the ids they return are never found.
   */
  async get(id: string): Promise<EmailDetails> {
    return detailsFromWire(await this.#t.request('GET', `/messages/outbound/${encodeURIComponent(id)}/details`))
  }
}

/** Addresses the organization will not send to. */
export class SuppressionsResource {
  readonly #t: Transport

  /** @internal */
  constructor(transport: Transport) {
    this.#t = transport
  }

  /** The suppressed addresses of the `outbound` stream, narrowed by the filters given. Needs the `email:read` scope. */
  async list(filters: ListSuppressionsFilters = {}): Promise<Suppression[]> {
    const wire = await this.#t.request<{ Suppressions: Parameters<typeof suppressionFromWire>[0][] }>(
      'GET',
      '/message-streams/outbound/suppressions/dump',
      { query: suppressionFiltersToQuery(filters) },
    )
    return wire.Suppressions.map(suppressionFromWire)
  }

  /**
   * Suppress addresses by hand, at most 50 at a time. Needs the `email:send` scope. Resolves with one result per
   * address; an address that is not valid comes back with status `"Failed"` and the others are still processed.
   */
  async create(addresses: string | readonly string[]): Promise<SuppressionDeletion[]> {
    const wire = await this.#t.request<{ Suppressions: Parameters<typeof deletionFromWire>[0][] }>(
      'POST',
      '/message-streams/outbound/suppressions',
      { body: suppressionRequestToWire(addresses) },
    )
    return wire.Suppressions.map(deletionFromWire)
  }

  /**
   * Reactivate addresses so mail to them is sent again. Needs the `email:send` scope. Resolves with
   * one result per address; an address that is not valid comes back with status `"Failed"`.
   */
  async delete(addresses: string | readonly string[]): Promise<SuppressionDeletion[]> {
    const wire = await this.#t.request<{ Suppressions: Parameters<typeof deletionFromWire>[0][] }>(
      'POST',
      '/message-streams/outbound/suppressions/delete',
      { body: suppressionRequestToWire(addresses) },
    )
    return wire.Suppressions.map(deletionFromWire)
  }

  /** How many days a hard bounce stays suppressed on a stream, `null` for ever. Needs the `email:read` scope. */
  async settings(stream: string): Promise<{ hardBounceExpiryDays: number | null }> {
    return this.#t.call('GET', `/message-streams/${encodeURIComponent(stream)}/suppressions/settings`, { style: 'email' })
  }

  /** Lift hard bounces after `hardBounceExpiryDays` days, or keep them with `null`. Needs the `email:send` scope. */
  async updateSettings(stream: string, settings: { hardBounceExpiryDays: number | null }): Promise<{ hardBounceExpiryDays: number | null }> {
    return this.#t.call('PUT', `/message-streams/${encodeURIComponent(stream)}/suppressions/settings`, { body: settings, style: 'email' })
  }
}

/** The organization's mail domains. */
export class DomainsResource {
  readonly #t: Transport

  /** @internal */
  constructor(transport: Transport) {
    this.#t = transport
  }

  /** Needs the `domains:read` scope. */
  async list(): Promise<Domain[]> {
    const wire = await this.#t.request<{ data: Parameters<typeof domainFromWire>[0][] }>('GET', '/domains')
    return wire.data.map(domainFromWire)
  }
}

/** The organization's members. */
export class MembersResource {
  readonly #t: Transport

  /** @internal */
  constructor(transport: Transport) {
    this.#t = transport
  }

  /** Needs the `members:read` scope. */
  async list(): Promise<Member[]> {
    const wire = await this.#t.request<{ data: Parameters<typeof memberFromWire>[0][] }>('GET', '/members')
    return wire.data.map(memberFromWire)
  }
}

/** The public plan catalogue. */
export class PlansResource {
  readonly #t: Transport

  /** @internal */
  constructor(transport: Transport) {
    this.#t = transport
  }

  /** The plans a customer can choose and the paid Newsletters tiers. The API needs no key for it and never rate limits it. */
  async list(): Promise<Plans> {
    return plansFromWire(await this.#t.request('GET', '/plans'))
  }
}

const contactPath = (id: string) => `/contacts/${encodeURIComponent(id)}`

/** Newsletter contacts. Needs `contacts:read` or `contacts:write`, and Newsletters turned on for the organization. */
export class ContactsResource {
  readonly #t: Transport

  /** @internal */
  constructor(transport: Transport) {
    this.#t = transport
  }

  /**
   * Create a contact, or update the one with this email. Needs `contacts:write`. A new contact needs
   * `consentStatement`. Someone who unsubscribed, bounced or complained is never resubscribed.
   *
   * @throws {PrawnwireError} With code `300` for a missing consent statement or a field that does not fit, `1241`
   * for a contact that is not subscribed, `405` over the contact limit, and `1235` when Newsletters is off.
   *
   * @example
   * const { created, contact } = await prawnwire.contacts.upsert({
   *   email: 'grace@example.org',
   *   consentStatement: 'Ticked the newsletter box at checkout',
   *   tags: ['customer'],
   * })
   */
  async upsert(input: UpsertContactInput): Promise<UpsertContactResult> {
    return upsertContactFromWire(await this.#t.request('POST', '/contacts', { body: upsertContactToWire(input) }))
  }

  /** Contacts by email address, paged, or one exact lookup with `email`. Needs `contacts:read`. */
  async list(options: ListContactsOptions = {}): Promise<ContactList> {
    return contactListFromWire(await this.#t.request('GET', '/contacts', { query: contactListOptionsToQuery(options) }))
  }

  /** The newest subscribers or the most recent leavers. Needs `contacts:read`. */
  async recent(options: RecentContactsOptions): Promise<Contact[]> {
    const wire = await this.#t.request<{ data: Parameters<typeof contactFromWire>[0][] }>('GET', '/contacts/recent', {
      query: recentContactsToQuery(options),
    })
    return wire.data.map(contactFromWire)
  }

  /** One contact with its lists. Needs `contacts:read`. @throws {PrawnwireError} With code `1240` when there is no such contact. */
  async get(contactId: string): Promise<Contact> {
    return contactFromWire((await this.#t.request<{ data: Parameters<typeof contactFromWire>[0] }>('GET', contactPath(contactId))).data)
  }

  /** Add a tag to a subscribed contact. Needs `contacts:write`. */
  async addTag(input: ContactTagInput): Promise<Contact> {
    return contactFromWire(
      (await this.#t.request<{ data: Parameters<typeof contactFromWire>[0] }>('POST', '/contacts/tags', { body: { email: input.email, user_id: input.userId, tag: input.tag } })).data,
    )
  }

  /** Remove a tag. It works for a contact that is not subscribed too. Needs `contacts:write`. */
  async removeTag(input: ContactTagInput): Promise<Contact> {
    return contactFromWire(
      (await this.#t.request<{ data: Parameters<typeof contactFromWire>[0] }>('POST', '/contacts/tags/remove', { body: { email: input.email, user_id: input.userId, tag: input.tag } })).data,
    )
  }

  /**
   * Create or update up to 1,000 contacts. Resolves with one result per contact, in order: `{ index, ok, id }` or `{ index, ok: false, error }`.
   * Needs `contacts:write`.
   */
  async batch(contacts: readonly UpsertContactInput[]): Promise<Entity[]> {
    return this.#t.call('POST', '/contacts/batch', { body: { contacts } })
  }

  /** Delete a contact, found by `email` or `userId`. Needs `contacts:write`. */
  async delete(who: { email?: string; userId?: string }): Promise<Entity> {
    return this.#t.call('POST', '/contacts/delete', { body: who })
  }

  /** Why a contact is not subscribed, and whether you can subscribe it again. Needs `contacts:read`. */
  async suppression(who: { email?: string; userId?: string }): Promise<Entity> {
    return this.#t.call('GET', '/contacts/suppression', { query: who })
  }

  /** Subscribe a bounced contact again. Up to 100 a month; a complaint cannot be removed. Needs `contacts:write`. */
  async suppressionRemove(who: { email?: string; userId?: string }): Promise<Entity> {
    return this.#t.call('POST', '/contacts/suppression/remove', { body: who })
  }
}

/** The organization's contact lists. Needs `contacts:read`. */
export class ListsResource {
  readonly #t: Transport

  /** @internal */
  constructor(transport: Transport) {
    this.#t = transport
  }

  async list(): Promise<MailingList[]> {
    const wire = await this.#t.request<{ data: Parameters<typeof mailingListFromWire>[0][] }>('GET', '/lists')
    return wire.data.map(mailingListFromWire)
  }

  /** One list. Needs `newsletters:read`. */
  async get(listId: string): Promise<Entity> {
    return this.#t.call('GET', `/lists/${encodeURIComponent(listId)}`)
  }

  /** Create a list. Needs `newsletters:write`. */
  async create(input: Entity & { name: string }): Promise<Entity> {
    return this.#t.call('POST', '/lists', { body: input })
  }

  async update(listId: string, changes: Entity): Promise<Entity> {
    return this.#t.call('PATCH', `/lists/${encodeURIComponent(listId)}`, { body: changes })
  }

  async delete(listId: string): Promise<Entity> {
    return this.#t.call('DELETE', `/lists/${encodeURIComponent(listId)}`)
  }

  /** Give the list a footer, or the default one again with `footerId: null`. */
  async setFooter(listId: string, input: { footerId: string | null }): Promise<Entity> {
    return this.#t.call('PUT', `/lists/${encodeURIComponent(listId)}/footer`, { body: input })
  }
}

/** The organization's contact fields. Needs `contacts:read`. */
export class FieldsResource {
  readonly #t: Transport

  /** @internal */
  constructor(transport: Transport) {
    this.#t = transport
  }

  async list(): Promise<ContactField[]> {
    const wire = await this.#t.request<{ data: Parameters<typeof contactFieldFromWire>[0][] }>('GET', '/fields')
    return wire.data.map(contactFieldFromWire)
  }

  /** Add a field. `type` is `text`, `number` or `date`. Needs `contacts:write`. */
  async create(input: ContactField): Promise<Entity> {
    return this.#t.call('POST', '/fields', { body: input })
  }

  /** Remove a field and its values. Needs `contacts:write`. */
  async delete(key: string): Promise<Entity> {
    return this.#t.call('DELETE', `/fields/${encodeURIComponent(key)}`)
  }
}

/** Every tag in use, with how many contacts carry it. Needs `contacts:read`. */
export class TagsResource {
  readonly #t: Transport

  /** @internal */
  constructor(transport: Transport) {
    this.#t = transport
  }

  async list(): Promise<TagCount[]> {
    const wire = await this.#t.request<{ data: Parameters<typeof tagCountFromWire>[0][] }>('GET', '/tags')
    return wire.data.map(tagCountFromWire)
  }
}

/** Webhook endpoints for Newsletters events. Needs `contacts:write`. For agent mailbox events see `agentWebhooks`. */
export class HooksResource {
  readonly #t: Transport

  /** @internal */
  constructor(transport: Transport) {
    this.#t = transport
  }

  /** Subscribe an endpoint to one event. The `secret` that signs its deliveries is in this answer only. */
  async create(input: CreateHookInput): Promise<Hook> {
    return hookFromWire((await this.#t.request<{ data: Parameters<typeof hookFromWire>[0] }>('POST', '/hooks', { body: hookToWire(input) })).data)
  }

  /** Delete an endpoint with its pending deliveries. @throws {PrawnwireError} With code `1240` when there is no such hook. */
  async delete(hookId: string): Promise<void> {
    await this.#t.request('DELETE', `/hooks/${encodeURIComponent(hookId)}`)
  }
}

const mailboxPath = (address: string) => `/agent-mailboxes/${encodeURIComponent(address)}`

/** Messages in an agent mailbox: read them, and send from it. */
export class AgentMessagesResource {
  readonly #t: Transport

  /** @internal */
  constructor(transport: Transport) {
    this.#t = transport
  }

  /**
   * What arrived in the Inbox and Junk folders, newest arrival first. Needs the `agent_mailboxes` scope.
   *
   * @example
   * const { messages } = await prawnwire.agentMailboxes.messages.list('walk-3@example.com', { since: startedAt })
   */
  async list(address: string, options: ListAgentMessagesOptions = {}): Promise<AgentMessageList> {
    return agentMessageListFromWire(await this.#t.request('GET', `${mailboxPath(address)}/messages`, { query: messageOptionsToQuery(options) }))
  }

  /** One message with its text, HTML, links and attachments. */
  async get(address: string, id: string): Promise<AgentMessage> {
    return agentMessageFromWire(await this.#t.request('GET', `${mailboxPath(address)}/messages/${encodeURIComponent(id)}`))
  }

  /**
   * Send from a kept mailbox, or answer a message with `replyToMessageId`. Resolves when the mailbox has accepted the
   * message for delivery, which is not the same as delivered.
   *
   * @throws {PrawnwireError} With code `daily_cap`, `thread_cap`, `allowance`, `paused`, `receive_only`,
   * `recipient_blocked`, `recipient_not_allowed` or `loop_guard` when a rule or a limit refuses the send.
   */
  async send(address: string, message: SendAgentMessageInput): Promise<AgentSendResult> {
    return agentSendResultFromWire(await this.#t.request('POST', `${mailboxPath(address)}/messages`, { body: sendAgentMessageToWire(message) }))
  }

  /** An attachment's bytes, with the type and file name the mailbox kept. Sizes over 25 MB are refused. */
  async downloadAttachment(address: string, id: string, attachmentId: string): Promise<AgentAttachmentDownload> {
    return this.#t.download(`${mailboxPath(address)}/messages/${encodeURIComponent(id)}/attachments/${encodeURIComponent(attachmentId)}`)
  }

  /** Move a message to another folder. The answer carries its new id. */
  async move(address: string, id: string, folder: AgentMoveFolder): Promise<AgentMoved> {
    return agentMovedFromWire(await this.#t.request('POST', `${mailboxPath(address)}/messages/${encodeURIComponent(id)}/move`, { body: { folder } }))
  }

  /** Add and remove labels in one call. Resolves with all of the message's labels. */
  async setLabels(address: string, id: string, changes: AgentLabelChanges): Promise<AgentLabelled> {
    return agentLabelledFromWire(
      await this.#t.request('POST', `${mailboxPath(address)}/messages/${encodeURIComponent(id)}/labels`, { body: labelChangesToWire(changes) }),
    )
  }
}

/** Conversations in an agent mailbox, sent mail included. */
export class AgentThreadsResource {
  readonly #t: Transport

  /** @internal */
  constructor(transport: Transport) {
    this.#t = transport
  }

  /** Threads, newest activity first. */
  async list(address: string, options: ListAgentThreadsOptions = {}): Promise<AgentThreadList> {
    return agentThreadListFromWire(await this.#t.request('GET', `${mailboxPath(address)}/threads`, { query: listOptionsToQuery(options) }))
  }

  /** One thread with its messages, oldest first. */
  async get(address: string, threadId: string): Promise<AgentThreadDetails> {
    return agentThreadFromWire(await this.#t.request('GET', `${mailboxPath(address)}/threads/${encodeURIComponent(threadId)}`))
  }
}

/**
 * Mailboxes your software creates for AI agents and test runners. Every call needs a key with the
 * `agent_mailboxes` scope, or `agent_mailboxes:all` to use mailboxes other keys created.
 */
export class AgentMailboxesResource {
  readonly messages: AgentMessagesResource
  readonly threads: AgentThreadsResource
  readonly #t: Transport

  /** @internal */
  constructor(transport: Transport) {
    this.#t = transport
    this.messages = new AgentMessagesResource(transport)
    this.threads = new AgentThreadsResource(transport)
  }

  /**
   * Create a kept or throwaway mailbox. Resolves with `status: 'ready'` once the mail server has it, or
   * `'creating'` when that takes more than about 20 seconds: use `get` until it is ready.
   *
   * @example
   * const mailbox = await prawnwire.agentMailboxes.create({
   *   localPart: 'walk-3',
   *   domain: 'example.com',
   *   name: 'Sign-up walk 3',
   *   kind: 'throwaway',
   *   expiresIn: 3600,
   * })
   */
  async create(input: CreateAgentMailboxInput): Promise<CreatedAgentMailbox> {
    return createdAgentMailboxFromWire(await this.#t.request('POST', '/agent-mailboxes', { body: createAgentMailboxToWire(input) }))
  }

  /** The mailboxes the key may use, newest first. */
  async list(options: ListAgentMailboxesOptions = {}): Promise<AgentMailboxList> {
    return agentMailboxListFromWire(await this.#t.request('GET', '/agent-mailboxes', { query: listOptionsToQuery(options) }))
  }

  async get(address: string): Promise<AgentMailbox> {
    return agentMailboxFromWire(await this.#t.request('GET', mailboxPath(address)))
  }

  /** Rename a mailbox, or give a throwaway mailbox a new expiry counted from now. */
  async update(address: string, changes: UpdateAgentMailboxInput): Promise<AgentMailbox> {
    return agentMailboxFromWire(await this.#t.request('PATCH', mailboxPath(address), { body: updateAgentMailboxToWire(changes) }))
  }

  /** Queue the deletion of a mailbox and its mail. Its mailbox keys stop working at once. Resolves with the mailbox, `status: 'deleting'`. */
  async delete(address: string): Promise<AgentMailbox> {
    return agentMailboxFromWire(await this.#t.request('DELETE', mailboxPath(address)))
  }

  /** Make a `pwmk_` key that opens only this mailbox in hosted MCP and the `prawnwire` command. The key is shown once. */
  async createKey(address: string, options: MailboxKeyOptions = {}): Promise<MailboxKey> {
    return mailboxKeyFromWire(await this.#t.request('POST', `${mailboxPath(address)}/keys`, { body: mailboxKeyOptionsToWire(options) }))
  }

  /** The mailbox's caps, pause switch and allow and block lists. */
  async getPolicy(address: string): Promise<AgentPolicy> {
    return agentPolicyFromWire(await this.#t.request('GET', `${mailboxPath(address)}/policy`))
  }

  /** Change the caps, the loop guard setting or the pause switch. What you leave out stays as it is. */
  async updatePolicy(address: string, changes: UpdateAgentPolicyInput): Promise<AgentPolicy> {
    return agentPolicyFromWire(await this.#t.request('PATCH', `${mailboxPath(address)}/policy`, { body: agentPolicyToWire(changes) }))
  }

  /** Replace the allow and block lists you pass. A list you leave out is kept; an empty list clears it. */
  async replaceRules(address: string, rules: AgentRulesInput): Promise<AgentPolicy> {
    return agentPolicyFromWire(await this.#t.request('PUT', `${mailboxPath(address)}/rules`, { body: agentRulesToWire(rules) }))
  }
}

/** Webhook endpoints that hear about agent mailbox events. Needs the `agent_mailboxes` scope. */
export class AgentWebhooksResource {
  readonly #t: Transport

  /** @internal */
  constructor(transport: Transport) {
    this.#t = transport
  }

  /** Add an endpoint. The `secret` that signs its deliveries is in this answer only. */
  async create(input: CreateAgentWebhookInput): Promise<CreatedAgentWebhookEndpoint> {
    return createdAgentWebhookFromWire(
      await this.#t.request('POST', '/agent-webhooks', { body: { url: input.url, events: input.events, description: input.description } }),
    )
  }

  async list(): Promise<AgentWebhookEndpoint[]> {
    const wire = await this.#t.request<{ data: Parameters<typeof agentWebhookFromWire>[0][] }>('GET', '/agent-webhooks')
    return wire.data.map(agentWebhookFromWire)
  }

  async get(id: string): Promise<AgentWebhookEndpoint> {
    return agentWebhookFromWire(await this.#t.request('GET', `/agent-webhooks/${encodeURIComponent(id)}`))
  }

  /** Delete an endpoint with its delivery log. */
  async delete(id: string): Promise<void> {
    await this.#t.request('DELETE', `/agent-webhooks/${encodeURIComponent(id)}`)
  }

  /** An endpoint's deliveries, newest first. */
  async deliveries(id: string, options: ListWebhookDeliveriesOptions = {}): Promise<WebhookDeliveryList> {
    return webhookDeliveryListFromWire(
      await this.#t.request('GET', `/agent-webhooks/${encodeURIComponent(id)}/deliveries`, { query: deliveryOptionsToQuery(options) }),
    )
  }

  /** Queue a `webhook.test` delivery. */
  async test(id: string): Promise<WebhookDelivery> {
    return webhookDeliveryFromWire(await this.#t.request('POST', `/agent-webhooks/${encodeURIComponent(id)}/test`))
  }

  /** Queue a delivery of the same event again. */
  async resend(id: string, deliveryId: string): Promise<WebhookDelivery> {
    return webhookDeliveryFromWire(
      await this.#t.request('POST', `/agent-webhooks/${encodeURIComponent(id)}/deliveries/${encodeURIComponent(deliveryId)}/resend`),
    )
  }
}

/**
 * Client for the Prawnwire send API.
 *
 * @example
 * const prawnwire = new Prawnwire() // reads PRAWNWIRE_API_KEY
 * const prawnwire = new Prawnwire('pw_live_...', { timeoutMs: 10_000 })
 */
export class Prawnwire {
  readonly emails: EmailsResource
  readonly suppressions: SuppressionsResource
  readonly domains: DomainsResource
  readonly members: MembersResource
  readonly plans: PlansResource
  readonly contacts: ContactsResource
  readonly lists: ListsResource
  readonly fields: FieldsResource
  readonly tags: TagsResource
  readonly hooks: HooksResource
  readonly agentMailboxes: AgentMailboxesResource
  readonly agentWebhooks: AgentWebhooksResource
  readonly templates: TemplatesResource
  readonly events: EventsResource
  readonly segments: SegmentsResource
  readonly forms: FormsResource
  readonly goals: GoalsResource
  readonly folders: FoldersResource
  readonly campaigns: CampaignsResource
  readonly flows: FlowsResource
  readonly newsletters: NewslettersResource
  readonly themes: ThemesResource
  readonly components: ComponentsResource
  readonly footers: FootersResource
  readonly assets: AssetsResource
  readonly sendingAddresses: SendingAddressesResource
  /** Webhook helpers, such as `webhooks.verifySignature`. The same object the package exports as `webhooks`. */
  readonly webhooks = webhooks
  readonly #t: Transport

  /**
   * @param apiKey A `pw_live_...` or `pw_test_...` key. Defaults to the `PRAWNWIRE_API_KEY`
   * environment variable where `process.env` exists.
   * @throws {PrawnwireError} With code `missing_api_key` when neither is set.
   */
  constructor(apiKey?: string, options: PrawnwireOptions = {}) {
    const key = (apiKey ?? envApiKey())?.trim()
    if (!key) {
      throw new PrawnwireError({
        status: 0,
        code: 'missing_api_key',
        message: 'No API key. Pass one to new Prawnwire(apiKey) or set the PRAWNWIRE_API_KEY environment variable.',
      })
    }
    this.#t = new Transport(key, options.baseUrl ?? DEFAULT_BASE_URL, options.timeoutMs ?? DEFAULT_TIMEOUT_MS, options.fetch)
    this.emails = new EmailsResource(this.#t)
    this.suppressions = new SuppressionsResource(this.#t)
    this.domains = new DomainsResource(this.#t)
    this.members = new MembersResource(this.#t)
    this.plans = new PlansResource(this.#t)
    this.contacts = new ContactsResource(this.#t)
    this.lists = new ListsResource(this.#t)
    this.fields = new FieldsResource(this.#t)
    this.tags = new TagsResource(this.#t)
    this.hooks = new HooksResource(this.#t)
    this.agentMailboxes = new AgentMailboxesResource(this.#t)
    this.agentWebhooks = new AgentWebhooksResource(this.#t)
    this.templates = new TemplatesResource(this.#t)
    this.events = new EventsResource(this.#t)
    this.segments = new SegmentsResource(this.#t)
    this.forms = new FormsResource(this.#t)
    this.goals = new GoalsResource(this.#t)
    this.folders = new FoldersResource(this.#t)
    this.campaigns = new CampaignsResource(this.#t)
    this.flows = new FlowsResource(this.#t)
    this.newsletters = new NewslettersResource(this.#t)
    this.themes = new ThemesResource(this.#t)
    this.components = new ComponentsResource(this.#t)
    this.footers = new FootersResource(this.#t)
    this.assets = new AssetsResource(this.#t)
    this.sendingAddresses = new SendingAddressesResource(this.#t)
  }

  /** The organization and key this client is authenticated as, including the key's scopes and whether it is a test key. */
  async me(): Promise<Me> {
    return meFromWire(await this.#t.request('GET', '/me'))
  }
}
