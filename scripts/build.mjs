// Next.js 16 builds with Turbopack by default, which adds an inline script that this app's
// security headers block. Webpack does not. Older versions already use webpack.
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const major = Number(require('next/package.json').version.split('.')[0])
const args = [require.resolve('next/dist/bin/next'), 'build', ...(major >= 16 ? ['--webpack'] : [])]
process.exit(spawnSync(process.execPath, args, { stdio: 'inherit' }).status ?? 1)
