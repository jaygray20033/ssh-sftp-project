import type { IncomingMessage, Server } from 'node:http'
import type { Duplex } from 'node:stream'

export type WsUpgradeHandler = (req: IncomingMessage, socket: Duplex, head: Buffer, query: string) => void

const routesByServer = new WeakMap<Server, Map<string, WsUpgradeHandler>>()

/**
 * Multiplexes HTTP `upgrade` requests across multiple WebSocket endpoints on the same `http.Server`.
 * Any unknown path receives a clean `404 Not Found` close response.
 */
export const registerWsUpgradeRoute = (server: Server, wsPath: string, handler: WsUpgradeHandler): (() => void) => {
  let routes = routesByServer.get(server)
  if (!routes) {
    routes = new Map<string, WsUpgradeHandler>()
    routesByServer.set(server, routes)

    server.on('upgrade', (req, socket, head) => {
      socket.on('error', () => {})
      const [pathname, query = ''] = (req.url ?? '').split('?')
      const matched = routes!.get(pathname)
      if (!matched) {
        socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n')
        return
      }
      matched(req, socket, head, query)
    })
  }

  routes.set(wsPath, handler)
  return () => {
    routes?.delete(wsPath)
  }
}
