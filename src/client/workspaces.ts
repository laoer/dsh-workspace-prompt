/**
 * Workspace picker and key-mapping support for the settings overview.
 *
 * DSH 0.4 identifies a Workspace by `workspaceId`; its `path` is the main
 * directory of the default environment, may be shared by several Workspaces,
 * and may change when the user edits the Workspace's folders. Prompts are
 * keyed by `workspaceId`; entries saved by older versions under the directory
 * path remain readable and are migrated on the next write.
 */

/** Minimal structural view of one workspace row the picker needs. */
export interface WorkspaceForPicker {
  workspaceId: string
  /** Main directory of the default environment (legacy prompts key). */
  path: string
  /** Display title (basename default, user-renamable). */
  title: string
}

/** One Workspace as the Session list and the `workspaces` service project it. */
export interface SessionWorkspace extends WorkspaceForPicker {
  /** Sessions explicitly accounted to this Workspace. */
  sessionIds: readonly string[]
}

/** One selectable "no prompt yet" workspace row. */
export interface UnconfiguredWorkspace {
  workspaceId: string
  /** Workspace main directory; shown beside the title. */
  path: string
  title: string
}

/** How one config key maps onto the live Workspace list. */
export interface PromptKeyTarget {
  /** Key new writes target: a Workspace id when mapped, otherwise the raw key. */
  key: string
  /** Unique legacy directory key to clear in the same write, when one exists. */
  legacyPath?: string
  /** The live Workspace this key maps to, by id or by unique main directory. */
  workspace?: WorkspaceForPicker
}

/**
 * The directory key for one Workspace when that directory identifies only it.
 * @param workspaces - every registered Workspace.
 * @param workspace - the Workspace whose legacy path is wanted.
 * @returns the main directory when no other Workspace shares it.
 */
export function uniquePathFor(
  workspaces: readonly WorkspaceForPicker[],
  workspace: WorkspaceForPicker,
): string | undefined {
  return workspaces.filter(item => item.path === workspace.path).length === 1 ? workspace.path : undefined
}

/**
 * Resolve one config key to its write target and live Workspace.
 *
 * A Workspace id maps directly. A legacy directory key maps to the single
 * Workspace whose main directory is that path, so the next write migrates it
 * and clears the legacy key. An ambiguous directory match stays an orphan key:
 * no single Workspace can own it safely.
 * @param key - a key from the persisted prompts/enabled maps.
 * @param workspaces - every registered Workspace.
 * @returns the target key, optional legacy path to clear, and mapped Workspace.
 */
export function promptKeyTarget(
  key: string,
  workspaces: readonly WorkspaceForPicker[],
): PromptKeyTarget {
  const byId = workspaces.find(workspace => workspace.workspaceId === key)
  if (byId !== undefined) {
    return { key: byId.workspaceId, legacyPath: uniquePathFor(workspaces, byId), workspace: byId }
  }
  const byPath = workspaces.filter(workspace => workspace.path === key)
  if (byPath.length === 1) {
    const workspace = byPath[0]
    if (workspace !== undefined) {
      return { key: workspace.workspaceId, legacyPath: workspace.path, workspace }
    }
  }
  return { key }
}

/**
 * Workspace ids that already have a prompt entry under their id or legacy path.
 * @param keys - keys of the persisted prompt entries (and pending Workspace ids).
 * @param workspaces - every registered Workspace.
 * @returns the Workspace ids the Add picker must not offer again.
 */
export function configuredWorkspaceIds(
  keys: readonly string[],
  workspaces: readonly WorkspaceForPicker[],
): Set<string> {
  const ids = new Set<string>()
  for (const key of keys) {
    const byId = workspaces.find(workspace => workspace.workspaceId === key)
    if (byId !== undefined) {
      ids.add(byId.workspaceId)
      continue
    }
    const byPath = workspaces.filter(workspace => workspace.path === key)
    if (byPath.length === 1) {
      const workspace = byPath[0]
      if (workspace !== undefined) ids.add(workspace.workspaceId)
    }
  }
  return ids
}

/**
 * Find the Workspace for one Session: explicit accounting first, then the
 * single Workspace whose main directory equals the Session's cwd (the same
 * unique-directory fallback the Host uses for an unattached Session).
 * @param workspaces - every registered Workspace with its member ids.
 * @param sessionId - the Session whose Workspace is wanted.
 * @param cwd - the Session's recorded working directory, if any.
 * @returns the owning or uniquely matching Workspace, or undefined.
 */
export function workspaceForSession<W extends SessionWorkspace>(
  workspaces: readonly W[],
  sessionId: string,
  cwd?: string,
): W | undefined {
  const owned = workspaces.find(workspace => workspace.sessionIds.includes(sessionId))
  if (owned !== undefined) return owned
  if (cwd === undefined) return undefined
  const byPath = workspaces.filter(workspace => workspace.path === cwd)
  return byPath.length === 1 ? byPath[0] : undefined
}

/**
 * Filter the workspace list down to workspaces without a configured prompt.
 * Stable display order: title localeCompare, ties by path localeCompare.
 * @param workspaces - every registered Workspace (`useWorkspaces` items).
 * @param excludedWorkspaceIds - Workspace ids that must not appear (configured + pending).
 * @returns the selectable rows, sorted by title then path.
 */
export function unconfiguredWorkspaces(
  workspaces: readonly WorkspaceForPicker[],
  excludedWorkspaceIds: ReadonlySet<string>,
): UnconfiguredWorkspace[] {
  return workspaces
    .filter(workspace => !excludedWorkspaceIds.has(workspace.workspaceId))
    .map(workspace => ({
      workspaceId: workspace.workspaceId,
      path: workspace.path,
      title: workspace.title,
    }))
    .sort((a, b) => a.title.localeCompare(b.title) || a.path.localeCompare(b.path))
}
