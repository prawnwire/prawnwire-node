import type {
  AgentAddress,
  AgentLabelChanges,
  AgentLabelled,
  AgentMailbox,
  AgentMailboxList,
  AgentMessage,
  AgentMessageList,
  AgentMessageSummary,
  AgentMoved,
  AgentPolicy,
  AgentRecipient,
  AgentRecipientsInput,
  AgentRulesInput,
  AgentSendResult,
  AgentThreadDetails,
  AgentThreadList,
  AgentWebhookEndpoint,
  AgentWebhookEvent,
  Attachment,
  CreateAgentMailboxInput,
  CreatedAgentMailbox,
  CreatedAgentWebhookEndpoint,
  ListAgentMessagesOptions,
  MailboxKey,
  MailboxKeyOptions,
  SendAgentMessageInput,
  UpdateAgentMailboxInput,
  UpdateAgentPolicyInput,
  WebhookDelivery,
  WebhookDeliveryList,
  BatchResult,
  EmailAddress,
  EmailDetails,
  EmailHeaders,
  EmailList,
  EmailMessage,
  EmailSummary,
  AddressInput,
  ListEmailsFilters,
  SendResult,
  Suppression,
  SuppressionDeletion,
  Domain,
  Member,
  Contact,
  ContactField,
  ContactList,
  ContactStatus,
  CreateHookInput,
  DateFilter,
  Hook,
  ListContactsOptions,
  ListSuppressionsFilters,
  MailingList,
  Me,
  Money,
  NewsletterTier,
  Plan,
  Plans,
  PlanLimits,
  Prices,
  RecentContactsOptions,
  RecipientResult,
  TagCount,
  UpsertContactInput,
  UpsertContactResult,
  TemplateMessage,
} from './types'
import { toWire } from './convert'

/** Base64 without Buffer, so it runs on every runtime that has `btoa`. */
export function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

const addresses = (value: AddressInput): string => (typeof value === 'string' ? value : value.join(', '))

const headersToWire = (headers: EmailHeaders) =>
  Array.isArray(headers)
    ? (headers as readonly { name: string; value: string }[]).map((h) => ({ Name: h.name, Value: h.value }))
    : Object.entries(headers as Readonly<Record<string, string>>).map(([Name, Value]) => ({ Name, Value }))

const attachmentToWire = (a: Attachment) => ({
  Name: a.filename,
  Content: typeof a.content === 'string' ? a.content : toBase64(a.content),
  ContentType: a.contentType,
  ContentID: a.contentId,
})

/** A camelCase message as the API's Postmark field names. Undefined fields drop out of the JSON. */
export function messageToWire(m: EmailMessage) {
  return {
    From: m.from,
    To: addresses(m.to),
    Cc: m.cc === undefined ? undefined : addresses(m.cc),
    Bcc: m.bcc === undefined ? undefined : addresses(m.bcc),
    ReplyTo: m.replyTo === undefined ? undefined : addresses(m.replyTo),
    Subject: m.subject,
    HtmlBody: m.html,
    TextBody: m.text,
    Headers: m.headers === undefined ? undefined : headersToWire(m.headers),
    Tag: m.tag,
    Metadata: m.metadata,
    Attachments: m.attachments?.map(attachmentToWire),
    TrackOpens: m.trackOpens,
    MessageStream: m.messageStream,
  }
}

/** A template message as the API's Postmark field names: the send rules of `messageToWire`, then the template fields. */
export function templateMessageToWire(m: TemplateMessage) {
  const { to, cc, bcc, replyTo, headers, attachments, metadata, templateModel, ...rest } = m
  return {
    ...(toWire(rest, 'email') as Record<string, unknown>),
    To: addresses(to),
    Cc: cc === undefined ? undefined : addresses(cc),
    Bcc: bcc === undefined ? undefined : addresses(bcc),
    ReplyTo: replyTo === undefined ? undefined : addresses(replyTo),
    Headers: headers === undefined ? undefined : headersToWire(headers),
    Attachments: attachments?.map(attachmentToWire),
    Metadata: metadata,
    TemplateModel: templateModel,
  }
}

const isoTime = (value: DateFilter): string => (value instanceof Date ? value.toISOString() : value)

