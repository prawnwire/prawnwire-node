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

/** `outbound` is transactional mail (the default). `broadcast` is newsletter mail to subscribers. */
export type MessageStream = 'outbound' | 'broadcast'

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
  /** `broadcast` sends newsletter mail and needs Newsletters turned on. Defaults to `outbound`. */
  messageStream?: MessageStream
}

/** One recipient of a broadcast send. */
export interface RecipientResult {
  to: string
  /** `0` when this recipient was accepted. */
  errorCode: number
  message: string
  /** Only on an accepted recipient. */
  messageId?: string
  /** Only on an accepted recipient. */
  submittedAt?: string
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
  /** Only on a broadcast send. */
  messageStream?: string
  /** Only on a broadcast send: one entry per recipient. */
  recipientResults?: RecipientResult[]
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

/** `processed` is the API's alias of `sent`. */
export type OutboundStatus = 'queued' | 'sent' | 'processed' | 'failed'

/** A day (`2026-10-01`), a timestamp string, or a `Date`, which is sent as ISO 8601 in UTC. */
export type DateFilter = string | Date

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
  /** Inclusive lower bound on submission time. */
  fromDate?: DateFilter
  /** Inclusive upper bound. A bare day runs to the end of that UTC day. */
  toDate?: DateFilter
  /** `outbound` (the default) or `broadcast`, which lists newsletter messages one per recipient. */
  messageStream?: MessageStream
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
  /** The names of the attached files. */
  attachments: string[]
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

/** Filters for `suppressions.list`. They combine with AND. */
export interface ListSuppressionsFilters {
  reason?: 'HardBounce' | 'ManualSuppression'
  origin?: 'Recipient' | 'Customer' | 'Admin'
  /** Suppressions created at or after this day or timestamp. */
  fromDate?: DateFilter
  /** Suppressions created at or before this. A bare day runs to the end of that UTC day. */
  toDate?: DateFilter
  /** One address, compared without regard to case. */
  emailAddress?: string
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
  key: {
    id: string
    name: string
    prefix: string
    scopes: string[]
    test: boolean
    /** Addresses the key may be used from. Empty when it is not limited. */
    allowedIps: string[]
    /** Domains the key may send from. Empty when it is not limited. */
    allowedDomains: string[]
  }
}

/** A price in one currency. `amount` is a decimal string and `amountMinor` the same in the smallest unit. */
export interface Money {
  amount: string
  amountMinor: number
  currency: string
}

/** Monthly and yearly prices. A side is `null` when there is no price (contact sales). */
export interface Prices {
  month: Money | null
  year: Money | null
}

/** What a plan includes. A limit is `null` when it is not capped. */
export interface PlanLimits {
  mailboxes: number | null
  throwawayMailboxes: number | null
  domains: number | null
  storageMb: number | null
  aliases: number | null
  apiEmailsPerMonth: number | null
  newsletterContacts: number | null
  newsletterSendsPerMonth: number | null
}

/** A plan a customer can choose. */
export interface Plan {
  id: string
  name: string
  description: string | null
  isDefault: boolean
  contactSales: boolean
  prices: Prices
  annualMonthsFree: number | null
  limits: PlanLimits
}

/** A paid Newsletters tier. */
export interface NewsletterTier {
  id: string
  name: string
  contacts: number
  sendsPerMonth: number
  prices: Prices
  annualMonthsFree: number | null
}

/** The public plan catalogue. */
export interface Plans {
  plans: Plan[]
  newsletterTiers: NewsletterTier[]
  newsletterLargerVolumes: { contactSales: boolean; aboveContacts: number }
}

export type ContactStatus = 'subscribed' | 'unsubscribed' | 'bounced' | 'complained'

/** A newsletter contact. */
export interface Contact {
  id: string
  email: string
  /** Your own id for the contact, or `null`. */
  userId: string | null
  name: string | null
  /** The contact's language tag, such as `en` or `pt-BR`. Left out when the API sends none. */
  language?: string | null
  status: ContactStatus
  tags: string[]
  /** Values by field key. The keys are yours and are never renamed. */
  fields: Record<string, string>
  /** List ids. Only on a contact returned by `upsert`, `get`, a lookup by email and the tag calls. */
  lists?: string[]
  /** Where and when the contact agreed: `import`, `form`, `manual`, `api` or `store`. */
  consent: { source: string; at: string }
  createdAt: string
  statusChangedAt: string
}

/** Create a contact, or update the one with this email. A new contact needs `consentStatement`. */
export interface UpsertContactInput {
  /** Needed for a new contact. An existing one can be found by `userId` alone. */
  email?: string
  /** Your own id for the contact, unique in the organization. Send `email`, `userId` or both. */
  userId?: string
  /** `null` clears the name. */
  name?: string | null
  /** A language tag such as `en` or `pt-BR`. `null` clears it. */
  language?: string | null
  /** `false` keeps a new contact out of the audience, or unsubscribes an existing one. */
  subscribed?: boolean
  /** Values by field key. A number is sent as its text and `null` clears the field. */
  fields?: Readonly<Record<string, string | number | null>>
  /** Added to the contact's tags. Up to 20. */
  tags?: readonly string[]
  /** List ids. Up to 20. */
  lists?: readonly string[]
  /** Where the person agreed to hear from you. Required when the contact is new. */
  consentStatement?: string
}

export interface UpsertContactResult {
  /** `true` when the contact is new. */
  created: boolean
  contact: Contact
}

export interface ListContactsOptions {
  /** An exact lookup. It ignores every other option and the result has no `total`. */
  email?: string
  /** An exact lookup by your own id, like `email`. */
  userId?: string
  /** 1 to 200. The API defaults to 50. */
  limit?: number
  /** 0 to 10000. */
  offset?: number
  status?: ContactStatus
  tag?: string
}

export interface ContactList {
  contacts: Contact[]
  /** Every match. `null` on a lookup by `email`. */
  total: number | null
}

export interface RecentContactsOptions {
  event: 'subscribed' | 'unsubscribed'
  /** 1 to 100. The API defaults to 25. */
  limit?: number
}

export interface ContactTagInput {
  /** The contact's email, or its `userId`. Send one of them. */
  email?: string
  userId?: string
  tag: string
}

/** A list of contacts. */
export interface MailingList {
  id: string
  name: string
  doubleOptIn: boolean
  /** Subscribed members only. */
  memberCount: number
  createdAt: string
}

/** A contact field. */
export interface ContactField {
  key: string
  label: string
  /** `text`, `number` or `date`. */
  type: string
}

export interface TagCount {
  tag: string
  count: number
}

export type HookEvent =
  | 'subscribed'
  | 'unsubscribed'
  | 'tag_added'
  | 'tag_removed'
  | 'consent_changed'
  | 'status_changed'
  | 'sent'
  | 'bounced'
  | 'complained'
  | 'clicked'
  | 'opened'

export interface CreateHookInput {
  event: HookEvent
  /** A public `https://` address. */
  targetUrl: string
}

/** A Newsletters webhook endpoint just created. */
export interface Hook {
  id: string
  event: string
  targetUrl: string
  createdAt: string
  /** The `whsec_` signing secret. It is shown once. */
  secret: string
}

/** A signed event Prawnwire posts to a webhook endpoint. */
export interface WebhookEvent<Data = Record<string, unknown>> {
  /** Stable across retries: use it to ignore a repeated delivery. */
  id: string
  type: string
  createdAt: string
  orgId: string
  data: Data
}

/** The `data` of an `agent.message.received` event. */
export interface AgentMessageReceivedData {
  contactId: string | null
  ref: string | null
  approximate: boolean
  detail: {
    /** The mailbox address that got the message. */
    mailbox: string
    /** Read the message with `agentMailboxes.messages.get(mailbox, messageId)`. */
    messageId: string
    folder: string
    from: string
    subject: string
  }
}

/** Options for `webhooks.verifySignature`. */
export interface VerifySignatureOptions {
  /** The most seconds the signed time may differ from `now`. Defaults to 300. */
  toleranceSeconds?: number
  /** The current Unix time in seconds. Defaults to the clock. */
  now?: number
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

/** A message sent with a template: the single send fields without `subject`, `html` and `text`, plus the template and its model. */
export interface TemplateMessage {
  /** Sender on one of your verified domains, e.g. `"Ada <ada@example.com>"`. */
  from: string
  to: AddressInput
  cc?: AddressInput
  bcc?: AddressInput
  replyTo?: AddressInput
  /** The template's number. Send this or `templateAlias`. */
  templateId?: number
  /** The template's alias. Send this or `templateId`. */
  templateAlias?: string
  /** The values the template writes. Its keys are yours and are never renamed. */
  templateModel: Readonly<Record<string, unknown>>
  headers?: EmailHeaders
  tag?: string
  metadata?: Readonly<Record<string, string>>
  attachments?: readonly Attachment[]
  messageStream?: 'outbound'
  /** Accepted and ignored. */
  inlineCss?: boolean
  addToContacts?: boolean
}

/** A template as the list and the write calls show it. */
export interface TemplateSummary {
  templateId: number
  name: string
  active: boolean
  alias: string | null
  templateType?: string
  layoutTemplate?: null
}

/** A template with its content. */
export interface Template extends TemplateSummary {
  subject: string
  htmlBody: string | null
  textBody: string | null
  associatedServerId?: number
}

export interface TemplateList {
  totalCount: number
  templates: TemplateSummary[]
}

export interface ListTemplatesOptions {
  /** 1 to 500. The API defaults to 100. */
  count?: number
  offset?: number
  /** `All`, `Standard` or `Layout`. `Layout` answers an empty list. */
  templateType?: 'All' | 'Standard' | 'Layout'
}

/** What to create or change. When editing, send only the fields to change. */
export interface TemplateWrite {
  name?: string
  /** Letters, digits, dots, dashes and underscores, starting with a letter. `null` clears it. */
  alias?: string | null
  /** The subject line. It may hold {{values}}. */
  subject?: string
  htmlBody?: string
  textBody?: string
}

export interface TemplateStats {
  templateId: number
  sent: number
  delivered: number
  bounced: number
}

export interface TemplatePartCheck {
  contentIsValid: boolean
  renderedContent: string
  validationErrors: { message: string; line: number; characterPosition: number }[]
}

export interface TemplateValidationInput {
  subject?: string
  htmlBody?: string
  textBody?: string
  /** Values to render the parts with. Its keys are yours. */
  testRenderModel?: Readonly<Record<string, unknown>>
}

export interface TemplateValidation {
  allContentIsValid: boolean
  subject?: TemplatePartCheck | null
  htmlBody?: TemplatePartCheck | null
  textBody?: TemplatePartCheck | null
  suggestedTemplateModel: Record<string, unknown>
}

/**
 * An object the Newsletters calls take or return: campaigns, flows, segments and the rest. Its keys are the API's, in lowerCamelCase
 * (`listId`, `createdAt`). Documents inside it (`blocks`, `steps`, `criteria`, `fields`, `properties`) keep their own names.
 */
export type Entity = Record<string, unknown>

/** Paging for the calls that page. */
export interface PageOptions {
  limit?: number
  offset?: number
}
