/** The slice of a fetch Response this client reads. The global `Response` satisfies it. */
export interface FetchResponseLike {
  status: number
  headers: { get(name: string): string | null }
  text(): Promise<string>
  /** Needed only to download an agent mailbox attachment. The global `Response` has it. */
  arrayBuffer?(): Promise<ArrayBuffer>
}

/** A fetch implementation. The global `fetch` satisfies it. */
export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal },
) => Promise<FetchResponseLike>

/** Options for the {@link Prawnwire} client. */
export interface PrawnwireOptions {
  /** API base URL. Defaults to `https://api.prawnwire.com/v1`. */
  baseUrl?: string
  /** A fetch implementation to use instead of the global `fetch`. */
  fetch?: FetchLike
  /** Per-request timeout in milliseconds. Defaults to 30000. `0` turns the timeout off. */
  timeoutMs?: number
}

/** One address or several. Several are sent comma-separated. */
export type AddressInput = string | readonly string[]

/** Custom headers as a record, or as a list of name and value pairs. */
export type EmailHeaders = Readonly<Record<string, string>> | readonly { name: string; value: string }[]

/** A file attached to a message. */
export interface Attachment {
  /** File name shown to the recipient. Executable and script types are refused by the API. */
  filename: string
  /** Base64 string, or raw bytes (a `Uint8Array` or Node `Buffer`), which are encoded for you. */
  content: string | Uint8Array
  /** MIME type. Defaults to `application/octet-stream` on the server. */
  contentType?: string
  /** Content ID for inline images, referenced from the HTML as `cid:...`. */
  contentId?: string
}

/** A message to send. Provide `text`, `html`, or both. */
export interface EmailMessage {
  /** Sender on one of your verified domains, e.g. `"Ada <ada@example.com>"`. */
  from: string
  /** At least one recipient. At most 50 recipients across `to`, `cc` and `bcc`. */
  to: AddressInput
  cc?: AddressInput
  bcc?: AddressInput
  replyTo?: AddressInput
  subject?: string
  html?: string
  text?: string
  headers?: EmailHeaders
  /** Free-form tag, up to 1000 characters, filterable in message activity. */
  tag?: string
  /** Up to 10 fields, keys up to 20 characters, values up to 80. */
  metadata?: Readonly<Record<string, string>>
  attachments?: readonly Attachment[]
  /** Accepted and ignored by the API until open tracking ships. */
  trackOpens?: boolean
}

/** The answer to a message the API accepted. */
export interface SendResult {
  /** The recipients as submitted (the `to` field). */
  to: string
  /** ISO 8601 timestamp. */
  submittedAt: string
  /** Use it with `emails.get`. */
  messageId: string
  /** Always `0` for an accepted message. */
  errorCode: 0
  message: string
}

/** One accepted message in a batch. */
export interface BatchSent extends SendResult {
  ok: true
}

/** One message in a batch the API refused. Other messages in the batch are unaffected. */
export interface BatchRefused {
  ok: false
  /** The Postmark error code, e.g. `300`, `400`, `405`, `406`. */
  errorCode: number
  message: string
}

/** The answer for one message of a batch, in the order sent. */
export type BatchResult = BatchSent | BatchRefused

export type OutboundStatus = 'queued' | 'sent' | 'failed'

/** Filters for `emails.list`. */
export interface ListEmailsFilters {
  /** Page size, 1 to 500. The API defaults to 50. */
  count?: number
  /** Messages to skip, 0 to 10000. */
  offset?: number
  status?: OutboundStatus
  recipient?: string
  fromEmail?: string
  tag?: string
  subject?: string
}

export interface EmailAddress {
  email: string
  name: string | null
}

/** A message in activity. */
export interface EmailSummary {
  messageId: string
  messageStream: string
  tag: string
  /** `"Queued"`, `"Sent"` or `"Failed"`. */
  status: string
  from: string
  subject: string
  to: EmailAddress[]
  cc: EmailAddress[]
  bcc: EmailAddress[]
  /** Every recipient address across To, Cc and Bcc. */
  recipients: string[]
  receivedAt: string
  trackOpens: boolean
  trackLinks: string
  metadata: Record<string, string>
  sandboxed: boolean
}

export interface EmailEvent {
  recipient: string
  /** `Queued`, `Sent`, `Delivered`, `Deferred`, `Bounced`, `Suppressed` or `Failed`. */
  type: string
  receivedAt: string
  details: string | null
}

/** A message with its bodies, attachment names and delivery events. */
export interface EmailDetails extends EmailSummary {
  textBody: string
  htmlBody: string
  attachments: string[]
  events: EmailEvent[]
}

export interface EmailList {
  totalCount: number
  messages: EmailSummary[]
}

export interface Suppression {
  emailAddress: string
  /** `"HardBounce"` or `"ManualSuppression"`. */
  suppressionReason: string
  /** `"Recipient"`, `"Customer"` or `"Admin"`. */
  origin: string
  createdAt: string
}