/** Query parameters from the options that were given. */
function query(pairs: [string, string | number | undefined][]): Record<string, string> {
  const result: Record<string, string> = {}
  for (const [key, value] of pairs) if (value !== undefined) result[key] = String(value)
  return result
}

const dateQuery = (value: DateFilter | undefined) => (value === undefined ? undefined : isoTime(value))

export const filtersToQuery = (f: ListEmailsFilters): Record<string, string> =>
  query([
    ['count', f.count],
    ['offset', f.offset],
    ['status', f.status],
    ['recipient', f.recipient],
    ['fromemail', f.fromEmail],
    ['tag', f.tag],
    ['subject', f.subject],
    ['fromdate', dateQuery(f.fromDate)],
    ['todate', dateQuery(f.toDate)],
    ['messagestream', f.messageStream],
  ])

export const suppressionFiltersToQuery = (f: ListSuppressionsFilters): Record<string, string> =>
  query([
    ['SuppressionReason', f.reason],
    ['Origin', f.origin],
    ['fromdate', dateQuery(f.fromDate)],
    ['todate', dateQuery(f.toDate)],
    ['EmailAddress', f.emailAddress],
  ])

interface WireRecipientResult {
  To: string
  ErrorCode: number
  Message: string
  MessageID?: string
  SubmittedAt?: string
}

interface WireSend {
  To: string
  SubmittedAt: string
  MessageID: string
  ErrorCode: number
  Message: string
  MessageStream?: string
  RecipientResults?: WireRecipientResult[]
}

const recipientResultFromWire = (w: WireRecipientResult): RecipientResult => ({
  to: w.To,
  errorCode: w.ErrorCode,
  message: w.Message,
  ...(w.MessageID === undefined ? {} : { messageId: w.MessageID }),
  ...(w.SubmittedAt === undefined ? {} : { submittedAt: w.SubmittedAt }),
})

export const sendFromWire = (w: WireSend): SendResult => ({
  to: w.To,
  submittedAt: w.SubmittedAt,
  messageId: w.MessageID,
  errorCode: 0,
  message: w.Message,
  ...(w.MessageStream === undefined ? {} : { messageStream: w.MessageStream }),
  ...(w.RecipientResults === undefined ? {} : { recipientResults: w.RecipientResults.map(recipientResultFromWire) }),
})

export function batchFromWire(w: WireSend): BatchResult {
  return w.ErrorCode === 0
    ? { ok: true, ...sendFromWire(w) }
    : { ok: false, errorCode: w.ErrorCode, message: w.Message }
}

interface WireAddress {
  Email: string
  Name: string | null
}

interface WireSummary {
  Tag: string
  MessageID: string
  MessageStream: string
  To: WireAddress[]
  Cc: WireAddress[]
  Bcc: WireAddress[]
  Recipients: string[]
  ReceivedAt: string
  Attachments: string[]
  From: string
  Subject: string
  Status: string
  TrackOpens: boolean
  TrackLinks: string
  Metadata: Record<string, string>
  Sandboxed: boolean
}

interface WireDetails extends WireSummary {
  TextBody: string
  HtmlBody: string
  MessageEvents: { Recipient: string; Type: string; ReceivedAt: string; Details: { Summary?: string } }[]
}

const addressFromWire = (a: WireAddress): EmailAddress => ({ email: a.Email, name: a.Name })

export const summaryFromWire = (w: WireSummary): EmailSummary => ({
  messageId: w.MessageID,
  messageStream: w.MessageStream,
  tag: w.Tag,
  status: w.Status,
  from: w.From,
  subject: w.Subject,
  to: w.To.map(addressFromWire),
  cc: w.Cc.map(addressFromWire),
  bcc: w.Bcc.map(addressFromWire),
  recipients: w.Recipients,
  receivedAt: w.ReceivedAt,
  attachments: w.Attachments,
  trackOpens: w.TrackOpens,
  trackLinks: w.TrackLinks,
  metadata: w.Metadata,
  sandboxed: w.Sandboxed,
})

export const detailsFromWire = (w: WireDetails): EmailDetails => ({
  ...summaryFromWire(w),
  textBody: w.TextBody,
  htmlBody: w.HtmlBody,
  events: w.MessageEvents.map((e) => ({
    recipient: e.Recipient,
    type: e.Type,
    receivedAt: e.ReceivedAt,
    details: e.Details.Summary ?? null,
  })),
})

