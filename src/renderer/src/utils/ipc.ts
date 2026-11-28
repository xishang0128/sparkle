import { TitleBarOverlayOptions } from 'electron'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function ipcErrorWrapper(response: any): any {
  if (typeof response === 'object' && 'invokeError' in response) {
    throw response.invokeError
  } else {
    return response
  }
}

export async function mihomoVersion(): Promise<ControllerVersion> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('mihomoVersion'))
}

export async function getLanternStatus(): Promise<LanternSnapshot> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('getLanternStatus'))
}

export async function getLanternInterfaces(): Promise<LanternNetwork> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('getLanternInterfaces'))
}

export async function startLantern(options: LanternOptions): Promise<LanternSnapshot> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('startLantern', options))
}

export async function stopLantern(): Promise<LanternSnapshot> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('stopLantern'))
}

export async function configureLantern(options: LanternOptions): Promise<LanternSnapshot> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('configureLantern', options))
}

export async function probeLanternDHCP(name: string): Promise<LanternProbe> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('probeLanternDHCP', name))
}

export async function resumeLanternDHCP(): Promise<LanternSnapshot> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('resumeLanternDHCP'))
}

export async function setLanternGatewayDevices(macs: string[]): Promise<LanternSnapshot> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('setLanternGatewayDevices', macs))
}

export async function mihomoConfig(): Promise<ControllerConfigs> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('mihomoConfig'))
}

export async function mihomoCloseConnection(id: string): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('mihomoCloseConnection', id))
}

export async function mihomoCloseConnections(name?: string): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('mihomoCloseConnections', name))
}

export async function mihomoRules(): Promise<ControllerRules> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('mihomoRules'))
}

export async function mihomoProxies(): Promise<ControllerProxies> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('mihomoProxies'))
}

export async function mihomoGroups(): Promise<ControllerMixedGroup[]> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('mihomoGroups'))
}

export async function mihomoProxyProviders(): Promise<ControllerProxyProviders> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('mihomoProxyProviders'))
}

export async function mihomoUpdateProxyProviders(name: string): Promise<void> {
  return ipcErrorWrapper(
    await window.electron.ipcRenderer.invoke('mihomoUpdateProxyProviders', name)
  )
}

export async function mihomoRuleProviders(): Promise<ControllerRuleProviders> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('mihomoRuleProviders'))
}

export async function mihomoUpdateRuleProviders(name: string): Promise<void> {
  return ipcErrorWrapper(
    await window.electron.ipcRenderer.invoke('mihomoUpdateRuleProviders', name)
  )
}

export async function mihomoChangeProxy(
  group: string,
  proxy: string
): Promise<ControllerProxiesDetail> {
  return ipcErrorWrapper(
    await window.electron.ipcRenderer.invoke('mihomoChangeProxy', group, proxy)
  )
}

export async function mihomoUnfixedProxy(group: string): Promise<ControllerProxiesDetail> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('mihomoUnfixedProxy', group))
}

export async function mihomoUpgradeGeo(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('mihomoUpgradeGeo'))
}

export async function mihomoUpgradeUI(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('mihomoUpgradeUI'))
}

export async function mihomoUpgrade(channel: string): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('mihomoUpgrade', channel))
}

export async function mihomoProxyDelay(
  proxy: string,
  url?: string,
  provider?: string
): Promise<ControllerProxiesDelay> {
  return ipcErrorWrapper(
    await window.electron.ipcRenderer.invoke('mihomoProxyDelay', proxy, url, provider)
  )
}

export async function mihomoGroupDelay(group: string, url?: string): Promise<ControllerGroupDelay> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('mihomoGroupDelay', group, url))
}

export async function mihomoRulesDisable(rules: Record<string, boolean>): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('mihomoRulesDisable', rules))
}

export async function patchMihomoConfig(patch: Partial<MihomoConfig>): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('patchMihomoConfig', patch))
}

export async function restartMihomoLogs(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('restartMihomoLogs'))
}

export async function checkAutoRun(): Promise<boolean> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('checkAutoRun'))
}

export async function enableAutoRun(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('enableAutoRun'))
}

export async function disableAutoRun(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('disableAutoRun'))
}

export async function getAppConfig(force = false): Promise<AppConfig> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('getAppConfig', force))
}

export async function testWebhook(config: WebhookTarget): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('testWebhook', config))
}

export async function getCachedMihomoLogs(): Promise<
  Array<ControllerLog & { id?: string; seq?: number }>
> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('getCachedMihomoLogs'))
}

export async function clearCachedMihomoLogs(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('clearCachedMihomoLogs'))
}

