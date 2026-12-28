/**
 * Workspace identity resolution for prompt lookups (host half).
 *
 * DSH 0.4 identifies a Workspace by its `workspaceId`; a Session's directory
 * is only the main directory of the Workspace's default environment, may be
 * shared by several Workspaces, and may change when the user edits the
 * Workspace's folders. Prefer the Workspace that explicitly accounts for the
 * Session; fall back to a unique main-directory match for a fresh Session that
 * has not been attached yet. A legacy directory key is consulted only when
 * that directory identifies one Workspace unambiguously.
 */
import type { SessionId } from '@deepseek-ai/dsh-session';
import type { WorkspaceRegistry } from '@deepseek-ai/dsh-workspace';
/** The registry face this helper reads; lets tests supply a small stand-in. */
export type WorkspaceLookup = Pick<WorkspaceRegistry, 'list' | 'environments'>;
/**
 * Resolve the Workspace id for one Session.
 * @param registry - the Host workspace registry, or undefined when the profile composes none.
 * @param sessionId - the Session whose Workspace is wanted.
 * @param cwd - the Session's recorded working directory, if any.
 * @returns the owning Workspace id, a unique directory match, or undefined.
 */
export declare function workspaceIdFor(registry: WorkspaceLookup | undefined, sessionId: SessionId, cwd: string | undefined): string | undefined;
/**
 * Config keys to look up for one Session, in precedence order.
 *
 * A resolved Workspace contributes its id and, only while its main directory
 * still identifies that Workspace alone, its legacy directory key. Without a
 * resolved Workspace the Session's own cwd is the legacy key.
 * @param registry - the Host workspace registry, or undefined.
 * @param sessionId - the Session being processed.
 * @param cwd - the Session's recorded working directory, if any.
 * @returns candidate config keys in lookup order.
 */
export declare function workspaceKeysFor(registry: WorkspaceLookup | undefined, sessionId: SessionId, cwd: string | undefined): readonly (string | undefined)[];