export const listFromWire = (w: { TotalCount: number; Messages: WireSummary[] }): EmailList => ({
  totalCount: w.TotalCount,
  messages: w.Messages.map(summaryFromWire),
})

export const suppressionFromWire = (w: {
  EmailAddress: string
  SuppressionReason: string
  Origin: string
  CreatedAt: string
}): Suppression => ({
  emailAddress: w.EmailAddress,
  suppressionReason: w.SuppressionReason,
  origin: w.Origin,
  createdAt: w.CreatedAt,
})

export const deletionFromWire = (w: {
  EmailAddress: string
  Status: string
  Message: string | null
}): SuppressionDeletion => ({ emailAddress: w.EmailAddress, status: w.Status, message: w.Message })

export const domainFromWire = (w: {
  domain: string
  status: string
  verified_at: string | null
  created_at: string
}): Domain => ({ domain: w.domain, status: w.status, verifiedAt: w.verified_at, createdAt: w.created_at })

export const memberFromWire = (w: {
  email: string
  name: string | null
  role: string
  joined_at: string
}): Member => ({ email: w.email, name: w.name, role: w.role, joinedAt: w.joined_at })

export const suppressionRequestToWire = (addresses: string | readonly string[]) => ({
  Suppressions: (typeof addresses === 'string' ? [addresses] : addresses).map((EmailAddress) => ({ EmailAddress })),
})

export const meFromWire = (w: Me & { key: { allowed_ips: string[]; allowed_domains: string[] } }): Me => ({
  ...w,
  key: { ...w.key, allowedIps: w.key.allowed_ips, allowedDomains: w.key.allowed_domains },
})

interface WireMoney {
  amount: string
  amount_minor: number
  currency: string
}

interface WirePrices {
  month: WireMoney | null
  year: WireMoney | null
}

const moneyFromWire = (w: WireMoney | null): Money | null =>
  w === null ? null : { amount: w.amount, amountMinor: w.amount_minor, currency: w.currency }

const pricesFromWire = (w: WirePrices): Prices => ({ month: moneyFromWire(w.month), year: moneyFromWire(w.year) })

interface WirePlan {
  id: string
  name: string
  description: string | null
  is_default: boolean
  contact_sales: boolean
  prices: WirePrices
  annual_months_free: number | null
  limits: {
    mailboxes: number | null
    throwaway_mailboxes: number | null
    domains: number | null
    storage_mb: number | null
    aliases: number | null
    api_emails_per_month: number | null
    newsletter_contacts: number | null
    newsletter_sends_per_month: number | null
  }
}

const planLimitsFromWire = (w: WirePlan['limits']): PlanLimits => ({
  mailboxes: w.mailboxes,
  throwawayMailboxes: w.throwaway_mailboxes,
  domains: w.domains,
  storageMb: w.storage_mb,
  aliases: w.aliases,
  apiEmailsPerMonth: w.api_emails_per_month,
  newsletterContacts: w.newsletter_contacts,
  newsletterSendsPerMonth: w.newsletter_sends_per_month,
})

const planFromWire = (w: WirePlan): Plan => ({
  id: w.id,
  name: w.name,
  description: w.description,
  isDefault: w.is_default,
  contactSales: w.contact_sales,
  prices: pricesFromWire(w.prices),
  annualMonthsFree: w.annual_months_free,
  limits: planLimitsFromWire(w.limits),
})

const tierFromWire = (w: {
  id: string
  name: string
  contacts: number
  sends_per_month: number
  prices: WirePrices
  annual_months_free: number | null
}): NewsletterTier => ({
  id: w.id,
  name: w.name,
  contacts: w.contacts,
  sendsPerMonth: w.sends_per_month,
  prices: pricesFromWire(w.prices),
  annualMonthsFree: w.annual_months_free,
})

export const plansFromWire = (w: {
  data: WirePlan[]
  newsletter_tiers: Parameters<typeof tierFromWire>[0][]
  newsletter_larger_volumes: { contact_sales: boolean; above_contacts: number }
}): Plans => ({
  plans: w.data.map(planFromWire),
  newsletterTiers: w.newsletter_tiers.map(tierFromWire),
  newsletterLargerVolumes: {
    contactSales: w.newsletter_larger_volumes.contact_sales,
    aboveContacts: w.newsletter_larger_volumes.above_contacts,
  },
})