export async function patchAppConfig(patch: Partial<AppConfig>): Promise<AppConfig> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('patchAppConfig', patch))
}

export async function getControledMihomoConfig(force = false): Promise<Partial<MihomoConfig>> {
  return ipcErrorWrapper(
    await window.electron.ipcRenderer.invoke('getControledMihomoConfig', force)
  )
}

export async function patchControledMihomoConfig(patch: Partial<MihomoConfig>): Promise<void> {
  return ipcErrorWrapper(
    await window.electron.ipcRenderer.invoke('patchControledMihomoConfig', patch)
  )
}

export async function getProfileConfig(force = false): Promise<ProfileConfig> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('getProfileConfig', force))
}

export async function setProfileConfig(config: ProfileConfig): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('setProfileConfig', config))
}

export async function getCurrentProfileItem(): Promise<ProfileItem> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('getCurrentProfileItem'))
}

export async function getProfileItem(id: string | undefined): Promise<ProfileItem> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('getProfileItem', id))
}

export async function changeCurrentProfile(id: string): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('changeCurrentProfile', id))
}

export async function addProfileItem(item: Partial<ProfileItem>): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('addProfileItem', item))
}

export async function removeProfileItem(id: string): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('removeProfileItem', id))
}

export async function updateProfileItem(item: ProfileItem): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('updateProfileItem', item))
}

export async function getProfileStr(id: string): Promise<string> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('getProfileStr', id))
}

export async function getFileStr(id: string, ageSecretKey?: string): Promise<string> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('getFileStr', id, ageSecretKey))
}

export async function getFilePreviewStr(id: string, format?: string): Promise<string> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('getFilePreviewStr', id, format))
}

export async function setFileStr(id: string, str: string): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('setFileStr', id, str))
}

export async function saveFileStrWithElevation(id: string, str: string): Promise<void> {
  return ipcErrorWrapper(
    await window.electron.ipcRenderer.invoke('saveFileStrWithElevation', id, str)
  )
}

export async function setProfileStr(id: string, str: string): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('setProfileStr', id, str))
}

export async function getOverrideConfig(force = false): Promise<OverrideConfig> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('getOverrideConfig', force))
}

export async function setOverrideConfig(config: OverrideConfig): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('setOverrideConfig', config))
}

export async function getOverrideItem(id: string): Promise<OverrideItem | undefined> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('getOverrideItem', id))
}

export async function addOverrideItem(item: Partial<OverrideItem>): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('addOverrideItem', item))
}

export async function removeOverrideItem(id: string): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('removeOverrideItem', id))
}

export async function updateOverrideItem(item: OverrideItem): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('updateOverrideItem', item))
}

export async function getOverride(id: string, ext: 'js' | 'yaml' | 'log'): Promise<string> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('getOverride', id, ext))
}

export async function setOverride(id: string, ext: 'js' | 'yaml', str: string): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('setOverride', id, ext, str))
}

export async function restartCore(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('restartCore'))
}

export async function stopCore(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('stopCore'))
}

export async function restartMihomoConnections(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('restartMihomoConnections'))
}

export async function startMonitor(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('startMonitor'))
}

export async function triggerSysProxy(
  enable: boolean,
  onlyActiveDevice: boolean,
  useRegistry?: boolean
): Promise<void> {
  return ipcErrorWrapper(
    await window.electron.ipcRenderer.invoke(
      'triggerSysProxy',
      enable,
      onlyActiveDevice,
      useRegistry
    )
  )
}

export async function manualGrantCorePermition(
  cores?: ('mihomo' | 'mihomo-alpha')[]
): Promise<void> {
  return ipcErrorWrapper(
    await window.electron.ipcRenderer.invoke('manualGrantCorePermition', cores)
  )
}

export async function checkCorePermission(): Promise<{ mihomo: boolean; 'mihomo-alpha': boolean }> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('checkCorePermission'))
}

export async function checkElevateTask(): Promise<boolean> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('checkElevateTask'))
}

export async function deleteElevateTask(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('deleteElevateTask'))
}

export async function revokeCorePermission(cores?: ('mihomo' | 'mihomo-alpha')[]): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('revokeCorePermission', cores))
}

export async function serviceStatus(): Promise<
  'running' | 'stopped' | 'not-installed' | 'paused' | 'unknown' | 'need-init'
> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('serviceStatus'))
}

export async function testServiceConnection(): Promise<boolean> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('testServiceConnection'))
}

export async function initService(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('initService'))
}

export async function installService(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('installService'))
}

export async function uninstallService(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('uninstallService'))
}

