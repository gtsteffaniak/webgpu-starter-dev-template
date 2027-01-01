import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const output = resolve(process.argv[2] || 'exports')
mkdirSync(output, { recursive: true })
execFileSync(
  'git',
  [
    'archive',
    '--format=zip',
    '--prefix=webgpu-starter/',
    '-o',
    resolve(output, 'webgpu-source.zip'),
    'HEAD',
  ],
  { stdio: 'inherit' },
)
console.log('Source export created from committed HEAD:', output)