interface WireContact {
  id: string
  email: string
  user_id: string | null
  name: string | null
  language?: string | null
  status: ContactStatus
  tags: string[]
  fields: Record<string, string>
  lists?: string[]
  consent: { source: string; at: string }
  created_at: string
  status_changed_at: string
}

export const contactFromWire = (w: WireContact): Contact => ({
  id: w.id,
  email: w.email,
  userId: w.user_id ?? null,
  name: w.name,
  ...(w.language === undefined ? {} : { language: w.language }),
  status: w.status,
  tags: w.tags,
  fields: w.fields,
  ...(w.lists === undefined ? {} : { lists: w.lists }),
  consent: { source: w.consent.source, at: w.consent.at },
  createdAt: w.created_at,
  statusChangedAt: w.status_changed_at,
})

export const upsertContactToWire = (i: UpsertContactInput) => ({
  email: i.email,
  user_id: i.userId,
  name: i.name,
  language: i.language,
  subscribed: i.subscribed,
  fields: i.fields,
  tags: i.tags,
  lists: i.lists,
  consent_statement: i.consentStatement,
})

export const upsertContactFromWire = (w: { created: boolean; data: WireContact }): UpsertContactResult => ({
  created: w.created,
  contact: contactFromWire(w.data),
})

export const contactListOptionsToQuery = (o: ListContactsOptions) =>
  query([['email', o.email], ['user_id', o.userId], ['limit', o.limit], ['offset', o.offset], ['status', o.status], ['tag', o.tag]])

export const recentContactsToQuery = (o: RecentContactsOptions) => query([['event', o.event], ['limit', o.limit]])

export const contactListFromWire = (w: { data: WireContact[]; total?: number }): ContactList => ({
  contacts: w.data.map(contactFromWire),
  total: w.total ?? null,
})

export const mailingListFromWire = (w: {
  id: string
  name: string
  double_opt_in: boolean
  member_count: number
  created_at: string
}): MailingList => ({
  id: w.id,
  name: w.name,
  doubleOptIn: w.double_opt_in,
  memberCount: w.member_count,
  createdAt: w.created_at,
})

export const contactFieldFromWire = (w: ContactField): ContactField => ({ key: w.key, label: w.label, type: w.type })

export const tagCountFromWire = (w: TagCount): TagCount => ({ tag: w.tag, count: w.count })

export const hookToWire = (i: CreateHookInput) => ({ event: i.event, target_url: i.targetUrl })

export const hookFromWire = (w: { id: string; event: string; target_url: string; created_at: string; secret: string }): Hook => ({
  id: w.id,
  event: w.event,
  targetUrl: w.target_url,
  createdAt: w.created_at,
  secret: w.secret,
})

export const mailboxKeyOptionsToWire = (k: MailboxKeyOptions) => ({ access: k.access, days: k.days, name: k.name })

export const createAgentMailboxToWire = (i: CreateAgentMailboxInput) => ({
  local_part: i.localPart,
  domain: i.domain,
  name: i.name,
  kind: i.kind,
  expires_in: i.expiresIn,
  mailbox_key: i.mailboxKey === undefined ? undefined : mailboxKeyOptionsToWire(i.mailboxKey),
})

export const updateAgentMailboxToWire = (i: UpdateAgentMailboxInput) => ({ name: i.name, expires_in: i.expiresIn })

export const listOptionsToQuery = (o: { limit?: number | undefined; cursor?: string | undefined }) =>
  query([['limit', o.limit], ['cursor', o.cursor]])

export const messageOptionsToQuery = (o: ListAgentMessagesOptions) =>
  query([
    ['since', dateQuery(o.since)],
    ['to', o.to],
    ['from', o.from],
    ['subject', o.subject],
    ['limit', o.limit],
    ['cursor', o.cursor],
  ])

export const deliveryOptionsToQuery = (o: { limit?: number | undefined; offset?: number | undefined }) =>
  query([['limit', o.limit], ['offset', o.offset]])

interface WireMailboxKey {
  id: string
  key: string
  access: MailboxKey['access']
  expires_at: string
}

