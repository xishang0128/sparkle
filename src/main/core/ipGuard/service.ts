import dns from 'dns'
import fs from 'fs'
import http from 'http'
import https from 'https'
import net from 'net'
import os from 'os'
import path from 'path'
import { URL } from 'url'
import { getControledMihomoConfig } from '../../config'
import { mainWindow } from '../..'
import { dataDir, mihomoWorkDir, resourcesFilesDir } from '../../utils/dirs'
import { showNotification } from '../../utils/notification'
import { getRuntimeConfig } from '../factory'
import {
  mihomoChangeProxy,
  mihomoCloseConnection,
  mihomoConfig,
  mihomoGetConnections,
  mihomoProxies
} from '../mihomoApi'
import { OfflineGeoLookup } from './mmdb'
import { fetchViaProxy, openProxyTunnel, parseProxyUrl, probeTcpPort } from './proxyHttp'

export const DEFAULT_AI_DOMAINS = [
  'openai.com',
  'chatgpt.com',
  'oaistatic.com',
  'oaiusercontent.com',
  'auth0.openai.com',
  'anthropic.com',
  'claude.ai',
  'claude.com',
  'console.anthropic.com'
]

export const DEFAULT_BLOCKED_COUNTRIES = ['CN', 'HK', 'MO', 'RU', 'BY', 'IR', 'KP', 'CU', 'SY']

const DATACENTER_ORG_KEYWORDS = [
  'digitalocean',
  'vultr',
  'linode',
  'akamai connected cloud',
  'hetzner',
  'ovh',
  'contabo',
  'choopa',
  'amazon',
  'aws',
  'google cloud',
  'microsoft azure',
  'alibaba',
  'tencent',
  'huawei cloud',
  'oracle cloud',
  'racknerd',
  'bandwagon',
  'it7',
  'dmit',
  'cloudcone',
  'colocrossing',
  'leaseweb',
  'm247',
  'datacamp',
  'psychz',
  'quadranet',
  'zenlayer',
  'cogent',
  'scaleway',
  'upcloud',
  'kamatera'
]

export function createDefaultIpGuardConfig(): IpGuardConfig {
  return {
    // Only starts when explicitly clicked by the user; click again to stop/cancel.
    enabled: false,
    guardScope: 'ai-only',
    aiDomains: [...DEFAULT_AI_DOMAINS],

    enforceMihomoConnections: true,
    watchedGroup: '',
    rejectGroupOnTrip: true,

    // Native Mihomo IPC enforcement works out of the box; optional CLI proxy is off by default.
    enableLocalProxy: false,
    proxyHost: '127.0.0.1',
    proxyPort: 17899,

    failClosedOnFlap: true,
    requireManualUnlockOnFlap: true,
    autoUnlockIfTrustedIp: true,
    autoUnlockIfClean: false,
    lockToTrustedIps: false,
    notifyOnTrip: true,

    allowedCountries: [],
    blockedCountries: [...DEFAULT_BLOCKED_COUNTRIES],
    blockedAsns: [],
    rejectDatacenterAsn: false,
    maxRiskScore: 50,

    purityProvider: 'offline-only',
    providerApiKey: '',
    customProviderUrl: '',
    exitIpEndpoints: [
      'https://www.cloudflare.com/cdn-cgi/trace',
      'https://api.ipify.org?format=json'
    ],
    cacheTtlSeconds: 86400,
    minVerifyIntervalMs: 15000,
    periodicCheckSeconds: 0,
    debounceAfterFlapMs: 1500,

    trustedIps: []
  }
}

export function matchesDomainList(hostname: string, domains: string[]): boolean {
  if (!hostname || !Array.isArray(domains)) return false
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  for (const raw of domains) {
    const d = String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/^\*\./, '')
      .replace(/^\./, '')
    if (!d) continue
    if (h === d || h.endsWith(`.${d}`)) return true
  }
  return false
}

function isLoopbackHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '')
  return h === 'localhost' || h === '127.0.0.1' || h === '::1'
}

export function parseExitIpResponse(body: string): string | null {
  if (!body) return null
  const trimmed = body.trim()
  const cfMatch = trimmed.match(/^ip=([^\s]+)$/m)
  if (cfMatch && net.isIP(cfMatch[1])) return cfMatch[1]
  if (trimmed.startsWith('{')) {
    try {
      const json = JSON.parse(trimmed)
      const candidate = json.ip || json.query || json.origin
      if (candidate && net.isIP(String(candidate).trim())) return String(candidate).trim()
    } catch {
      // ignore
    }
  }
  const firstLine = trimmed.split(/\r?\n/)[0].trim()
  return net.isIP(firstLine) ? firstLine : null
}

function isDatacenterOrg(asnOrg: string | null): boolean {
  if (!asnOrg) return false
  const lower = asnOrg.toLowerCase()
  return DATACENTER_ORG_KEYWORDS.some((kw) => lower.includes(kw))
}

function getNetworkFingerprint(): string {
  const ifaces = os.networkInterfaces()
  const rows: string[] = []
  for (const [name, addrs] of Object.entries(ifaces)) {
    if (!addrs) continue
    for (const a of addrs) {
      if (a.internal) continue
      rows.push(`${name}|${a.family}|${a.address}|${a.netmask}`)
    }
  }
  rows.sort()
  return rows.join('\n')
}

function fetchDirectOverTun(
  targetUrl: string,
  options: { headers?: Record<string, string>; timeoutMs?: number } = {}
): Promise<{ statusCode: number; body: string }> {
  const { headers = {}, timeoutMs = 8000 } = options
  const target = new URL(targetUrl)
  const mod = target.protocol === 'https:' ? https : http
  return new Promise((resolve, reject) => {
    let settled = false
    const done = (err: Error | null, val?: { statusCode: number; body: string }): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (err) reject(err)
      else if (val) resolve(val)
    }
    const req = mod.request(
      {
        hostname: target.hostname,
        port: Number(target.port || (target.protocol === 'https:' ? 443 : 80)),
        path: `${target.pathname}${target.search}`,
        method: 'GET',
        headers: {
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
          done(null, {
            statusCode: res.statusCode || 0,
            body: Buffer.concat(chunks).toString('utf8')
          })
        })
        res.on('error', (err) => done(err))
      }
    )
    const timer = setTimeout(() => {
      req.destroy()
      done(new Error(`Request timeout (${timeoutMs}ms)`))
    }, timeoutMs)
    req.once('error', (err) => done(err))
    req.end()
  })
}

interface CacheEntry {
  cachedAt: number
  data: IpGuardOnlineDetails
}

interface GuardTunnel {
  clientSocket: net.Socket
  upstreamSocket: net.Socket
  host: string
}

class IpGuardService {
  private config: IpGuardConfig = createDefaultIpGuardConfig()
  private geoLookup: OfflineGeoLookup | null = null
  private cache: Record<string, CacheEntry> = {}
  private inFlight = new Map<string, Promise<IpGuardOnlineDetails>>()
  private lastExternalCallAt = 0

