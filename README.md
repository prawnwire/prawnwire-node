# prawnwire

The official TypeScript client for the [Prawnwire](https://prawnwire.com) email send API. No runtime
dependencies, strict types, and it runs anywhere `fetch` does: Node 18+, Bun, Deno, Cloudflare Workers
and other edge runtimes.

```sh
npm install prawnwire
# or: pnpm add prawnwire / yarn add prawnwire / bun add prawnwire
```

## Send an email

Create an API key in the Prawnwire console with the `email:send` scope. Send from an address on one of
your verified domains.

```ts
import { Prawnwire } from 'prawnwire'

const prawnwire = new Prawnwire() // reads PRAWNWIRE_API_KEY, or pass the key: new Prawnwire('pw_live_...')

const { messageId, submittedAt } = await prawnwire.emails.send({
  from: 'Ada <ada@example.com>',
  to: 'grace@example.org', // or ['grace@example.org', 'linus@example.org']
  subject: 'Welcome',
  text: 'Hi Grace, welcome aboard.',
  html: '<p>Hi Grace, welcome aboard.</p>',
  tag: 'welcome',
  metadata: { plan: 'pro' },
  attachments: [{ filename: 'guide.pdf', content: pdfBytes, contentType: 'application/pdf' }],
})
```

A message needs `from`, at least one `to`, and `text`, `html` or both. The other fields are `cc`,
`bcc`, `replyTo`, `subject`, `headers` (a record, or a list of `{ name, value }`), `tag`, `metadata`,
`attachments` and `trackOpens` (accepted and ignored until open tracking ships). Attachment `content`
is a base64 string or a `Uint8Array` (a Node `Buffer` works). Several addresses are sent comma-separated,
so put a display name that contains a comma in quotes: `'"Doe, Jane" <jane@example.org>'`.

Limits: 50 recipients across `to`, `cc` and `bcc`, 10 MB per message including attachments.

## Send a batch

`emails.sendBatch` sends up to 500 messages in one request and returns one result per message, in order.
A message the API refuses does not throw; check `ok`.

```ts
const results = await prawnwire.emails.sendBatch(
  users.map((user) => ({
    from: 'Ada <ada@example.com>',
    to: user.email,
    subject: 'Your weekly summary',
    text: summaryFor(user),
  })),
)

for (const [index, result] of results.entries()) {
  if (result.ok) console.log(users[index].email, result.messageId)
  else console.warn(users[index].email, result.errorCode, result.message)
}
```

## Send with a template

Write a template once, then send it with the values for each message. Create it with `templates.create` (or in the Console), and send it by number or by alias.

```ts
await prawnwire.templates.create({
  name: 'Receipt',
  alias: 'receipt',
  subject: 'Receipt {{receipt_id}}',
  htmlBody: '<p>Hi {{name}}, thanks for your order.</p>',
})

const { messageId } = await prawnwire.emails.sendWithTemplate({
  from: 'Northwind <billing@example.com>',
  to: 'ada@example.com',
  templateAlias: 'receipt', // or templateId: 7
  templateModel: { name: 'Ada', receipt_id: 'R-7' },
})
```

A template message takes the same fields as `emails.send` except `subject`, `html` and `text`, plus `templateId` or `templateAlias`
and `templateModel`. The keys of `templateModel` are yours and are never renamed. A value the template writes outside any section is
required: leave it out and the call throws with code `1120`. `emails.sendBatchWithTemplates(messages)` sends up to 500 and returns one
result per message, like `emails.sendBatch`.

`templates.list`, `get`, `edit`, `delete`, `stats` and `validate` manage templates. They need the `templates` scope.

## Other methods

| Call | Does | Key scope |
|---|---|---|
| `emails.list({ count, offset, status, recipient, fromEmail, tag, subject, fromDate, toDate, messageStream })` | Page of sent and queued messages: `{ totalCount, messages }` | `email:read` |
| `emails.get(id)` | One message with bodies and delivery events | `email:read` |
| `suppressions.list({ reason, origin, fromDate, toDate, emailAddress })` | Addresses the organization will not send to, optionally filtered | `email:read` |
| `suppressions.create(addresses)` | Suppress up to 50 addresses by hand | `email:send` |
| `suppressions.delete(addresses)` | Reactivate addresses | `email:send` |
| `domains.list()` | The organization's domains | `domains:read` |
| `members.list()` | The organization's members | `members:read` |
| `plans.list()` | The public plans and Newsletters tiers | none |
| `suppressions.settings(stream)`, `suppressions.updateSettings(stream, { hardBounceExpiryDays })` | How long hard bounces stay suppressed | `email:read`, `email:send` |
| `me()` | The organization and key you are authenticated as, with its allowed IPs and domains | none |

Outputs are camelCase: `messageId`, `submittedAt`, `to`, `message`, `totalCount`, `receivedAt`. The agent mailbox calls below use `{ error: { code, message } }` errors and snake_case on the wire, and are camelCase here too.

`fromDate` and `toDate` take a day (`'2026-10-01'`), a timestamp string or a `Date`, which is sent as ISO 8601 in UTC.
The keys inside `metadata` and a contact's `fields` are yours and are never renamed.

## Broadcast sending

Set `messageStream: 'broadcast'` to send newsletter mail to a subscriber. The organization needs Newsletters
turned on, and the message should carry an unsubscribe link. The answer also has `messageStream` and one
`recipientResults` entry per recipient. `emails.list({ messageStream: 'broadcast' })` lists the newsletter
messages, one per recipient.

```ts
const sent = await prawnwire.emails.send({
  from: 'Example News <hello@news.example.com>',
  to: 'grace@example.org',
  subject: 'December update',
  html: '<p>News.</p><p>{{{ pm:unsubscribe }}}</p>',
  messageStream: 'broadcast',
})
console.log(sent.recipientResults)
```

A broadcast that no recipient accepts (for example a recipient who unsubscribed) throws a `PrawnwireError`
with the first recipient's code, such as `406`.

## Newsletter contacts

Needs a key with `contacts:read` or `contacts:write`, and Newsletters turned on.

```ts
const { created, contact } = await prawnwire.contacts.upsert({
  email: 'grace@example.org',
  name: 'Grace Example',
  tags: ['customer'],
  fields: { plan: 'pro', seats: 3 },
  lists: [listId],
  consentStatement: 'Ticked the newsletter box at checkout', // required for a new contact
})

const page = await prawnwire.contacts.list({ status: 'subscribed', tag: 'customer', limit: 50 })
const found = await prawnwire.contacts.list({ email: 'grace@example.org' }) // exact lookup, page.total is null
```

Someone who unsubscribed, bounced or complained is never resubscribed: the API answers code `1241`.

| Call | Does | Key scope |
|---|---|---|
| `contacts.upsert(input)` | Create or update by email: `{ created, contact }` | `contacts:write` |
| `contacts.list({ email, limit, offset, status, tag })` | A page `{ contacts, total }`, or one exact lookup by `email` | `contacts:read` |
| `contacts.recent({ event, limit })` | The newest `subscribed` or `unsubscribed` contacts | `contacts:read` |
| `contacts.get(contactId)` | One contact with its list ids | `contacts:read` |
| `contacts.addTag({ email, tag })` | Add a tag to a subscribed contact | `contacts:write` |
| `contacts.removeTag({ email, tag })` | Remove a tag | `contacts:write` |
| `lists.list()` | The organization's lists | `contacts:read` |
| `fields.list()` | The contact fields | `contacts:read` |
| `tags.list()` | Every tag with its contact count | `contacts:read` |
| `hooks.create({ event, targetUrl })` | Subscribe an `https://` endpoint to one Newsletters event; the `secret` is in this answer only | `contacts:write` |
| `hooks.delete(hookId)` | Delete an endpoint | `contacts:write` |

### Events, audiences and campaigns

The rest of the Newsletters API has one resource each. Names are lowerCamelCase (`listId`, `createdAt`); documents you write
(`blocks`, `steps`, `criteria`, `fields`, `properties`) keep their own names. A call returns the object the API sent, without its `data` wrapper.

| Resource | Calls |
|---|---|
| `events` | `send`, `batch`, `names`, `declare` |
| `contacts` | `batch`, `delete`, `suppression`, `suppressionRemove`, plus the calls above (a contact is also found by `userId`) |
| `lists`, `fields` | `get`, `create`, `update`, `delete`, `setFooter`; `fields.create`, `fields.delete` |
| `segments`, `forms`, `goals` | `list`, `create`, `update`, `delete`; `segments.count` |
| `folders` | `list`, `create`, `rename`, `delete`, `move` |
| `campaigns` | `list`, `create`, `get`, `update`, `duplicate`, `submit`, `schedule`, `pause`, `resume`, `cancel`, `report`, `attachGoal` |
| `flows` | `list`, `create`, `get`, `update`, `duplicate`, `turnOn`, `turnOff`, `pause`, `resume`, `stop`, `backfill`, `report` |
| `newsletters` | `render`, `check`, `test` |
| `themes`, `footers`, `components`, `assets` | `list`, `create`, `update`, `delete`, plus `setDefault`, `get` and `upload` where they apply |
| `sendingAddresses` | `list` |

```ts
await prawnwire.events.send({ name: 'plan_upgraded', userId: 'usr_42', properties: { plan: 'pro' }, idempotencyKey: 'evt-1' })
const campaign = await prawnwire.campaigns.get(campaignId)
```

## Webhook signatures

Prawnwire signs every webhook delivery with `Prawnwire-Signature: t=<unix seconds>,v1=<hex>`. Check it on the
raw request body, before parsing the JSON. `webhooks.verifySignature` makes no network call, never throws and
compares in constant time:

```ts
import { webhooks } from 'prawnwire'

// rawBody is the body exactly as received: a string or bytes, not a parsed and re-serialised object.
const valid = webhooks.verifySignature(rawBody, request.headers['prawnwire-signature'] ?? '', process.env.PRAWNWIRE_WEBHOOK_SECRET!, {
  toleranceSeconds: 300, // default
})
if (!valid) return new Response('invalid signature', { status: 400 })
```

The secret is the whole `whsec_...` value an endpoint was created with (`agentWebhooks.create` or
`hooks.create` return it once). A signature older or newer than `toleranceSeconds` is refused; `now` (Unix
seconds) can be passed in tests. The check is plain JavaScript, so it works on every runtime. The event body
is typed as `WebhookEvent`; its `id` is the same on every retry, so use it to drop a repeated delivery.

## Agent mailboxes

Give an AI agent or a test runner a mailbox of its own on your verified domain. Create a key with the
`agent_mailboxes` scope in the Prawnwire console (it creates mailboxes and uses the ones it created;
`agent_mailboxes:all` uses every one in the organization). See the
[agent mailbox docs](https://docs.prawnwire.com/agents/overview/) for kept and throwaway mailboxes, limits and rules.

```ts
// A throwaway mailbox for a sign-up test: it only receives, and deletes itself after an hour.
const startedAt = new Date()
const mailbox = await prawnwire.agentMailboxes.create({
  localPart: 'walk-3',
  domain: 'example.com',
  name: 'Sign-up walk 3',
  kind: 'throwaway',
  expiresIn: 3600,
})

// ...trigger the email to mailbox.address, then read what arrived:
const { messages } = await prawnwire.agentMailboxes.messages.list(mailbox.address, { since: startedAt })
const mail = await prawnwire.agentMailboxes.messages.get(mailbox.address, messages[0].id)
console.log(mail.links) // [{ url, text }]

// A kept mailbox can send and answer in a thread:
await prawnwire.agentMailboxes.messages.send('support-agent@example.com', {
  to: 'ada@example.com',
  text: 'Thanks, we are looking into it.',
  replyToMessageId: mail.id, // the API's reply_to; it is not a Reply-To header
})
```

| Call | Does | Endpoint |
|---|---|---|
| `agentMailboxes.create(input)` | Create a kept or throwaway mailbox, with a mailbox key if asked | `POST /agent-mailboxes` |
| `agentMailboxes.list({ limit, cursor })` | The mailboxes the key may use: `{ mailboxes, nextCursor }` | `GET /agent-mailboxes` |
| `agentMailboxes.get(address)` | One mailbox | `GET /agent-mailboxes/{address}` |
| `agentMailboxes.update(address, { name, expiresIn })` | Rename, or move a throwaway mailbox's expiry | `PATCH /agent-mailboxes/{address}` |
| `agentMailboxes.delete(address)` | Queue the deletion; its keys stop at once | `DELETE /agent-mailboxes/{address}` |
| `agentMailboxes.createKey(address, { access, days, name })` | A `pwmk_` key for hosted MCP and the `prawnwire` command | `POST /agent-mailboxes/{address}/keys` |
| `agentMailboxes.getPolicy(address)` | Caps, pause switch, allow and block lists | `GET /agent-mailboxes/{address}/policy` |
| `agentMailboxes.updatePolicy(address, changes)` | Change the caps, loop guard setting or pause switch | `PATCH /agent-mailboxes/{address}/policy` |
| `agentMailboxes.replaceRules(address, rules)` | Replace the allow and block lists you pass | `PUT /agent-mailboxes/{address}/rules` |
| `agentMailboxes.messages.list(address, { since, to, from, subject, limit, cursor })` | Inbox and Junk, newest arrival first: `{ messages, nextCursor }` | `GET /agent-mailboxes/{address}/messages` |
| `agentMailboxes.messages.get(address, id)` | One message with `text`, `html`, `links` and `attachments` | `GET /agent-mailboxes/{address}/messages/{id}` |
| `agentMailboxes.messages.send(address, message)` | Send, or reply with `replyToMessageId` | `POST /agent-mailboxes/{address}/messages` |
| `agentMailboxes.messages.downloadAttachment(address, id, attachmentId)` | `{ content, contentType, filename }` | `GET /agent-mailboxes/{address}/messages/{id}/attachments/{attachmentId}` |
| `agentMailboxes.messages.move(address, id, folder)` | Move to `inbox`, `archive`, `trash` or `junk`; the answer has the new id | `POST /agent-mailboxes/{address}/messages/{id}/move` |
| `agentMailboxes.messages.setLabels(address, id, { add, remove })` | Add and remove labels | `POST /agent-mailboxes/{address}/messages/{id}/labels` |
| `agentMailboxes.threads.list(address, { limit, cursor })` | Conversations, newest activity first | `GET /agent-mailboxes/{address}/threads` |
| `agentMailboxes.threads.get(address, threadId)` | One conversation with its messages | `GET /agent-mailboxes/{address}/threads/{threadId}` |
| `agentWebhooks.create({ url, events, description })` | Add an endpoint; the `secret` is in this answer only | `POST /agent-webhooks` |
| `agentWebhooks.list()` | Endpoints this key may see | `GET /agent-webhooks` |
| `agentWebhooks.get(id)` | One endpoint | `GET /agent-webhooks/{id}` |
| `agentWebhooks.delete(id)` | Delete an endpoint with its log | `DELETE /agent-webhooks/{id}` |
| `agentWebhooks.deliveries(id, { limit, offset })` | The delivery log: `{ deliveries, total }` | `GET /agent-webhooks/{id}/deliveries` |
| `agentWebhooks.test(id)` | Queue a `webhook.test` delivery | `POST /agent-webhooks/{id}/test` |
| `agentWebhooks.resend(id, deliveryId)` | Deliver an event again | `POST /agent-webhooks/{id}/deliveries/{deliveryId}/resend` |

Refusals are `PrawnwireError`s whose `code` is the API's string code: `daily_cap`, `thread_cap`,
`allowance`, `paused`, `receive_only`, `loop_guard`, `recipient_blocked`, `recipient_not_allowed`,
`quota_throwaways`, `mailbox_not_ready`, `not_found` and the rest listed in the docs. Agent webhook
deliveries are signed like every other delivery: see [Webhook signatures](#webhook-signatures).

## Errors

Every failure is a `PrawnwireError`:

```ts
import { Prawnwire, PrawnwireError } from 'prawnwire'

try {
  await prawnwire.emails.send(message)
} catch (error) {
  if (error instanceof PrawnwireError) {
    console.error(error.status, error.code, error.message)
    if (error.status === 429) await sleep((error.retryAfter ?? 60) * 1000)
  } else {
    throw error
  }
}
```

| Property | Meaning |
|---|---|
| `status` | HTTP status. `0` when there was no response. |
| `code` | The API's string code (`"unauthorized"`, `"insufficient_scope"`), the Postmark error code number (`10` invalid key, `300` invalid message, `400` From domain not verified, `405` daily limit, `406` all recipients suppressed, `701` message not found), or a client code. |
| `retryAfter` | Seconds to wait, from `Retry-After` on a 429. |
| `cause` | The underlying error for network failures and timeouts. |

Client codes: `missing_api_key` (no key passed and `PRAWNWIRE_API_KEY` unset), `network_error`, `timeout`
(default 30 seconds, set `timeoutMs`), `invalid_response` and `http_error` (an answer that is not the API's JSON).
The client does not retry on its own: a send has no idempotency key, so a retry after a timeout could send the mail twice.
Every request carries `User-Agent: prawnwire-node/<version>`.

## Test keys

A key that starts with `pw_test_` runs every check a live key does and answers like a real send, with a
`messageId`, but queues nothing and counts toward no limit. Use it in CI and local development:

```ts
const prawnwire = new Prawnwire(process.env.PRAWNWIRE_TEST_KEY)
```

Test-key message ids do not exist in activity, so `emails.get` on one answers code `701`.

## Options

```ts
new Prawnwire(apiKey?, {
  baseUrl: 'https://api.prawnwire.com/v1', // default
  timeoutMs: 30_000, // default; 0 turns the timeout off
  fetch: customFetch, // default: the global fetch
})
```

## Runtime support

Node 18 and newer, Bun, Deno and edge runtimes. The client uses only the global `fetch`,
`AbortController`, `URLSearchParams` and `btoa`, and imports nothing from Node. The API key defaults to
`process.env.PRAWNWIRE_API_KEY` where `process` exists; elsewhere pass it explicitly. It ships ESM and
CommonJS builds with bundled type declarations.

## The API

Prawnwire's send API is Postmark-compatible: same paths under `https://api.prawnwire.com/v1`, same field
names, same error codes. See the [Postmark Email API](https://postmarkapp.com/developer/api/email-api)
for the wire format. This package maps it to camelCase, and Postmark's own libraries also work against
Prawnwire by changing the base URL and token.

## License

MIT
