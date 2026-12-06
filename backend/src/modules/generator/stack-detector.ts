import type { PackageManager, StackFramework, StackLanguage } from '@common/constants/generator.constant'

export interface StackDetectorInput {
  files: string[]
  contents?: Record<string, string>
}

export interface DetectedStack {
  language: StackLanguage
  framework: StackFramework
  packageManager: PackageManager
  runtimeVersion: string | null
  nodeVersion: string
  phpVersion: string
  pythonVersion: string
  installCommand: string | null
  buildCommand: string | null
  testCommand: string | null
  lintCommand: string | null
  startCommand: string | null
  appPort: number
  buildOutputDir: string | null
  hasDocker: boolean
  hasDockerCompose: boolean
  hasTypeScript: boolean
  detectedFrom: string[]
  composeFilePath?: string | null
  buildImagesScript?: string | null
  isMonorepo?: boolean
  frontendDistDir?: string | null
}

interface ParsedPackageJson {
  name?: string
  packageManager?: string
  workspaces?: string[] | { packages?: string[] }
  engines?: { node?: string }
  volta?: { node?: string }
  scripts?: Record<string, string>
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
}

interface ParsedComposerJson {
  name?: string
  require?: Record<string, string>
  'require-dev'?: Record<string, string>
  scripts?: Record<string, string | string[]>
}

const DEFAULT_NODE_VERSION = '22'
const DEFAULT_PHP_VERSION = '8.3'
const DEFAULT_PYTHON_VERSION = '3.12'

const normalizePath = (filePath: string): string =>
  filePath
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/^\/+/, '')

const baseNameLower = (filePath: string): string => {
  const normalized = normalizePath(filePath)
  const idx = normalized.lastIndexOf('/')
  return (idx >= 0 ? normalized.slice(idx + 1) : normalized).toLowerCase()
}

const findContent = (
  contents: Record<string, string> | undefined,
  candidates: string[]
): { key: string; value: string } | null => {
  if (!contents) return null
  const lowerCandidates = new Set(candidates.map((c) => c.toLowerCase()))

  // Prefer root-level file matches first, then nested matches.
  for (const [rawKey, value] of Object.entries(contents)) {
    if (typeof value !== 'string') continue
    const normalized = normalizePath(rawKey).toLowerCase()
    if (lowerCandidates.has(normalized)) {
      return { key: normalizePath(rawKey), value }
    }
  }
  for (const [rawKey, value] of Object.entries(contents)) {
    if (typeof value !== 'string') continue
    if (lowerCandidates.has(baseNameLower(rawKey))) {
      return { key: normalizePath(rawKey), value }
    }
  }
  return null
}

const safeParseJson = <T>(raw: string): T | null => {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as T
    }
    return null
  } catch {
    return null
  }
}

const extractCleanVersion = (raw: string | undefined | null, fallback: string): { clean: string; found: boolean } => {
  if (!raw || typeof raw !== 'string') return { clean: fallback, found: false }
  const trimmed = raw.trim()
  // Match versions like "v20.11.0", ">=22.0.0", "^8.2", "3.11.6", "20.x", "lts/*"
  const match = trimmed.match(/(\d+(?:\.\d+)?)/)
  if (!match) return { clean: fallback, found: false }
  const ver = match[1]
  // For Node versions like "22.0" from ">=22.0.0", normalize major if minor is ".0" and input had range operator
  if (/^[~^>=<v]/.test(trimmed) && ver.endsWith('.0')) {
    return { clean: ver.slice(0, -2), found: true }
  }
  return { clean: ver, found: true }
}

const extractNodeFromDockerfile = (dockerfile: string | null): string | null => {
  if (!dockerfile) return null
  const match = dockerfile.match(/^\s*FROM\s+node:(\d+(?:\.\d+)?)/im)
  return match ? match[1] : null
}

const extractPhpFromDockerfile = (dockerfile: string | null): string | null => {
  if (!dockerfile) return null
  const match = dockerfile.match(/^\s*FROM\s+php:(\d+\.\d+)/im)
  return match ? match[1] : null
}