  private state: IpGuardState = 'DISABLED'
  private blockReason: string | null = null
  private manualKill = false
  private coreAlive = false
  private tunEnabled = false
  private internalProxyUrl: string | null = null
  private watchedGroupNow: string | null = null
  private savedGroupNode: string | null = null
  private groupForcedReject = false
  private currentIpInfo: IpGuardEvaluation | null = null
  private previousIp: string | null = null
  private lastFlapAt: string | null = null
  private events: IpGuardEvent[] = []
  private stats: IpGuardStats = {
    startedAt: new Date().toISOString(),
    flapCount: 0,
    verifyCount: 0,
    blockedRequests: 0,
    allowedRequests: 0,
    killedSockets: 0,
    killedMihomoConnections: 0
  }

  private proxyServer: http.Server | null = null
  private activeTunnels = new Set<GuardTunnel>()
  private lastNetFingerprint = ''
  private lastBlockLogAt = 0
  private verifying = false
  private initialized = false

  private netTimer: NodeJS.Timeout | null = null
  private coreTimer: NodeJS.Timeout | null = null
  private mihomoGroupTimer: NodeJS.Timeout | null = null
  private mihomoSweepTimer: NodeJS.Timeout | null = null
  private periodicTimer: NodeJS.Timeout | null = null
  private debounceTimer: NodeJS.Timeout | null = null

