type IpGuardScope = 'ai-only' | 'all-network'

type IpGuardState = 'DISABLED' | 'VERIFYING' | 'ALLOW' | 'BLOCKED'

type IpGuardPurityProvider =
  | 'offline-only'
  | 'ipapi-is'
  | 'ping0-geo'
  | 'rapidapi-ping0'
  | 'ipqs'
  | 'abuseipdb'
  | 'custom-json'

interface IpGuardNodePurity {
  name: string
  ip: string | null
  countryCode: string | null
  asn: number | null
  asnOrg: string | null
  purityScore: number | null // 0-100 (higher is cleaner; null for transit-only entry)
  riskScore: number | null
  clean: boolean
  isDatacenter: boolean
  isLandingIp: boolean
  isTransit: boolean
  label: string
  detail: string
}

interface IpGuardTrustedIp {
  ip: string
  note: string
  countryCode: string | null
  asnOrg: string | null
  addedAt: string
}

interface IpGuardConfig {
  enabled: boolean
  guardScope: IpGuardScope
  aiDomains: string[]

  // Native Mihomo kernel enforcement (works in TUN & System Proxy without extra port)
  enforceMihomoConnections: boolean
  watchedGroup: string
  rejectGroupOnTrip: boolean

  // Optional local CLI proxy (off by default)
  enableLocalProxy: boolean
  proxyHost: string
  proxyPort: number

  // Fail-closed & unlock policies
  failClosedOnFlap: boolean
  requireManualUnlockOnFlap: boolean
  autoUnlockIfTrustedIp: boolean
  autoUnlockIfClean: boolean
  lockToTrustedIps: boolean
  notifyOnTrip: boolean

  // Country, ASN & purity thresholds
  allowedCountries: string[]
  blockedCountries: string[]
  blockedAsns: number[]
  rejectDatacenterAsn: boolean
  maxRiskScore: number

  // Online purity provider & caching
  purityProvider: IpGuardPurityProvider
  providerApiKey: string
  customProviderUrl: string
  exitIpEndpoints: string[]
  cacheTtlSeconds: number
  minVerifyIntervalMs: number
  periodicCheckSeconds: number
  debounceAfterFlapMs: number

  trustedIps: IpGuardTrustedIp[]
}

interface IpGuardOnlineDetails {
  provider: string
  riskScore: number | null
  isDatacenter?: boolean | null
  isVpn?: boolean | null
  isProxy?: boolean | null
  isTor?: boolean | null
  isAbuser?: boolean | null
  countryCode?: string | null
  asn?: number | null
  asnOrg?: string | null
  geoText?: string
  fromCache?: boolean
}

interface IpGuardEvaluation {
  ip: string
  clean: boolean
  trusted: boolean
  violations: string[]
  countryCode: string | null
  countryName: string | null
  tags: string[]
  asn: number | null
  asnOrg: string | null
  isDatacenter: boolean
  riskScore: number
  riskScoreSource: string
  fromCache: boolean
  online: IpGuardOnlineDetails | null
  onlineError: string | null
  checkedAt: string
}

interface IpGuardEvent {
  ts: string
  level: 'info' | 'warn'
  type: string
  message: string
}

interface IpGuardStats {
  startedAt: string
  flapCount: number
  verifyCount: number
  blockedRequests: number
  allowedRequests: number
  killedSockets: number
  killedMihomoConnections: number
}

interface IpGuardStatus {
  enabled: boolean
  state: IpGuardState
  allowed: boolean
  manualKill: boolean
  blockReason: string | null
  coreAlive: boolean
  tunEnabled: boolean
  guardScope: IpGuardScope
  localProxyRunning: boolean
  proxyListen: string
  watchedGroup: string
  watchedGroupNow: string | null
  groupForcedReject: boolean
  mmdbReady: {
    meta: boolean
    country: boolean
    asn: boolean
  }
  currentIp: IpGuardEvaluation | null
  previousIp: string | null
  lastFlapAt: string | null
  activeTunnels: number
  stats: IpGuardStats
  events: IpGuardEvent[]
}
