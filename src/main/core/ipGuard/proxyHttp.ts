import http from 'http'
import https from 'https'
import net from 'net'
import tls from 'tls'
import { URL } from 'url'

export interface ParsedProxy {
  protocol: string
  host: string
  port: number
  auth: string | null
}

export function parseProxyUrl(proxyUrl: string): ParsedProxy {
  const parsed = new URL(proxyUrl)
  const protocol = parsed.protocol.toLowerCase()
  if (protocol !== 'http:' && protocol !== 'https:') {
    throw new Error(`Unsupported proxy protocol: ${protocol}`)
  }
  const auth = parsed.username
    ? Buffer.from(
        `${decodeURIComponent(parsed.username)}:${decodeURIComponent(parsed.password || '')}`
      ).toString('base64')
    : null
  return {
    protocol,
    host: parsed.hostname,
    port: Number(parsed.port || (protocol === 'https:' ? 443 : 80)),
    auth
  }
}

export function probeTcpPort(
  host: string,
  port: number,
  timeoutMs = 1500
): Promise<{ ok: boolean; error: string | null }> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port })
    let settled = false
    const done = (ok: boolean, err: Error | null): void => {
      if (settled) return
      settled = true
      socket.destroy()
      resolve({ ok, error: err ? err.message : null })
    }
    socket.setTimeout(timeoutMs)
    socket.once('connect', () => done(true, null))
    socket.once('timeout', () => done(false, new Error('TCP probe timeout')))
    socket.once('error', (err) => done(false, err))
  })
}

export function openProxyTunnel(
  proxyUrl: string,
  targetHost: string,
  targetPort: number,
  timeoutMs = 8000
): Promise<{ socket: net.Socket; head: Buffer }> {
  return new Promise((resolve, reject) => {
    const proxy = parseProxyUrl(proxyUrl)
    const headers: Record<string, string> = {
      Host: `${targetHost}:${targetPort}`,
      'Proxy-Connection': 'Keep-Alive'
    }
    if (proxy.auth) {
      headers['Proxy-Authorization'] = `Basic ${proxy.auth}`
    }

    const req = http.request({
      host: proxy.host,
      port: proxy.port,
      method: 'CONNECT',
      path: `${targetHost}:${targetPort}`,
      headers,
      timeout: timeoutMs
    })

    let settled = false
    const fail = (err: Error): void => {
      if (settled) return
      settled = true
      req.destroy()
      reject(err)
    }

    req.once('connect', (res, socket, head) => {
      if (settled) {
        socket.destroy()
        return
      }
      if (res.statusCode !== 200) {
        socket.destroy()
        fail(new Error(`Upstream proxy CONNECT failed with HTTP ${res.statusCode}`))
        return
      }
      settled = true
      resolve({ socket, head })
    })

    req.once('timeout', () => fail(new Error('Upstream proxy CONNECT timeout')))
    req.once('error', (err) => fail(err))
    req.end()
  })
}

export async function fetchViaProxy(
  targetUrl: string,
  proxyUrl: string,
  options: { headers?: Record<string, string>; timeoutMs?: number } = {}
): Promise<{ statusCode: number; headers: http.IncomingHttpHeaders; body: string }> {
  const { headers = {}, timeoutMs = 10000 } = options
  const target = new URL(targetUrl)
  const isHttps = target.protocol === 'https:'
  const targetPort = Number(target.port || (isHttps ? 443 : 80))

  if (!isHttps) {
    const proxy = parseProxyUrl(proxyUrl)
    return new Promise((resolve, reject) => {
      const reqHeaders: Record<string, string> = {
        Host: target.host,
        'User-Agent': 'Sparkle-IP-Guard/1.0',
        Accept: '*/*',
        ...headers
      }
      if (proxy.auth) {
        reqHeaders['Proxy-Authorization'] = `Basic ${proxy.auth}`
      }
      const req = http.request(
        {
          host: proxy.host,
          port: proxy.port,
          method: 'GET',
          path: target.href,
          headers: reqHeaders,
          timeout: timeoutMs
        },
        (res) => {
          const chunks: Buffer[] = []
          res.on('data', (c: Buffer) => chunks.push(c))
          res.on('end', () => {
            resolve({
              statusCode: res.statusCode || 0,
              headers: res.headers,
              body: Buffer.concat(chunks).toString('utf8')
            })
          })
        }
      )
      req.once('timeout', () => {
        req.destroy()
        reject(new Error('HTTP proxy request timeout'))
      })
      req.once('error', reject)
      req.end()
    })
  }

  const { socket, head } = await openProxyTunnel(proxyUrl, target.hostname, targetPort, timeoutMs)
  socket.setTimeout(0)
  if (head && head.length > 0) {
    socket.unshift(head)
  }

  return new Promise((resolve, reject) => {
    let settled = false
    let tlsSocket: tls.TLSSocket | null = null
    let req: http.ClientRequest | null = null

    const finish = (
      err: Error | null,
      val?: { statusCode: number; headers: http.IncomingHttpHeaders; body: string }
    ): void => {
      if (settled) return
      settled = true
      clearTimeout(hardTimer)
      if (err) {
        try {
          req?.destroy()
        } catch {
          // ignore
        }
        try {
          tlsSocket?.destroy()
        } catch {
          // ignore
        }
        try {
          socket.destroy()
        } catch {
          // ignore
        }
        reject(err)
      } else if (val) {
        resolve(val)
      }
    }

    const hardTimer = setTimeout(() => {
      finish(new Error(`HTTPS proxied request timeout (${timeoutMs}ms)`))
    }, timeoutMs)

    tlsSocket = tls.connect({
      socket,
      servername: target.hostname
    })
    tlsSocket.once('error', (err) => finish(err))

    req = https.request(
      {
        agent: false,
        hostname: target.hostname,
        port: targetPort,
        path: `${target.pathname}${target.search}`,
        method: 'GET',
        createConnection: () => tlsSocket as tls.TLSSocket,
        headers: {
          Host: target.host,
          'User-Agent': 'Sparkle-IP-Guard/1.0',
          Accept: '*/*',
          Connection: 'close',
          ...headers
        }
      },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (c: Buffer) => chunks.push(c))
        res.on('end', () => {
          finish(null, {
            statusCode: res.statusCode || 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8')
          })
        })
        res.on('error', (err) => finish(err))
      }
    )

    req.once('error', (err) => finish(err))
    req.end()
  })
}
