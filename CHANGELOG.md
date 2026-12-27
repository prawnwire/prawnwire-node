# Changelog

All notable changes to this package are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the package follows
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.4.0] - 2026-12-27

Every change is additive, except that a `Contact` now carries `userId`. The conformance suite is now 267 cases.

### Added

- Sending with templates: `emails.sendWithTemplate` and `emails.sendBatchWithTemplates`.
- `templates.list`, `create`, `get`, `edit`, `delete`, `stats` and `validate`.
- `events.send`, `batch`, `names` and `declare`.
- `contacts.batch`, `delete`, `suppression` and `suppressionRemove`; contacts are found by `userId` as well as `email`, and `upsert` takes
  `userId`, `language` and `subscribed`.
- Resources for lists, fields, segments, forms, goals, folders, campaigns, flows, newsletter tools, themes, footers, components, assets and
  sending addresses, and `suppressions.settings` and `updateSettings`.

## [0.3.0] - 2026-12-11

Every change is additive. The shared conformance suite (168 cases and 19 webhook vectors) now runs in the tests.

### Added

- `plans.list()`: the public plans and Newsletters tiers.
- `contacts.upsert`, `contacts.list`, `contacts.recent`, `contacts.get`, `contacts.addTag` and `contacts.removeTag`
  for Newsletter contacts, and `lists.list()`, `fields.list()` and `tags.list()`.
- `hooks.create` and `hooks.delete` for Newsletters webhook endpoints.
- `suppressions.create(addresses)`, and filters for `suppressions.list`: `reason`, `origin`, `fromDate`, `toDate`,
  `emailAddress`.
- `emails.list` filters `fromDate`, `toDate` (a string or a `Date`) and `messageStream`, and the `processed` status alias.
- Broadcast sending: `messageStream: 'broadcast'` on `emails.send` and `emails.sendBatch`. The answer carries
  `messageStream` and `recipientResults`.
- `webhooks.verifySignature` (also `verifyWebhookSignature`, and `prawnwire.webhooks`): checks `Prawnwire-Signature`
  on the raw body, without a network call and without `node:crypto`. New types `WebhookEvent`,
  `AgentMessageReceivedData` and `VerifySignatureOptions`.
- `me()` returns `key.allowedIps` and `key.allowedDomains`.
- `attachments` (the file names) on the message summaries `emails.list` returns. `emails.get` had it already.
- `VERSION` export, and a `User-Agent: prawnwire-node/<version>` header on every request.

## [0.2.0] - 2026-12-11

### Added

- `agentMailboxes`: create, list, get, update and delete agent mailboxes, make mailbox keys, and read and
  change a mailbox's policy and rules (`/agent-mailboxes`).
- `agentMailboxes.messages`: list, get, send and reply, download attachments, move and label messages.
- `agentMailboxes.threads`: list and get conversations.
- `agentWebhooks`: create, list, get and delete endpoints, read the delivery log, send a test event and
  resend a delivery (`/agent-webhooks`).
- `FetchResponseLike.arrayBuffer`, optional, which a custom `fetch` needs only to download attachments.

## [0.1.0] - 2026-10-11

### Added

- `Prawnwire` client with `emails.send`, `emails.sendBatch`, `emails.list`, `emails.get`,
  `suppressions.list`, `suppressions.delete`, `domains.list`, `members.list` and `me`.
- camelCase inputs and outputs mapped to the API's Postmark field names; `to`, `cc`, `bcc` and
  `replyTo` take a string or an array; headers take a record or a list; attachment content takes a
  base64 string or a `Uint8Array`.
- `PrawnwireError` with `status`, `code`, `message` and `retryAfter`, for API errors in both error
  shapes, network failures (`network_error`) and timeouts (`timeout`).
- Zero runtime dependencies. Works on Node 18+, Bun, Deno and edge runtimes through the global
  `fetch`, with a `fetch` option to override it.
- ESM and CommonJS builds with bundled type declarations.