export async function startService(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('startService'))
}

export async function restartService(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('restartService'))
}

export async function stopService(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('stopService'))
}

export async function findSystemMihomo(): Promise<string[]> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('findSystemMihomo'))
}

export async function getFilePath(
  ext: string[],
  title?: string,
  filterName?: string
): Promise<string[] | undefined> {
  return ipcErrorWrapper(
    await window.electron.ipcRenderer.invoke('getFilePath', ext, title, filterName)
  )
}

export async function readTextFile(filePath: string): Promise<string> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('readTextFile', filePath))
}

export async function readImageFileDataURL(filePath: string): Promise<string> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('readImageFileDataURL', filePath))
}

export async function getRuntimeConfigStr(): Promise<string> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('getRuntimeConfigStr'))
}

export async function getRawProfileStr(): Promise<string> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('getRawProfileStr'))
}

export async function getCurrentProfileStr(): Promise<string> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('getCurrentProfileStr'))
}

export async function getOverrideProfileStr(): Promise<string> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('getOverrideProfileStr'))
}

export async function getRuntimeConfig(): Promise<MihomoConfig> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('getRuntimeConfig'))
}

export async function checkUpdate(): Promise<AppVersion | undefined> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('checkUpdate'))
}

export async function downloadAndInstallUpdate(version: string, tag?: string): Promise<void> {
  return ipcErrorWrapper(
    await window.electron.ipcRenderer.invoke('downloadAndInstallUpdate', version, tag)
  )
}

export async function cancelUpdate(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('cancelUpdate'))
}

export async function getVersion(): Promise<string> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('getVersion'))
}

export async function getPlatform(): Promise<NodeJS.Platform> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('platform'))
}

export async function openUWPTool(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('openUWPTool'))
}

export async function setupFirewall(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('setupFirewall'))
}

export async function getInterfaces(): Promise<Record<string, NetworkInterfaceInfo[]>> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('getInterfaces'))
}

export async function webdavBackup(): Promise<boolean> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('webdavBackup'))
}

export async function webdavRestore(filename: string): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('webdavRestore', filename))
}

export async function listWebdavBackups(): Promise<string[]> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('listWebdavBackups'))
}

export async function webdavDelete(filename: string): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('webdavDelete', filename))
}

export async function setTitleBarOverlay(overlay: TitleBarOverlayOptions): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('setTitleBarOverlay', overlay))
}

export async function setAlwaysOnTop(alwaysOnTop: boolean): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('setAlwaysOnTop', alwaysOnTop))
}

export async function isAlwaysOnTop(): Promise<boolean> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('isAlwaysOnTop'))
}

export async function relaunchApp(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('relaunchApp'))
}

export async function quitWithoutCore(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('quitWithoutCore'))
}

export async function quitApp(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('quitApp'))
}

export async function notDialogQuit(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('notDialogQuit'))
}

export async function setNativeTheme(theme: 'system' | 'light' | 'dark'): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('setNativeTheme', theme))
}

export async function getGistUrl(): Promise<string> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('getGistUrl'))
}

export async function startSubStoreFrontendServer(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('startSubStoreFrontendServer'))
}

export async function stopSubStoreFrontendServer(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('stopSubStoreFrontendServer'))
}

export async function startSubStoreBackendServer(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('startSubStoreBackendServer'))
}

export async function stopSubStoreBackendServer(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('stopSubStoreBackendServer'))
}
export async function downloadSubStore(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('downloadSubStore'))
}

export async function subStorePort(): Promise<number> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('subStorePort'))
}

export async function subStoreFrontendPort(): Promise<number> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('subStoreFrontendPort'))
}

export async function subStoreSubs(): Promise<SubStoreSub[]> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('subStoreSubs'))
}

export async function subStoreCollections(): Promise<SubStoreSub[]> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('subStoreCollections'))
}

export async function showTrayIcon(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('showTrayIcon'))
}

export async function closeTrayIcon(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('closeTrayIcon'))
}

export async function updateTrayIcon(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('updateTrayIcon'))
}

export async function setDockVisible(visible: boolean): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('setDockVisible', visible))
}

export async function showMainWindow(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('showMainWindow'))
}

export async function closeMainWindow(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('closeMainWindow'))
}

export async function triggerMainWindow(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('triggerMainWindow'))
}

export async function showFloatingWindow(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('showFloatingWindow'))
}

export async function closeFloatingWindow(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('closeFloatingWindow'))
}

export async function showContextMenu(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('showContextMenu'))
}

export async function openFile(
  type: 'profile' | 'override',
  id: string,
  ext?: 'yaml' | 'js'
): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('openFile', type, id, ext))
}

