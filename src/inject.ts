/**
 * Pure host injection logic for the workspace-prompt plugin.
 *
 * This module carries the message source declaration, the inbox-reconciliation
 * rules, and the message-building rules with no Cordis runtime imports, so the
 * behaviour is unit-testable without booting a Cordis app. The `apply`
 * entrypoint in `index.ts` wires these helpers onto the live `agent/pre-step`
 * hook and this plugin's Config.
 */

import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { ContextFormed, UserMessage } from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-llm/types'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import { name } from './identity.ts'

declare module '@deepseek-ai/dsh-llm/types' {
  interface MessageSourceMap {
    /**
     * Standing per-workspace guidance the user configured. The kind is this
     * plugin's own identity (`identity.ts`), never a shared catch-all; the
     * content is instructions the model is expected to follow, so it declares
     * the `instructions` context form and consumers present the row from it.
     */
    'workspace-prompt': { kind: 'workspace-prompt' } & ContextFormed
  }
}

const PROMPT_INTRO =
  'The following workspace-specific prompt was configured by the user for this workspace. '
  + 'Treat it as standing guidance for work in this workspace; it does not override system, '
  + 'developer, or direct user instructions.'

/** Wrap a raw prompt in the same `<system-reminder>` framing the model reads. */
export function renderPrompt(text: string): string {
  return ['<system-reminder>', PROMPT_INTRO, '', text, '</system-reminder>'].join('\n')
}

/** Two messages with identical content blocks compare equal for inbox purposes. */
export function sameContent(a: UserMessage, b: UserMessage): boolean {
  return JSON.stringify(a.content) === JSON.stringify(b.content)
}

/**
 * Build the context message injected for one workspace prompt.
 * @param text - the raw configured prompt.
 * @returns an immutable user-role message carrying the rendered prompt.
 */
export function buildMessage(text: string): UserMessage {
  return createUserMessage({
    content: [{ type: 'text', text: renderPrompt(text) }],
    source: { kind: name, form: 'instructions' },
  })
}

