import { describe, expect, it } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { workspaceIdFor, workspaceKeysFor, type WorkspaceLookup } from '../src/workspace-key.ts'

/** A test Session id the branded type accepts. */
const sid = (id: string): SessionId => id as SessionId

interface FakeWorkspace {
  id: string
  path: string
  sessionIds: string[]
}

function lookup(workspaces: readonly FakeWorkspace[], broken = false): WorkspaceLookup {
  return {
    list: () => {
      if (broken) throw new Error('registry not ready')
      return workspaces.map(workspace => ({
        id: workspace.id,
        defaultEnvironmentId: `env-${workspace.id}`,
        sessionIds: workspace.sessionIds,
        title: workspace.id,
        createdAt: '',
        updatedAt: '',
      }))
    },
    environments: {
      mainDirectory: () => '/unused',
    },
  } as unknown as WorkspaceLookup
}

function lookupWithPaths(workspaces: readonly FakeWorkspace[], broken = false): WorkspaceLookup {
  const paths = new Map(workspaces.map(workspace => [`env-${workspace.id}`, workspace.path]))
  return {
    list: () => {
      if (broken) throw new Error('registry not ready')
      return workspaces.map(workspace => ({
        id: workspace.id,
        defaultEnvironmentId: `env-${workspace.id}`,
        sessionIds: workspace.sessionIds,
        title: workspace.id,
        createdAt: '',
        updatedAt: '',
      }))
    },
    environments: {
      mainDirectory: (id: string) => {
        const path = paths.get(String(id))
        if (path === undefined) throw new Error(`unknown environment ${String(id)}`)
        return path
      },
    },
  } as unknown as WorkspaceLookup
}

describe('workspaceIdFor', () => {
  it('prefers the Workspace that explicitly accounts for the Session', () => {
    const registry = lookupWithPaths([
      { id: 'w-1', path: '/a', sessionIds: ['other'] },
      { id: 'w-2', path: '/b', sessionIds: ['s1'] },
    ])
    expect(workspaceIdFor(registry, sid('s1'), '/a')).toBe('w-2')
  })

  it('falls back to a unique main-directory match for an unattached Session', () => {
    const registry = lookupWithPaths([
      { id: 'w-1', path: '/a', sessionIds: [] },
      { id: 'w-2', path: '/b', sessionIds: [] },
    ])
    expect(workspaceIdFor(registry, sid('s1'), '/b')).toBe('w-2')
  })

  it('returns undefined for an ambiguous directory and lets the caller use cwd', () => {
    const registry = lookupWithPaths([
      { id: 'w-1', path: '/shared', sessionIds: [] },
      { id: 'w-2', path: '/shared', sessionIds: [] },
    ])
    expect(workspaceIdFor(registry, sid('s1'), '/shared')).toBeUndefined()
  })

  it('returns undefined without a registry, a cwd, or a ready registry', () => {
    expect(workspaceIdFor(undefined, sid('s1'), '/a')).toBeUndefined()
    expect(workspaceIdFor(lookupWithPaths([{ id: 'w-1', path: '/a', sessionIds: [] }]), sid('s1'), undefined)).toBeUndefined()
    expect(workspaceIdFor(lookup([], true), sid('s1'), '/a')).toBeUndefined()
  })
})

describe('workspaceKeysFor', () => {
  it('uses the owning Workspace id and its unique main directory, not a divergent cwd', () => {
    const registry = lookupWithPaths([
      { id: 'w-1', path: '/workspace-dir', sessionIds: ['s1'] },
    ])
    expect(workspaceKeysFor(registry, sid('s1'), '/session-cwd')).toEqual(['w-1', '/workspace-dir'])
  })

  it('drops a main directory shared by two Workspaces from the fallback keys', () => {
    const registry = lookupWithPaths([
      { id: 'w-1', path: '/shared', sessionIds: ['s1'] },
      { id: 'w-2', path: '/shared', sessionIds: [] },
    ])
    expect(workspaceKeysFor(registry, sid('s1'), '/shared')).toEqual(['w-1', undefined])
  })

  it('uses the cwd alone when no Workspace resolves or the registry is unavailable', () => {
    expect(workspaceKeysFor(undefined, sid('s1'), '/a')).toEqual(['/a'])
    expect(workspaceKeysFor(lookup([], true), sid('s1'), '/a')).toEqual(['/a'])
    expect(workspaceKeysFor(lookupWithPaths([]), sid('s1'), '/a')).toEqual(['/a'])
  })
})
