import { describe, expect, it } from 'vitest'
import { promptFor, promptForKeys, promptsView, setEnabled, setPrompt, unsetPrompt } from '../src/client/config.ts'
import type { ConfigForm, ConfigFormSnapshot } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { SettingsPathOpView } from '@deepseek-ai/dsh-settings/types'
import type { WorkspacePromptSettings } from '../src/prompt-settings.ts'

/** One scripted config-form snapshot; `value` is undefined until the Host answers. */
function snapshot(
  value: { prompts: Record<string, string>; enabled?: Record<string, boolean> } | undefined,
  overrides: Partial<ConfigFormSnapshot<WorkspacePromptSettings>> = {},
): ConfigFormSnapshot<WorkspacePromptSettings> {
  return {
    status: value === undefined ? 'loading' : 'ready',
    value: value === undefined ? undefined : { enabled: {}, ...value },
    base: undefined,
    user: undefined,
    revision: 3,
    writable: true,
    ...overrides,
  }
}

/** A ConfigForm stand-in that answers the scripted snapshot and records every write. */
function formWith(
  state: ConfigFormSnapshot<WorkspacePromptSettings>,
  accepted = true,
): { form: ConfigForm<WorkspacePromptSettings>; writes: SettingsPathOpView[][] } {
  const writes: SettingsPathOpView[][] = []
  const form: ConfigForm<WorkspacePromptSettings> = {
    getSnapshot: () => state,
    subscribe: () => () => {},
    mutate: async (ops) => {
      writes.push(ops.map(op => structuredClone(op)))
      return accepted
    },
    set: async () => accepted,
    unset: async () => accepted,
  }
  return { form, writes }
}

describe('promptsView', () => {
  it('projects an accepted section into status, write permission, and prompts', () => {
    const { form } = formWith(snapshot({ prompts: { '/ws': 'guidance' } }))
    expect(promptsView(form.getSnapshot())).toEqual({
      status: 'ready',
      writable: true,
      prompts: { '/ws': 'guidance' },
      enabled: {},
      switchSupported: true,
    })
  })

  it('carries the arm switches beside the prompts', () => {
    const { form } = formWith(snapshot({ prompts: { '/ws': 'guidance' }, enabled: { '/ws': true } }))
    expect(promptsView(form.getSnapshot()).enabled).toEqual({ '/ws': true })
  })

  it('reports a section without the arm field as a pre-upgrade Host half', () => {
    // What an old Host resolves the section to: its schema has no `enabled`.
    const { form } = formWith(snapshot({ prompts: { '/ws': 'guidance' } }))
    const view = promptsView(form.getSnapshot())
    expect(view.switchSupported).toBe(true)
    const legacy = promptsView({
      ...form.getSnapshot(),
      value: { prompts: { '/ws': 'guidance' } } as WorkspacePromptSettings,
    })
    expect(legacy.switchSupported).toBe(false)
    expect(legacy.enabled).toEqual({})
  })

  it('treats the pre-answer state as supported, leaving the write controls to their own gate', () => {
    const { form } = formWith(snapshot(undefined))
    expect(promptsView(form.getSnapshot()).switchSupported).toBe(true)
  })

  it('reports no prompts while the Host has not answered', () => {
    const { form } = formWith(snapshot(undefined))
    expect(promptsView(form.getSnapshot())).toEqual({
      status: 'loading', writable: true, prompts: {}, enabled: {}, switchSupported: true,
    })
  })

  it('carries the refusal to write that disables the overview controls', () => {
    const { form } = formWith(snapshot({ prompts: {} }, { status: 'unavailable', writable: false }))
    expect(promptsView(form.getSnapshot())).toEqual({
      status: 'unavailable', writable: false, prompts: {}, enabled: {}, switchSupported: true,
    })
  })
})

describe('promptFor', () => {
  it('reads the stored prompt for one config key', () => {
    const { form } = formWith(snapshot({ prompts: { '/ws': 'guidance' } }))
    expect(promptFor(form, '/ws')).toBe('guidance')
    expect(promptFor(form, 'w-1')).toBe('')
  })

  it('is empty for an unconfigured directory and before the first answer', () => {
    expect(promptFor(formWith(snapshot({ prompts: {} })).form, '/ws')).toBe('')
    expect(promptFor(formWith(snapshot(undefined)).form, '/ws')).toBe('')
  })
})

describe('promptForKeys', () => {
  it('reads the first present key, so the Workspace id outranks its legacy directory', () => {
    const { form } = formWith(snapshot({
      prompts: { 'w-1': 'workspace text', '/ws': 'legacy text' },
    }))
    expect(promptForKeys(form, ['w-1', '/ws'])).toBe('workspace text')
    expect(promptForKeys(form, ['missing', '/ws'])).toBe('legacy text')
  })

  it('keeps an explicitly empty newer entry instead of falling through', () => {
    const { form } = formWith(snapshot({
      prompts: { 'w-1': '', '/ws': 'legacy text' },
    }))
    expect(promptForKeys(form, ['w-1', '/ws'])).toBe('')
  })

  it('ignores undefined candidates and malformed maps', () => {
    const { form } = formWith(snapshot({ prompts: { '/ws': 'legacy text' } }))
    expect(promptForKeys(form, [undefined, '/ws'])).toBe('legacy text')
    expect(promptForKeys({
      ...form,
      getSnapshot: () => ({ ...form.getSnapshot(), value: { prompts: null } }),
    } as unknown as ConfigForm<WorkspacePromptSettings>, ['/ws'])).toBe('')
  })
})

