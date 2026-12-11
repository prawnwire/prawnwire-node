# Changelog

All notable changes to this package are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the package follows
[Semantic Versioning](https://semver.org/).

## [Unreleased]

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
