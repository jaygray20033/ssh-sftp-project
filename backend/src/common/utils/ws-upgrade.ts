import type { IncomingMessage, Server } from 'node:http'
import type { Duplex } from 'node:stream'

export type WsUpgradeHandler = (
  req: IncomingMessage,
  socket: Duplex,
  head: Buffer,
  query: string,
  params: Record<string, string>
) => void

interface PatternRoute {
  id: symbol
  regex: RegExp
  paramNames: string[]
  handler: WsUpgradeHandler
}

interface ServerUpgradeState {
  exact: Map<string, WsUpgradeHandler>
  patterns: PatternRoute[]
}

const stateByServer = new WeakMap<Server, ServerUpgradeState>()

const ensureServerState = (server: Server): ServerUpgradeState => {
  let state = stateByServer.get(server)
  if (!state) {
    state = { exact: new Map(), patterns: [] }
    stateByServer.set(server, state)

    server.on('upgrade', (req, socket, head) => {
      socket.on('error', () => {})
      const [pathname, query = ''] = (req.url ?? '').split('?')

      const exactMatch = state!.exact.get(pathname)
      if (exactMatch) {
        exactMatch(req, socket, head, query, {})
        return
      }

      for (const p of state!.patterns) {
        const m = p.regex.exec(pathname)
        if (m) {
          const params: Record<string, string> = {}
          p.paramNames.forEach((name, idx) => {
            params[name] = m[idx + 1] ?? ''
          })
          p.handler(req, socket, head, query, params)
          return
        }
      }

      socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n')
    })
  }
  return state
}

/**
 * Multiplexes HTTP `upgrade` requests across exact and parameterized WebSocket routes on the same `http.Server`.
 * Any unknown path receives a clean `404 Not Found` close response.
 */
export const registerWsUpgradeRoute = (server: Server, wsPath: string, handler: WsUpgradeHandler): (() => void) => {
  const state = ensureServerState(server)

  if (!wsPath.includes(':')) {
    state.exact.set(wsPath, handler)
    return () => {
      state.exact.delete(wsPath)
    }
  }

  const paramNames: string[] = []
  const regexBody = wsPath.replace(/:([a-zA-Z0-9_]+)/g, (_m, name: string) => {
    paramNames.push(name)
    return '([^/]+)'
  })
  const id = Symbol(wsPath)
  const route: PatternRoute = {
    id,
    regex: new RegExp(`^${regexBody}$`),
    paramNames,
    handler
  }
  state.patterns.push(route)
  return () => {
    const idx = state.patterns.findIndex((r) => r.id === id)
    if (idx !== -1) state.patterns.splice(idx, 1)
  }
}
