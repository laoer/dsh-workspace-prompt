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

import type { SessionId } from '@deepseek-ai/dsh-session'
import type { WorkspaceRegistry } from '@deepseek-ai/dsh-workspace'

/** The registry face this helper reads; lets tests supply a small stand-in. */
export type WorkspaceLookup = Pick<WorkspaceRegistry, 'list' | 'environments'>

/** One Workspace resolved for a Session, with its main directory when readable. */
interface ResolvedWorkspace {
  id: string
  directory?: string
}

/** One row of the registry's Workspace projection. */
type WorkspaceRow = ReturnType<WorkspaceLookup['list']>[number]

/** Read one Workspace's main directory without letting a registry fault break the step. */
function mainDirectory(
  registry: WorkspaceLookup,
  workspace: WorkspaceRow,
): string | undefined {
  try {
    return registry.environments.mainDirectory(workspace.defaultEnvironmentId)
  } catch {
    return undefined
  }
}

/** Resolve the Workspace owning a Session, then read its main directory. */
function resolveWorkspace(
  registry: WorkspaceLookup | undefined,
  sessionId: SessionId,
  cwd: string | undefined,
): ResolvedWorkspace | undefined {
  if (registry === undefined) return undefined
  let workspaces: ReturnType<WorkspaceLookup['list']>
  try {
    workspaces = registry.list()
  } catch {
    return undefined
  }
  let workspace = workspaces.find(item => item.sessionIds.includes(sessionId))
  if (workspace === undefined && cwd !== undefined) {
    const matches = workspaces.filter(item => mainDirectory(registry, item) === cwd)
    if (matches.length === 1) workspace = matches[0]
  }
  if (workspace === undefined) return undefined
  return { id: workspace.id, directory: mainDirectory(registry, workspace) }
}

/**
 * Resolve the Workspace id for one Session.
 * @param registry - the Host workspace registry, or undefined when the profile composes none.
 * @param sessionId - the Session whose Workspace is wanted.
 * @param cwd - the Session's recorded working directory, if any.
 * @returns the owning Workspace id, a unique directory match, or undefined.
 */
export function workspaceIdFor(
  registry: WorkspaceLookup | undefined,
  sessionId: SessionId,
  cwd: string | undefined,
): string | undefined {
  return resolveWorkspace(registry, sessionId, cwd)?.id
}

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
export function workspaceKeysFor(
  registry: WorkspaceLookup | undefined,
  sessionId: SessionId,
  cwd: string | undefined,
): readonly (string | undefined)[] {
  if (registry === undefined) return [cwd]
  let workspaces: ReturnType<WorkspaceLookup['list']>
  try {
    workspaces = registry.list()
  } catch {
    return [cwd]
  }
  const resolved = resolveWorkspace(registry, sessionId, cwd)
  if (resolved === undefined) return [cwd]
  const uniqueDirectory = resolved.directory !== undefined
    && workspaces.filter(item => mainDirectory(registry, item) === resolved.directory).length === 1
      ? resolved.directory
      : undefined
  return [resolved.id, uniqueDirectory]
}