interface WireAgentMailbox {
  address: string
  name: string
  kind: AgentMailbox['kind']
  status: AgentMailbox['status']
  paused: boolean
  expires_at: string | null
  created_at: string
}

export const mailboxKeyFromWire = (w: WireMailboxKey): MailboxKey => ({ id: w.id, key: w.key, access: w.access, expiresAt: w.expires_at })

export const agentMailboxFromWire = (w: WireAgentMailbox): AgentMailbox => ({
  address: w.address,
  name: w.name,
  kind: w.kind,
  status: w.status,
  paused: w.paused,
  expiresAt: w.expires_at,
  createdAt: w.created_at,
})

export function createdAgentMailboxFromWire(w: WireAgentMailbox & { mailbox_key?: WireMailboxKey | null }): CreatedAgentMailbox {
  const mailbox = agentMailboxFromWire(w)
  if (w.mailbox_key === undefined) return mailbox
  return { ...mailbox, mailboxKey: w.mailbox_key === null ? null : mailboxKeyFromWire(w.mailbox_key) }
}

export const agentMailboxListFromWire = (w: { data: WireAgentMailbox[]; next_cursor: string | null }): AgentMailboxList => ({
  mailboxes: w.data.map(agentMailboxFromWire),
  nextCursor: w.next_cursor,
})

interface WireAgentMessage {
  id: string
  thread_id: string | null
  folder: AgentMessageSummary['folder']
  from: AgentAddress[]
  to: AgentAddress[]
  subject: string
  date: string
  received_at: string
  snippet: string
  labels: string[]
}

export const agentMessageSummaryFromWire = (w: WireAgentMessage): AgentMessageSummary => ({
  id: w.id,
  threadId: w.thread_id,
  folder: w.folder,
  from: w.from,
  to: w.to,
  subject: w.subject,
  date: w.date,
  receivedAt: w.received_at,
  snippet: w.snippet,
  labels: w.labels,
})

export const agentMessageListFromWire = (w: { data: WireAgentMessage[]; next_cursor: string | null }): AgentMessageList => ({
  messages: w.data.map(agentMessageSummaryFromWire),
  nextCursor: w.next_cursor,
})

export const agentMessageFromWire = (
  w: WireAgentMessage & {
    cc: AgentAddress[]
    text: string
    html: string | null
    links: { url: string; text: string }[]
    attachments: { id: string; filename: string; content_type: string; size: number }[]
  },
): AgentMessage => ({
  ...agentMessageSummaryFromWire(w),
  cc: w.cc,
  text: w.text,
  html: w.html,
  links: w.links.map((l) => ({ url: l.url, text: l.text })),
  attachments: w.attachments.map((a) => ({ id: a.id, filename: a.filename, contentType: a.content_type, size: a.size })),
})

/** The file name from a Content-Disposition header, preferring the exact UTF-8 one. */
export function filenameFromDisposition(header: string | null): string | null {
  if (!header) return null
  const exact = /filename\*=UTF-8''([^;]+)/i.exec(header)?.[1]
  if (exact !== undefined) {
    try {
      return decodeURIComponent(exact)
    } catch {
      // A malformed escape: the plain filename below is still there.
    }
  }
  return /filename="([^"]*)"/i.exec(header)?.[1] ?? null
}

export const agentMovedFromWire = (w: AgentMoved): AgentMoved => ({ id: w.id, folder: w.folder })

export const labelChangesToWire = (c: AgentLabelChanges) => ({ add: c.add, remove: c.remove })

export const agentLabelledFromWire = (w: AgentLabelled): AgentLabelled => ({ id: w.id, labels: w.labels })

const isRecipientList = (value: AgentRecipientsInput): value is readonly AgentRecipient[] => Array.isArray(value)

const recipientsToWire = (value: AgentRecipientsInput | undefined) =>
  value === undefined
    ? undefined
    : (isRecipientList(value) ? value : [value as AgentRecipient]).map((r) =>
        typeof r === 'string' ? r : { name: r.name ?? null, address: r.address },
      )

export const sendAgentMessageToWire = (i: SendAgentMessageInput) => ({
  to: recipientsToWire(i.to),
  cc: recipientsToWire(i.cc),
  bcc: recipientsToWire(i.bcc),
  subject: i.subject,
  text: i.text,
  html: i.html,
  reply_to: i.replyToMessageId,
})

