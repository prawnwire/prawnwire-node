import type { Transport } from './client'
import type {
  Entity,
  ListTemplatesOptions,
  PageOptions,
  Template,
  TemplateList,
  TemplateStats,
  TemplateSummary,
  TemplateValidation,
  TemplateValidationInput,
  TemplateWrite,
} from './types'

const id = encodeURIComponent

/** Reads and writes the Newsletters objects. `Entity` keys are the API's names in lowerCamelCase; see `Entity`. */
abstract class NewsletterResource {
  protected readonly t: Transport

  /** @internal */
  constructor(transport: Transport) {
    this.t = transport
  }

  protected read<T = Entity>(path: string, query?: object): Promise<T> {
    return this.t.call('GET', path, { query })
  }

  protected write<T = Entity>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: object): Promise<T> {
    return this.t.call(method, path, { body })
  }
}

/** Your own templates, for sending with `emails.sendWithTemplate`. Needs the `templates` scope. */
export class TemplatesResource extends NewsletterResource {
  /** Templates, paged. Layout templates are not supported, so `templateType: 'Layout'` answers an empty list. */
  list(options: ListTemplatesOptions = {}): Promise<TemplateList> {
    return this.t.call('GET', '/templates', { query: options, style: 'email' })
  }

  /** Create a template. It is published at once. @throws {PrawnwireError} With code `1105` over 500 templates. */
  create(template: TemplateWrite & { name: string; subject: string }): Promise<TemplateSummary> {
    return this.t.call('POST', '/templates', { body: template, style: 'email' })
  }

  /** Check and render content with a test model, and get a suggested model. */
  validate(input: TemplateValidationInput): Promise<TemplateValidation> {
    return this.t.call('POST', '/templates/validate', { body: input, style: 'email' })
  }

  /** Counts for the template over the last 30 days. */
  stats(templateIdOrAlias: string): Promise<TemplateStats> {
    return this.t.call('GET', `/templates/${id(templateIdOrAlias)}/stats`, { style: 'email' })
  }

  /** One template by its number or its alias. */
  get(templateIdOrAlias: string): Promise<Template> {
    return this.t.call('GET', `/templates/${id(templateIdOrAlias)}`, { style: 'email' })
  }

  /** Change a template. Send only the fields to change. It is published at once. */
  edit(templateIdOrAlias: string, changes: TemplateWrite): Promise<TemplateSummary> {
    return this.t.call('PUT', `/templates/${id(templateIdOrAlias)}`, { body: changes, style: 'email' })
  }

  /** Delete a template and its history. */
  delete(templateIdOrAlias: string): Promise<{ errorCode: number; message: string }> {
    return this.t.call('DELETE', `/templates/${id(templateIdOrAlias)}`, { style: 'email' })
  }
}

/** Events about your contacts, which start flows and show in their history. Needs `events:write` (`contacts:read` for names). */
export class EventsResource extends NewsletterResource {
  /**
   * Record one event for a contact, found by `email` or `userId`. Send `idempotencyKey` to make a retry safe.
   *
   * @example
   * await prawnwire.events.send({ name: 'plan_upgraded', userId: 'usr_42', properties: { plan: 'pro' } })
   */
  send(event: Entity & { name: string; idempotencyKey?: string }): Promise<Entity> {
    const { idempotencyKey, ...body } = event
    return this.t.call('POST', '/events', { body, headers: idempotencyKey === undefined ? undefined : { 'Idempotency-Key': idempotencyKey } })
  }

  /** Record up to 1,000 events. Resolves with one result per event, in order; read each `ok`. */
  batch(events: readonly Entity[]): Promise<Entity[]> {
    return this.write('POST', '/events/batch', { events })
  }

  /** The event names in use, with their properties. */
  names(): Promise<Entity[]> {
    return this.read('/events/names')
  }

  /** Declare an event name and its properties before the first event. */
  declare(definition: Entity & { name: string }): Promise<Entity> {
    return this.write('POST', '/events/names', definition)
  }
}

export class SegmentsResource extends NewsletterResource {
  /** The saved segments of a list. */
  list(query: { listId: string }): Promise<Entity[]> {
    return this.read('/segments', query)
  }

  /** How many contacts match `criteria`, without saving. */
  count(input: Entity): Promise<Entity> {
    return this.write('POST', '/segments/count', input)
  }

  create(input: Entity): Promise<Entity> {
    return this.write('POST', '/segments', input)
  }

  update(segmentId: string, changes: Entity): Promise<Entity> {
    return this.write('PATCH', `/segments/${id(segmentId)}`, changes)
  }

  delete(segmentId: string): Promise<Entity> {
    return this.write('DELETE', `/segments/${id(segmentId)}`)
  }
}

