import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { describe, expect, it } from 'vitest'

/**
 * The Web client consumes `lib/client.js` directly. Exercise its registration
 * boundary here: DSH 0.3 installs stylesheets from `meta()` instead of letting
 * a plugin append its own style element while modules evaluate.
 */
const root = fileURLToPath(new URL('..', import.meta.url))
const bundle = readFileSync(new URL('lib/client.js', `file://${root}`), 'utf8')
const stylesheetPath = 'src/client/WorkspacePromptsSection.module.css'

interface Registration {
  id: string
  factory: unknown
  meta?: () => { stylesheets?: Record<string, { text: (context: { asset: (reference: string) => string }) => string }> }
}

function registration(): Registration {
  let loaded: Registration | undefined
  vm.runInNewContext(bundle, {
    window: {
      __ModuleLoader__: {
        load(value: Registration): void {
          loaded = value
        },
      },
    },
  })
  if (loaded === undefined) throw new Error('client bundle did not register with the module loader')
  return loaded
}

describe('DSH 0.3 client bundle registration', () => {
  it('registers renderer-owned stylesheet metadata at a package-relative path', () => {
    const loaded = registration()
    const stylesheet = loaded.meta?.().stylesheets?.[stylesheetPath]
    expect(stylesheet).toBeDefined()
    const css = stylesheet?.text({ asset: reference => reference })
    expect(css).toContain('.wsp-section')
    expect(css).not.toContain('data-plugin-css')
  })

  it('does not inject a legacy style element from module code', () => {
    expect(bundle).not.toContain('data-plugin-css')
    expect(bundle).not.toContain("document.createElement('style')")
  })
})
