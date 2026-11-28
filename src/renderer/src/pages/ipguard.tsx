import { Button, Card, Input, Switch, Tabs } from '@heroui/react'
import BasePage from '@renderer/components/base/base-page'
import SettingCard from '@renderer/components/base/base-setting-card'
import SettingItem from '@renderer/components/base/base-setting-item'
import {
  ipGuardClearCache,
  ipGuardEmergencyKill,
  ipGuardGetConfig,
  ipGuardGetStatus,
  ipGuardRemoveTrustedIp,
  ipGuardToggle,
  ipGuardTrustUnlock,
  ipGuardUnlock,
  ipGuardUpdateConfig,
  ipGuardVerifyNow,
  mihomoGroups
} from '@renderer/utils/ipc'
import { notify } from '@renderer/utils/notification'
import React, { Key, useEffect, useState } from 'react'
import {
  LuLockOpen,
  LuPower,
  LuRefreshCw,
  LuShieldAlert,
  LuShieldCheck,
  LuShieldOff,
  LuTrash2
} from 'react-icons/lu'
import useSWR from 'swr'

const PROVIDER_OPTIONS: { id: IpGuardPurityProvider; label: string }[] = [
  { id: 'offline-only', label: '本地离线 MMDB（国家 / ASN）' },
  { id: 'ipapi-is', label: 'ipapi.is' },
  { id: 'ping0-geo', label: 'ping0.cc/geo' },
  { id: 'rapidapi-ping0', label: 'RapidAPI ping0.xyz' },
  { id: 'ipqs', label: 'IPQualityScore' },
  { id: 'abuseipdb', label: 'AbuseIPDB' },
  { id: 'custom-json', label: '自定义 JSON API' }
]

