/**
 * Config-form plumbing for the workspace-prompt client half.
 *
 * The browser half owns no settings document of its own: it reads and edits
 * this plugin's Config through the shared configuration form
 * (`ctx.configForms.get(ENTRY_ID)`), which mirrors the Host document, fences
 * and serializes every write, and republishes each accepted answer. These
 * verbs are separated from the plugin body so they can be unit-tested without
 * React or a wire client — the same split `rows.ts` and `workspaces.ts` use
 * for the settings overview's pure logic.
 */

import type { ConfigForm, ConfigFormSnapshot } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { SettingsPathOpView } from '@deepseek-ai/dsh-settings/types'
import { ENABLED_FIELD, PROMPTS_FIELD, type WorkspacePromptSettings } from '../prompt-settings.ts'

/** Whether an untrusted config section is a plain string-keyed map. */
function isPlainMap(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The settings overview's read of the shared config form. */
export interface WorkspacePromptsView {
  /**
   * `loading` before the first Host answer, `ready` once one stands, and
   * `unavailable` when the Host serves no config for this entry.
   */
  status: ConfigFormSnapshot<WorkspacePromptSettings>['status']
  /** Whether the Host document accepts writes. */
  writable: boolean
  /** Configured prompt text by Workspace id (or legacy absolute directory). */
  prompts: Record<string, string>
  /** Arm switch by Workspace id (or legacy absolute directory); absent means off. */
  enabled: Record<string, boolean>
  /**
   * Whether the Host's resolved section carries the arm field at all. A Host
   * half older than the browser half resolves the section with its own schema,
   * which has no `enabled` key, and refuses every write to it — so the switch
   * reports "restart required" instead of failing on click.
   */
  switchSupported: boolean
}

/**
 * Project one config-form snapshot into the overview's vocabulary.
 * @param snapshot - current shared config-form snapshot.
 * @returns the status, write permission, prompts, and arm switches the UI renders.
 */
export function promptsView(snapshot: ConfigFormSnapshot<WorkspacePromptSettings>): WorkspacePromptsView {
  const value = snapshot.value
  return {
    status: snapshot.status,
    writable: snapshot.writable,
    prompts: value?.prompts ?? {},
    enabled: value?.enabled ?? {},
    // No answer yet is not evidence of an old Host; the write controls stay
    // disabled on their own until the section arrives.
    switchSupported: value === undefined || Object.hasOwn(value, ENABLED_FIELD),
  }
}

/**
 * Read the first stored prompt among ordered candidate keys.
 *
 * Presence, not truthiness, decides: an explicitly empty entry under the first
 * present key wins instead of falling through to a legacy key.
 * @param form - shared config form for this plugin's entry.
 * @param keys - candidate config keys in lookup order; undefined entries are skipped.
 * @returns the stored prompt, or an empty string when none is configured.
 */
export function promptForKeys(
  form: ConfigForm<WorkspacePromptSettings>,
  keys: readonly (string | undefined)[],
): string {
  const prompts = form.getSnapshot().value?.prompts
  if (!isPlainMap(prompts)) return ''
  for (const key of keys) {
    if (key === undefined || !Object.hasOwn(prompts, key)) continue
    const text = prompts[key]
    return typeof text === 'string' ? text : ''
  }
  return ''
}

/**
 * Read the stored prompt for one config key.
 * @param form - shared config form for this plugin's entry.
 * @param key - Workspace id, or a legacy absolute directory.
 * @returns the stored prompt, or an empty string when none is configured.
 */
export function promptFor(form: ConfigForm<WorkspacePromptSettings>, key: string): string {
  return promptForKeys(form, [key])
}

/**
 * Store (or replace) one Workspace prompt in the same write that drops a
 * legacy directory entry, when the caller supplies one.
 * @param form - shared config form for this plugin's entry.
 * @param key - Workspace id, or a legacy absolute directory for an orphan row.
 * @param text - prompt text to persist.
 * @param legacyKey - legacy directory key to clear in the same write.
 * @returns whether the Host accepted the write (false for a refusal or a skipped write).
 */
export function setPrompt(
  form: ConfigForm<WorkspacePromptSettings>,
  key: string,
  text: string,
  legacyKey?: string,
): Promise<boolean> {
  const value = form.getSnapshot().value
  const prompts = value?.prompts
  const enabled = value?.enabled
  const ops: SettingsPathOpView[] = [{ op: 'set', path: [PROMPTS_FIELD, key], value: text }]
  if (legacyKey !== undefined && legacyKey !== key) {
    if (isPlainMap(enabled) && Object.hasOwn(enabled, legacyKey)) {
      if (!Object.hasOwn(enabled, key) && typeof enabled[legacyKey] === 'boolean') {
        ops.push({ op: 'set', path: [ENABLED_FIELD, key], value: enabled[legacyKey] })
      }
    }
    if (isPlainMap(prompts) && Object.hasOwn(prompts, legacyKey)) {
      ops.push({ op: 'unset', path: [PROMPTS_FIELD, legacyKey] })
    }
    if (isPlainMap(enabled) && Object.hasOwn(enabled, legacyKey)) {
      ops.push({ op: 'unset', path: [ENABLED_FIELD, legacyKey] })
    }
  }
  return form.mutate(ops)
}

/**
 * Remove one workspace prompt.
 *
 * The workspace's arm switch goes with it: a switch left behind would arm the
 * workspace again the moment a new prompt is saved to it.
 * @param form - shared config form for this plugin's entry.
 * @param key - Workspace id, or a legacy absolute directory for an orphan row.
 * @param legacyKey - legacy directory key to clear with its arm switch.
 * @returns whether the Host accepted the clear (false for a refusal or a skipped write).
 */
export function unsetPrompt(
  form: ConfigForm<WorkspacePromptSettings>,
  key: string,
  legacyKey?: string,
): Promise<boolean> {
  const ops: SettingsPathOpView[] = [
    { op: 'unset', path: [PROMPTS_FIELD, key] },
    { op: 'unset', path: [ENABLED_FIELD, key] },
  ]
  if (legacyKey !== undefined && legacyKey !== key) {
    ops.push(
      { op: 'unset', path: [PROMPTS_FIELD, legacyKey] },
      { op: 'unset', path: [ENABLED_FIELD, legacyKey] },
    )
  }
  return form.mutate(ops)
}

/**
 * Arm or disarm one Workspace's prompt for the sessions in it.
 * @param form - shared config form for this plugin's entry.
 * @param key - Workspace id, or a legacy absolute directory for an orphan row.
 * @param enabled - whether that workspace's prompt should be injected.
 * @param legacyKey - legacy directory key to clear its arm switch in the same write.
 * @returns whether the Host accepted the write (false for a refusal or a skipped write).
 */
export function setEnabled(
  form: ConfigForm<WorkspacePromptSettings>,
  key: string,
  enabled: boolean,
  legacyKey?: string,
): Promise<boolean> {
  const value = form.getSnapshot().value
  const prompts = value?.prompts
  const enabledMap = value?.enabled
  const ops: SettingsPathOpView[] = [{ op: 'set', path: [ENABLED_FIELD, key], value: enabled }]
  if (legacyKey !== undefined && legacyKey !== key) {
    if (isPlainMap(prompts) && Object.hasOwn(prompts, legacyKey)) {
      if (!Object.hasOwn(prompts, key) && typeof prompts[legacyKey] === 'string') {
        ops.push({ op: 'set', path: [PROMPTS_FIELD, key], value: prompts[legacyKey] })
      }
      ops.push({ op: 'unset', path: [PROMPTS_FIELD, legacyKey] })
    }
    if (isPlainMap(enabledMap) && Object.hasOwn(enabledMap, legacyKey)) {
      ops.push({ op: 'unset', path: [ENABLED_FIELD, legacyKey] })
    }
  }
  return form.mutate(ops)
}