export interface SuppressionDeletion {
  emailAddress: string
  /** `"Deleted"` or `"Failed"`. */
  status: string
  message: string | null
}

export interface Domain {
  domain: string
  status: string
  verifiedAt: string | null
  createdAt: string
}

export interface Member {
  email: string
  name: string | null
  role: string
  joinedAt: string
}

/** The organization and API key the client is authenticated as. */
export interface Me {
  org: { id: string; name: string; slug: string }
  key: { id: string; name: string; prefix: string; scopes: string[]; test: boolean }
}

/** A recipient of an agent mailbox message: an address, or an address with a display name. */
export type AgentRecipient = string | { address: string; name?: string | null }

/** One recipient or several. */
export type AgentRecipientsInput = AgentRecipient | readonly AgentRecipient[]

/** An address as an agent mailbox message lists it. */
export interface AgentAddress {
  name: string | null
  address: string
}

export type AgentMailboxKind = 'kept' | 'throwaway'

/** `failed` is a mailbox the mail server could not create. */
export type AgentMailboxStatus = 'creating' | 'ready' | 'deleting' | 'failed'

/** What a mailbox key lets an AI app or the `prawnwire` command do. */
export type MailboxKeyAccess = 'read' | 'draft' | 'act'

/** An agent mailbox. */
export interface AgentMailbox {
  address: string
  name: string
  kind: AgentMailboxKind
  status: AgentMailboxStatus
  /** Whether sending is switched off. */
  paused: boolean
  /** When a throwaway mailbox is deleted. `null` for a kept mailbox. */
  expiresAt: string | null
  createdAt: string
}

/** A mailbox key, which opens one agent mailbox in hosted MCP and the `prawnwire` command. */
export interface MailboxKey {
  id: string
  /** The `pwmk_` key. It is shown once. */
  key: string
  access: MailboxKeyAccess
  expiresAt: string
}

/** Options for a mailbox key. */
export interface MailboxKeyOptions {
  /** Defaults to `read`. */
  access?: MailboxKeyAccess
  /** How long the key lasts, 1 to 365. Defaults to 7. */
  days?: number
  /** 1 to 60 characters. */
  name?: string
}

/** A new agent mailbox. */
export interface CreateAgentMailboxInput {
  /** The part before the `@`, up to 64 characters. */
  localPart: string
  /** One of your organization's verified, hosted domains. */
  domain: string
  /** 1 to 60 characters. */
  name: string
  kind: AgentMailboxKind
  /** Throwaway only: seconds until the mailbox is deleted, 600 to 604800. Defaults to 86400. */
  expiresIn?: number
  /** Also make a mailbox key for the new mailbox. */
  mailboxKey?: MailboxKeyOptions
}

/** The mailbox just created. `mailboxKey` is there when one was asked for, and `null` when it could not be made. */
export interface CreatedAgentMailbox extends AgentMailbox {
  mailboxKey?: MailboxKey | null
}

export interface ListAgentMailboxesOptions {
  /** 1 to 100. The API defaults to 50. */
  limit?: number
  /** The `nextCursor` of the previous page. */
  cursor?: string
}

export interface AgentMailboxList {
  mailboxes: AgentMailbox[]
  /** `null` on the last page. */
  nextCursor: string | null
}

export interface UpdateAgentMailboxInput {
  name?: string
  /** Throwaway only: seconds from now until the mailbox is deleted, 600 to 604800. */
  expiresIn?: number
}

export type AgentMessageFolder = 'inbox' | 'junk' | 'sent' | 'archive' | 'trash'

/** Filters for `agentMailboxes.messages.list`. */
export interface ListAgentMessagesOptions {
  /** Only mail that arrived at or after this time. */
  since?: string | Date
  to?: string
  from?: string
  subject?: string
  /** 1 to 100. The API defaults to 20. */
  limit?: number
  cursor?: string
}

/** A message in an agent mailbox. */
export interface AgentMessageSummary {
  /** Opaque. Moving the message gives it a new one. */
  id: string
  threadId: string | null
  folder: AgentMessageFolder
  from: AgentAddress[]
  to: AgentAddress[]
  subject: string
  /** The message's own `Date` header. */
  date: string
  /** When it arrived in the mailbox. */
  receivedAt: string
  snippet: string
  labels: string[]
}

export interface AgentMessageList {
  messages: AgentMessageSummary[]
  nextCursor: string | null
}

export interface AgentMessageLink {
  url: string
  text: string
}

export interface AgentAttachment {
  id: string
  filename: string
  contentType: string
  /** Bytes. */
  size: number
}

/** One message in full. */
export interface AgentMessage extends AgentMessageSummary {
  cc: AgentAddress[]
  text: string
  html: string | null
  /** Every web link in the message, each once. */
  links: AgentMessageLink[]
  attachments: AgentAttachment[]
}