/** Signup forms. */
export class FormsResource extends NewsletterResource {
  list(): Promise<Entity[]> {
    return this.read('/forms')
  }

  create(input: Entity): Promise<Entity> {
    return this.write('POST', '/forms', input)
  }

  update(formId: string, changes: Entity): Promise<Entity> {
    return this.write('PATCH', `/forms/${id(formId)}`, changes)
  }

  delete(formId: string): Promise<Entity> {
    return this.write('DELETE', `/forms/${id(formId)}`)
  }
}

/** Goals a campaign can be measured against. Attach one with `campaigns.attachGoal`. */
export class GoalsResource extends NewsletterResource {
  list(): Promise<Entity[]> {
    return this.read('/goals')
  }

  create(input: Entity): Promise<Entity> {
    return this.write('POST', '/goals', input)
  }

  update(goalId: string, changes: Entity): Promise<Entity> {
    return this.write('PATCH', `/goals/${id(goalId)}`, changes)
  }

  delete(goalId: string): Promise<Entity> {
    return this.write('DELETE', `/goals/${id(goalId)}`)
  }
}

/** Folders for campaigns, flows and components. */
export class FoldersResource extends NewsletterResource {
  list(query: { kind: string }): Promise<Entity[]> {
    return this.read('/folders', query)
  }

  create(input: { kind: string; name: string }): Promise<Entity> {
    return this.write('POST', '/folders', input)
  }

  rename(folderId: string, input: { name: string }): Promise<Entity> {
    return this.write('PATCH', `/folders/${id(folderId)}`, input)
  }

  delete(folderId: string): Promise<Entity> {
    return this.write('DELETE', `/folders/${id(folderId)}`)
  }

  /** Put an item in a folder, or take it out with `folderId: null`. */
  move(input: { kind: string; itemId: string; folderId: string | null }): Promise<Entity> {
    return this.write('POST', '/folders/move', input)
  }
}

/** Newsletter campaigns. Needs `newsletters:read`, `newsletters:write` or `newsletters:send`. */
export class CampaignsResource extends NewsletterResource {
  list(options: PageOptions = {}): Promise<{ data: Entity[]; total: number }> {
    return this.read('/campaigns', options)
  }

  create(input: Entity): Promise<Entity> {
    return this.write('POST', '/campaigns', input)
  }

  get(campaignId: string): Promise<Entity> {
    return this.read(`/campaigns/${id(campaignId)}`)
  }

  /** Edit a draft. Name the `revision` you read, so you never overwrite a change made since. */
  update(campaignId: string, changes: Entity): Promise<Entity> {
    return this.write('PATCH', `/campaigns/${id(campaignId)}`, changes)
  }

  duplicate(campaignId: string): Promise<Entity> {
    return this.write('POST', `/campaigns/${id(campaignId)}/duplicate`)
  }

  /** Send it for review, and send it at `sendAt` when that is given. Needs `newsletters:send`. */
  submit(campaignId: string, input?: { sendAt?: string }): Promise<Entity> {
    return this.write('POST', `/campaigns/${id(campaignId)}/submit`, input)
  }

  schedule(campaignId: string, input: { sendAt: string }): Promise<Entity> {
    return this.write('POST', `/campaigns/${id(campaignId)}/schedule`, input)
  }

  pause(campaignId: string): Promise<Entity> {
    return this.write('POST', `/campaigns/${id(campaignId)}/pause`)
  }

  resume(campaignId: string): Promise<Entity> {
    return this.write('POST', `/campaigns/${id(campaignId)}/resume`)
  }

  cancel(campaignId: string): Promise<Entity> {
    return this.write('POST', `/campaigns/${id(campaignId)}/cancel`)
  }

  report(campaignId: string): Promise<Entity> {
    return this.read(`/campaigns/${id(campaignId)}/report`)
  }

  /** Measure the campaign against a goal, or detach it with `goalId: null`. */
  attachGoal(campaignId: string, input: { goalId: string | null }): Promise<Entity> {
    return this.write('POST', `/campaigns/${id(campaignId)}/goal`, input)
  }
}

/** Automated flows. Needs `newsletters:read`, `newsletters:write` or `newsletters:send`. */
export class FlowsResource extends NewsletterResource {
  list(query: { listId?: string } = {}): Promise<Entity[]> {
    return this.read('/flows', query)
  }

  create(input: Entity): Promise<Entity> {
    return this.write('POST', '/flows', input)
  }

  get(flowId: string): Promise<Entity> {
    return this.read(`/flows/${id(flowId)}`)
  }

