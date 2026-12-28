import { describe, expect, it } from 'vitest'
import { mergePromptRows } from '../src/client/rows.ts'

const ENTRY = (key: string, text: string, enabled = false) => ({ key, text, enabled })
const PENDING = (key: string) => ({ key })

describe('mergePromptRows', () => {
  it('lists pending rows before persisted entries', () => {
    const rows = mergePromptRows(
      [ENTRY('/b', 'b'), ENTRY('/a', 'a')],
      [PENDING('/c')],
    )
    expect(rows).toEqual([
      { key: '/c', text: '', enabled: false, isNew: true },
      { key: '/b', text: 'b', enabled: false, isNew: false },
      { key: '/a', text: 'a', enabled: false, isNew: false },
    ])
  })

  it('never renders a pending row and its persisted entry for the same key', () => {
    // The exact transition that used to show a duplicate card: the save's
    // reload accounts the pending directory while the pending row is still in
    // the local list.
    const rows = mergePromptRows(
      [ENTRY('/a', 'saved text')],
      [PENDING('/a')],
    )
    expect(rows).toEqual([{ key: '/a', text: 'saved text', enabled: false, isNew: false }])
    expect(rows.map(row => row.key)).toHaveLength(1)
  })

  it('keeps a fresh pending row while its key is not persisted yet', () => {
    const rows = mergePromptRows([ENTRY('/a', 'a')], [PENDING('/a'), PENDING('/b')])
    expect(rows.map(row => row.key)).toEqual(['/b', '/a'])
    expect(rows[0]).toEqual({ key: '/b', text: '', enabled: false, isNew: true })
  })

  it('handles an empty persisted list', () => {
    expect(mergePromptRows([], [PENDING('/x')])).toEqual([{ key: '/x', text: '', enabled: false, isNew: true }])
  })

  it('carries the arm switch of a persisted entry onto its card', () => {
    expect(mergePromptRows([ENTRY('/a', 'a', true)], [])).toEqual([
      { key: '/a', text: 'a', enabled: true, isNew: false },
    ])
  })

  it('handles an empty pending list', () => {
    expect(mergePromptRows([ENTRY('/x', 'x')], [])).toEqual([{ key: '/x', text: 'x', enabled: false, isNew: false }])
  })

  it('dedupes a pending key against several persisted entries by identity', () => {
    const rows = mergePromptRows([ENTRY('/a', 'a')], [PENDING('/a'), PENDING('/a')])
    expect(rows).toEqual([{ key: '/a', text: 'a', enabled: false, isNew: false }])
    expect(new Set(rows.map(row => row.key)).size).toBe(rows.length)
  })
})