/** Whether an untrusted config node is a plain JSON object (not null, array, or scalar). */
function isPromptMap(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Read one workspace's prompt out of the live `prompts` value.
 *
 * The map reaches the Host from a profile document that a user may hand-edit,
 * so its contents are narrowed rather than trusted: a section that is not a
 * plain object, or an entry that is not a string, yields no prompt instead of
 * breaking the step.
 * @param prompts - the live `prompts` Config field value.
 * @param cwd - absolute workspace directory.
 * @returns the configured prompt, or undefined when none stands.
 */
export function promptFor(prompts: unknown, cwd: string): string | undefined {
  return promptForAny(prompts, [cwd])
}

/**
 * Read the first configured prompt among ordered candidate keys.
 *
 * The first key that is present in the map wins, in pre-step order: the
 * Session's Workspace id first (DSH 0.4), then the legacy absolute directory
 * key (DSH 0.3 configs). Presence is checked before reading, so an explicitly
 * empty Workspace entry does not fall through to an older directory entry.
 * @param prompts - the live `prompts` Config field value.
 * @param keys - candidate keys in lookup order; undefined entries are skipped.
 * @returns the configured prompt, or undefined when no candidate stands.
 */
export function promptForAny(
  prompts: unknown,
  keys: readonly (string | undefined)[],
): string | undefined {
  if (!isPromptMap(prompts)) return undefined
  for (const key of keys) {
    if (key === undefined || !Object.hasOwn(prompts, key)) continue
    const text = prompts[key]
    return typeof text === 'string' ? text : undefined
  }
  return undefined
}

/**
 * Whether one workspace's prompt is armed for injection.
 *
 * The switch defaults to off: a configured prompt enters the model context
 * only after the user turns the composer's workspace-prompt control on for
 * that workspace. Narrowed like {@link promptFor}, so a hand-edited document
 * cannot arm anything by accident.
 * @param enabled - the live `enabled` Config field value.
 * @param cwd - absolute workspace directory.
 * @returns true only for an explicit `true` entry of that directory.
 */
export function enabledFor(enabled: unknown, cwd: string): boolean {
  return enabledForAny(enabled, [cwd])
}

/**
 * Whether the first present candidate key is armed.
 *
 * The first candidate key present in the map decides, so a Workspace id entry
 * set to `false` disarms that Workspace even if an older directory key still
 * carries `true`. Every key absent yields false.
 * @param enabled - the live `enabled` Config field value.
 * @param keys - candidate keys in lookup order; undefined entries are skipped.
 * @returns true only when the first present candidate is explicitly `true`.
 */
export function enabledForAny(
  enabled: unknown,
  keys: readonly (string | undefined)[],
): boolean {
  if (!isPromptMap(enabled)) return false
  for (const key of keys) {
    if (key === undefined || !Object.hasOwn(enabled, key)) continue
    return enabled[key] === true
  }
  return false
}

/** Minimal session surface the injection logic reads to detect prior injections. */
export interface SurfaceLike {
  /** Surface event sequences in model-visible order. */
  nodes: readonly number[]
  /** Session events indexed by sequence. */
  events: ReadonlyArray<SessionEvent | undefined>
}

/** Whether one recorded event carries this plugin's own message with the desired payload. */
function isOwnMessageEvent(event: SessionEvent | undefined, desired: UserMessage): boolean {
  if (event?.type !== 'user/message') return false
  const recorded: UserMessage = event.data
  // Message source kinds are merge-extensible: match this plugin's own kind
  // and leave every other producer's message alone.
  return recorded.source.kind === name && sameContent(recorded, desired)
}

/**
 * Whether the desired message already stands in the recorded session surface.
 *
 * The prompt is injected once, at session start, and then left in the
 * conversation: later steps skip re-injection while an identical copy is
 * still visible. A changed configuration yields a different payload and
 * enters again, as does a copy dropped from the surface (for example by
 * compaction), restoring the standing guidance.
 */
export function surfaceSupplies(surface: SurfaceLike, desired: UserMessage): boolean {
  for (let index = surface.nodes.length - 1; index >= 0; index--) {
    const seq = surface.nodes[index]
    if (seq !== undefined && isOwnMessageEvent(surface.events[seq], desired)) return true
  }
  return false
}

/**
 * Reconcile the plugin's own inbox entries against the desired state.
 *
 * Called after the decision is known. When there is nothing to inject, or the
 * desired message already stands among the claimed messages or in the recorded
 * session surface, every pending entry the plugin owns is removed. Otherwise
 * the pending entries are collapsed onto exactly one `desired` (reused when its
 * content already exists, else replaced or prepended).
 * @param inbox - the agent inbox to reconcile against.
 * @param claimed - messages already claimed into the step (for de-duplication).
 * @param isOurs - recognises the plugin's own pending entries by id.
 * @param desired - the message to ensure is present, or undefined to clear.
 * @param surface - the recorded session surface, or undefined when unknown.
 */
export function syncInbox(
  inbox: InboxLike,
  claimed: readonly UserMessage[],
  isOurs: (message: UserMessage) => boolean,
  desired: UserMessage | undefined,
  surface: SurfaceLike | undefined,
): void {
  const pending = inbox.nextStep.filter(isOurs)
  const supplied = desired !== undefined && (
    claimed.some(message => sameContent(message, desired))
    || surface !== undefined && surfaceSupplies(surface, desired)
  )
  if (desired === undefined || supplied) {
    for (const message of pending) inbox.remove(message.id)
    return
  }
  const reusable = pending.find(message => sameContent(message, desired))
  if (reusable !== undefined) {
    for (const message of pending) {
      if (message.id !== reusable.id) inbox.remove(message.id)
    }
    return
  }
  const replaced = pending[0]
  if (replaced === undefined) inbox.prepend('next-step', desired)
  else inbox.replace(replaced.id, desired)
  for (const message of pending.slice(1)) inbox.remove(message.id)
}

/** Minimal inbox surface the injection logic touches. */
export interface InboxLike {
  nextStep: readonly UserMessage[]
  remove(id: string): void
  prepend(target: 'next-step', message: UserMessage): void
  replace(id: string, message: UserMessage): void
}