  update(flowId: string, changes: Entity): Promise<Entity> {
    return this.write('PATCH', `/flows/${id(flowId)}`, changes)
  }

  duplicate(flowId: string): Promise<Entity> {
    return this.write('POST', `/flows/${id(flowId)}/duplicate`)
  }

  turnOn(flowId: string): Promise<Entity> {
    return this.write('POST', `/flows/${id(flowId)}/turn-on`)
  }

  turnOff(flowId: string): Promise<Entity> {
    return this.write('POST', `/flows/${id(flowId)}/turn-off`)
  }

  pause(flowId: string): Promise<Entity> {
    return this.write('POST', `/flows/${id(flowId)}/pause`)
  }

  resume(flowId: string): Promise<Entity> {
    return this.write('POST', `/flows/${id(flowId)}/resume`)
  }

  stop(flowId: string): Promise<Entity> {
    return this.write('POST', `/flows/${id(flowId)}/stop`)
  }

  /** Put the contacts that already match into the flow. Send `dryRun: true` to only count them. */
  backfill(flowId: string, input?: Entity): Promise<Entity> {
    return this.write('POST', `/flows/${id(flowId)}/backfill`, input)
  }

  report(flowId: string): Promise<Entity> {
    return this.read(`/flows/${id(flowId)}/report`)
  }
}

/** Render, check and test an email before it goes out. */
export class NewslettersResource extends NewsletterResource {
  render(input: Entity): Promise<Entity> {
    return this.write('POST', '/newsletters/render', input)
  }

  check(input: Entity): Promise<Entity> {
    return this.write('POST', '/newsletters/check', input)
  }

  /** Send a campaign's test email to up to a few of your own addresses. */
  test(input: { campaignId: string; recipients: readonly string[] }): Promise<Entity> {
    return this.write('POST', '/newsletters/test', input)
  }
}

export class ThemesResource extends NewsletterResource {
  list(): Promise<Entity[]> {
    return this.read('/themes')
  }

  create(input: Entity): Promise<Entity> {
    return this.write('POST', '/themes', input)
  }

  update(themeId: string, changes: Entity): Promise<Entity> {
    return this.write('PATCH', `/themes/${id(themeId)}`, changes)
  }

  delete(themeId: string): Promise<Entity> {
    return this.write('DELETE', `/themes/${id(themeId)}`)
  }

  setDefault(themeId: string): Promise<Entity> {
    return this.write('POST', `/themes/${id(themeId)}/default`)
  }
}

export class ComponentsResource extends NewsletterResource {
  list(query: { folderId?: string } = {}): Promise<Entity[]> {
    return this.read('/components', query)
  }

  create(input: Entity): Promise<Entity> {
    return this.write('POST', '/components', input)
  }

  get(componentId: string): Promise<Entity> {
    return this.read(`/components/${id(componentId)}`)
  }

  /** Name the `revision` you read. Changing the blocks updates every unedited copy, so it needs `confirm: true`. */
  update(componentId: string, changes: Entity): Promise<Entity> {
    return this.write('PATCH', `/components/${id(componentId)}`, changes)
  }

  delete(componentId: string): Promise<Entity> {
    return this.write('DELETE', `/components/${id(componentId)}`)
  }
}

export class FootersResource extends NewsletterResource {
  list(): Promise<Entity[]> {
    return this.read('/footers')
  }

  create(input: Entity): Promise<Entity> {
    return this.write('POST', '/footers', input)
  }

  update(footerId: string, changes: Entity): Promise<Entity> {
    return this.write('PATCH', `/footers/${id(footerId)}`, changes)
  }

  delete(footerId: string): Promise<Entity> {
    return this.write('DELETE', `/footers/${id(footerId)}`)
  }

  setDefault(footerId: string): Promise<Entity> {
    return this.write('POST', `/footers/${id(footerId)}/default`)
  }
}

/** Images for emails. */
export class AssetsResource extends NewsletterResource {
  list(options: PageOptions = {}): Promise<{ data: Entity[]; total: number }> {
    return this.read('/assets', options)
  }

  /** Upload an image. `data` is its base64 text. */
  upload(input: { name: string; data: string; alt?: string }): Promise<Entity> {
    return this.write('POST', '/assets', input)
  }

  update(assetId: string, changes: { name?: string; alt?: string }): Promise<Entity> {
    return this.write('PATCH', `/assets/${id(assetId)}`, changes)
  }

  delete(assetId: string): Promise<Entity> {
    return this.write('DELETE', `/assets/${id(assetId)}`)
  }
}

/** The addresses a list can send from. */
export class SendingAddressesResource extends NewsletterResource {
  list(): Promise<Entity[]> {
    return this.read('/sending-addresses')
  }
}
