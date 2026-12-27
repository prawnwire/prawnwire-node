/**
 * The naming rules the Templates and Newsletters calls share (conformance README, 2.1): names are lowerCamelCase here and
 * snake_case or PascalCase on the wire, and a few keys carry user data or free form documents whose names are never touched.
 */

/** `email` is Postmark style (`TemplateAlias`, `MessageID`); `snake` is every other route (`user_id`). */
export type WireStyle = 'email' | 'snake'

/** Values under these keys keep their own names, nested keys included. */
const VERBATIM = new Set([
  'fields', 'metadata', 'properties', 'templateModel', 'testRenderModel', 'suggestedTemplateModel', 'blocks', 'trigger', 'config', 'scope',
  'criteria', 'rule', 'style', 'listBlocks', 'allBlocks', 'goal', 'lanes', 'steps', 'lists', 'event', 'email',
])

/** Wire names that end in `Id` and must stay that way. */
const KEEP_ID = new Set(['TemplateId', 'AssociatedServerId'])

export function camelFromWire(key: string): string {
  if (/^[A-Z]/.test(key)) {
    const camel = key[0]!.toLowerCase() + key.slice(1)
    return camel.endsWith('ID') ? `${camel.slice(0, -2)}Id` : camel
  }
  if (key.includes('_')) return key.split('_').map((part, i) => (i === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1))).join('')
  return key
}

export function wireFromCamel(key: string, style: WireStyle): string {
  if (style === 'email') {
    const pascal = key.charAt(0).toUpperCase() + key.slice(1)
    return pascal.endsWith('Id') && !KEEP_ID.has(pascal) ? `${pascal.slice(0, -2)}ID` : pascal
  }
  return key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)
}

function rename(value: unknown, toWire: boolean, style: WireStyle): unknown {
  if (Array.isArray(value)) return value.map((item) => rename(item, toWire, style))
  if (typeof value !== 'object' || value === null) return value
  const out: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined) continue
    const camel = toWire ? key : camelFromWire(key)
    out[toWire ? wireFromCamel(key, style) : camel] = VERBATIM.has(camel) ? item : rename(item, toWire, style)
  }
  return out
}

/** A request body or query from the caller's names to the wire's. Undefined entries drop out. */
export const toWire = (value: unknown, style: WireStyle): unknown => rename(value, true, style)

/** A response body from the wire's names to the caller's. */
export const fromWire = (value: unknown, style: WireStyle): unknown => rename(value, false, style)

/** A body with `data` and nothing else is that `data`. */
export function unwrapData(body: unknown): unknown {
  if (typeof body === 'object' && body !== null && !Array.isArray(body)) {
    const keys = Object.keys(body)
    if (keys.length === 1 && keys[0] === 'data') return (body as { data: unknown }).data
  }
  return body
}