const IpGuard: React.FC = () => {
  const { data: status, mutate: mutateStatus } = useSWR('ipGuardStatus', ipGuardGetStatus, {
    refreshInterval: 3000,
    shouldRetryOnError: false
  })
  const { data: config, mutate: mutateConfig } = useSWR('ipGuardConfig', ipGuardGetConfig, {
    shouldRetryOnError: false
  })
  const { data: groups = [] } = useSWR('mihomoGroups-ipguard', mihomoGroups, {
    shouldRetryOnError: false
  })

  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState<IpGuardConfig | null>(null)
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    if (config && !dirty) {
      setDraft(config)
    }
  }, [config, dirty])

  useEffect(() => {
    const handler = (_e: unknown, next: IpGuardStatus): void => {
      void mutateStatus(next, false)
    }
    window.electron.ipcRenderer.on('ipguard-status', handler)
    return (): void => {
      window.electron.ipcRenderer.removeListener('ipguard-status', handler)
    }
  }, [mutateStatus])

  const patchDraft = <K extends keyof IpGuardConfig>(key: K, value: IpGuardConfig[K]): void => {
    if (!draft) return
    setDraft({ ...draft, [key]: value })
    setDirty(true)
  }

  const runAction = async (fn: () => Promise<IpGuardStatus>, successMsg: string): Promise<void> => {
    setBusy(true)
    try {
      const next = await fn()
      await mutateStatus(next, false)
      await mutateConfig()
      notify(successMsg)
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e), { variant: 'danger' })
    } finally {
      setBusy(false)
    }
  }

  const onClickToggle = async (): Promise<void> => {
    const nextEnabled = !(status?.enabled ?? draft?.enabled ?? false)
    await runAction(
      () => ipGuardToggle(nextEnabled),
      nextEnabled ? 'IP 防护已启动' : 'IP 防护已取消停止'
    )
    setDirty(false)
  }

  const saveDraft = async (): Promise<void> => {
    if (!draft) return
    setBusy(true)
    try {
      const next = await ipGuardUpdateConfig(draft)
      await mutateStatus(next, false)
      await mutateConfig()
      setDirty(false)
      notify('配置已保存')
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e), { variant: 'danger' })
    } finally {
      setBusy(false)
    }
  }

  const isEnabled = Boolean(status?.enabled)
  const isBlocked = isEnabled && status?.state === 'BLOCKED'
  const isAllowed = isEnabled && Boolean(status?.allowed)
  const currentIp = status?.currentIp

  const selectableGroups = groups.filter((g) => g.type === 'Selector')

  return (
    <BasePage
      title="IP 防护（Codex & Claude 熔断）"
      contentClassName="no-scrollbar"
      header={
        <div className="flex items-center gap-2 app-nodrag">
          {dirty && (
            <Button
              size="sm"
              variant="primary"
              data-color="primary"
              isDisabled={busy}
              onPress={() => void saveDraft()}
            >
              保存配置
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            data-color="default"
            isIconOnly
            isDisabled={busy || !isEnabled}
            onPress={() => void runAction(() => ipGuardVerifyNow(), '出口 IP 重检完成')}
            aria-label="立即重检"
          >
            <LuRefreshCw className={`text-lg ${busy ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      }
    >
      <div className="p-2 flex flex-col gap-2">
        {/* Status Banner & Click-to-Start / Click-Again-to-Stop */}
        <Card
          className={`w-full border ${
            !isEnabled
              ? 'border-default-200'
              : isBlocked
                ? 'border-danger/60 bg-danger/10'
                : isAllowed
                  ? 'border-success/50 bg-success/10'
                  : 'border-warning/50 bg-warning/10'
          }`}
        >
          <Card.Content className="p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {!isEnabled ? (
                  <LuShieldOff className="text-3xl text-default-500" />
                ) : isBlocked ? (
                  <LuShieldAlert className="text-3xl text-danger" />
                ) : (
                  <LuShieldCheck className="text-3xl text-success" />
                )}
                <div>
                  <div className="text-base font-bold">
                    {!isEnabled
                      ? 'IP 防护待机中（点击启动，再次点击取消）'
                      : isBlocked
                        ? '已熔断保护 · 拦截不安全连接'
                        : isAllowed
                          ? '安全放行中 · 出口 IP 校验通过'
                          : '正在验证 VPN 出口 IP...'}
                  </div>
                  <div className="text-xs text-foreground/70 mt-0.5">
                    {!isEnabled
                      ? '未启动前不会拦截任何连接；点击右侧按钮或侧边栏开关即可启停'
                      : isAllowed
                        ? `当前模式：${status?.guardScope === 'all-network' ? '全网络纯净度监听' : '仅保护 Codex / Claude AI 域名'}${status?.tunEnabled ? ' · TUN 已联动' : ''}`
                        : status?.blockReason || '连接已阻断'}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant={isEnabled ? 'secondary' : 'primary'}
                  data-color={isEnabled ? 'default' : 'primary'}
                  isDisabled={busy}
                  onPress={() => void onClickToggle()}
                >
                  <LuPower className="text-sm mr-1" />
                  {isEnabled ? '取消防护' : '启动 IP 防护'}
                </Button>
                {isEnabled && (
                  <>
                    <Button
                      size="sm"
                      variant="danger"
                      isDisabled={busy}
                      onPress={() => void runAction(() => ipGuardEmergencyKill(), '已触发紧急熔断')}
                    >
                      紧急熔断
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      data-color="primary"
                      isDisabled={busy}
                      onPress={() => void runAction(() => ipGuardVerifyNow(), '出口 IP 校验完成')}
                    >
                      立即重检
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      isDisabled={busy || !currentIp?.ip}
                      onPress={() =>
                        void runAction(() => ipGuardTrustUnlock(), '已将当前 IP 加入白名单并解锁')
                      }
                    >
                      信任当前 IP 并解锁
                    </Button>
                    {isBlocked && (
                      <Button
                        size="sm"
                        variant="ghost"
                        isDisabled={busy || !currentIp?.ip}
                        onPress={() => void runAction(() => ipGuardUnlock(), '已手动解锁')}
                      >
                        <LuLockOpen className="text-sm mr-1" />
                        仅本次解锁
                      </Button>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Live Telemetry Grid */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 pt-1">
              <div className="rounded-lg bg-content2/60 p-2.5">
                <div className="text-xs text-foreground/60">当前出口 IP</div>
                <div className="text-sm font-bold mt-0.5 truncate">{currentIp?.ip || '--'}</div>
                <div className="text-xs text-foreground/60 truncate">
                  {currentIp
                    ? `${currentIp.countryCode || '?'} · AS${currentIp.asn || '?'} ${currentIp.asnOrg || ''}`
                    : isEnabled
                      ? '等待检测'
                      : '未启动'}
                </div>
              </div>
              <div className="rounded-lg bg-content2/60 p-2.5">
                <div className="text-xs text-foreground/60">纯净度 / 风险分</div>
                <div className="text-sm font-bold mt-0.5">
                  {currentIp ? `${currentIp.riskScore} / 100` : '--'}
                </div>
                <div className="text-xs text-foreground/60 truncate">
                  {currentIp
                    ? `${currentIp.riskScoreSource}${currentIp.trusted ? ' · 白名单' : ''}`
                    : '--'}
                </div>
              </div>
              <div className="rounded-lg bg-content2/60 p-2.5">
                <div className="text-xs text-foreground/60">内核联动状态</div>
                <div className="text-sm font-bold mt-0.5 truncate">
                  {!isEnabled ? '已停止' : status?.coreAlive ? 'Mihomo 已联动' : '内核未运行'}
                </div>
                <div className="text-xs text-foreground/60 truncate">
                  {status?.tunEnabled ? 'TUN 模式生效' : '规则代理模式'}
                  {status?.groupForcedReject ? ' · 策略组已 REJECT' : ''}
                </div>
              </div>
              <div className="rounded-lg bg-content2/60 p-2.5">
                <div className="text-xs text-foreground/60">实时保护统计</div>
                <div className="text-sm font-bold mt-0.5">
                  拦截 {status?.stats.blockedRequests ?? 0} / 强断{' '}
                  {(status?.stats.killedSockets ?? 0) +
                    (status?.stats.killedMihomoConnections ?? 0)}
                </div>
                <div className="text-xs text-foreground/60 truncate">
                  网络抖动 {status?.stats.flapCount ?? 0} 次 · 校验 {status?.stats.verifyCount ?? 0}{' '}
                  次
                </div>
              </div>
            </div>
          </Card.Content>
        </Card>

        {/* Core Protection Settings */}
        {draft && (
          <SettingCard header="防护与熔断策略">
            <SettingItem compatKey="legacy" title="监听保护范围" divider>
              <Tabs
                selectedKey={draft.guardScope}
                onSelectionChange={(k: Key) => patchDraft('guardScope', k as IpGuardScope)}
                data-color="primary"
                data-size="sm"
                data-full-width={false}
              >
                <Tabs.ListContainer>
                  <Tabs.List aria-label="监听保护范围">
                    <Tabs.Tab key="ai-only" id="ai-only">
                      仅 Codex / Claude
                      <Tabs.Indicator />
                    </Tabs.Tab>
                    <Tabs.Tab key="all-network" id="all-network">
                      全网络纯净度监听
                      <Tabs.Indicator />
                    </Tabs.Tab>
                  </Tabs.List>
                </Tabs.ListContainer>
              </Tabs>
            </SettingItem>

            <SettingItem compatKey="legacy" title="Mihomo 内核直连强断（支持 TUN 模式）" divider>
              <Switch
                size="sm"
                isSelected={draft.enforceMihomoConnections}
                onChange={(v) => patchDraft('enforceMihomoConnections', v)}
                aria-label="Mihomo 内核强断"
              >
                <Switch.Content>
                  <Switch.Control>
                    <Switch.Thumb />
                  </Switch.Control>
                </Switch.Content>
              </Switch>
            </SettingItem>

            <SettingItem compatKey="legacy" title="监听的 AI 策略组（熔断时自动切 REJECT）" divider>
              <div className="flex items-center gap-2">
                <select
                  value={draft.watchedGroup}
                  onChange={(e) => patchDraft('watchedGroup', e.target.value)}
                  className="h-8 rounded-lg bg-content2 px-2 text-xs border border-default-200 outline-none"
                >
                  <option value="">不绑定策略组</option>
                  {selectableGroups.map((g) => (
                    <option key={g.name} value={g.name}>
                      {g.name} ({g.now})
                    </option>
                  ))}
                </select>
                <Switch
                  size="sm"
                  isSelected={draft.rejectGroupOnTrip}
                  onChange={(v) => patchDraft('rejectGroupOnTrip', v)}
                  aria-label="熔断切 REJECT"
                >
                  <Switch.Content>
                    <Switch.Control>
                      <Switch.Thumb />
                    </Switch.Control>
                  </Switch.Content>
                </Switch>
              </div>
            </SettingItem>

            <SettingItem compatKey="legacy" title="断线/重连瞬间立即熔断" divider>
              <Switch
                size="sm"
                isSelected={draft.failClosedOnFlap}
                onChange={(v) => patchDraft('failClosedOnFlap', v)}
                aria-label="断线重连立即熔断"
              >
                <Switch.Content>
                  <Switch.Control>
                    <Switch.Thumb />
                  </Switch.Control>
                </Switch.Content>
              </Switch>
            </SettingItem>

            <SettingItem compatKey="legacy" title="重连后需手动确认解锁（白名单除外）" divider>
              <Switch
                size="sm"
                isSelected={draft.requireManualUnlockOnFlap}
                onChange={(v) => patchDraft('requireManualUnlockOnFlap', v)}
                aria-label="重连后需手动确认"
              >
                <Switch.Content>
                  <Switch.Control>
                    <Switch.Thumb />
                  </Switch.Control>
                </Switch.Content>
              </Switch>
            </SettingItem>

            <SettingItem compatKey="legacy" title="重连命中白名单 IP 时自动放行" divider>
              <Switch
                size="sm"
                isSelected={draft.autoUnlockIfTrustedIp}
                onChange={(v) => patchDraft('autoUnlockIfTrustedIp', v)}
                aria-label="白名单自动放行"
              >
                <Switch.Content>
                  <Switch.Control>
                    <Switch.Thumb />
                  </Switch.Control>
                </Switch.Content>
              </Switch>
            </SettingItem>

            <SettingItem compatKey="legacy" title="严格白名单锁定（仅放行白名单内 IP）" divider>
              <Switch
                size="sm"
                isSelected={draft.lockToTrustedIps}
                onChange={(v) => patchDraft('lockToTrustedIps', v)}
                aria-label="严格白名单锁定"
              >
                <Switch.Content>
                  <Switch.Control>
                    <Switch.Thumb />
                  </Switch.Control>
                </Switch.Content>
              </Switch>
            </SettingItem>

            <SettingItem compatKey="legacy" title="拦截机房 / IDC ASN 特征">
              <Switch
                size="sm"
                isSelected={draft.rejectDatacenterAsn}
                onChange={(v) => patchDraft('rejectDatacenterAsn', v)}
                aria-label="拦截机房 ASN"
              >
                <Switch.Content>
                  <Switch.Control>
                    <Switch.Thumb />
                  </Switch.Control>
                </Switch.Content>
              </Switch>
            </SettingItem>
          </SettingCard>
        )}

        {/* Purity Settings */}
        {draft && (
          <SettingCard header="IP 纯净度检测配置">
            <SettingItem compatKey="legacy" title="检测数据源" divider>
              <select
                value={draft.purityProvider}
                onChange={(e) =>
                  patchDraft('purityProvider', e.target.value as IpGuardPurityProvider)
                }
                className="h-8 rounded-lg bg-content2 px-2 text-xs border border-default-200 outline-none max-w-64"
              >
                {PROVIDER_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </SettingItem>

            {['rapidapi-ping0', 'ipqs', 'abuseipdb', 'custom-json'].includes(
              draft.purityProvider
            ) && (
              <SettingItem compatKey="legacy" title="API Key" divider>
                <Input
                  type="password"
                  value={draft.providerApiKey}
                  onChange={(e) => patchDraft('providerApiKey', e.target.value)}
                  placeholder="填写对应服务商 API Key"
                  className="w-60"
                />
              </SettingItem>
            )}

            {draft.purityProvider === 'custom-json' && (
              <SettingItem compatKey="legacy" title="自定义 API URL ({ip})" divider>
                <Input
                  value={draft.customProviderUrl}
                  onChange={(e) => patchDraft('customProviderUrl', e.target.value)}
                  placeholder="https://example.com/ip?q={ip}"
                  className="w-64"
                />
              </SettingItem>
            )}

            <SettingItem compatKey="legacy" title="允许最高风控评分 (0-100)" divider>
              <Input
                type="number"
                value={String(draft.maxRiskScore)}
                onChange={(e) => patchDraft('maxRiskScore', Number(e.target.value) || 50)}
                className="w-24"
              />
            </SettingItem>

            <SettingItem compatKey="legacy" title="允许出口国家（逗号分隔，留空不限）" divider>
              <Input
                value={draft.allowedCountries.join(',')}
                onChange={(e) =>
                  patchDraft(
                    'allowedCountries',
                    e.target.value
                      .split(',')
                      .map((s) => s.trim().toUpperCase())
                      .filter(Boolean)
                  )
                }
                placeholder="例如: US,JP,SG"
                className="w-56"
              />
            </SettingItem>

            <SettingItem compatKey="legacy" title="禁止出口国家（逗号分隔）" divider>
              <Input
                value={draft.blockedCountries.join(',')}
                onChange={(e) =>
                  patchDraft(
                    'blockedCountries',
                    e.target.value
                      .split(',')
                      .map((s) => s.trim().toUpperCase())
                      .filter(Boolean)
                  )
                }
                className="w-56"
              />
            </SettingItem>

            <SettingItem compatKey="legacy" title="定时巡检间隔（秒，0=仅事件触发，≥60）" divider>
              <Input
                type="number"
                value={String(draft.periodicCheckSeconds)}
                onChange={(e) => patchDraft('periodicCheckSeconds', Number(e.target.value) || 0)}
                className="w-24"
              />
            </SettingItem>

            <SettingItem compatKey="legacy" title="本地离线库与缓存">
              <div className="flex items-center gap-2 text-xs text-foreground/70">
                <span>
                  MetaDB:{status?.mmdbReady.meta ? '✓' : '×'} / ASN:
                  {status?.mmdbReady.asn ? '✓' : '×'}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onPress={() => void runAction(() => ipGuardClearCache(), '已清空本地缓存')}
                >
                  <LuTrash2 className="text-sm mr-1" />
                  清空缓存
                </Button>
              </div>
            </SettingItem>
          </SettingCard>
        )}

        {/* Trusted IP Whitelist */}
        <SettingCard header={`信任 IP 白名单 (${draft?.trustedIps.length ?? 0})`}>
          {!draft || draft.trustedIps.length === 0 ? (
            <div className="text-xs text-foreground/60 py-1">
              暂无白名单 IP。启动防护并确认当前出口 IP 干净后，点击「信任当前 IP 并解锁」即可添加。
            </div>
          ) : (
            <div className="flex flex-wrap gap-2 py-1">
              {draft.trustedIps.map((item) => (
                <div
                  key={item.ip}
                  className="inline-flex items-center gap-2 rounded-full bg-content2 px-3 py-1 text-xs"
                >
                  <span className="font-mono font-semibold">{item.ip}</span>
                  <span className="text-foreground/60">
                    {item.countryCode || '?'} {item.asnOrg ? `· ${item.asnOrg}` : ''}
                  </span>
                  <button
                    type="button"
                    className="text-danger hover:underline cursor-pointer"
                    onClick={() =>
                      void runAction(
                        () => ipGuardRemoveTrustedIp(item.ip),
                        `已将 ${item.ip} 移出白名单`
                      )
                    }
                  >
                    移除
                  </button>
                </div>
              ))}
            </div>
          )}
        </SettingCard>

        {/* Realtime Security Audit Log */}
        <SettingCard header="实时安全审计日志">
          <div className="max-h-60 overflow-y-auto font-mono text-xs flex flex-col gap-1">
            {!status || status.events.length === 0 ? (
              <div className="text-foreground/50">暂无事件记录</div>
            ) : (
              status.events.map((ev, idx) => (
                <div
                  key={`${ev.ts}-${idx}`}
                  className="flex gap-2 border-b border-default-100 py-1"
                >
                  <span className="text-foreground/40 shrink-0">{ev.ts.slice(11, 19)}</span>
                  <span className={ev.level === 'warn' ? 'text-danger' : 'text-success'}>
                    [{ev.type}] {ev.message}
                  </span>
                </div>
              ))
            )}
          </div>
        </SettingCard>
      </div>
    </BasePage>
  )
}

export default IpGuard
