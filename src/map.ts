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
} from './types'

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
  }
}

export function filtersToQuery(f: ListEmailsFilters): Record<string, string> {
  const pairs: [string, string | number | undefined][] = [
    ['count', f.count],
    ['offset', f.offset],
    ['status', f.status],
    ['recipient', f.recipient],
    ['fromemail', f.fromEmail],
    ['tag', f.tag],
    ['subject', f.subject],
  ]
  const query: Record<string, string> = {}
  for (const [key, value] of pairs) if (value !== undefined) query[key] = String(value)
  return query
}

interface WireSend {
  To: string
  SubmittedAt: string
  MessageID: string
  ErrorCode: number
  Message: string
}

export const sendFromWire = (w: WireSend): SendResult => ({
  to: w.To,
  submittedAt: w.SubmittedAt,
  messageId: w.MessageID,
  errorCode: 0,
  message: w.Message,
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
  Attachments: string[]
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
  trackOpens: w.TrackOpens,
  trackLinks: w.TrackLinks,
  metadata: w.Metadata,
  sandboxed: w.Sandboxed,
})

export const detailsFromWire = (w: WireDetails): EmailDetails => ({
  ...summaryFromWire(w),
  textBody: w.TextBody,
  htmlBody: w.HtmlBody,
  attachments: w.Attachments,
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

const isoTime = (value: string | Date): string => (value instanceof Date ? value.toISOString() : value)

/** Query parameters from the options that were given. */
function query(pairs: [string, string | number | undefined][]): Record<string, string> {
  const result: Record<string, string> = {}
  for (const [key, value] of pairs) if (value !== undefined) result[key] = String(value)
  return result
}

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
    ['since', o.since === undefined ? undefined : isoTime(o.since)],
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
