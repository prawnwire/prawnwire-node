import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

/** One conformance case's `request` and `response` sections (conformance/README.md, section 1). */
export interface ExpectedRequest {
  method: string
  path: string
  query: Record<string, string>
  queryMatches?: Record<string, string>
  headers: Record<string, string>
  headersMatch?: Record<string, string>
  body?: unknown
}

export interface PlannedResponse {
  status?: number
  headers?: Record<string, string>
  body?: unknown
  bodyText?: string
  bodyBase64?: string
  behavior?: 'hang' | 'closeConnection'
}

/** Deep equality that ignores object key order. A key missing on one side is a difference. */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item, i) => deepEqual(item, b[i]))
  const left = a as Record<string, unknown>
  const right = b as Record<string, unknown>
  const keys = Object.keys(left)
  return keys.length === Object.keys(right).length && keys.every((key) => key in right && deepEqual(left[key], right[key]))
}

/**
 * The mock of conformance/README.md section 3: armed with one case, it checks each request against the case's
 * `request` and, only when they match, answers with its `response`. A difference answers 599 and is recorded.
 */
export class ConformanceMock {
  readonly #server: Server
  #expected: ExpectedRequest | undefined
  #planned: PlannedResponse | undefined
  requestCount = 0
  mismatches: string[] = []
  /** Base URL including /v1. */
  baseUrl = ''

  private constructor(server: Server) {
    this.#server = server
    server.on('request', (req, res) => {
      const chunks: Buffer[] = []
      req.on('data', (chunk: Buffer) => chunks.push(chunk))
      req.on('end', () => {
        this.requestCount += 1
        const expected = this.#expected
        const planned = this.#planned
        if (!expected || !planned) {
          this.#refuse(res, 'a request arrived while no case was armed')
          return
        }
        const mismatch = this.#compare(expected, req.method ?? '', req.url ?? '', req.headers, Buffer.concat(chunks).toString('utf8'))
        if (mismatch) {
          this.#refuse(res, mismatch)
          return
        }
        if (planned.behavior === 'hang') return
        if (planned.behavior === 'closeConnection') {
          req.socket.destroy()
          return
        }
        const payload =
          planned.bodyBase64 !== undefined
            ? Buffer.from(planned.bodyBase64, 'base64')
            : Buffer.from(planned.bodyText ?? (planned.body === undefined ? '' : JSON.stringify(planned.body)), 'utf8')
        res.writeHead(planned.status ?? 200, { ...planned.headers, 'content-length': String(payload.length), connection: 'close' })
        res.end(payload)
      })
    })
  }

  static async start(): Promise<ConformanceMock> {
    const mock = new ConformanceMock(createServer())
    await new Promise<void>((resolve) => mock.#server.listen(0, '127.0.0.1', resolve))
    mock.baseUrl = `http://127.0.0.1:${(mock.#server.address() as AddressInfo).port}/v1`
    return mock
  }

  arm(expected: ExpectedRequest | null, planned: PlannedResponse | null): void {
    this.#expected = expected ?? undefined
    this.#planned = planned ?? undefined
    this.requestCount = 0
    this.mismatches = []
  }

  close(): Promise<void> {
    return new Promise((resolve) => {
      this.#server.closeAllConnections()
      this.#server.close(() => resolve())
    })
  }

  #refuse(res: import('node:http').ServerResponse, reason: string): void {
    this.mismatches.push(reason)
    const body = JSON.stringify({ mismatch: reason })
    res.writeHead(599, { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(body)), connection: 'close' })
    res.end(body)
  }

  #compare(
    expected: ExpectedRequest,
    method: string,
    target: string,
    headers: Record<string, string | string[] | undefined>,
    body: string,
  ): string | undefined {
    if (method !== expected.method) return `method ${method}, expected ${expected.method}`
    const [rawPath = '', rawQuery = ''] = target.split('?', 2) as [string, string?]
    if (rawPath !== `/v1${expected.path}`) return `path ${rawPath}, expected /v1${expected.path}`

    const params = new URLSearchParams(rawQuery)
    const allowed = new Set([...Object.keys(expected.query), ...Object.keys(expected.queryMatches ?? {})])
    for (const key of new Set(params.keys())) if (!allowed.has(key)) return `unexpected query parameter ${key}`
    for (const [key, value] of Object.entries(expected.query)) {
      const got = params.getAll(key)
      if (got.length !== 1 || got[0] !== value) return `query ${key} is ${JSON.stringify(got)}, expected ${JSON.stringify(value)}`
    }
    for (const [key, pattern] of Object.entries(expected.queryMatches ?? {})) {
      const got = params.get(key)
      if (got === null || !new RegExp(pattern).test(got)) return `query ${key} is ${JSON.stringify(got)}, expected to match ${pattern}`
    }

    const header = (name: string) => {
      const value = headers[name.toLowerCase()]
      return Array.isArray(value) ? value.join(', ') : value
    }
    for (const [name, value] of Object.entries(expected.headers)) {
      const got = header(name)
      const same = got === value || (name.toLowerCase() === 'content-type' && got?.startsWith(`${value};`))
      if (!same) return `header ${name} is ${JSON.stringify(got)}, expected ${JSON.stringify(value)}`
    }
    for (const [name, pattern] of Object.entries(expected.headersMatch ?? {})) {
      const got = header(name)
      if (got === undefined || !new RegExp(pattern).test(got)) return `header ${name} is ${JSON.stringify(got)}, expected to match ${pattern}`
    }

    if (expected.body === undefined) {
      if (body !== '') return 'the request has a body, expected none'
      if (header('content-type') !== undefined) return 'a request without a body sent a content-type'
      return undefined
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(body)
    } catch {
      return 'the request body is not JSON'
    }
    return deepEqual(parsed, expected.body) ? undefined : `body ${body}, expected ${JSON.stringify(expected.body)}`
  }
}
