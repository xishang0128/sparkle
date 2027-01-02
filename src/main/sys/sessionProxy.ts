import type { BrowserWindow } from 'electron'

const WM_ENDSESSION = 0x0016

export function prepareSessionProxyCleanup(
  window: BrowserWindow,
  readProxy: () => AppConfig['sysProxy'],
  disable: () => void,
  restore: () => Promise<void>,
  report: (error: unknown) => Promise<void>
): void {
  let pending = false
  window.on('query-session-end', () => {
    if (pending) return
    const proxy = readProxy()
    if (!proxy?.enable || proxy.settingMode === 'service' || proxy.mode === 'auto') return

    // Run the helper before Windows starts terminating processes. Keep the
    // session-end cleanup as a fallback for a missed query or a late re-enable.
    pending = true
    disable()
  })

  // Electron only emits session-end for a confirmed shutdown. Windows also
  // sends WM_ENDSESSION with FALSE when another application cancels it.
  window.hookWindowMessage(WM_ENDSESSION, (wParam) => {
    if (!pending) return
    pending = false
    if (wParam.readUInt32LE(0) === 0 && readProxy()?.enable) {
      void restore()
        .catch(report)
        .catch(() => {})
    }
  })
}