  private guardDir(): string {
    const dir = path.join(dataDir(), 'ip-guard')
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true })
    }
    return dir
  }

  private configPath(): string {
    return path.join(this.guardDir(), 'config.json')
  }

  private cachePath(): string {
    return path.join(this.guardDir(), 'ip-cache.json')
  }

  private loadPersistence(): void {
    const defaults = createDefaultIpGuardConfig()
    try {
      if (fs.existsSync(this.configPath())) {
        const saved = JSON.parse(fs.readFileSync(this.configPath(), 'utf8'))
        this.config = this.sanitizeConfig({ ...defaults, ...saved })
      } else {
        this.config = defaults
        this.saveConfig()
      }
    } catch {
      this.config = defaults
    }

    try {
      if (fs.existsSync(this.cachePath())) {
        this.cache = JSON.parse(fs.readFileSync(this.cachePath(), 'utf8')) || {}
      }
    } catch {
      this.cache = {}
    }
  }

  private sanitizeConfig(cfg: IpGuardConfig): IpGuardConfig {
    return {
      ...cfg,
      proxyPort: Math.min(65535, Math.max(1024, Number(cfg.proxyPort) || 17899)),
      maxRiskScore: Math.min(100, Math.max(0, Number(cfg.maxRiskScore) || 50)),
      minVerifyIntervalMs: Math.max(5000, Number(cfg.minVerifyIntervalMs) || 15000),
      cacheTtlSeconds: Math.max(300, Number(cfg.cacheTtlSeconds) || 86400),
      periodicCheckSeconds:
        Number(cfg.periodicCheckSeconds) > 0 ? Math.max(60, Number(cfg.periodicCheckSeconds)) : 0,
      debounceAfterFlapMs: Math.max(500, Number(cfg.debounceAfterFlapMs) || 1500)
    }
  }

  private saveConfig(): void {
    try {
      fs.writeFileSync(this.configPath(), JSON.stringify(this.config, null, 2), 'utf8')
    } catch {
      // ignore
    }
  }

  private saveCache(): void {
    try {
      fs.writeFileSync(this.cachePath(), JSON.stringify(this.cache, null, 2), 'utf8')
    } catch {
      // ignore
    }
  }

  private initGeoLookup(): void {
    const work = mihomoWorkDir()
    const resFiles = resourcesFilesDir()
    const findFirst = (name: string): string | undefined => {
      for (const base of [work, resFiles]) {
        const p = path.join(base, name)
        if (fs.existsSync(p)) return p
      }
      return undefined
    }
    this.geoLookup = new OfflineGeoLookup({
      metaDbPath: findFirst('geoip.metadb'),
      countryDbPath: findFirst('country.mmdb'),
      asnDbPath: findFirst('ASN.mmdb')
    })
  }

  /**
   * Detect Mihomo kernel liveness directly via native IPC (no hardcoded port assumptions).
   */
  private async probeKernelState(): Promise<{
    alive: boolean
    tun: boolean
    proxyUrl: string | null
  }> {
    try {
      const liveCfg = await mihomoConfig()
      const mixedPort = liveCfg['mixed-port'] || liveCfg.port || 0
      const tun = Boolean(liveCfg.tun?.enable)
      let proxyUrl: string | null = null
      if (mixedPort > 0) {
        const probe = await probeTcpPort('127.0.0.1', mixedPort, 1200)
        if (probe.ok) {
          proxyUrl = `http://127.0.0.1:${mixedPort}`
        }
      }
      this.coreAlive = true
      this.tunEnabled = tun
      this.internalProxyUrl = proxyUrl
      return { alive: true, tun, proxyUrl }
    } catch {
      // Fallback: check configured mixed-port in case IPC is momentarily busy
      try {
        const cfg = await getControledMihomoConfig()
        const port = cfg['mixed-port'] || cfg.port || 0
        if (port > 0) {
          const probe = await probeTcpPort('127.0.0.1', port, 1200)
          if (probe.ok) {
            this.coreAlive = true
            this.tunEnabled = Boolean(cfg.tun?.enable)
            this.internalProxyUrl = `http://127.0.0.1:${port}`
            return { alive: true, tun: this.tunEnabled, proxyUrl: this.internalProxyUrl }
          }
        }
      } catch {
        // ignore
      }
      this.coreAlive = false
      this.tunEnabled = false
      this.internalProxyUrl = null
      return { alive: false, tun: false, proxyUrl: null }
    }
  }

  private async fetchThroughVpn(
    targetUrl: string,
    options: { headers?: Record<string, string>; timeoutMs?: number } = {}
  ): Promise<{ statusCode: number; body: string }> {
    if (this.internalProxyUrl) {
      const res = await fetchViaProxy(targetUrl, this.internalProxyUrl, options)
      return { statusCode: res.statusCode, body: res.body }
    }
    if (this.coreAlive && this.tunEnabled) {
      return await fetchDirectOverTun(targetUrl, options)
    }
    throw new Error('代理内核未就绪，拒绝直连请求')
  }

  private logEvent(level: 'info' | 'warn', type: string, message: string): void {
    this.events.unshift({
      ts: new Date().toISOString(),
      level,
      type,
      message
    })
    if (this.events.length > 200) {
      this.events.length = 200
    }
    this.emitStatus()
  }

  private emitStatus(): void {
    try {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('ipguard-status', this.getStatus())
      }
    } catch {
      // ignore
    }
  }

  public getConfig(): IpGuardConfig {
    if (!this.initialized) {
      this.loadPersistence()
    }
    return { ...this.config }
  }

  public getStatus(): IpGuardStatus {
    return {
      enabled: this.config.enabled,
      state: this.state,
      allowed: !this.config.enabled || (this.state === 'ALLOW' && !this.manualKill),
      manualKill: this.manualKill,
      blockReason: this.blockReason,
      coreAlive: this.coreAlive,
      tunEnabled: this.tunEnabled,
      guardScope: this.config.guardScope,
      localProxyRunning: Boolean(this.proxyServer),
      proxyListen: `http://${this.config.proxyHost}:${this.config.proxyPort}`,
      watchedGroup: this.config.watchedGroup,
      watchedGroupNow: this.watchedGroupNow,
      groupForcedReject: this.groupForcedReject,
      mmdbReady: {
        meta: Boolean(this.geoLookup?.metaReader),
        country: Boolean(this.geoLookup?.countryReader),
        asn: Boolean(this.geoLookup?.asnReader)
      },
      currentIp: this.currentIpInfo,
      previousIp: this.previousIp,
      lastFlapAt: this.lastFlapAt,
      activeTunnels: this.activeTunnels.size,
      stats: { ...this.stats },
      events: this.events.slice(0, 80)
    }
  }

  public async start(): Promise<void> {
    if (!this.initialized) {
      this.loadPersistence()
      this.initGeoLookup()
      this.initialized = true
    }

    if (!this.config.enabled) {
      this.state = 'DISABLED'
      this.blockReason = null
      this.manualKill = false
      this.stopTimers()
      await this.stopLocalProxy()
      this.emitStatus()
      return
    }

    this.state = 'VERIFYING'
    this.blockReason = '正在检测代理内核与出口 IP...'
    this.manualKill = false
    this.lastNetFingerprint = getNetworkFingerprint()

    await this.probeKernelState()

    if (this.config.enableLocalProxy) {
      await this.startLocalProxy()
    }

    this.startTimers()
    this.logEvent(
      'info',
      'STARTED',
      `IP 防护已启动 | 模式: ${this.config.guardScope === 'all-network' ? '全网络监听' : '仅 AI 域名'}`
    )
    void this.verifyNow('startup')
  }

  public async stop(): Promise<void> {
    this.stopTimers()
    this.killActiveTunnels()
    await this.stopLocalProxy()
    await this.restoreWatchedGroupIfNeeded()
    this.manualKill = false
    this.state = 'DISABLED'
    this.blockReason = null
    this.emitStatus()
  }

  /**
   * Click once to start, click again to cancel/stop cleanly.
   */
  public async toggle(forceEnabled?: boolean): Promise<IpGuardStatus> {
    if (!this.initialized) {
      this.loadPersistence()
      this.initGeoLookup()
      this.initialized = true
    }
    const nextEnabled = typeof forceEnabled === 'boolean' ? forceEnabled : !this.config.enabled
    this.config = { ...this.config, enabled: nextEnabled }
    this.saveConfig()

    if (nextEnabled) {
      await this.start()
    } else {
      await this.stop()
      this.logEvent('info', 'STOPPED', '用户已关闭 IP 防护')
    }
    return this.getStatus()
  }

  public async updateConfig(patch: Partial<IpGuardConfig>): Promise<IpGuardStatus> {
    if (!this.initialized) {
      this.loadPersistence()
      this.initGeoLookup()
      this.initialized = true
    }

    const prev = this.config
    const next = this.sanitizeConfig({ ...this.config, ...patch })
    this.config = next
    this.saveConfig()

    if (!next.enabled) {
      await this.stop()
      return this.getStatus()
    }

    const proxyChanged =
      prev.enableLocalProxy !== next.enableLocalProxy ||
      prev.proxyPort !== next.proxyPort ||
      prev.proxyHost !== next.proxyHost

    if (proxyChanged) {
      await this.stopLocalProxy()
      if (next.enableLocalProxy) {
        await this.startLocalProxy()
      }
    }

    if (!prev.enabled && next.enabled) {
      await this.start()
      return this.getStatus()
    }

    this.startTimers()
    await this.verifyNow('manual')
    return this.getStatus()
  }

  /**
   * Check purity for all nodes in a Mihomo proxy group without disrupting the user's active VPN.
   * - Active selected node: probes true exit IP through VPN + evaluates with configured purity provider.
   * - Other nodes: resolves server IP (deduplicated) + evaluates via Sparkle's offline MMDB;
   *   CN relay entry nodes are labeled "中转" instead of falsely showing CN.
   */
  public async checkGroupPurity(
    _groupName: string,
    proxyNames: string[],
    activeProxyName?: string
  ): Promise<Record<string, IpGuardNodePurity>> {
    if (!this.initialized) {
      this.loadPersistence()
      this.initGeoLookup()
      this.initialized = true
    }

    const results: Record<string, IpGuardNodePurity> = {}
    const skipPattern =
      /^(DIRECT|REJECT|REJECT-DROP|PASS|COMPATIBLE|自动选择|故障转移|剩余流量|套餐到期|距离下次重置|当前官网)/i
    const overseasHintPattern =
      /(美国|US|USA|日本|JP|台湾|TW|新加坡|SG|香港|HK|英国|UK|GB|韩国|KR|德国|DE|法国|FR|加拿大|CA|荷兰|NL|澳大利亚|AU|印度|IN|土耳其|TR|阿根廷|AR|家宽|住宅)/i

    // 1. Measure real landing IP for the currently selected node (if kernel is running)
    if (activeProxyName && !skipPattern.test(activeProxyName)) {
      try {
        const kernel = await this.probeKernelState()
        if (kernel.alive) {
          const detected = await this.detectExitIp()
          if (detected.ip) {
            const ev = await this.evaluateIp(detected.ip)
            const purityScore = Math.max(0, Math.min(100, 100 - ev.riskScore))
            results[activeProxyName] = {
              name: activeProxyName,
              ip: ev.ip,
              countryCode: ev.countryCode,
              asn: ev.asn,
              asnOrg: ev.asnOrg,
              purityScore,
              riskScore: ev.riskScore,
              clean: ev.clean,
              isDatacenter: ev.isDatacenter,
              isLandingIp: true,
              isTransit: false,
              label: `${ev.countryCode ? `${ev.countryCode} ` : ''}${purityScore}%`,
              detail: `真实落地 IP: ${ev.ip} | ${ev.countryCode || '?'} | AS${ev.asn || '?'} ${ev.asnOrg || ''} | 纯净度 ${purityScore}% (风险分 ${ev.riskScore})`
            }
          }
        }
      } catch {
        // Fallback to server IP check below if exit probe fails
      }
    }

    // 2. Build map of proxyName -> server host from Mihomo runtime config
    const serverByName = new Map<string, string>()
    try {
      const runtime = await getRuntimeConfig()
      const rawProxies = runtime?.proxies as Array<{ name?: unknown; server?: unknown }> | undefined
      if (Array.isArray(rawProxies)) {
        for (const p of rawProxies) {
          if (p && typeof p.name === 'string' && typeof p.server === 'string') {
            serverByName.set(p.name, p.server.trim())
          }
        }
      }
    } catch {
      // ignore if runtime config unavailable
    }

    // 3. Resolve unique server hosts in bounded parallel batches (0 external purity API spam)
    const uniqueHosts = new Set<string>()
    for (const name of proxyNames) {
      if (results[name] || skipPattern.test(name)) continue
      const host = serverByName.get(name)
      if (host) uniqueHosts.add(host)
    }

    const hostToIp = new Map<string, string | null>()
    const hostsArr = Array.from(uniqueHosts)
    const concurrency = 12
    for (let i = 0; i < hostsArr.length; i += concurrency) {
      const batch = hostsArr.slice(i, i + concurrency)
      await Promise.all(
        batch.map(async (host) => {
          if (net.isIP(host)) {
            hostToIp.set(host, host)
            return
          }
          try {
            const resolved = await Promise.race([
              dns.promises.lookup(host, { family: 4 }),
              new Promise<never>((_, rej) => {
                setTimeout(() => rej(new Error('DNS timeout')), 2000)
              })
            ])
            hostToIp.set(host, resolved.address)
          } catch {
            hostToIp.set(host, null)
          }
        })
      )
    }

    // 4. Evaluate each unique resolved IP via offline MMDB (deduplicated)
    const ipEvalCache = new Map<string, IpGuardEvaluation>()
    for (const name of proxyNames) {
      if (results[name] || skipPattern.test(name)) continue
      const host = serverByName.get(name)
      if (!host) continue
      const ip = hostToIp.get(host) || null
      if (!ip) continue

      let ev = ipEvalCache.get(ip)
      if (!ev) {
        ev = await this.evaluateIp(ip, true)
        ipEvalCache.set(ip, ev)
      }

      // If server entry IP is in CN while node name indicates an overseas proxy, mark honestly as relay/transit
      if (ev.countryCode === 'CN' && overseasHintPattern.test(name)) {
        results[name] = {
          name,
          ip,
          countryCode: 'CN',
          asn: ev.asn,
          asnOrg: ev.asnOrg,
          purityScore: null,
          riskScore: null,
          clean: true,
          isDatacenter: ev.isDatacenter,
          isLandingIp: false,
          isTransit: true,
          label: '中转',
          detail: `国内中转入口 (${ip}${ev.asnOrg ? ` · ${ev.asnOrg}` : ''})；选中此节点后再点纯净度按钮可测真实落地 IP`
        }
        continue
      }

      const purityScore = Math.max(0, Math.min(100, 100 - ev.riskScore))
      results[name] = {
        name,
        ip,
        countryCode: ev.countryCode,
        asn: ev.asn,
        asnOrg: ev.asnOrg,
        purityScore,
        riskScore: ev.riskScore,
        clean: ev.clean,
        isDatacenter: ev.isDatacenter,
        isLandingIp: false,
        isTransit: false,
        label: `${ev.countryCode ? `${ev.countryCode} ` : ''}${purityScore}%`,
        detail: `节点 IP: ${ip} | ${ev.countryCode || '?'} | AS${ev.asn || '?'} ${ev.asnOrg || ''} | 纯净度 ${purityScore}%`
      }
    }

    return results
  }

  private startTimers(): void {
    this.stopTimers()
    if (!this.config.enabled) return

    this.netTimer = setInterval(() => void this.pollNetworkInterfaces(), 1000)
    this.coreTimer = setInterval(() => void this.pollCoreHealth(), 2500)
    this.mihomoGroupTimer = setInterval(() => void this.pollMihomoGroup(), 4000)
    this.mihomoSweepTimer = setInterval(() => void this.sweepMihomoConnectionsIfBlocked(), 1500)

    if (this.config.periodicCheckSeconds >= 60) {
      this.periodicTimer = setInterval(() => {
        if (!this.manualKill && this.coreAlive) {
          void this.verifyNow('periodic')
        }
      }, this.config.periodicCheckSeconds * 1000)
    }
  }

  private stopTimers(): void {
    if (this.netTimer) clearInterval(this.netTimer)
    if (this.coreTimer) clearInterval(this.coreTimer)
    if (this.mihomoGroupTimer) clearInterval(this.mihomoGroupTimer)
    if (this.mihomoSweepTimer) clearInterval(this.mihomoSweepTimer)
    if (this.periodicTimer) clearInterval(this.periodicTimer)
    if (this.debounceTimer) clearTimeout(this.debounceTimer)
    this.netTimer =
      this.coreTimer =
      this.mihomoGroupTimer =
      this.mihomoSweepTimer =
      this.periodicTimer =
      this.debounceTimer =
        null
  }

  private isGuardedHost(hostname: string): boolean {
    if (!hostname || isLoopbackHost(hostname)) return false
    if (this.config.guardScope === 'all-network') return true
    return matchesDomainList(hostname, this.config.aiDomains)
  }

  private killActiveTunnels(): number {
    let count = 0
    for (const tunnel of this.activeTunnels) {
      count += 1
      try {
        tunnel.clientSocket.destroy()
      } catch {
        // ignore
      }
      try {
        tunnel.upstreamSocket.destroy()
      } catch {
        // ignore
      }
    }
    this.activeTunnels.clear()
    return count
  }

  private async enforceMihomoBlock(): Promise<void> {
    if (!this.config.enabled) return

    if (this.config.watchedGroup && this.config.rejectGroupOnTrip && !this.groupForcedReject) {
      try {
        const proxies = await mihomoProxies()
        const group = proxies.proxies[this.config.watchedGroup] as ControllerGroupDetail | undefined
        if (group && Array.isArray(group.all) && group.all.includes('REJECT')) {
          if (group.now && group.now !== 'REJECT') {
            this.savedGroupNode = group.now
          }
          await mihomoChangeProxy(this.config.watchedGroup, 'REJECT')
          this.groupForcedReject = true
          this.watchedGroupNow = 'REJECT'
          this.logEvent(
            'warn',
            'GROUP_REJECT',
            `已自动将策略组 [${this.config.watchedGroup}] 切换为 REJECT（原节点: ${this.savedGroupNode || '未知'}）`
          )
        }
      } catch {
        // ignore if core is temporarily down
      }
    }

    if (this.config.enforceMihomoConnections) {
      await this.killMatchingMihomoConnections()
    }
  }

  private async restoreWatchedGroupIfNeeded(): Promise<void> {
    if (!this.groupForcedReject || !this.config.watchedGroup) return
    const targetNode = this.savedGroupNode
    this.groupForcedReject = false
    if (targetNode && targetNode !== 'REJECT') {
      try {
        await mihomoChangeProxy(this.config.watchedGroup, targetNode)
        this.watchedGroupNow = targetNode
        this.logEvent(
          'info',
          'GROUP_RESTORED',
          `已将策略组 [${this.config.watchedGroup}] 恢复为原节点 [${targetNode}]`
        )
      } catch {
        // ignore
      }
    }
  }

  private async killMatchingMihomoConnections(): Promise<number> {
    try {
      const info = await mihomoGetConnections()
      const conns = info?.connections || []
      let killed = 0
      for (const conn of conns) {
        const host = conn.metadata?.host || conn.metadata?.sniffHost || ''
        const chains = conn.chains || []
        const isDirectOnly = chains.length > 0 && chains.every((c) => c === 'DIRECT')

        let shouldKill = false
        if (this.config.guardScope === 'ai-only') {
          shouldKill = matchesDomainList(host, this.config.aiDomains)
        } else {
          shouldKill = !isDirectOnly && !isLoopbackHost(host)
        }

        if (shouldKill) {
          try {
            await mihomoCloseConnection(conn.id)
            killed += 1
          } catch {
            // ignore
          }
        }
      }
      if (killed > 0) {
        this.stats.killedMihomoConnections += killed
      }
      return killed
    } catch {
      return 0
    }
  }

  private async sweepMihomoConnectionsIfBlocked(): Promise<void> {
    if (!this.config.enabled || !this.config.enforceMihomoConnections) return
    if (this.state !== 'BLOCKED' && !this.manualKill) return
    await this.killMatchingMihomoConnections()
  }

  private async trip(
    reason: string,
    opts: { type?: string; manual?: boolean } = {}
  ): Promise<void> {
    const wasAllowed = this.state === 'ALLOW'
    this.state = 'BLOCKED'
    this.blockReason = reason
    if (opts.manual) {
      this.manualKill = true
    }

    const killedLocal = this.killActiveTunnels()
    if (killedLocal > 0) {
      this.stats.killedSockets += killedLocal
    }

    this.logEvent('warn', opts.type || 'CIRCUIT_TRIP', reason)
    await this.enforceMihomoBlock()

    if ((wasAllowed || opts.manual) && this.config.notifyOnTrip) {
      void showNotification({
        title: 'IP 防护已熔断拦截',
        body: reason,
        variant: 'danger'
      })
    }
    this.emitStatus()
  }

  public async emergencyKill(reason = '用户手动触发紧急熔断'): Promise<IpGuardStatus> {
    if (!this.config.enabled) {
      throw new Error('IP 防护尚未启动，请先点击启动')
    }
    await this.trip(reason, { type: 'MANUAL_KILL', manual: true })
    return this.getStatus()
  }

  public async manualUnlock(): Promise<IpGuardStatus> {
    if (!this.coreAlive) {
      throw new Error('代理内核未运行，拒绝解锁')
    }
    if (!this.currentIpInfo?.ip) {
      throw new Error('尚未获取到有效出口 IP，请先点击「立即重检」')
    }
    this.manualKill = false
    this.state = 'ALLOW'
    this.blockReason = null
    await this.restoreWatchedGroupIfNeeded()
    this.logEvent('info', 'MANUAL_UNLOCK', `已手动解锁并放行 (${this.currentIpInfo.ip})`)
    return this.getStatus()
  }

  public async trustCurrentIpAndUnlock(note = ''): Promise<IpGuardStatus> {
    if (!this.currentIpInfo?.ip) {
      throw new Error('当前尚未获取到有效出口 IP，请先重新校验')
    }
    const entry: IpGuardTrustedIp = {
      ip: this.currentIpInfo.ip,
      note: note || `手动信任 (${this.currentIpInfo.countryCode || '?'})`,
      countryCode: this.currentIpInfo.countryCode,
      asnOrg: this.currentIpInfo.asnOrg,
      addedAt: new Date().toISOString()
    }
    const idx = this.config.trustedIps.findIndex((i) => i.ip === entry.ip)
    if (idx >= 0) {
      this.config.trustedIps[idx] = entry
    } else {
      this.config.trustedIps.push(entry)
    }
    this.saveConfig()

    this.manualKill = false
    this.currentIpInfo.trusted = true
    this.state = 'ALLOW'
    this.blockReason = null
    await this.restoreWatchedGroupIfNeeded()
    this.logEvent('info', 'TRUST_UNLOCK', `已将 ${entry.ip} 加入信任白名单并恢复放行`)
    return this.getStatus()
  }

  public removeTrustedIp(ip: string): IpGuardStatus {
    this.config.trustedIps = this.config.trustedIps.filter((i) => i.ip !== ip)
    this.saveConfig()
    if (this.currentIpInfo && this.currentIpInfo.ip === ip) {
      this.currentIpInfo.trusted = false
    }
    this.logEvent('info', 'TRUST_REMOVED', `已将 ${ip} 移出信任白名单`)
    return this.getStatus()
  }

  public clearCache(): IpGuardStatus {
    this.cache = {}
    this.saveCache()
    this.logEvent('info', 'CACHE_CLEARED', '已清空本地检测缓存')
    return this.getStatus()
  }

  private scheduleVerifyAfterFlap(flapReason: string): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer)
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null
      void this.verifyNow('flap', flapReason)
    }, this.config.debounceAfterFlapMs)
  }

  private async pollNetworkInterfaces(): Promise<void> {
    const fp = getNetworkFingerprint()
    if (fp !== this.lastNetFingerprint) {
      this.lastNetFingerprint = fp
      this.stats.flapCount += 1
      this.lastFlapAt = new Date().toISOString()
      if (this.config.failClosedOnFlap) {
        await this.trip('检测到系统网络/VPN 网卡闪断或重连，已自动熔断保护', {
          type: 'NET_FLAP'
        })
      } else {
        this.logEvent('warn', 'NET_FLAP', '检测到系统网络变化，触发出口 IP 重检')
      }
      if (!this.manualKill) {
        this.scheduleVerifyAfterFlap('网卡/VPN 状态变化')
      }
    }
  }

  private async pollCoreHealth(): Promise<void> {
    const prevAlive = this.coreAlive
    const { alive } = await this.probeKernelState()
    if (!alive) {
      if (prevAlive || this.state === 'ALLOW') {
        this.stats.flapCount += 1
        this.lastFlapAt = new Date().toISOString()
        await this.trip('Mihomo 代理内核已停止运行，立即熔断保护', {
          type: 'CORE_DOWN'
        })
      }
    } else if (!prevAlive) {
      this.logEvent('info', 'CORE_UP', 'Mihomo 代理内核已上线')
      if (!this.manualKill) {
        this.scheduleVerifyAfterFlap('代理内核恢复')
      }
    }
  }

  private async pollMihomoGroup(): Promise<void> {
    if (!this.config.watchedGroup) return
    try {
      const proxies = await mihomoProxies()
      const group = proxies.proxies[this.config.watchedGroup] as ControllerGroupDetail | undefined
      const now = group?.now || null
      if (!now) return
      if (this.groupForcedReject && now === 'REJECT') {
        this.watchedGroupNow = 'REJECT'
        return
      }
      if (this.watchedGroupNow && now !== this.watchedGroupNow && now !== 'REJECT') {
        const prev = this.watchedGroupNow
        this.watchedGroupNow = now
        this.savedGroupNode = now
        this.groupForcedReject = false
        this.stats.flapCount += 1
        this.lastFlapAt = new Date().toISOString()
        await this.trip(
          `策略组 [${this.config.watchedGroup}] 切换节点: ${prev} → ${now}，已熔断并重检 IP`,
          { type: 'NODE_SWITCH' }
        )
        if (!this.manualKill) {
          this.scheduleVerifyAfterFlap('策略组节点切换')
        }
      } else {
        this.watchedGroupNow = now
        if (now !== 'REJECT') this.savedGroupNode = now
      }
    } catch {
      // ignore if core restarting
    }
  }

  private async detectExitIp(): Promise<{ ip: string | null; error: string | null }> {
    const endpoints =
      this.config.exitIpEndpoints.length > 0
        ? this.config.exitIpEndpoints
        : ['https://www.cloudflare.com/cdn-cgi/trace', 'https://api.ipify.org?format=json']
    const errors: string[] = []
    for (const ep of endpoints) {
      try {
        const res = await this.fetchThroughVpn(ep, { timeoutMs: 8000 })
        if (res.statusCode >= 200 && res.statusCode < 300) {
          const ip = parseExitIpResponse(res.body)
          if (ip) return { ip, error: null }
          errors.push(`${ep}: 无法解析 IP`)
        } else {
          errors.push(`${ep}: HTTP ${res.statusCode}`)
        }
      } catch (err) {
        errors.push(`${ep}: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
    return { ip: null, error: errors.join('; ') }
  }

  private async fetchOnlinePurity(ip: string): Promise<IpGuardOnlineDetails> {
    const provider = this.config.purityProvider
    if (provider === 'offline-only') {
      return { provider: 'offline-only', riskScore: null }
    }

    const key = `${provider}:${ip}`
    const cached = this.cache[key]
    if (cached && Date.now() - cached.cachedAt <= this.config.cacheTtlSeconds * 1000) {
      return { ...cached.data, fromCache: true }
    }

    const existing = this.inFlight.get(key)
    if (existing) return existing

    const task = (async (): Promise<IpGuardOnlineDetails> => {
      try {
        const waitMs = this.lastExternalCallAt + this.config.minVerifyIntervalMs - Date.now()
        if (waitMs > 0) {
          await new Promise<void>((r) => {
            setTimeout(() => r(), waitMs)
          })
        }
        this.lastExternalCallAt = Date.now()

        let data: IpGuardOnlineDetails
        if (provider === 'ipapi-is') {
          const res = await this.fetchThroughVpn(
            `https://api.ipapi.is/?q=${encodeURIComponent(ip)}`,
            { timeoutMs: 10000 }
          )
          if (res.statusCode !== 200) throw new Error(`ipapi.is HTTP ${res.statusCode}`)
          const raw = JSON.parse(res.body)
          let score = 0
          const abuserScore = raw.company?.abuser_score
          if (typeof abuserScore === 'string') {
            const m = abuserScore.match(/([0-9.]+)/)
            if (m) score = Math.round(Math.min(1, parseFloat(m[1])) * 100)
          }
          if (raw.is_tor) score = Math.max(score, 95)
          if (raw.is_abuser) score = Math.max(score, 80)
          if (raw.is_proxy) score = Math.max(score, 65)
          if (raw.is_vpn) score = Math.max(score, 55)
          if (raw.is_datacenter) score = Math.max(score, 35)
          data = {
            provider,
            riskScore: score,
            isDatacenter: Boolean(raw.is_datacenter),
            isVpn: Boolean(raw.is_vpn),
            isProxy: Boolean(raw.is_proxy),
            isTor: Boolean(raw.is_tor),
            isAbuser: Boolean(raw.is_abuser),
            countryCode: raw.location?.country_code || null,
            asn: raw.asn?.asn || null,
            asnOrg: raw.asn?.org || raw.company?.name || null
          }
        } else if (provider === 'ping0-geo') {
          const res = await this.fetchThroughVpn('https://ping0.cc/geo', {
            timeoutMs: 10000,
            headers: { 'User-Agent': 'curl/8.5.0' }
          })
          if (res.statusCode !== 200) throw new Error(`ping0.cc/geo HTTP ${res.statusCode}`)
          const lines = res.body
            .trim()
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean)
          data = {
            provider,
            riskScore: null,
            geoText: lines.slice(1).join(' | '),
            asn: lines[2] ? Number(lines[2].replace(/^AS/i, '')) || null : null,
            asnOrg: lines[3] || null
          }
        } else if (provider === 'rapidapi-ping0') {
          if (!this.config.providerApiKey) throw new Error('请填写 RapidAPI Key')
          const res = await this.fetchThroughVpn(
            `https://ping0.p.rapidapi.com/ip/${encodeURIComponent(ip)}`,
            {
              timeoutMs: 10000,
              headers: {
                'x-rapidapi-key': this.config.providerApiKey,
                'x-rapidapi-host': 'ping0.p.rapidapi.com'
              }
            }
          )
          if (res.statusCode !== 200) throw new Error(`rapidapi-ping0 HTTP ${res.statusCode}`)
          const raw = JSON.parse(res.body)
          const score = Number(raw.risk ?? raw.score ?? raw.risk_score ?? 0)
          data = {
            provider,
            riskScore: Number.isFinite(score) ? score : null,
            isDatacenter: Boolean(raw.datacenter ?? raw.is_datacenter),
            isVpn: Boolean(raw.vpn ?? raw.is_vpn),
            isProxy: Boolean(raw.proxy ?? raw.is_proxy),
            isTor: Boolean(raw.tor ?? raw.is_tor)
          }
        } else if (provider === 'ipqs') {
          if (!this.config.providerApiKey) throw new Error('请填写 IPQualityScore API Key')
          const res = await this.fetchThroughVpn(
            `https://ipqualityscore.com/api/json/ip/${encodeURIComponent(this.config.providerApiKey)}/${encodeURIComponent(ip)}?strictness=1`,
            { timeoutMs: 10000 }
          )
          if (res.statusCode !== 200) throw new Error(`IPQS HTTP ${res.statusCode}`)
          const raw = JSON.parse(res.body)
          data = {
            provider,
            riskScore: Number.isFinite(raw.fraud_score) ? raw.fraud_score : null,
            isVpn: Boolean(raw.vpn),
            isProxy: Boolean(raw.proxy),
            isTor: Boolean(raw.tor),
            isAbuser: Boolean(raw.recent_abuse),
            countryCode: raw.country_code || null,
            asn: raw.ASN || null,
            asnOrg: raw.ISP || raw.organization || null
          }
        } else if (provider === 'abuseipdb') {
          if (!this.config.providerApiKey) throw new Error('请填写 AbuseIPDB API Key')
          const res = await this.fetchThroughVpn(
            `https://api.abuseipdb.com/api/v2/check?ipAddress=${encodeURIComponent(ip)}&maxAgeInDays=90`,
            {
              timeoutMs: 10000,
              headers: { Key: this.config.providerApiKey, Accept: 'application/json' }
            }
          )
          if (res.statusCode !== 200) throw new Error(`AbuseIPDB HTTP ${res.statusCode}`)
          const raw = JSON.parse(res.body).data || {}
          data = {
            provider,
            riskScore: Number.isFinite(raw.abuseConfidenceScore) ? raw.abuseConfidenceScore : null,
            isTor: Boolean(raw.isTor),
            isAbuser: (raw.abuseConfidenceScore || 0) >= 25,
            countryCode: raw.countryCode || null,
            asnOrg: raw.isp || null
          }
        } else if (provider === 'custom-json') {
          if (!this.config.customProviderUrl) throw new Error('请填写自定义检测 API 地址')
          const url = this.config.customProviderUrl.replace('{ip}', encodeURIComponent(ip))
          const headers: Record<string, string> = this.config.providerApiKey
            ? { Authorization: `Bearer ${this.config.providerApiKey}` }
            : {}
          const res = await this.fetchThroughVpn(url, { timeoutMs: 10000, headers })
          if (res.statusCode !== 200) throw new Error(`Custom API HTTP ${res.statusCode}`)
          const raw = JSON.parse(res.body)
          const score = Number(raw.riskScore ?? raw.risk_score ?? raw.fraud_score ?? raw.score)
          data = {
            provider,
            riskScore: Number.isFinite(score) ? score : null,
            isDatacenter: Boolean(raw.isDatacenter ?? raw.is_datacenter),
            isVpn: Boolean(raw.isVpn ?? raw.is_vpn),
            isProxy: Boolean(raw.isProxy ?? raw.is_proxy),
            countryCode: raw.countryCode || raw.country_code || null,
            asn: raw.asn || null,
            asnOrg: raw.asnOrg || raw.org || null
          }
        } else {
          throw new Error(`未知检测源: ${provider}`)
        }

        this.cache[key] = { cachedAt: Date.now(), data }
        this.saveCache()
        return { ...data, fromCache: false }
      } finally {
        this.inFlight.delete(key)
      }
    })()

    this.inFlight.set(key, task)
    return task
  }

  public async evaluateIp(ip: string, skipOnline = false): Promise<IpGuardEvaluation> {
    if (!this.initialized) {
      this.loadPersistence()
      this.initGeoLookup()
      this.initialized = true
    }

    const offline = this.geoLookup
      ? this.geoLookup.lookup(ip)
      : { ip, countryCode: null, countryName: null, tags: [], asn: null, asnOrg: null }

    let online: IpGuardOnlineDetails | null = null
    let onlineError: string | null = null
    if (!skipOnline && this.config.purityProvider !== 'offline-only') {
      try {
        online = await this.fetchOnlinePurity(ip)
      } catch (err) {
        onlineError = err instanceof Error ? err.message : String(err)
      }
    }

    const countryCode = (offline.countryCode || online?.countryCode || '').toUpperCase() || null
    const asn = offline.asn || online?.asn || null
    const asnOrg = offline.asnOrg || online?.asnOrg || null
    const trusted = this.config.trustedIps.some((i) => i.ip === ip)
    const dcHeuristic = isDatacenterOrg(asnOrg)
    const isDatacenter =
      online && online.isDatacenter !== null && online.isDatacenter !== undefined
        ? Boolean(online.isDatacenter)
        : dcHeuristic

    const riskScore =
      online && typeof online.riskScore === 'number' ? online.riskScore : dcHeuristic ? 35 : 10

    const violations: string[] = []
    if (this.config.lockToTrustedIps && !trusted) {
      violations.push('IP 不在信任白名单中（已启用严格白名单锁定）')
    }
    if (countryCode) {
      const blocked = this.config.blockedCountries.map((c) => c.toUpperCase())
      if (blocked.includes(countryCode)) {
        violations.push(`出口国家/地区 ${countryCode} 在禁止列表中`)
      }
      if (this.config.allowedCountries.length > 0) {
        const allowed = this.config.allowedCountries.map((c) => c.toUpperCase())
        if (!allowed.includes(countryCode)) {
          violations.push(`出口国家/地区 ${countryCode} 不在允许列表 (${allowed.join(', ')}) 中`)
        }
      }
    }
    if (asn && this.config.blockedAsns.includes(Number(asn))) {
      violations.push(`ASN AS${asn} 在禁止列表中`)
    }
    if (this.config.rejectDatacenterAsn && isDatacenter && !trusted) {
      violations.push(`检测到机房/IDC 特征 (${asnOrg || 'Datacenter'})`)
    }
    if (online?.isTor) {
      violations.push('检测到 Tor 出口节点')
    }
    if (riskScore > this.config.maxRiskScore && !trusted) {
      violations.push(`风控评分 ${riskScore} 高于阈值 ${this.config.maxRiskScore}`)
    }

    return {
      ip,
      clean: violations.length === 0,
      trusted,
      violations,
      countryCode,
      countryName: offline.countryName,
      tags: offline.tags,
      asn,
      asnOrg,
      isDatacenter,
      riskScore,
      riskScoreSource:
        online && typeof online.riskScore === 'number' ? online.provider : 'offline-heuristic',
      fromCache: Boolean(online?.fromCache),
      online,
      onlineError,
      checkedAt: new Date().toISOString()
    }
  }

  public async verifyNow(
    trigger: 'startup' | 'manual' | 'flap' | 'periodic' = 'manual',
    flapReason?: string
  ): Promise<IpGuardStatus> {
    if (!this.config.enabled) return this.getStatus()
    if (this.verifying) return this.getStatus()
    this.verifying = true
    this.stats.verifyCount += 1

    try {
      const kernel = await this.probeKernelState()
      if (!kernel.alive) {
        await this.trip('Mihomo 代理内核未运行，请先以管理员身份启动内核后再校验', {
          type: 'CORE_OFFLINE'
        })
        return this.getStatus()
      }

      if (this.state !== 'BLOCKED') {
        this.state = 'VERIFYING'
        this.blockReason = '正在通过代理校验出口 IP 纯净度...'
        this.emitStatus()
      }

      const detected = await this.detectExitIp()
      if (!detected.ip) {
        await this.trip(`无法获取 VPN 出口 IP，保持熔断 (${detected.error})`, {
          type: 'VERIFY_FAILED'
        })
        return this.getStatus()
      }

      const prevIp = this.currentIpInfo?.ip || null
      const ipChanged = Boolean(prevIp && prevIp !== detected.ip)
      if (ipChanged) this.previousIp = prevIp

      const evaluation = await this.evaluateIp(detected.ip)
      this.currentIpInfo = evaluation

      if (this.manualKill && trigger !== 'manual') {
        this.state = 'BLOCKED'
        this.blockReason = '处于手动紧急熔断状态，等待手动解锁'
        this.emitStatus()
        return this.getStatus()
      }

      if (!evaluation.clean) {
        await this.trip(
          `出口 IP ${evaluation.ip} 未通过校验: ${evaluation.violations.join('；')}`,
          {
            type: 'IP_REJECTED'
          }
        )
        return this.getStatus()
      }

      const isRiskyTransition = trigger === 'flap' || ipChanged
      if (isRiskyTransition && this.config.requireManualUnlockOnFlap) {
        if (this.config.autoUnlockIfTrustedIp && evaluation.trusted) {
          this.manualKill = false
          this.state = 'ALLOW'
          this.blockReason = null
          await this.restoreWatchedGroupIfNeeded()
          this.logEvent(
            'info',
            'AUTO_UNLOCK_TRUSTED',
            `重连后命中白名单 IP ${evaluation.ip} (${evaluation.countryCode || '?'})，已自动放行`
          )
        } else if (this.config.autoUnlockIfClean && !ipChanged) {
          this.manualKill = false
          this.state = 'ALLOW'
          this.blockReason = null
          await this.restoreWatchedGroupIfNeeded()
          this.logEvent(
            'info',
            'AUTO_UNLOCK_CLEAN',
            `重连后 IP 未变且校验干净 (${evaluation.ip})，自动放行`
          )
        } else {
          await this.trip(
            ipChanged
              ? `出口 IP 已变更 (${prevIp} → ${evaluation.ip} [${evaluation.countryCode || '?'}])，已锁定保护，请确认后手动解锁`
              : `VPN 重连完成 (${flapReason || '网络抖动'})，当前 IP ${evaluation.ip} 不在白名单中，请确认后手动解锁`,
            { type: 'RECONNECT_LOCK' }
          )
        }
        return this.getStatus()
      }

      this.manualKill = false
      this.state = 'ALLOW'
      this.blockReason = null
      await this.restoreWatchedGroupIfNeeded()
      this.logEvent(
        'info',
        'VERIFY_PASS',
        `出口 IP ${evaluation.ip} (${evaluation.countryCode || '?'} / ${evaluation.asnOrg || 'Unknown'} / 风险分 ${evaluation.riskScore}) 校验通过，已放行`
      )
      return this.getStatus()
    } catch (err) {
      await this.trip(
        `IP 校验异常，保持熔断: ${err instanceof Error ? err.message : String(err)}`,
        { type: 'VERIFY_ERROR' }
      )
      return this.getStatus()
    } finally {
      this.verifying = false
    }
  }

  // ---- Optional Local Fail-Closed Guard Proxy (off by default) ----

  private logBlocked(host: string, reason: string): void {
    this.stats.blockedRequests += 1
    const now = Date.now()
    if (now - this.lastBlockLogAt > 2000) {
      this.lastBlockLogAt = now
      this.logEvent('warn', 'REQUEST_BLOCKED', `已拦截发往 ${host} 的请求: ${reason}`)
    }
  }

  private async handleProxyConnect(
    req: http.IncomingMessage,
    clientSocket: net.Socket,
    head: Buffer
  ): Promise<void> {
    const [targetHost = '', rawPort = '443'] = (req.url || '').split(':')
    const targetPort = Number(rawPort || 443)
    const guarded = this.isGuardedHost(targetHost)
    const status = this.getStatus()

    if (guarded && !status.allowed) {
      const reason = status.blockReason || 'IP Guard 已熔断'
      this.logBlocked(`${targetHost}:${targetPort}`, reason)
      clientSocket.write(
        'HTTP/1.1 503 Service Unavailable\r\n' +
          'Content-Type: text/plain; charset=utf-8\r\n' +
          'X-IP-Guard-Blocked: true\r\n' +
          'Connection: close\r\n\r\n' +
          `[Sparkle IP Guard] Blocked: ${reason}\r\n`
      )
      clientSocket.destroy()
      return
    }

    if (!this.internalProxyUrl) {
      clientSocket.write('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n')
      clientSocket.destroy()
      return
    }

    try {
      const { socket: upstreamSocket, head: upstreamHead } = await openProxyTunnel(
        this.internalProxyUrl,
        targetHost,
        targetPort,
        10000
      )
      if (guarded && !this.getStatus().allowed) {
        upstreamSocket.destroy()
        clientSocket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n')
        clientSocket.destroy()
        this.logBlocked(`${targetHost}:${targetPort}`, this.blockReason || 'Tripped')
        return
      }

      this.stats.allowedRequests += 1
      const tunnel: GuardTunnel = { clientSocket, upstreamSocket, host: targetHost }
      if (guarded) this.activeTunnels.add(tunnel)

      const cleanup = (): void => {
        if (guarded) this.activeTunnels.delete(tunnel)
        if (!clientSocket.destroyed) clientSocket.destroy()
        if (!upstreamSocket.destroyed) upstreamSocket.destroy()
      }
      clientSocket.on('error', cleanup)
      upstreamSocket.on('error', cleanup)
      clientSocket.on('close', cleanup)
      upstreamSocket.on('close', cleanup)

      clientSocket.write(
        'HTTP/1.1 200 Connection Established\r\nProxy-Agent: Sparkle-IP-Guard\r\n\r\n'
      )
      if (upstreamHead && upstreamHead.length > 0) clientSocket.write(upstreamHead)
      if (head && head.length > 0) upstreamSocket.write(head)

      upstreamSocket.pipe(clientSocket)
      clientSocket.pipe(upstreamSocket)
    } catch (err) {
      if (guarded) {
        this.logBlocked(
          `${targetHost}:${targetPort}`,
          `代理通道失败: ${err instanceof Error ? err.message : String(err)}`
        )
      }
      if (!clientSocket.destroyed) {
        clientSocket.write('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n')
        clientSocket.destroy()
      }
    }
  }

  private handleProxyHttp(req: http.IncomingMessage, res: http.ServerResponse): void {
    let targetUrl: URL
    try {
      targetUrl = new URL(
        req.url?.startsWith('http') ? req.url : `http://${req.headers.host}${req.url || '/'}`
      )
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'Invalid proxy request URL' }))
      return
    }

    const guarded = this.isGuardedHost(targetUrl.hostname)
    const status = this.getStatus()
    if (guarded && !status.allowed) {
      const reason = status.blockReason || 'IP Guard 已熔断'
      this.logBlocked(targetUrl.host, reason)
      res.writeHead(503, {
        'Content-Type': 'application/json; charset=utf-8',
        'X-IP-Guard-Blocked': 'true'
      })
      res.end(JSON.stringify({ blocked: true, reason, state: status.state }))
      return
    }

    if (!this.internalProxyUrl) {
      res.writeHead(502, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'Mihomo mixed-port is not enabled' }))
      return
    }

    const proxy = parseProxyUrl(this.internalProxyUrl)
    const headers = { ...req.headers }
    if (proxy.auth) headers['proxy-authorization'] = `Basic ${proxy.auth}`

    this.stats.allowedRequests += 1
    const proxyReq = http.request(
      {
        host: proxy.host,
        port: proxy.port,
        method: req.method,
        path: targetUrl.href,
        headers
      },
      (proxyRes) => {
        res.writeHead(proxyRes.statusCode || 502, proxyRes.headers)
        proxyRes.pipe(res)
      }
    )
    proxyReq.on('error', (err) => {
      if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: err.message }))
    })
    req.pipe(proxyReq)
  }

  private startLocalProxy(): Promise<void> {
    if (this.proxyServer) return Promise.resolve()
    return new Promise((resolve) => {
      const srv = http.createServer((req, res) => this.handleProxyHttp(req, res))
      srv.on('connect', (req, sock, head) => {
        void this.handleProxyConnect(req, sock as net.Socket, head)
      })
      srv.once('error', (err) => {
        this.logEvent('warn', 'PROXY_BIND_ERROR', `本地隔离代理启动失败: ${err.message}`)
        resolve()
      })
      srv.listen(this.config.proxyPort, this.config.proxyHost, () => {
        this.proxyServer = srv
        resolve()
      })
    })
  }

  private stopLocalProxy(): Promise<void> {
    this.killActiveTunnels()
    return new Promise((resolve) => {
      if (!this.proxyServer) {
        resolve()
        return
      }
      const srv = this.proxyServer
      this.proxyServer = null
      srv.close(() => resolve())
    })
  }
}

export const ipGuardService = new IpGuardService()

export async function startIpGuard(): Promise<void> {
  await ipGuardService.start()
}

export async function stopIpGuard(): Promise<void> {
  await ipGuardService.stop()
}
