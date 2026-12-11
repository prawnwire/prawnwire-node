import { createHmac, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Prawnwire, VERSION, verifyWebhookSignature, webhooks } from '../src/index'

const sign = (secret: string | Buffer, t: number, payload: string | Uint8Array) =>
  createHmac('sha256', secret).update(`${t}.`).update(payload).digest('hex')

describe('verifySignature against node:crypto', () => {
  // Lengths around the 55, 56, 64 and 119 byte padding edges, and a secret longer than the 64 byte block.
  const lengths = [0, 1, 54, 55, 56, 57, 63, 64, 65, 119, 120, 1000, 70_000]
  const secrets = ['whsec_short', `whsec_${'k'.repeat(100)}`]

  for (const secret of secrets) {
    for (const length of lengths) {
      it(`accepts a genuine signature over ${length} random bytes with a ${secret.length} character secret`, () => {
        const payload = new Uint8Array(randomBytes(length))
        const t = 1_765_357_864
        const header = `t=${t},v1=${sign(secret, t, payload)}`
        expect(verifyWebhookSignature(payload, header, secret, { now: t })).toBe(true)
        const flipped = new Uint8Array(payload)
        flipped[0] = (flipped[0] ?? 0) ^ 1
        if (length > 0) expect(verifyWebhookSignature(flipped, header, secret, { now: t })).toBe(false)
      })
    }
  }

  it('hashes text as UTF-8', () => {
    const payload = '{"subject":"caf\u00e9 \u20ac"}'
    const t = 1_765_357_864
    expect(verifyWebhookSignature(payload, `t=${t},v1=${sign('whsec_x', t, payload)}`, 'whsec_x', { now: t })).toBe(true)
  })

  it('uses the clock when no now is given', () => {
    const t = Math.floor(Date.now() / 1000)
    const header = `t=${t},v1=${sign('whsec_x', t, 'body')}`
    expect(webhooks.verifySignature('body', header, 'whsec_x')).toBe(true)
    const old = t - 301
    expect(webhooks.verifySignature('body', `t=${old},v1=${sign('whsec_x', old, 'body')}`, 'whsec_x')).toBe(false)
  })

  it('never throws on input it cannot use', () => {
    for (const header of [undefined, null, 42, {}] as unknown as string[]) {
      expect(webhooks.verifySignature('body', header, 'whsec_x')).toBe(false)
    }
    expect(webhooks.verifySignature('body', 't=1,v1=00', undefined as unknown as string)).toBe(false)
  })

  it('is on the client as well as a package export', () => {
    expect(new Prawnwire('pw_test_unit-test-key').webhooks).toBe(webhooks)
  })
})

describe('package version', () => {
  it('is the version in package.json', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }
    expect(VERSION).toBe(pkg.version)
  })
})