const extractPythonFromDockerfile = (dockerfile: string | null): string | null => {
  if (!dockerfile) return null
  const match = dockerfile.match(/^\s*FROM\s+python:(\d+\.\d+)/im)
  return match ? match[1] : null
}

const runScriptCmd = (pm: PackageManager, script: string): string => {
  if (pm === 'pnpm') return `pnpm run ${script}`
  if (pm === 'yarn') return `yarn ${script}`
  return `npm run ${script}`
}

const isPlaceholderNpmTest = (cmd: string | undefined): boolean => {
  if (!cmd) return true
  return /no test specified/i.test(cmd)
}

/**
 * Pure, side-effect-free project stack detector (C01).
 * Never throws on malformed JSON, strange filenames, or empty inputs.
 */
export function detectStack(input: StackDetectorInput): DetectedStack {
  const safeFiles = Array.isArray(input?.files)
    ? input.files.filter((f): f is string => typeof f === 'string' && f.trim().length > 0).map(normalizePath)
    : []
  const safeContents =
    input?.contents && typeof input.contents === 'object' && !Array.isArray(input.contents) ? input.contents : undefined

  const allPaths = new Set<string>(safeFiles)
  if (safeContents) {
    for (const k of Object.keys(safeContents)) {
      const normalized = normalizePath(k)
      if (normalized) allPaths.add(normalized)
    }
  }

  const lowerBaseNames = new Set<string>([...allPaths].map(baseNameLower))
  const detectedFrom = new Set<string>()

  const hasFileNamed = (...names: string[]): boolean => names.some((n) => lowerBaseNames.has(n.toLowerCase()))

  const dockerfileEntry = findContent(safeContents, ['dockerfile', 'dockerfile.prod', 'dockerfile.production'])
  const composeCandidates = [
    'docker-compose.prod.yml',
    'docker-compose.production.yml',
    'infra/docker-compose.prod.yml',
    'infra/docker-compose.production.yml',
    'docker-compose.yml',
    'docker-compose.yaml',
    'compose.yml',
    'compose.yaml',
    'infra/docker-compose.yml',
    'infra/docker-compose.yaml',
    'infra/compose.yml',
    'infra/compose.yaml'
  ]
  const composeEntry = findContent(safeContents, composeCandidates)
  const composePathFromFiles =
    composeEntry?.key ??
    [...allPaths].find((p) =>
      [
        'docker-compose.prod.yml',
        'docker-compose.production.yml',
        'docker-compose.yml',
        'docker-compose.yaml',
        'compose.yml',
        'compose.yaml'
      ].includes(baseNameLower(p))
    ) ??
    null
  const buildImagesScript = [...allPaths].find((p) => /(?:^|\/)build-images\.sh$/i.test(p)) ?? null

  const hasDocker = Boolean(dockerfileEntry || hasFileNamed('dockerfile', 'dockerfile.prod', 'dockerfile.production'))
  const hasDockerCompose = Boolean(composeEntry || composePathFromFiles)

  if (dockerfileEntry) detectedFrom.add(dockerfileEntry.key)
  else if (hasDocker) detectedFrom.add('Dockerfile')

  if (composeEntry) detectedFrom.add(composeEntry.key)
  else if (composePathFromFiles) detectedFrom.add(composePathFromFiles)
  if (buildImagesScript) detectedFrom.add(buildImagesScript)

  const pkgEntry = findContent(safeContents, ['package.json'])
  const composerEntry = findContent(safeContents, ['composer.json'])
  const requirementsEntry = findContent(safeContents, ['requirements.txt'])
  const pyprojectEntry = findContent(safeContents, ['pyproject.toml'])
  const nvmrcEntry = findContent(safeContents, ['.nvmrc', '.node-version'])
  const pyVersionEntry = findContent(safeContents, ['.python-version', 'runtime.txt'])

  const pkg = pkgEntry ? safeParseJson<ParsedPackageJson>(pkgEntry.value) : null
  const composer = composerEntry ? safeParseJson<ParsedComposerJson>(composerEntry.value) : null

  const hasNodeManifest = Boolean(pkg || hasFileNamed('package.json'))
  const hasPhpManifest = Boolean(composer || hasFileNamed('composer.json', 'artisan'))
  const hasPythonManifest = Boolean(
    requirementsEntry || pyprojectEntry || hasFileNamed('requirements.txt', 'pyproject.toml', 'manage.py')
  )

  // ─── 1. PHP / Laravel (prioritize when composer.json or artisan exists and not purely a frontend sub-package) ──
  // Note: Laravel projects frequently include BOTH composer.json AND package.json (for Vite assets).
  if (hasPhpManifest) {
    if (composerEntry && composer) detectedFrom.add(composerEntry.key)
    else if (hasFileNamed('composer.json')) detectedFrom.add('composer.json')
    if (hasFileNamed('artisan')) detectedFrom.add('artisan')

    const phpDeps = { ...(composer?.require ?? {}), ...(composer?.['require-dev'] ?? {}) }
    const isLaravel = Boolean(phpDeps['laravel/framework'] || hasFileNamed('artisan'))

    const phpVerFromComposer = extractCleanVersion(phpDeps.php, DEFAULT_PHP_VERSION)
    const phpVerFromDocker = extractPhpFromDockerfile(dockerfileEntry?.value ?? null)
    const phpVersion = phpVerFromComposer.found ? phpVerFromComposer.clean : (phpVerFromDocker ?? DEFAULT_PHP_VERSION)

    const hasPhpUnit = Boolean(phpDeps['phpunit/phpunit'] || phpDeps['pestphp/pest'] || hasFileNamed('phpunit.xml'))
    const hasViteAssets = Boolean(pkg && (pkg.devDependencies?.vite || pkg.dependencies?.vite || pkg.scripts?.build))

    let buildCommand: string | null = null
    if (hasViteAssets && pkgEntry) {
      detectedFrom.add(pkgEntry.key)
      const jsPm: PackageManager = hasFileNamed('pnpm-lock.yaml') ? 'pnpm' : hasFileNamed('yarn.lock') ? 'yarn' : 'npm'
      const installJs =
        jsPm === 'pnpm'
          ? 'pnpm install --frozen-lockfile'
          : jsPm === 'yarn'
            ? 'yarn install --frozen-lockfile'
            : 'npm ci'
      buildCommand = `${installJs} && ${runScriptCmd(jsPm, 'build')}`
    }

    return {
      language: 'php',
      framework: isLaravel ? 'laravel' : 'php',
      packageManager: 'composer',
      runtimeVersion: phpVersion,
      nodeVersion: DEFAULT_NODE_VERSION,
      phpVersion,
      pythonVersion: DEFAULT_PYTHON_VERSION,
      installCommand: 'composer install --no-interaction --prefer-dist --optimize-autoloader',
      buildCommand,
      testCommand: isLaravel ? 'php artisan test' : hasPhpUnit ? 'vendor/bin/phpunit' : null,
      lintCommand: phpDeps['laravel/pint'] ? 'vendor/bin/pint --test' : null,
      startCommand: isLaravel ? 'php artisan octane:start --port=8000 || php-fpm' : 'php-fpm',
      appPort: isLaravel ? 8000 : 9000,
      buildOutputDir: 'public',
      hasDocker,
      hasDockerCompose,
      hasTypeScript: false,
      detectedFrom: [...detectedFrom]
    }
  }

  // ─── 2. Node.js / TypeScript / Frontend Ecosystems ─────────────────────────
  if (hasNodeManifest && (pkg || !pkgEntry)) {
    if (pkgEntry && pkg) detectedFrom.add(pkgEntry.key)
    else detectedFrom.add('package.json')

    let packageManager: PackageManager = 'npm'
    if (pkg?.packageManager?.startsWith('pnpm') || hasFileNamed('pnpm-lock.yaml')) {
      packageManager = 'pnpm'
      if (hasFileNamed('pnpm-lock.yaml')) detectedFrom.add('pnpm-lock.yaml')
    } else if (pkg?.packageManager?.startsWith('yarn') || hasFileNamed('yarn.lock')) {
      packageManager = 'yarn'
      if (hasFileNamed('yarn.lock')) detectedFrom.add('yarn.lock')
    } else if (hasFileNamed('package-lock.json')) {
      packageManager = 'npm'
      detectedFrom.add('package-lock.json')
    }

    // Node version resolution: .nvmrc > engines.node > volta.node > Dockerfile > default '22'
    let nodeVersion = DEFAULT_NODE_VERSION
    let runtimeFound = false
    if (nvmrcEntry) {
      const parsed = extractCleanVersion(nvmrcEntry.value, DEFAULT_NODE_VERSION)
      if (parsed.found) {
        nodeVersion = parsed.clean
        runtimeFound = true
        detectedFrom.add(nvmrcEntry.key)
      }
    }
    if (!runtimeFound && pkg?.engines?.node) {
      const parsed = extractCleanVersion(pkg.engines.node, DEFAULT_NODE_VERSION)
      if (parsed.found) {
        nodeVersion = parsed.clean
        runtimeFound = true
      }
    }
    if (!runtimeFound && pkg?.volta?.node) {
      const parsed = extractCleanVersion(pkg.volta.node, DEFAULT_NODE_VERSION)
      if (parsed.found) {
        nodeVersion = parsed.clean
        runtimeFound = true
      }
    }
    if (!runtimeFound) {
      const dockerNode = extractNodeFromDockerfile(dockerfileEntry?.value ?? null)
      if (dockerNode) {
        nodeVersion = dockerNode
        runtimeFound = true
      }
    }

    const rootDeps = { ...(pkg?.dependencies ?? {}), ...(pkg?.devDependencies ?? {}) }
    const scripts = pkg?.scripts ?? {}

    // Inspect nested workspace package.json files (e.g. apps/api/package.json, apps/web/package.json)
    const nestedPackages: Array<{ dir: string; key: string; pkg: ParsedPackageJson }> = []
    if (safeContents) {
      for (const [rawKey, rawVal] of Object.entries(safeContents)) {
        const norm = normalizePath(rawKey)
        if (norm.toLowerCase() === 'package.json' || baseNameLower(norm) !== 'package.json') continue
        const parsedSub = safeParseJson<ParsedPackageJson>(rawVal)
        if (!parsedSub) continue
        const slashIdx = norm.lastIndexOf('/')
        const dir = slashIdx > 0 ? norm.slice(0, slashIdx) : ''
        if (dir) {
          nestedPackages.push({ dir, key: norm, pkg: parsedSub })
        }
      }
    }

    const isMonorepo = Boolean(
      hasFileNamed('pnpm-workspace.yaml', 'turbo.json', 'nx.json', 'lerna.json') ||
      pkg?.workspaces ||
      nestedPackages.length > 0
    )
    if (hasFileNamed('pnpm-workspace.yaml')) detectedFrom.add('pnpm-workspace.yaml')

    const allDeps: Record<string, string> = { ...rootDeps }
    let frontendDistDir: string | null = null
    for (const sub of nestedPackages) {
      const subDeps = { ...(sub.pkg.dependencies ?? {}), ...(sub.pkg.devDependencies ?? {}) }
      Object.assign(allDeps, subDeps)
      if (subDeps.vite && (subDeps.react || subDeps.vue || subDeps.svelte)) {
        frontendDistDir = `${sub.dir}/dist`
      }
    }

    const hasTypeScript = Boolean(
      allDeps.typescript ||
      hasFileNamed('tsconfig.json', 'tsconfig.base.json', 'tsconfig.build.json') ||
      [...allPaths].some((p) => p.endsWith('.ts') || p.endsWith('.tsx'))
    )
    if (hasFileNamed('tsconfig.json')) detectedFrom.add('tsconfig.json')
    else if (hasFileNamed('tsconfig.base.json')) detectedFrom.add('tsconfig.base.json')

    let framework: StackFramework = 'node'
    let appPort = 3000
    let buildOutputDir: string | null = hasTypeScript ? 'dist' : null

    if (allDeps.next || hasFileNamed('next.config.js', 'next.config.mjs', 'next.config.ts')) {
      framework = 'nextjs'
      appPort = 3000
      buildOutputDir = '.next'
    } else if (allDeps['@nestjs/core'] || hasFileNamed('nest-cli.json')) {
      framework = 'nestjs'
      appPort = 3000
      buildOutputDir = 'dist'
    } else if (allDeps.express) {
      framework = 'express'
      appPort = 8080
      buildOutputDir = hasTypeScript ? 'dist' : null
    } else if (
      (allDeps.vite && (allDeps.react || allDeps.vue || allDeps.svelte)) ||
      hasFileNamed('vite.config.ts', 'vite.config.js', 'vite.config.mjs')
    ) {
      framework = 'vite-react'
      appPort = 80
      buildOutputDir = frontendDistDir ?? 'dist'
    }

    const installCommand =
      packageManager === 'pnpm'
        ? 'pnpm install --frozen-lockfile'
        : packageManager === 'yarn'
          ? 'yarn install --frozen-lockfile'
          : hasFileNamed('package-lock.json')
            ? 'npm ci'
            : 'npm install'

    const buildCommand = scripts.build
      ? runScriptCmd(packageManager, 'build')
      : framework === 'nextjs' || framework === 'vite-react' || framework === 'nestjs'
        ? runScriptCmd(packageManager, 'build')
        : null

    const testCommand =
      scripts.test && !isPlaceholderNpmTest(scripts.test) ? runScriptCmd(packageManager, 'test') : null

    const lintCommand = scripts.lint ? runScriptCmd(packageManager, 'lint') : null

    // Find server sub-package in monorepo when root package.json has no start script
    const serverSubPkg = nestedPackages.find((sub) => {
      const s = sub.pkg.scripts ?? {}
      const d = { ...(sub.pkg.dependencies ?? {}), ...(sub.pkg.devDependencies ?? {}) }
      return Boolean(
        (s['start:prod'] || s.start) &&
        (d['@nestjs/core'] || d.express || d.fastify || d.next || /(?:^|\/)(?:api|server|backend)$/i.test(sub.dir))
      )
    })
    if (serverSubPkg) {
      detectedFrom.add(serverSubPkg.key)
      buildOutputDir = `${serverSubPkg.dir}/dist`
    }

    let startCommand: string | null
    if (scripts['start:prod']) {
      startCommand = runScriptCmd(packageManager, 'start:prod')
    } else if (scripts.start) {
      startCommand = runScriptCmd(packageManager, 'start')
    } else if (serverSubPkg) {
      const subStart = serverSubPkg.pkg.scripts?.['start:prod'] ?? serverSubPkg.pkg.scripts?.start ?? ''
      const directNodeMatch = /^node\s+([^\s;&|]+)$/.exec(subStart.trim())
      if (directNodeMatch) {
        startCommand = `node ${serverSubPkg.dir}/${directNodeMatch[1].replace(/^\.\//, '')}`
      } else if (packageManager === 'pnpm' && serverSubPkg.pkg.name) {
        startCommand = `pnpm --filter ${serverSubPkg.pkg.name} start`
      } else {
        startCommand = `cd ${serverSubPkg.dir} && ${runScriptCmd(packageManager, 'start')}`
      }
    } else if (framework === 'vite-react') {
      startCommand = null // Served statically via Nginx
    } else if (framework === 'nextjs') {
      startCommand = runScriptCmd(packageManager, 'start')
    } else if (hasTypeScript) {
      startCommand = 'node dist/index.js'
    } else {
      startCommand = 'node index.js'
    }

    return {
      language: hasTypeScript ? 'typescript' : 'javascript',
      framework,
      packageManager,
      runtimeVersion: runtimeFound ? nodeVersion : null,
      nodeVersion,
      phpVersion: DEFAULT_PHP_VERSION,
      pythonVersion: DEFAULT_PYTHON_VERSION,
      installCommand,
      buildCommand,
      testCommand,
      lintCommand,
      startCommand,
      appPort,
      buildOutputDir,
      hasDocker,
      hasDockerCompose,
      hasTypeScript,
      detectedFrom: [...detectedFrom],
      composeFilePath: composePathFromFiles,
      buildImagesScript,
      isMonorepo,
      frontendDistDir
    }
  }

  // ─── 3. Python (FastAPI / Django / Flask) ──────────────────────────────────
  if (hasPythonManifest) {
    if (requirementsEntry) detectedFrom.add(requirementsEntry.key)
    else if (hasFileNamed('requirements.txt')) detectedFrom.add('requirements.txt')
    if (pyprojectEntry) detectedFrom.add(pyprojectEntry.key)
    else if (hasFileNamed('pyproject.toml')) detectedFrom.add('pyproject.toml')

    const pyBlob = `${requirementsEntry?.value ?? ''}\n${pyprojectEntry?.value ?? ''}`.toLowerCase()
    let framework: StackFramework = 'python'
    let startCommand = 'python main.py'
    const appPort = 8000

    if (pyBlob.includes('fastapi')) {
      framework = 'fastapi'
      startCommand = 'uvicorn main:app --host 0.0.0.0 --port 8000'
    } else if (pyBlob.includes('django') || hasFileNamed('manage.py')) {
      framework = 'django'
      startCommand = 'gunicorn config.wsgi:application --bind 0.0.0.0:8000'
    } else if (pyBlob.includes('flask')) {
      framework = 'flask'
      startCommand = 'gunicorn app:app --bind 0.0.0.0:8000'
    }

    const pyFromFile = pyVersionEntry
      ? extractCleanVersion(pyVersionEntry.value, DEFAULT_PYTHON_VERSION)
      : { clean: DEFAULT_PYTHON_VERSION, found: false }
    const pyFromDocker = extractPythonFromDockerfile(dockerfileEntry?.value ?? null)
    const pythonVersion = pyFromFile.found ? pyFromFile.clean : (pyFromDocker ?? DEFAULT_PYTHON_VERSION)
    if (pyVersionEntry && pyFromFile.found) detectedFrom.add(pyVersionEntry.key)

    const hasPytest = pyBlob.includes('pytest') || hasFileNamed('pytest.ini', 'conftest.py')

    return {
      language: 'python',
      framework,
      packageManager: 'pip',
      runtimeVersion: pyFromFile.found || pyFromDocker ? pythonVersion : null,
      nodeVersion: DEFAULT_NODE_VERSION,
      phpVersion: DEFAULT_PHP_VERSION,
      pythonVersion,
      installCommand:
        requirementsEntry || hasFileNamed('requirements.txt')
          ? 'pip install --no-cache-dir -r requirements.txt'
          : 'pip install --no-cache-dir .',
      buildCommand: framework === 'django' ? 'python manage.py collectstatic --noinput' : null,
      testCommand: hasPytest ? 'pytest' : framework === 'django' ? 'python manage.py test' : null,
      lintCommand: pyBlob.includes('ruff') ? 'ruff check .' : pyBlob.includes('flake8') ? 'flake8 .' : null,
      startCommand,
      appPort,
      buildOutputDir: null,
      hasDocker,
      hasDockerCompose,
      hasTypeScript: false,
      detectedFrom: [...detectedFrom]
    }
  }

  // ─── 4. Static HTML Website ────────────────────────────────────────────────
  if (hasFileNamed('index.html') && !pkgEntry) {
    detectedFrom.add('index.html')
    return {
      language: 'static',
      framework: 'static',
      packageManager: 'none',
      runtimeVersion: null,
      nodeVersion: DEFAULT_NODE_VERSION,
      phpVersion: DEFAULT_PHP_VERSION,
      pythonVersion: DEFAULT_PYTHON_VERSION,
      installCommand: null,
      buildCommand: null,
      testCommand: null,
      lintCommand: null,
      startCommand: null,
      appPort: 80,
      buildOutputDir: '.',
      hasDocker,
      hasDockerCompose,
      hasTypeScript: false,
      detectedFrom: [...detectedFrom]
    }
  }

  // ─── 5. Unknown / Unrecognized / Malformed Input ───────────────────────────
  return {
    language: 'unknown',
    framework: 'unknown',
    packageManager: 'none',
    runtimeVersion: null,
    nodeVersion: DEFAULT_NODE_VERSION,
    phpVersion: DEFAULT_PHP_VERSION,
    pythonVersion: DEFAULT_PYTHON_VERSION,
    installCommand: null,
    buildCommand: null,
    testCommand: null,
    lintCommand: null,
    startCommand: null,
    appPort: 8080,
    buildOutputDir: null,
    hasDocker,
    hasDockerCompose,
    hasTypeScript: false,
    detectedFrom: [...detectedFrom]
  }
}