/** An attachment's bytes. */
export interface AgentAttachmentDownload {
  content: Uint8Array
  contentType: string | null
  filename: string | null
}

export type AgentMoveFolder = 'inbox' | 'archive' | 'trash' | 'junk'

export interface AgentMoved {
  /** The message's new id. */
  id: string
  folder: AgentMoveFolder
}

export interface AgentLabelChanges {
  /** Up to 20 labels to add. */
  add?: readonly string[]
  /** Up to 20 labels to remove. */
  remove?: readonly string[]
}

export interface AgentLabelled {
  id: string
  /** All of the message's labels now. */
  labels: string[]
}

/** A message to send from a kept agent mailbox. */
export interface SendAgentMessageInput {
  to?: AgentRecipientsInput
  cc?: AgentRecipientsInput
  bcc?: AgentRecipientsInput
  /** Up to 998 characters. A new message needs one; a reply may leave it out. */
  subject?: string
  text?: string
  html?: string
  /** The `id` of a message in this mailbox to answer. It is the API's `reply_to`, and not a Reply-To header. */
  replyToMessageId?: string
}

/** The answer to a message the mailbox accepted for delivery. */
export interface AgentSendResult {
  /** The message's `Message-ID` header. Delivery events name the message by it. */
  messageId: string
  threadKey: string
  /** Every recipient address, including Cc and Bcc. */
  to: string[]
}

export interface ListAgentThreadsOptions {
  /** 1 to 100. The API defaults to 20. */
  limit?: number
  cursor?: string
}

/** A conversation in an agent mailbox. */
export interface AgentThread {
  id: string
  subject: string
  participants: AgentAddress[]
  messageCount: number
  lastMessageAt: string
  labels: string[]
}

export interface AgentThreadSummary extends AgentThread {
  snippet: string
}

export interface AgentThreadList {
  threads: AgentThreadSummary[]
  nextCursor: string | null
}

export interface AgentThreadDetails extends AgentThread {
  /** Oldest first. */
  messages: AgentMessageSummary[]
}

/** Allow and block lists of addresses or domains. A domain covers its subdomains. */
export interface AgentRuleLists {
  allow: string[]
  block: string[]
}

/** A kept mailbox's limits and rules. */
export interface AgentPolicy {
  canSend: boolean
  paused: boolean
  /** Messages the mailbox may send in one UTC day. */
  sendDailyCap: number
  sentToday: number
  /** Replies the agent may send in one thread. */
  threadReplyCap: number
  replyToAutomated: boolean
  rules: { inbound: AgentRuleLists; outbound: AgentRuleLists }
}

export interface UpdateAgentPolicyInput {
  /** 1 to 10000. */
  sendDailyCap?: number
  /** 1 to 1000. */
  threadReplyCap?: number
  replyToAutomated?: boolean
  paused?: boolean
}

/** The lists to replace. A list you leave out is kept. At most 200 entries each. */
export interface AgentRulesInput {
  inbound?: { allow?: readonly string[]; block?: readonly string[] }
  outbound?: { allow?: readonly string[]; block?: readonly string[] }
}

export type AgentWebhookEvent =
  | 'agent.message.received'
  | 'agent.message.delivered'
  | 'agent.message.bounced'
  | 'agent.message.complaint'

/** A webhook endpoint for agent mailbox events. */
export interface AgentWebhookEndpoint {
  id: string
  url: string
  description: string | null
  events: AgentWebhookEvent[]
  /** `own` hears only the mailboxes the endpoint's key created; `all` hears every agent mailbox. */
  mailboxes: 'own' | 'all'
  enabled: boolean
  disabledReason: string | null
  /** The last four characters of the signing secret. */
  secretHint: string
  createdAt: string
}

/** The endpoint just created, with its signing secret. */
export interface CreatedAgentWebhookEndpoint extends AgentWebhookEndpoint {
  /** The `whsec_` signing secret. It is shown once. */
  secret: string
}

export interface CreateAgentWebhookInput {
  /** A public `https://` address. */
  url: string
  events: readonly AgentWebhookEvent[]
  /** Up to 200 characters. */
  description?: string
}

export type WebhookDeliveryStatus = 'pending' | 'delivered' | 'failed'

export interface ListWebhookDeliveriesOptions {
  /** 1 to 100. The API defaults to 25. */
  limit?: number
  /** 0 to 10000. */
  offset?: number
}

/** One attempt series to deliver an event to an endpoint. */
export interface WebhookDelivery {
  id: string
  /** The event type, or `webhook.test` for a test delivery. */
  event: string
  status: WebhookDeliveryStatus
  attempts: number
  /** The HTTP status your server answered with last. */
  lastStatus: number | null
  lastError: string | null
  lastAttemptAt: string | null
  nextAttemptAt: string | null
  deliveredAt: string | null
  createdAt: string
}

export interface WebhookDeliveryList {
  deliveries: WebhookDelivery[]
  total: number
}
