import JSZip from 'jszip'

const IGNORED_PATH_SEGMENTS = new Set([
  'node_modules',
  '.git',
  'dist',
  'dist-seed',
  '.next',
  'build',
  'coverage',
  'test-results',
  'playwright-report',
  'backups',
  'vendor',
  '__pycache__',
  '.venv',
  'venv'
])

const shouldIgnoreRelativePath = (relPath: string): boolean => {
  const parts = relPath.replace(/\\/g, '/').split('/').filter(Boolean)
  if (parts.some((seg) => IGNORED_PATH_SEGMENTS.has(seg))) return true
  const fileName = parts[parts.length - 1] ?? ''
  if (/^\.env(?:\.(?!example$|sample$|template$).+)?$/i.test(fileName)) return true
  return false
}

/**
 * Packs a browser-selected local directory (`FileList` with `webkitRelativePath`)
 * into a clean `.zip` `File` ready to upload, automatically skipping `node_modules`, `.git`, `dist`, and `.env`.
 */
export async function packFolderFilesToZip(fileList: FileList): Promise<{ zipFile: File; includedCount: number }> {
  const zip = new JSZip()
  let includedCount = 0

  const allFiles = Array.from(fileList)
  // Strip shared single root folder prefix (e.g. "my-app/package.json" -> "package.json")
  const firstRel = (allFiles[0]?.webkitRelativePath || '').replace(/\\/g, '/')
  const rootPrefix = firstRel.includes('/') ? `${firstRel.split('/')[0]}/` : ''

  for (const file of allFiles) {
    const rawRel = (file.webkitRelativePath || file.name).replace(/\\/g, '/')
    const cleanRel = rootPrefix && rawRel.startsWith(rootPrefix) ? rawRel.slice(rootPrefix.length) : rawRel
    if (!cleanRel || shouldIgnoreRelativePath(cleanRel)) continue
    const buf = await file.arrayBuffer()
    zip.file(cleanRel, buf)
    includedCount++
  }

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } })
  const zipFile = new File([blob], 'project-source.zip', { type: 'application/zip' })
  return { zipFile, includedCount }
}
