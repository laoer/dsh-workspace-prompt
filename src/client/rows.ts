/**
 * Card-list derivation for the settings overview: merge persisted entries
 * with the locally added (not yet saved) pending rows.
 *
 * Separated from the section component so the merge rule can be unit-tested
 * without React — same pattern as `unconfiguredWorkspaces` in `workspaces.ts`.
 */

import type { WorkspacePromptsEntry } from './stores'

/** One card in the settings overview. */
export interface WorkspacePromptRow {
  /** Persisted config key: Workspace id, or a legacy absolute directory. */
  key: string
  /** Persisted prompt text ('' for a fresh pending row). */
  text: string
  /** Whether the workspace's prompt is armed for injection (never true for a pending row). */
  enabled: boolean
  /** Fresh row picked from the Add menu (not persisted yet). */
  isNew: boolean
}

/**
 * Build the card list from persisted entries and pending (unsaved) rows.
 *
 * Invariant: exactly one card per key. A pending row is rendered only
 * while its key is still absent from the persisted list, so a save's
 * reload swaps the pending card for the persisted card in the same render —
 * same React key, no duplicate-key frame, and no dependence on a cleanup
 * effect's timing.
 * @param entries - persisted prompts from the settings store.
 * @param pending - directories picked from the Add menu, not yet persisted.
 * @returns the card rows, pending (unsaved) cards first then persisted order.
 */
export function mergePromptRows(
  entries: readonly WorkspacePromptsEntry[],
  pending: readonly { key: string }[],
): WorkspacePromptRow[] {
  const persistedKeys = new Set(entries.map(entry => entry.key))
  return [
    ...pending
      .filter(row => !persistedKeys.has(row.key))
      .map(row => ({ key: row.key, text: '', enabled: false, isNew: true })),
    ...entries.map(entry => ({ key: entry.key, text: entry.text, enabled: entry.enabled, isNew: false })),
  ]
}