describe('setPrompt', () => {
  it('addresses the prompts map by Workspace id', async () => {
    const { form, writes } = formWith(snapshot({ prompts: {} }))
    await expect(setPrompt(form, '/ws', 'guidance')).resolves.toBe(true)
    expect(writes).toEqual([[{ op: 'set', path: ['prompts', '/ws'], value: 'guidance' }]])
  })

  it('clears the legacy directory entry in the same write', async () => {
    const { form, writes } = formWith(snapshot({
      prompts: { '/ws': 'guidance' },
      enabled: { '/ws': true },
    }))
    await expect(setPrompt(form, 'w-1', 'guidance', '/ws')).resolves.toBe(true)
    expect(writes).toEqual([[
      { op: 'set', path: ['prompts', 'w-1'], value: 'guidance' },
      { op: 'set', path: ['enabled', 'w-1'], value: true },
      { op: 'unset', path: ['prompts', '/ws'] },
      { op: 'unset', path: ['enabled', '/ws'] },
    ]])
  })

  it('does not copy a missing legacy arm switch when saving a prompt', async () => {
    const { form, writes } = formWith(snapshot({ prompts: { '/ws': 'guidance' } }))
    await expect(setPrompt(form, 'w-1', 'guidance', '/ws')).resolves.toBe(true)
    expect(writes).toEqual([[
      { op: 'set', path: ['prompts', 'w-1'], value: 'guidance' },
      { op: 'unset', path: ['prompts', '/ws'] },
    ]])
  })

  it('reports a refused write instead of throwing', async () => {
    const { form } = formWith(snapshot({ prompts: {} }, { writable: false }), false)
    await expect(setPrompt(form, '/ws', 'guidance')).resolves.toBe(false)
  })
})

describe('setEnabled', () => {
  it('addresses the arm switch of one Workspace', async () => {
    const { form, writes } = formWith(snapshot({ prompts: { '/ws': 'guidance' } }))
    await expect(setEnabled(form, '/ws', true)).resolves.toBe(true)
    expect(writes).toEqual([[{ op: 'set', path: ['enabled', '/ws'], value: true }]])
  })

  it('moves the legacy directory prompt with the arm switch in the same write', async () => {
    const { form, writes } = formWith(snapshot({ prompts: { '/ws': 'guidance' }, enabled: { '/ws': true } }))
    await expect(setEnabled(form, 'w-1', false, '/ws')).resolves.toBe(true)
    expect(writes).toEqual([[
      { op: 'set', path: ['enabled', 'w-1'], value: false },
      { op: 'set', path: ['prompts', 'w-1'], value: 'guidance' },
      { op: 'unset', path: ['prompts', '/ws'] },
      { op: 'unset', path: ['enabled', '/ws'] },
    ]])
  })

  it('keeps an existing Workspace prompt while clearing a legacy directory entry', async () => {
    const { form, writes } = formWith(snapshot({
      prompts: { 'w-1': 'current', '/ws': 'legacy' },
      enabled: { '/ws': true },
    }))
    await expect(setEnabled(form, 'w-1', true, '/ws')).resolves.toBe(true)
    expect(writes).toEqual([[
      { op: 'set', path: ['enabled', 'w-1'], value: true },
      { op: 'unset', path: ['prompts', '/ws'] },
      { op: 'unset', path: ['enabled', '/ws'] },
    ]])
  })

  it('reports a refused arm write instead of throwing', async () => {
    const { form } = formWith(snapshot({ prompts: { '/ws': 'guidance' } }, { writable: false }), false)
    await expect(setEnabled(form, '/ws', true)).resolves.toBe(false)
  })
})

describe('unsetPrompt', () => {
  it('removes the addressed Workspace entry and its arm switch in one write', async () => {
    const { form, writes } = formWith(snapshot({ prompts: { '/ws': 'guidance' }, enabled: { '/ws': true } }))
    await expect(unsetPrompt(form, '/ws')).resolves.toBe(true)
    expect(writes).toEqual([[
      { op: 'unset', path: ['prompts', '/ws'] },
      { op: 'unset', path: ['enabled', '/ws'] },
    ]])
  })

  it('removes a legacy directory entry beside the Workspace entry', async () => {
    const { form, writes } = formWith(snapshot({
      prompts: { 'w-1': 'guidance', '/ws': 'legacy' },
      enabled: { 'w-1': true, '/ws': true },
    }))
    await expect(unsetPrompt(form, 'w-1', '/ws')).resolves.toBe(true)
    expect(writes).toEqual([[
      { op: 'unset', path: ['prompts', 'w-1'] },
      { op: 'unset', path: ['enabled', 'w-1'] },
      { op: 'unset', path: ['prompts', '/ws'] },
      { op: 'unset', path: ['enabled', '/ws'] },
    ]])
  })

  it('reports a refused clear instead of throwing', async () => {
    const { form } = formWith(snapshot({ prompts: { '/ws': 'guidance' } }), false)
    await expect(unsetPrompt(form, '/ws')).resolves.toBe(false)
  })
})