export const agentSendResultFromWire = (w: { message_id: string; thread_key: string; to: string[] }): AgentSendResult => ({
  messageId: w.message_id,
  threadKey: w.thread_key,
  to: w.to,
})

interface WireThread {
  id: string
  subject: string
  participants: AgentAddress[]
  message_count: number
  last_message_at: string
  labels: string[]
}

const threadFromWire = (w: WireThread) => ({
  id: w.id,
  subject: w.subject,
  participants: w.participants,
  messageCount: w.message_count,
  lastMessageAt: w.last_message_at,
  labels: w.labels,
})

export const agentThreadListFromWire = (w: { data: (WireThread & { snippet: string })[]; next_cursor: string | null }): AgentThreadList => ({
  threads: w.data.map((t) => ({ ...threadFromWire(t), snippet: t.snippet })),
  nextCursor: w.next_cursor,
})

export const agentThreadFromWire = (w: WireThread & { messages: WireAgentMessage[] }): AgentThreadDetails => ({
  ...threadFromWire(w),
  messages: w.messages.map(agentMessageSummaryFromWire),
})

interface WireRuleLists {
  allow: string[]
  block: string[]
}

export const agentPolicyFromWire = (w: {
  can_send: boolean
  paused: boolean
  send_daily_cap: number
  sent_today: number
  thread_reply_cap: number
  reply_to_automated: boolean
  rules: { inbound: WireRuleLists; outbound: WireRuleLists }
}): AgentPolicy => ({
  canSend: w.can_send,
  paused: w.paused,
  sendDailyCap: w.send_daily_cap,
  sentToday: w.sent_today,
  threadReplyCap: w.thread_reply_cap,
  replyToAutomated: w.reply_to_automated,
  rules: {
    inbound: { allow: w.rules.inbound.allow, block: w.rules.inbound.block },
    outbound: { allow: w.rules.outbound.allow, block: w.rules.outbound.block },
  },
})

export const agentPolicyToWire = (i: UpdateAgentPolicyInput) => ({
  send_daily_cap: i.sendDailyCap,
  thread_reply_cap: i.threadReplyCap,
  reply_to_automated: i.replyToAutomated,
  paused: i.paused,
})

export const agentRulesToWire = (i: AgentRulesInput) => ({ inbound: i.inbound, outbound: i.outbound })

interface WireWebhookEndpoint {
  id: string
  url: string
  description: string | null
  events: AgentWebhookEvent[]
  mailboxes: 'own' | 'all'
  enabled: boolean
  disabled_reason: string | null
  secret_hint: string
  created_at: string
}

export const agentWebhookFromWire = (w: WireWebhookEndpoint): AgentWebhookEndpoint => ({
  id: w.id,
  url: w.url,
  description: w.description,
  events: w.events,
  mailboxes: w.mailboxes,
  enabled: w.enabled,
  disabledReason: w.disabled_reason,
  secretHint: w.secret_hint,
  createdAt: w.created_at,
})

export const createdAgentWebhookFromWire = (w: WireWebhookEndpoint & { secret: string }): CreatedAgentWebhookEndpoint => ({
  ...agentWebhookFromWire(w),
  secret: w.secret,
})

interface WireDelivery {
  id: string
  event: string
  status: WebhookDelivery['status']
  attempts: number
  last_status: number | null
  last_error: string | null
  last_attempt_at: string | null
  next_attempt_at: string | null
  delivered_at: string | null
  created_at: string
}

export const webhookDeliveryFromWire = (w: WireDelivery): WebhookDelivery => ({
  id: w.id,
  event: w.event,
  status: w.status,
  attempts: w.attempts,
  lastStatus: w.last_status,
  lastError: w.last_error,
  lastAttemptAt: w.last_attempt_at,
  nextAttemptAt: w.next_attempt_at,
  deliveredAt: w.delivered_at,
  createdAt: w.created_at,
})

export const webhookDeliveryListFromWire = (w: { data: WireDelivery[]; total: number }): WebhookDeliveryList => ({
  deliveries: w.data.map(webhookDeliveryFromWire),
  total: w.total,
})
