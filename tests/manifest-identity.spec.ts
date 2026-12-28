import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * Guard against a half-done rename (see the open-sourcing checklist): a package
 * name is not declared once but repeated as an *identifier* in the loader
 * manifest and in the client bundle's banner. Asserting the derived values
 * against `package.json` goes red on the next rename, while asserting against a
 * literal would encode the stale name and stay green through the bug.
 */
const root = fileURLToPath(new URL('..', import.meta.url))
const read = (relative: string): string => readFileSync(new URL(relative, `file://${root}`), 'utf8')

const manifest = JSON.parse(read('package.json')) as {
  name: string
  engines?: Record<string, string>
  dsh?: { client?: { inject?: string[] } }
}
const patch = read('cordis.patch.yml')
const build = read('tsdown.config.ts')
/** Module name the profile resolves in the loader row. */
const rowName = /name:\s*'([^']+)'/.exec(patch)?.[1]
/** Profile entry id the row is registered under; also the settings namespace. */
const entryId = /^\s*-\s*id:\s*(\S+)\s*$/m.exec(patch)?.[1]

describe('published identity', () => {
  it('names the loader row after the package, so the profile can resolve it', () => {
    expect(rowName).toBe(manifest.name)
  })

  it('registers the client bundle under the package name, so the boot graph finds it', () => {
    // The banner and the stylesheet metadata both derive from this one id.
    const id = /const PLUGIN_ID = '([^']+)'/.exec(build)?.[1]
    expect(id).toBe(manifest.name)
  })

  it('declares support for the DSH 0.4 line and its Node floor', () => {
    expect(manifest.engines?.dsh).toBe('^0.4.0-rc.1')
    expect(manifest.engines?.node).toBe('^24.22.3 || >=26.13.1')
  })

  it('declares the client modules its bundle loads from the shared module table', () => {
    expect(manifest.dsh?.client?.inject).toEqual(expect.arrayContaining([
      '@deepseek-ai/dsh-client-ui-primitives',
      '@deepseek-ai/dsh-client-ui-slots',
      '@deepseek-ai/dsh-client-commands',
      '@deepseek-ai/dsh-api-workspace-controller',
    ]))
  })

  it('keeps the settings namespace stable across renames, so stored prompts survive', () => {
    expect(read('src/identity.ts')).toContain("export const name = 'workspace-prompt'")
    expect(read('src/index.ts')).toContain('workspace-prompt')
  })

  it('addresses the loader row by its own id, so the client finds the right config form', () => {
    // The profile entry id is the settings namespace: the host half's Config is
    // mapped onto it, and the client half resolves the same form through it.
    const configured = /export const ENTRY_ID = '([^']+)'/.exec(read('src/prompt-settings.ts'))?.[1]
    expect(configured).toBe(entryId)
  })
})