export async function openDevTools(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('openDevTools'))
}

export async function resetAppConfig(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('resetAppConfig'))
}

export async function createHeapSnapshot(): Promise<string> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('createHeapSnapshot'))
}

export async function getUserAgent(): Promise<string> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('getUserAgent'))
}

export async function generateAgeKeyPair(): Promise<{ identity: string; recipient: string }> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('generateAgeKeyPair'))
}

export async function ageIdentityToRecipient(identity: string): Promise<string> {
  return ipcErrorWrapper(
    await window.electron.ipcRenderer.invoke('ageIdentityToRecipient', identity)
  )
}

export async function getAppName(appPath: string): Promise<string> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('getAppName', appPath))
}

export async function getImageDataURL(url: string): Promise<string> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('getImageDataURL', url))
}

export async function getIconDataURL(appPath: string): Promise<string> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('getIconDataURL', appPath))
}

export async function resolveThemes(): Promise<{ key: string; label: string; content: string }[]> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('resolveThemes'))
}

export async function fetchThemes(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('fetchThemes'))
}

export async function importThemes(files: string[]): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('importThemes', files))
}

export async function readTheme(theme: string): Promise<string> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('readTheme', theme))
}

export async function writeTheme(theme: string, css: string): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('writeTheme', theme, css))
}

export async function startNetworkDetection(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('startNetworkDetection'))
}

export async function stopNetworkDetection(): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('stopNetworkDetection'))
}

export async function ipGuardGetStatus(): Promise<IpGuardStatus> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('ipGuardGetStatus'))
}

export async function ipGuardGetConfig(): Promise<IpGuardConfig> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('ipGuardGetConfig'))
}

export async function ipGuardToggle(enabled?: boolean): Promise<IpGuardStatus> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('ipGuardToggle', enabled))
}

export async function ipGuardUpdateConfig(patch: Partial<IpGuardConfig>): Promise<IpGuardStatus> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('ipGuardUpdateConfig', patch))
}

export async function ipGuardVerifyNow(): Promise<IpGuardStatus> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('ipGuardVerifyNow'))
}

export async function ipGuardEmergencyKill(reason?: string): Promise<IpGuardStatus> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('ipGuardEmergencyKill', reason))
}

export async function ipGuardUnlock(): Promise<IpGuardStatus> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('ipGuardUnlock'))
}

export async function ipGuardTrustUnlock(note?: string): Promise<IpGuardStatus> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('ipGuardTrustUnlock', note))
}

export async function ipGuardRemoveTrustedIp(ip: string): Promise<IpGuardStatus> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('ipGuardRemoveTrustedIp', ip))
}

export async function ipGuardClearCache(): Promise<IpGuardStatus> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('ipGuardClearCache'))
}

export async function ipGuardCheckIp(ip: string, skipOnline?: boolean): Promise<IpGuardEvaluation> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('ipGuardCheckIp', ip, skipOnline))
}

export async function ipGuardCheckGroupPurity(
  groupName: string,
  proxyNames: string[],
  activeProxyName?: string
): Promise<Record<string, IpGuardNodePurity>> {
  return ipcErrorWrapper(
    await window.electron.ipcRenderer.invoke(
      'ipGuardCheckGroupPurity',
      groupName,
      proxyNames,
      activeProxyName
    )
  )
}

let applyThemeRunning = false
const waitList: string[] = []
export async function applyTheme(theme: string): Promise<void> {
  if (applyThemeRunning) {
    waitList.push(theme)
    return
  }
  applyThemeRunning = true
  try {
    return await ipcErrorWrapper(window.electron.ipcRenderer.invoke('applyTheme', theme))
  } finally {
    applyThemeRunning = false
    if (waitList.length > 0) {
      await applyTheme(waitList.shift() || '')
    }
  }
}

export async function registerShortcut(
  oldShortcut: string,
  newShortcut: string,
  action: string
): Promise<boolean> {
  return ipcErrorWrapper(
    await window.electron.ipcRenderer.invoke('registerShortcut', oldShortcut, newShortcut, action)
  )
}

export async function copyEnv(
  type: 'bash' | 'fish' | 'cmd' | 'powershell' | 'nushell'
): Promise<void> {
  return ipcErrorWrapper(await window.electron.ipcRenderer.invoke('copyEnv', type))
}

async function alert<T>(msg: T): Promise<void> {
  const msgStr = typeof msg === 'string' ? msg : JSON.stringify(msg)
  return await window.electron.ipcRenderer.invoke('alert', msgStr)
}

window.alert = alert
