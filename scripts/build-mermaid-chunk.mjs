#!/usr/bin/env node
/**
 * Rebuild the lazily loaded Mermaid runtime chunk (`client.mermaid.js`).
 *
 * The chunk is committed so a Git install needs no build step. Run this script
 * only to move to another Mermaid release:
 *
 *   node scripts/build-mermaid-chunk.mjs          # pinned default
 *   node scripts/build-mermaid-chunk.mjs 11.17.2  # explicit release
 *
 * It downloads the pinned release with `npm pack`, keeps `dist/mermaid.min.js`
 * unmodified, and appends the one module-loader registration the DSH client
 * needs. The vendor build must stay at chunk top level: it is a UMD bundle whose
 * `var` declarations have to become globals, and the loader evaluates chunks as
 * classic scripts.
 */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Mermaid release this chunk was last built from. */
const PINNED_VERSION = '11.17.2'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const packageName = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).name
const version = process.argv[2] ?? PINNED_VERSION
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
  console.error(`mermaid version "${version}" is not a release version`)
  process.exit(1)
}

/**
 * Run one command line in a directory and fail loudly on a non-zero status.
 * @param commandLine - the full command line, run through the platform shell.
 * @param cwd - working directory.
 * @returns trimmed standard output.
 */
function run(commandLine, cwd) {
  const result = spawnSync(commandLine, { cwd, encoding: 'utf8', shell: true })
  if (result.status !== 0) {
    throw new Error(`"${commandLine}" failed: ${result.stderr || result.stdout}`)
  }
  return result.stdout.trim()
}

const work = mkdtempSync(join(tmpdir(), 'dsh-mermaid-runtime-'))
try {
  const tarball = run(`npm pack mermaid@${version} --silent`, work).split(/\r?\n/).pop()
  run(`tar -xzf "${tarball}"`, work)

  const vendor = join(work, 'package')
  const source = readFileSync(join(vendor, 'dist', 'mermaid.min.js'), 'utf8')
  const license = readFileSync(join(vendor, 'LICENSE'), 'utf8').trim()
  const packed = JSON.parse(readFileSync(join(vendor, 'package.json'), 'utf8')).version

  const header = [
    '/*!',
    ` * Mermaid ${packed} — https://github.com/mermaid-js/mermaid`,
    ' * Bundled unmodified as a DSH client chunk; the Mermaid license follows.',
    ...license.split('\n').map(line => ` * ${line}`.trimEnd()),
    ' */',
  ].join('\n')
  const registration = [
    '',
    `window.__ModuleLoader__.load({id:\`${packageName}\`,chunk:\`client.mermaid.js\`,`,
    '  factory:require=>({mermaid:globalThis.mermaid})});',
    '',
  ].join('\n')

  writeFileSync(join(root, 'client.mermaid.js'), `${header}\n${source}\n${registration}`)
  writeFileSync(join(root, 'THIRD-PARTY-NOTICES.md'), [
    '# Third-party notices',
    '',
    `This plugin bundles the unmodified Mermaid ${packed} distribution (\`dist/mermaid.min.js\`)`,
    'as `client.mermaid.js`. Mermaid is distributed under the MIT license:',
    '',
    '```text',
    license,
    '```',
    '',
    'The Mermaid distribution itself bundles third-party libraries (including D3, dagre, DOMPurify,',
    'and KaTeX subsets) whose notices are retained inside the minified bundle.',
    '',
  ].join('\n'))
  console.log(`wrote client.mermaid.js from Mermaid ${packed} (${source.length} bytes)`)
} finally {
  rmSync(work, { recursive: true, force: true })
}
