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
import type { ConfigForm, ConfigFormSnapshot } from '@deepseek-ai/dsh-client-ui-settings/client';
import { type WorkspacePromptSettings } from '../prompt-settings.ts';
/** The settings overview's read of the shared config form. */
export interface WorkspacePromptsView {
    /**
     * `loading` before the first Host answer, `ready` once one stands, and
     * `unavailable` when the Host serves no config for this entry.
     */
    status: ConfigFormSnapshot<WorkspacePromptSettings>['status'];
    /** Whether the Host document accepts writes. */
    writable: boolean;
    /** Configured prompt text by Workspace id (or legacy absolute directory). */
    prompts: Record<string, string>;
    /** Arm switch by Workspace id (or legacy absolute directory); absent means off. */
    enabled: Record<string, boolean>;
    /**
     * Whether the Host's resolved section carries the arm field at all. A Host
     * half older than the browser half resolves the section with its own schema,
     * which has no `enabled` key, and refuses every write to it — so the switch
     * reports "restart required" instead of failing on click.
     */
    switchSupported: boolean;
}
/**
 * Project one config-form snapshot into the overview's vocabulary.
 * @param snapshot - current shared config-form snapshot.
 * @returns the status, write permission, prompts, and arm switches the UI renders.
 */
export declare function promptsView(snapshot: ConfigFormSnapshot<WorkspacePromptSettings>): WorkspacePromptsView;
/**
 * Read the first stored prompt among ordered candidate keys.
 *
 * Presence, not truthiness, decides: an explicitly empty entry under the first
 * present key wins instead of falling through to a legacy key.
 * @param form - shared config form for this plugin's entry.
 * @param keys - candidate config keys in lookup order; undefined entries are skipped.
 * @returns the stored prompt, or an empty string when none is configured.
 */
export declare function promptForKeys(form: ConfigForm<WorkspacePromptSettings>, keys: readonly (string | undefined)[]): string;
/**
 * Read the stored prompt for one config key.
 * @param form - shared config form for this plugin's entry.
 * @param key - Workspace id, or a legacy absolute directory.
 * @returns the stored prompt, or an empty string when none is configured.
 */
export declare function promptFor(form: ConfigForm<WorkspacePromptSettings>, key: string): string;
/**
 * Store (or replace) one Workspace prompt in the same write that drops a
 * legacy directory entry, when the caller supplies one.
 * @param form - shared config form for this plugin's entry.
 * @param key - Workspace id, or a legacy absolute directory for an orphan row.
 * @param text - prompt text to persist.
 * @param legacyKey - legacy directory key to clear in the same write.
 * @returns whether the Host accepted the write (false for a refusal or a skipped write).
 */
export declare function setPrompt(form: ConfigForm<WorkspacePromptSettings>, key: string, text: string, legacyKey?: string): Promise<boolean>;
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
export declare function unsetPrompt(form: ConfigForm<WorkspacePromptSettings>, key: string, legacyKey?: string): Promise<boolean>;
/**
 * Arm or disarm one Workspace's prompt for the sessions in it.
 * @param form - shared config form for this plugin's entry.
 * @param key - Workspace id, or a legacy absolute directory for an orphan row.
 * @param enabled - whether that workspace's prompt should be injected.
 * @param legacyKey - legacy directory key to clear its arm switch in the same write.
 * @returns whether the Host accepted the write (false for a refusal or a skipped write).
 */
export declare function setEnabled(form: ConfigForm<WorkspacePromptSettings>, key: string, enabled: boolean, legacyKey?: string): Promise<boolean>;
