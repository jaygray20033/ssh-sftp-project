import type { Client } from 'ssh2'

export interface ExecStreamOptions {
  // Kill the command after this delay; the result is flagged interrupted.
  timeoutMs?: number
  // External cancel (e.g. a deploy being cancelled).
  signal?: AbortSignal
  onStdout?: (chunk: string) => void
  onStderr?: (chunk: string) => void
}

export interface ExecStreamResult {
  stdout: string
  stderr: string
  exitCode: number | null
  // True when the timeout or the abort signal ended the command early.
  interrupted: boolean
}

/**
 * Run a command on an already-connected SSH client and return stdout/stderr
 * both streamed (callbacks) and accumulated (result). No input is quoted here:
 * the caller owns command safety (whitelist or shell-quote).
 */
export const execStream = (
  client: Client,
  command: string,
  options: ExecStreamOptions = {}
): Promise<ExecStreamResult> => {
  const { timeoutMs = 30_000, signal, onStdout, onStderr } = options

  return new Promise((resolve) => {
    let settled = false
    let interrupted = false
    let stdout = ''
    let stderr = ''
    let exitCode: number | null = null

    const finish = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      resolve({ stdout, stderr, exitCode, interrupted })
    }

    // Closing the stream triggers its 'close' event, which finishes the run.
    const onAbort = () => {
      interrupted = true
      stream?.close()
    }

    const timer = setTimeout(() => {
      interrupted = true
      stream?.close()
    }, timeoutMs)
    timer.unref()

    signal?.addEventListener('abort', onAbort, { once: true })

    let stream: { close: () => void } | null = null

    client.exec(command, (err, execStream) => {
      if (err) {
        // Connection died before the command could run.
        interrupted = true
        finish()
        return
      }
      stream = execStream
      execStream.on('data', (chunk: Buffer) => {
        const text = chunk.toString()
        stdout += text
        onStdout?.(text)
      })
      execStream.stderr?.on?.('data', (chunk: Buffer) => {
        const text = chunk.toString()
        stderr += text
        onStderr?.(text)
      })
      execStream.on('exit', (code: number | null) => (exitCode = code))
      execStream.on('close', finish)
    })
  })
}
