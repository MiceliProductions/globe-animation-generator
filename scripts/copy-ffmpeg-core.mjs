import { mkdir, copyFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const projectRoot = process.cwd()
const sourceDir = resolve(projectRoot, 'node_modules', '@ffmpeg', 'core', 'dist', 'esm')
const targetDir = resolve(projectRoot, 'public', 'ffmpeg')

const files = ['ffmpeg-core.js', 'ffmpeg-core.wasm']

async function run() {
  await mkdir(targetDir, { recursive: true })
  await Promise.all(
    files.map((file) =>
      copyFile(resolve(sourceDir, file), resolve(targetDir, file)),
    ),
  )
}

run().catch((error) => {
  console.error('Failed to copy ffmpeg core files:', error)
  process.exit(1)
})
