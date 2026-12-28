import { describe, expect, it } from 'vitest'
import {
  configuredWorkspaceIds, promptKeyTarget, unconfiguredWorkspaces, workspaceForSession,
} from '../src/client/workspaces.ts'

const WORKSPACES = [
  { workspaceId: 'w-1', path: '/a/one', title: 'one' },
  { workspaceId: 'w-2', path: '/b/two', title: 'two' },
  { workspaceId: 'w-3', path: '/c/three', title: 'three' },
  { workspaceId: 'w-4', path: '/d/four', title: 'four' },
]

describe('unconfiguredWorkspaces', () => {
  it('keeps workspaces outside the excluded set', () => {
    const paths = unconfiguredWorkspaces(WORKSPACES, new Set(['w-1', 'w-3']))
    expect(paths.map(item => item.path)).toEqual(['/d/four', '/b/two'])
  })

  it('sorts by title, breaking ties by path', () => {
    const paths = unconfiguredWorkspaces(
      [
        { workspaceId: 'x', path: '/z/zeta', title: 'zeta' },
        { workspaceId: 'y', path: '/a/alpha', title: 'alpha' },
        { workspaceId: 'z', path: '/z2/alpha-two', title: 'alpha' },
      ],
      new Set(),
    )
    expect(paths.map(item => item.path)).toEqual(['/a/alpha', '/z2/alpha-two', '/z/zeta'])
  })

  it('returns an empty list when every workspace is excluded', () => {
    const paths = unconfiguredWorkspaces(WORKSPACES, new Set(WORKSPACES.map(w => w.workspaceId)))
    expect(paths).toEqual([])
  })

  it('returns an empty list when no workspaces are registered', () => {
    expect(unconfiguredWorkspaces([], new Set())).toEqual([])
  })

  it('carries the workspace id through to the selected row', () => {
    const [first] = unconfiguredWorkspaces(WORKSPACES, new Set())
    expect(first?.workspaceId).toBe('w-4')
    expect(first?.title).toBe('four')
  })
})

describe('promptKeyTarget', () => {
  it('maps a Workspace id to itself and its unique legacy directory', () => {
    expect(promptKeyTarget('w-1', WORKSPACES)).toEqual({
      key: 'w-1',
      legacyPath: '/a/one',
      workspace: WORKSPACES[0],
    })
  })

  it('maps a unique legacy directory to its Workspace id', () => {
    expect(promptKeyTarget('/a/one', WORKSPACES)).toEqual({
      key: 'w-1',
      legacyPath: '/a/one',
      workspace: WORKSPACES[0],
    })
  })

  it('keeps an ambiguous directory or unknown key as an orphan key', () => {
    const shared = [
      { workspaceId: 'w-1', path: '/shared', title: 'one' },
      { workspaceId: 'w-2', path: '/shared', title: 'two' },
    ]
    expect(promptKeyTarget('/shared', shared)).toEqual({ key: '/shared' })
    expect(promptKeyTarget('w-1', shared)).toEqual({
      key: 'w-1',
      workspace: shared[0],
    })
    expect(promptKeyTarget('/gone', shared)).toEqual({ key: '/gone' })
  })
})

describe('configuredWorkspaceIds', () => {
  it('excludes a Workspace by id or by a uniquely matching legacy directory', () => {
    const shared = [
      { workspaceId: 'w-1', path: '/shared', title: 'one' },
      { workspaceId: 'w-2', path: '/shared', title: 'two' },
      { workspaceId: 'w-3', path: '/other', title: 'three' },
    ]
    expect([...configuredWorkspaceIds(['w-1', '/shared'], shared)].sort()).toEqual(['w-1'])
    expect([...configuredWorkspaceIds(['/shared'], shared)]).toEqual([])
    expect([...configuredWorkspaceIds(['/other', '/gone'], shared)]).toEqual(['w-3'])
  })
})

describe('workspaceForSession', () => {
  it('finds the Workspace that accounts for the Session', () => {
    const workspaces = [
      { workspaceId: 'w-1', path: '/a', title: 'a', sessionIds: ['s2'] },
      { workspaceId: 'w-2', path: '/b', title: 'b', sessionIds: ['s1'] },
    ]
    expect(workspaceForSession(workspaces, 's1')?.workspaceId).toBe('w-2')
    expect(workspaceForSession(workspaces, 's3')).toBeUndefined()
  })

  it('falls back to a unique main-directory match for an unattached Session', () => {
    const workspaces = [
      { workspaceId: 'w-1', path: '/shared', title: 'a', sessionIds: [] },
      { workspaceId: 'w-2', path: '/shared', title: 'b', sessionIds: [] },
      { workspaceId: 'w-3', path: '/unique', title: 'c', sessionIds: [] },
    ]
    expect(workspaceForSession(workspaces, 's1', '/unique')?.workspaceId).toBe('w-3')
    expect(workspaceForSession(workspaces, 's1', '/shared')).toBeUndefined()
  })
})
