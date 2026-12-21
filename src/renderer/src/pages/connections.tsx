import { Button, Badge, Tooltip, Separator, Select, Tabs, ListBox, InputGroup } from '@heroui/react'

import BasePage from '@renderer/components/base/base-page'
import {
  getLanternStatus,
  mihomoCloseConnections,
  mihomoCloseConnection
} from '@renderer/utils/ipc'
import { deviceAddressKey, gatewayDeviceNames } from '@renderer/utils/gateway-devices'
import useSWR from 'swr'
import React, {
  Key,
  KeyboardEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { flushSync } from 'react-dom'
import { calcTraffic } from '@renderer/utils/calc'
import ConnectionItem from '@renderer/components/connections/connection-item'
import { Virtuoso, GroupedVirtuoso } from 'react-virtuoso'
import ConnectionDetailModal from '@renderer/components/connections/connection-detail-modal'
import ConnectionSettingDrawer from '@renderer/components/connections/connection-setting-drawer'
import ConnectionGroupHeader from '@renderer/components/connections/connection-group-header'
import {
  buildConnectionGroups,
  type GroupOrderHistory
} from '@renderer/components/connections/connection-groups'
import { orderRows, type OrderHistory } from '@renderer/components/connections/connection-order'
import { CgClose, CgTrash } from 'react-icons/cg'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { includesIgnoreCase } from '@renderer/utils/includes'
import { getIconDataURL, getAppName } from '@renderer/utils/ipc'
import { HiSortAscending, HiSortDescending } from 'react-icons/hi'
import { cropAndPadTransparent } from '@renderer/utils/image'
import { platform, supportsGateway } from '@renderer/utils/init'
import { useControledMihomoConfig } from '@renderer/hooks/use-controled-mihomo-config'
import { MdTune } from 'react-icons/md'
import { IoPause, IoPlay } from 'react-icons/io5'
import { compileAdvancedFilter } from '@renderer/utils/advanced-filter'
import {
  ConnectionFilterCompletionSession,
  buildConnectionFilterSuggestionResult,
  getEnhancedConnectionFilterSuggestions,
  isConnectionFilterCompletionSessionActive
} from '@renderer/utils/connection-filter-autocomplete'

let cachedConnections: ControllerConnectionDetail[] = []

const Connections: React.FC = () => {
  const { data: gateway } = useSWR(supportsGateway ? 'lantern-status' : null, getLanternStatus, {
    refreshInterval: 5000,
    shouldRetryOnError: false
  })
  const deviceNames = useMemo(() => gatewayDeviceNames(gateway), [gateway])
  const { controledMihomoConfig } = useControledMihomoConfig()
  const { 'find-process-mode': findProcessMode = 'always' } = controledMihomoConfig || {}
  const [filter, setFilter] = useState('')
  const { appConfig, patchAppConfig } = useAppConfig()
  const {
    connectionDirection = 'asc',
    connectionOrderBy = 'time',
    connectionInterval = 500,
    displayIcon = true,
    displayAppName = true,
    connectionGroupByProcess = false,
    connectionGroupSort = 'name',
    connectionGroupDirection = 'asc'
  } = appConfig || {}
  const [connectionsInfo, setConnectionsInfo] = useState<ControllerConnections>()
  const [allConnections, setAllConnections] =
    useState<ControllerConnectionDetail[]>(cachedConnections)
  const [activeConnections, setActiveConnections] = useState<ControllerConnectionDetail[]>(() =>
    cachedConnections.filter((connection) => connection.isActive)
  )
  const [closedConnections, setClosedConnections] = useState<ControllerConnectionDetail[]>(() =>
    cachedConnections.filter((connection) => !connection.isActive)
  )
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false)
  const [isSettingDrawerOpen, setIsSettingDrawerOpen] = useState(false)
  const [settingDrawerReopenSignal, setSettingDrawerReopenSignal] = useState(0)
  const [selected, setSelected] = useState<ControllerConnectionDetail>()

  const [iconMap, setIconMap] = useState<Record<string, string>>({})
  const [appNameCache, setAppNameCache] = useState<Record<string, string>>({})
  const [firstItemRefreshTrigger, setFirstItemRefreshTrigger] = useState(0)

  const [tab, setTab] = useState('active')
  const [paused, setPaused] = useState(false)
  const pausedRef = useRef(paused)
  const [deletedIds, setDeletedIds] = useState<Set<string>>(new Set())
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set())
  const [expandedContent, setExpandedContent] = useState<Set<string>>(new Set())

  const iconRequestQueue = useRef(new Set<string>())
  const processingIcons = useRef(new Set<string>())
  const processIconTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const appNameRequestQueue = useRef(new Set<string>())
  const processingAppNames = useRef(new Set<string>())
  const processAppNameTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const filterInputRef = useRef<HTMLInputElement>(null)
  const suppressSelectRef = useRef(false)
  const allConnectionsRef = useRef(allConnections)
  const activeConnectionsRef = useRef(activeConnections)
  const deletedIdsRef = useRef(deletedIds)
  const filteredConnectionsRef = useRef<ControllerConnectionDetail[]>([])
  const iconMapRef = useRef<Record<string, string>>({})
  const appNameCacheRef = useRef<Record<string, string>>({})

  const lastActiveTime = useRef<Map<string, number>>(new Map())
  const [isFilterFocused, setIsFilterFocused] = useState(false)
  const [filterCursor, setFilterCursor] = useState(0)
  const [filterScrollLeft, setFilterScrollLeft] = useState(0)
  const [completionSession, setCompletionSession] =
    useState<ConnectionFilterCompletionSession | null>(null)

  const compiledFilter = useMemo(
    () =>
      compileAdvancedFilter(filter, (connection: ControllerConnectionDetail, query: string) => {
        const searchableFields = [
          deviceNames.get(deviceAddressKey(connection.metadata.sourceIP || '')),
          connection.metadata.process,
          connection.metadata.host,
          connection.metadata.destinationIP,
          connection.metadata.sourceIP,
          connection.chains?.[0],
          connection.rule,
          connection.rulePayload
        ]
          .filter(Boolean)
          .join(' ')

        return includesIgnoreCase(searchableFields, query)
      }),
    [filter, deviceNames]
  )
  const filterSuggestions = useMemo(
    () => getEnhancedConnectionFilterSuggestions(filter, filterCursor),
    [filter, filterCursor]
  )
  const inlineCompletionSuffix = useMemo(() => {
    if (!isFilterFocused || filterCursor !== filter.length || filter === '') {
      return ''
    }

    const suggestion = filterSuggestions[0]
    if (!suggestion) return ''

    const { nextValue } = buildConnectionFilterSuggestionResult(filter, suggestion)
    if (!nextValue.startsWith(filter)) return ''

    return nextValue.slice(filter.length)
  }, [filter, filterCursor, filterSuggestions, isFilterFocused])
  const grouped = connectionGroupByProcess
  const viewKey = JSON.stringify([
    tab,
    filter,
    grouped,
    connectionOrderBy,
    connectionDirection,
    connectionGroupSort,
    connectionGroupDirection
  ])
  const orderRef = useRef<{ key: string; flat?: OrderHistory; grouped?: GroupOrderHistory } | null>(
    null
  )
  const { filteredConnections, connectionGroups, history } = useMemo(() => {
    const connections = tab === 'active' ? activeConnections : closedConnections

    let filtered = connections
    if (filter !== '') {
      filtered = connections.filter((connection) => compiledFilter.matches(connection))
    }

    const previous = orderRef.current?.key === viewKey ? orderRef.current : undefined
    const dir = connectionDirection === 'asc' ? 1 : -1
    let comparator: (a: ControllerConnectionDetail, b: ControllerConnectionDetail) => number
    switch (connectionOrderBy) {
      case 'time':
        comparator = (a, b) => (Date.parse(b.start) - Date.parse(a.start)) * dir
        break
      case 'upload':
      case 'download':
      case 'uploadSpeed':
      case 'downloadSpeed':
        comparator = (a, b) => ((a[connectionOrderBy] || 0) - (b[connectionOrderBy] || 0)) * dir
        break
      case 'process':
        comparator = (a, b) =>
          (
            deviceNames.get(deviceAddressKey(a.metadata.sourceIP || '')) ||
            a.metadata.process ||
            ''
          ).localeCompare(
            deviceNames.get(deviceAddressKey(b.metadata.sourceIP || '')) || b.metadata.process || ''
          ) * dir
        break
      default:
        comparator = () => 0
    }
    if (grouped) {
      const groups = buildConnectionGroups(
        filtered,
        connectionGroupSort,
        connectionGroupDirection === 'asc',
        deviceNames,
        comparator,
        previous?.grouped
      )
      return {
        filteredConnections: filtered,
        connectionGroups: groups.rows,
        history: { key: viewKey, grouped: groups.history }
      }
    }
    const flat = orderRows(filtered, (conn) => conn.id, comparator, previous?.flat)
    return {
      filteredConnections: flat.rows,
      connectionGroups: [],
      history: { key: viewKey, flat: flat.history }
    }
  }, [
    activeConnections,
    closedConnections,
    filter,
    compiledFilter,
    deviceNames,
    connectionDirection,
    connectionOrderBy,
    tab,
    grouped,
    connectionGroupSort,
    connectionGroupDirection,
    viewKey
  ])

  // Only committed snapshots count towards a move, never speculative renders.
  useLayoutEffect(() => {
    orderRef.current = history
  }, [history])

  const { groupCounts, flatMembers, flatMemberLocalIndex } = useMemo(() => {
    const counts: number[] = []
    const members: ControllerConnectionDetail[] = []
    const localIndex: number[] = []
    for (const group of connectionGroups) {
      if (expandedContent.has(group.key)) {
        counts.push(group.connections.length)
        group.connections.forEach((conn, idx) => {
          members.push(conn)
          localIndex.push(idx)
        })
      } else {
        counts.push(0)
      }
    }
    return { groupCounts: counts, flatMembers: members, flatMemberLocalIndex: localIndex }
  }, [connectionGroups, expandedContent])

  useEffect(() => {
    if (!grouped) {
      setExpandedGroups((prev) => (prev.size === 0 ? prev : new Set()))
      setExpandedContent((prev) => (prev.size === 0 ? prev : new Set()))
      return
    }
    const liveKeys = new Set(connectionGroups.map((g) => g.key))
    const prune = (prev: Set<string>): Set<string> => {
      let changed = false
      const next = new Set<string>()
      for (const key of prev) {
        if (liveKeys.has(key)) next.add(key)
        else changed = true
      }
      return changed ? next : prev
    }
    setExpandedGroups(prune)
    setExpandedContent(prune)
  }, [grouped, connectionGroups])

  allConnectionsRef.current = allConnections
  activeConnectionsRef.current = activeConnections
  deletedIdsRef.current = deletedIds
  filteredConnectionsRef.current = filteredConnections
  iconMapRef.current = iconMap
  appNameCacheRef.current = appNameCache

  const trashAllClosedConnection = useCallback((): void => {
    setClosedConnections((closedConns) => {
      if (closedConns.length === 0) return closedConns
      const trashIds = new Set(closedConns.map((conn) => conn.id))
      setDeletedIds((prev) => new Set([...prev, ...trashIds]))
      setAllConnections((allConns) => {
        const updatedConnections = allConns.filter((conn) => !trashIds.has(conn.id))
        cachedConnections = updatedConnections
        return updatedConnections
      })
      return []
    })
  }, [])

  const trashClosedConnection = useCallback((id: string): void => {
    setDeletedIds((prev) => new Set([...prev, id]))
    setAllConnections((allConns) => {
      const updatedConnections = allConns.filter((conn) => conn.id !== id)
      cachedConnections = updatedConnections
      return updatedConnections
    })
    setClosedConnections((closedConns) => closedConns.filter((conn) => conn.id !== id))
  }, [])

  const closeAllConnections = useCallback((): void => {
    tab === 'active' ? mihomoCloseConnections() : trashAllClosedConnection()
  }, [tab, trashAllClosedConnection])

  const closeConnection = useCallback(
    (id: string): void => {
      tab === 'active' ? mihomoCloseConnection(id) : trashClosedConnection(id)
    },
    [tab, trashClosedConnection]
  )

  const toggleGroup = useCallback((key: string, currentlyOpen: boolean): void => {
    if (currentlyOpen) {
      setExpandedContent((prev) => {
        if (!prev.has(key)) return prev
        const next = new Set(prev)
        next.delete(key)
        return next
      })
      setExpandedGroups((prev) => {
        const next = new Set(prev)
        next.delete(key)
        return next
      })
    } else {
      setExpandedGroups((prev) => {
        const next = new Set(prev)
        next.add(key)
        return next
      })
      setTimeout(() => {
        setExpandedContent((prev) => {
          if (prev.has(key)) return prev
          const next = new Set(prev)
          next.add(key)
          return next
        })
      }, 0)
    }
  }, [])

  const closeGroup = useCallback((key: string): void => {
    const group = connectionGroupsRef.current.find((g) => g.key === key)
    if (!group) return
    const close = closeConnectionRef.current
    group.connections.forEach((conn) => close(conn.id))
  }, [])

  useEffect(() => {
    const handleConnections = (_e: unknown, info: ControllerConnections): void => {
      if (pausedRef.current) return
      setConnectionsInfo(info)

      if (!info.connections) return

      const prevActiveMap = new Map(activeConnectionsRef.current.map((conn) => [conn.id, conn]))
      const existingConnectionIds = new Set(allConnectionsRef.current.map((conn) => conn.id))
      const speedRatio = 1000 / connectionInterval

      const now = Date.now()
      const activeConnIds = new Set(info.connections.map((conn) => conn.id))

      activeConnIds.forEach((id) => {
        lastActiveTime.current.set(id, now)
      })

      lastActiveTime.current.forEach((activeAt, id) => {
        if (now - activeAt >= 1000) {
          lastActiveTime.current.delete(id)
        }
      })

      const activeConns = info.connections.map((conn) => {
        const preConn = prevActiveMap.get(conn.id)
        const downloadSpeed = preConn
          ? Math.max(0, Math.round((conn.download - preConn.download) * speedRatio))
          : 0
        const uploadSpeed = preConn
          ? Math.max(0, Math.round((conn.upload - preConn.upload) * speedRatio))
          : 0
        const metadata =
          conn.metadata.type === 'Inner'
            ? { ...conn.metadata, process: 'mihomo', processPath: 'mihomo' }
            : conn.metadata

        return {
          ...conn,
          metadata,
          isActive: true,
          downloadSpeed,
          uploadSpeed
        }
      })

      const newConnections = activeConns.filter(
        (conn) => !existingConnectionIds.has(conn.id) && !deletedIdsRef.current.has(conn.id)
      )

      const activeConnsMap = new Map(activeConns.map((ac) => [ac.id, ac]))

      if (newConnections.length > 0) {
        const updatedAllConnections = [...allConnectionsRef.current, ...newConnections]

        const allConns = updatedAllConnections.map((conn) => {
          const activeConn = activeConnsMap.get(conn.id)
          if (activeConn) return activeConn
          const lastActive = lastActiveTime.current.get(conn.id) || 0
          const isStillActive = now - lastActive < 1000
          return { ...conn, isActive: isStillActive, downloadSpeed: 0, uploadSpeed: 0 }
        })

        const closedConns = allConns.filter((conn) => !conn.isActive)

        setActiveConnections(activeConns)
        setClosedConnections(closedConns)
        const finalAllConnections = allConns.slice(-(activeConns.length + 200))
        setAllConnections(finalAllConnections)
        cachedConnections = finalAllConnections
      } else {
        const allConns = allConnectionsRef.current.map((conn) => {
          const activeConn = activeConnsMap.get(conn.id)
          if (activeConn) return activeConn
          const lastActive = lastActiveTime.current.get(conn.id) || 0
          const isStillActive = now - lastActive < 1000
          return { ...conn, isActive: isStillActive, downloadSpeed: 0, uploadSpeed: 0 }
        })

        const closedConns = allConns.filter((conn) => !conn.isActive)

        setActiveConnections(activeConns)
        setClosedConnections(closedConns)
        setAllConnections(allConns)
        cachedConnections = allConns
      }
    }

    window.electron.ipcRenderer.on('mihomoConnections', handleConnections)

    return (): void => {
      window.electron.ipcRenderer.removeAllListeners('mihomoConnections')
    }
  }, [connectionInterval])

  useEffect(() => {
    pausedRef.current = paused
  }, [paused])

  const processAppNameQueue = useCallback(async () => {
    if (processingAppNames.current.size >= 3 || appNameRequestQueue.current.size === 0) return

    const pathsToProcess = Array.from(appNameRequestQueue.current).slice(0, 3)
    pathsToProcess.forEach((path) => appNameRequestQueue.current.delete(path))

    const promises = pathsToProcess.map(async (path) => {
      if (processingAppNames.current.has(path)) return
      processingAppNames.current.add(path)

      try {
        const appName = await getAppName(path)
        if (appName) {
          setAppNameCache((prev) => ({ ...prev, [path]: appName }))
        }
      } catch {
        // ignore
      } finally {
        processingAppNames.current.delete(path)
      }
    })

    await Promise.all(promises)

    if (appNameRequestQueue.current.size > 0) {
      processAppNameTimer.current = setTimeout(processAppNameQueue, 100)
    }
  }, [])

  const processIconQueue = useCallback(async () => {
    if (processingIcons.current.size >= 5 || iconRequestQueue.current.size === 0) return

    const pathsToProcess = Array.from(iconRequestQueue.current).slice(0, 5)
    pathsToProcess.forEach((path) => iconRequestQueue.current.delete(path))

    const promises = pathsToProcess.map(async (path) => {
      if (processingIcons.current.has(path)) return
      processingIcons.current.add(path)

      try {
        const rawBase64 = await getIconDataURL(path)
        if (!rawBase64) return

        const fullDataURL = rawBase64.startsWith('data:')
          ? rawBase64
          : `data:image/png;base64,${rawBase64}`

        let processedDataURL = fullDataURL
        if (platform != 'darwin') {
          processedDataURL = await cropAndPadTransparent(fullDataURL)
        }

        try {
          localStorage.setItem(path, processedDataURL)
        } catch {
          // ignore
        }

        setIconMap((prev) => ({ ...prev, [path]: processedDataURL }))

        const firstConnection = filteredConnectionsRef.current[0]
        if (firstConnection?.metadata.processPath === path) {
          setFirstItemRefreshTrigger((prev) => prev + 1)
        }
      } catch {
        // ignore
      } finally {
        processingIcons.current.delete(path)
      }
    })

    await Promise.all(promises)

    if (iconRequestQueue.current.size > 0) {
      processIconTimer.current = setTimeout(processIconQueue, 50)
    }
  }, [])

  useEffect(() => {
    if (!displayIcon || findProcessMode === 'off') return

    const visiblePaths = new Set<string>()
    const otherPaths = new Set<string>()
    let loadOtherPathsTimer: ReturnType<typeof setTimeout> | null = null

    let noProcessSeen = false
    const visibleConnections = filteredConnectionsRef.current.slice(0, 20)
    visibleConnections.forEach((c) => {
      const path = c.metadata.processPath || ''
      if (!path) {
        noProcessSeen = true
        return
      }
      visiblePaths.add(path)
    })

    const collectPaths = (connections: ControllerConnectionDetail[]) => {
      for (const c of connections) {
        const path = c.metadata.processPath || ''
        if (!path) {
          noProcessSeen = true
          continue
        }
        if (!visiblePaths.has(path)) {
          otherPaths.add(path)
        }
      }
    }

    collectPaths(activeConnections)
    collectPaths(closedConnections)

    const loadIcon = (path: string, isVisible: boolean = false): void => {
      if (iconMapRef.current[path] || processingIcons.current.has(path)) return

      const fromStorage = localStorage.getItem(path)
      if (fromStorage) {
        setIconMap((prev) => ({ ...prev, [path]: fromStorage }))
        if (isVisible && filteredConnectionsRef.current[0]?.metadata.processPath === path) {
          setFirstItemRefreshTrigger((prev) => prev + 1)
        }
        return
      }

      iconRequestQueue.current.add(path)
    }

    const loadAppName = (path: string): void => {
      if (!path) return
      if (appNameCacheRef.current[path] || processingAppNames.current.has(path)) return
      appNameRequestQueue.current.add(path)
    }

    if (noProcessSeen) loadIcon('', true)

    visiblePaths.forEach((path) => {
      loadIcon(path, true)
      if (displayAppName) loadAppName(path)
    })

    if (otherPaths.size > 0) {
      const loadOtherPaths = () => {
        otherPaths.forEach((path) => {
          loadIcon(path, false)
          if (displayAppName) loadAppName(path)
        })
      }

      loadOtherPathsTimer = setTimeout(loadOtherPaths, 100)
    }

    if (processIconTimer.current) clearTimeout(processIconTimer.current)
    if (processAppNameTimer.current) clearTimeout(processAppNameTimer.current)

    processIconTimer.current = setTimeout(processIconQueue, 10)
    if (displayAppName) {
      processAppNameTimer.current = setTimeout(processAppNameQueue, 10)
    }

    return (): void => {
      if (loadOtherPathsTimer) clearTimeout(loadOtherPathsTimer)
      if (processIconTimer.current) clearTimeout(processIconTimer.current)
      if (processAppNameTimer.current) clearTimeout(processAppNameTimer.current)
    }
  }, [activeConnections, closedConnections, displayIcon, displayAppName, findProcessMode])

  const handleTabChange = useCallback((key: Key) => {
    setTab(key as string)
  }, [])

  const handleOrderByChange = useCallback(
    async (v: unknown) => {
      await patchAppConfig({
        connectionOrderBy: v as
          'time' | 'upload' | 'download' | 'uploadSpeed' | 'downloadSpeed' | 'process'
      })
    },
    [patchAppConfig]
  )

  const handleDirectionToggle = useCallback(async () => {
    await patchAppConfig({
      connectionDirection: connectionDirection === 'asc' ? 'desc' : 'asc'
    })
  }, [connectionDirection, patchAppConfig])

  const syncFilterCursor = useCallback((fallback?: number) => {
    const nextCursor = filterInputRef.current?.selectionStart ?? fallback ?? 0
    const nextScrollLeft = filterInputRef.current?.scrollLeft ?? 0
    setFilterCursor(nextCursor)
    setFilterScrollLeft(nextScrollLeft)
  }, [])

  const applyFilterSuggestion = useCallback(
    (input: HTMLInputElement, nextValue: string, nextCursor: number) => {
      flushSync(() => {
        setFilter(nextValue)
        setFilterCursor(nextCursor)
        setIsFilterFocused(true)
      })

      const restoreCaret = () => {
        const activeInput = filterInputRef.current
        if (!activeInput) {
          suppressSelectRef.current = false
          return
        }

        if (document.activeElement !== activeInput) {
          activeInput.focus()
        }

        activeInput.setSelectionRange(nextCursor, nextCursor, 'forward')
        activeInput.scrollLeft = activeInput.scrollWidth
        suppressSelectRef.current = false
        syncFilterCursor(nextCursor)
      }

      // Reuse the actively typing input element instead of re-focusing first.
      suppressSelectRef.current = true
      input.setSelectionRange(nextCursor, nextCursor, 'forward')
      input.scrollLeft = input.scrollWidth
      setFilterCursor(nextCursor)
      setFilterScrollLeft(input.scrollLeft)
      requestAnimationFrame(restoreCaret)
    },
    [syncFilterCursor]
  )

  const handleFilterValueChange = useCallback(
    (value: string) => {
      setCompletionSession(null)
      setFilter(value)
      requestAnimationFrame(() => syncFilterCursor(value.length))
    },
    [syncFilterCursor]
  )

  const handleFilterSelect = useCallback(
    (event: React.SyntheticEvent<HTMLInputElement>) => {
      event.stopPropagation()

      if (suppressSelectRef.current) {
        return
      }

      setCompletionSession(null)
      syncFilterCursor()
    },
    [syncFilterCursor]
  )

  useEffect(() => {
    const inputElement = filterInputRef.current
    if (!inputElement) return

    const handleScroll = () => syncFilterCursor()
    inputElement.addEventListener('scroll', handleScroll)

    return () => {
      inputElement.removeEventListener('scroll', handleScroll)
    }
  }, [syncFilterCursor])

  const handleFilterKeyDown = useCallback(
    (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.nativeEvent.isComposing) return

      if (event.key === 'Tab') {
        event.preventDefault()
        event.stopPropagation()
        event.nativeEvent.stopImmediatePropagation?.()

        const currentInput = event.currentTarget
        const currentValue = event.currentTarget.value
        const currentCursor = event.currentTarget.selectionStart ?? filterCursor
        const isCurrentSessionActive = isConnectionFilterCompletionSessionActive(
          completionSession,
          currentValue,
          currentCursor
        )

        if (isCurrentSessionActive && completionSession) {
          const total = completionSession.suggestions.length
          const direction = event.shiftKey ? -1 : 1
          const nextIndex = (completionSession.currentIndex + direction + total) % total
          const nextSuggestion = completionSession.suggestions[nextIndex]
          const { nextCursor, nextValue } = buildConnectionFilterSuggestionResult(
            completionSession.baseValue,
            nextSuggestion
          )

          setCompletionSession({ ...completionSession, currentIndex: nextIndex })
          applyFilterSuggestion(currentInput, nextValue, nextCursor)
          return
        }

        const nextSuggestions = getEnhancedConnectionFilterSuggestions(currentValue, currentCursor)
        if (nextSuggestions.length === 0) {
          setCompletionSession(null)
          return
        }

        const nextIndex = event.shiftKey ? nextSuggestions.length - 1 : 0
        const nextSuggestion = nextSuggestions[nextIndex]
        const { nextCursor, nextValue } = buildConnectionFilterSuggestionResult(
          currentValue,
          nextSuggestion
        )

        setCompletionSession({
          baseValue: currentValue,
          currentIndex: nextIndex,
          suggestions: nextSuggestions
        })
        applyFilterSuggestion(currentInput, nextValue, nextCursor)
        return
      }

      if (event.key === 'Escape') {
        setCompletionSession(null)
      }
    },
    [applyFilterSuggestion, completionSession, filterCursor]
  )

  const renderConnectionItem = useCallback(
    (i: number, connection: ControllerConnectionDetail) => {
      if (!connection) return <div style={{ minHeight: 80 }} />
      const path = connection.metadata.processPath || ''
      const iconUrl = (displayIcon && findProcessMode !== 'off' && iconMap[path]) || ''
      const itemKey = i === 0 ? `${connection.id}-${firstItemRefreshTrigger}` : connection.id
      const displayName =
        deviceNames.get(deviceAddressKey(connection.metadata.sourceIP || '')) ||
        (displayAppName && connection.metadata.processPath
          ? appNameCache[connection.metadata.processPath]
          : undefined)

      return (
        <ConnectionItem
          setSelected={setSelected}
          setIsDetailModalOpen={setIsDetailModalOpen}
          selected={selected}
          iconUrl={iconUrl}
          displayIcon={displayIcon && findProcessMode !== 'off'}
          displayName={displayName}
          close={closeConnection}
          index={i}
          key={itemKey}
          info={connection}
        />
      )
    },
    [
      displayIcon,
      iconMap,
      firstItemRefreshTrigger,
      selected,
      closeConnection,
      appNameCache,
      deviceNames,
      findProcessMode,
      displayAppName
    ]
  )

  const flatMembersRef = useRef(flatMembers)
  flatMembersRef.current = flatMembers
  const flatMemberLocalIndexRef = useRef(flatMemberLocalIndex)
  flatMemberLocalIndexRef.current = flatMemberLocalIndex
  const connectionGroupsRef = useRef(connectionGroups)
  connectionGroupsRef.current = connectionGroups
  const expandedGroupsRef = useRef(expandedGroups)
  expandedGroupsRef.current = expandedGroups
  const selectedRef = useRef(selected)
  selectedRef.current = selected
  const iconMapRefStable = useRef(iconMap)
  iconMapRefStable.current = iconMap
  const appNameCacheRefStable = useRef(appNameCache)
  appNameCacheRefStable.current = appNameCache
  const closeConnectionRef = useRef(closeConnection)
  closeConnectionRef.current = closeConnection
  const displayIconRef = useRef(displayIcon)
  displayIconRef.current = displayIcon
  const displayAppNameRef = useRef(displayAppName)
  displayAppNameRef.current = displayAppName
  const findProcessModeRef = useRef(findProcessMode)
  findProcessModeRef.current = findProcessMode
  const tabRef = useRef(tab)
  tabRef.current = tab

  const toggleGroupRef = useRef(toggleGroup)
  toggleGroupRef.current = toggleGroup
  const toggleGroupStable = useCallback((key: string, currentlyOpen: boolean) => {
    toggleGroupRef.current(key, currentlyOpen)
  }, [])
  const closeGroupRef = useRef(closeGroup)
  closeGroupRef.current = closeGroup
  const closeGroupStable = useCallback((key: string) => {
    closeGroupRef.current(key)
  }, [])

  const renderGroupMember = useCallback((i: number) => {
    const connection = flatMembersRef.current[i]
    if (!connection) return <div style={{ minHeight: 80 }} />
    const path = connection.metadata.processPath || ''
    const displayName =
      displayAppNameRef.current && path ? appNameCacheRefStable.current[path] : undefined
    const localIndex = flatMemberLocalIndexRef.current[i] ?? 0

    return (
      <div className="pl-6" style={{ animation: 'proxy-row-in 0.15s ease both' }}>
        <ConnectionItem
          setSelected={setSelected}
          setIsDetailModalOpen={setIsDetailModalOpen}
          selected={selectedRef.current}
          iconUrl=""
          displayIcon={false}
          displayName={displayName}
          hideProcess
          close={closeConnectionRef.current}
          index={localIndex}
          key={connection.id}
          info={connection}
        />
      </div>
    )
  }, [])

  const renderGroupHeader = useCallback(
    (index: number) => {
      const group = connectionGroupsRef.current[index]
      if (!group) return <div>Never See This</div>
      const path = group.processPath || ''
      const showIcon = displayIconRef.current && findProcessModeRef.current !== 'off'
      const iconUrl = (showIcon && iconMapRefStable.current[path]) || ''
      const displayName =
        displayAppNameRef.current && path ? appNameCacheRefStable.current[path] : undefined

      return (
        <ConnectionGroupHeader
          groupKey={group.key}
          label={group.label}
          count={group.count}
          upload={group.upload}
          download={group.download}
          uploadSpeed={group.uploadSpeed}
          downloadSpeed={group.downloadSpeed}
          expanded={expandedGroupsRef.current.has(group.key)}
          isLast={index === connectionGroupsRef.current.length - 1}
          isClosed={tabRef.current === 'closed'}
          displayIcon={showIcon}
          iconUrl={iconUrl}
          displayName={displayName}
          onToggle={toggleGroupStable}
          onCloseAll={closeGroupStable}
        />
      )
    },
    [toggleGroupStable, closeGroupStable]
  )

  return (
    <BasePage
      title="连接"
      header={
        <>
          <div className="flex">
            <div className="flex items-center">
              <span className="mx-1 text-gray-400">
                ↑ {calcTraffic(connectionsInfo?.uploadTotal ?? 0)}{' '}
              </span>
              <span className="mx-1 text-gray-400">
                ↓ {calcTraffic(connectionsInfo?.downloadTotal ?? 0)}{' '}
              </span>
            </div>
            <Badge.Anchor>
              <Button
                isIconOnly
                size="sm"
                aria-label={tab === 'active' ? '关闭所有连接' : '清空记录'}
                onPress={() => {
                  if (filter === '') {
                    closeAllConnections()
                  } else {
                    filteredConnections.forEach((conn) => {
                      closeConnection(conn.id)
                    })
                  }
                }}
                variant="ghost"
                data-color="default"
                className="app-nodrag ml-1"
              >
                {tab === 'active' ? (
                  <CgClose className="text-lg" />
                ) : (
                  <CgTrash className="text-lg" />
                )}
              </Button>
              <Badge
                className={['mt-2'].filter(Boolean).join(' ')}
                data-color="primary"
                variant="soft"
                data-outline={false}
                data-shape="rectangle"
              >
                <Badge.Label>{filteredConnections.length}</Badge.Label>
              </Badge>
            </Badge.Anchor>
          </div>
          <Button
            size="sm"
            isIconOnly
            aria-label={paused ? '继续' : '暂停'}
            onPress={() =>
              setPaused((p) => {
                pausedRef.current = !p
                return !p
              })
            }
            variant="ghost"
            data-color="default"
            className="app-nodrag ml-2"
          >
            {paused ? <IoPlay className="text-lg" /> : <IoPause className="text-lg" />}
          </Button>
          <Button
            size="sm"
            isIconOnly
            aria-label="连接设置"
            onPress={() => {
              setIsSettingDrawerOpen(true)
              setSettingDrawerReopenSignal((signal) => signal + 1)
            }}
            variant="ghost"
            data-color="default"
            className="app-nodrag"
          >
            <MdTune className="text-lg" />
          </Button>
        </>
      }
    >
      {isDetailModalOpen && selected && (
        <ConnectionDetailModal
          onClose={() => setIsDetailModalOpen(false)}
          connection={selected}
          deviceName={deviceNames.get(deviceAddressKey(selected.metadata.sourceIP || ''))}
        />
      )}
      {isSettingDrawerOpen && (
        <ConnectionSettingDrawer
          reopenSignal={settingDrawerReopenSignal}
          onClose={() => setIsSettingDrawerOpen(false)}
        />
      )}
      <div className="overflow-x-auto sticky top-0 z-40">
        <div className="flex p-2 gap-2">
          <Tabs
            selectedKey={tab}
            onSelectionChange={handleTabChange}
            className="connection-tabs w-fit h-8"
            data-color={tab === 'active' ? 'primary' : 'danger'}
            data-size="sm"
            data-full-width={false}
            variant="secondary"
          >
            <Tabs.List aria-label="选项">
              <Tabs.Tab key="active" id="active">
                {
                  <Badge.Anchor className="items-center gap-0.5 leading-none">
                    <span>活动中</span>
                    <Badge
                      size="sm"
                      data-color={tab === 'active' ? 'primary' : 'default'}
                      variant="soft"
                      data-outline={false}
                      data-shape="circle"
                    >
                      <Badge.Label>{activeConnections.length}</Badge.Label>
                    </Badge>
                  </Badge.Anchor>
                }
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab key="closed" id="closed">
                {
                  <Badge.Anchor className="items-center gap-0.5 leading-none">
                    <span>已关闭</span>
                    <Badge
                      size="sm"
                      data-color={tab === 'closed' ? 'danger' : 'default'}
                      variant="soft"
                      data-outline={false}
                      data-shape="circle"
                    >
                      <Badge.Label>{closedConnections.length}</Badge.Label>
                    </Badge>
                  </Badge.Anchor>
                }
                <Tabs.Indicator />
              </Tabs.Tab>
            </Tabs.List>
          </Tabs>
          <Tooltip isOpen={Boolean(compiledFilter.error)} delay={0}>
            <Tooltip.Trigger className="relative min-w-0 flex-1">
              <InputGroup
                fullWidth
                className={[
                  compiledFilter.error ? 'border-red-500 ring-1 ring-red-500 rounded-lg' : '',
                  'relative h-8 px-3 group-data-[focus-visible=true]:ring-0! group-data-[focus-visible=true]:ring-transparent! group-data-[focus-visible=true]:ring-offset-0!',
                  'overflow-hidden'
                ]
                  .filter(Boolean)
                  .join(' ')}
                isInvalid={Boolean(compiledFilter.error)}
              >
                <InputGroup.Input
                  ref={filterInputRef}
                  value={filter}
                  placeholder="筛选过滤"
                  onKeyDown={handleFilterKeyDown}
                  onFocus={() => {
                    setIsFilterFocused(true)
                    requestAnimationFrame(() => syncFilterCursor())
                  }}
                  onBlur={() => {
                    setCompletionSession(null)
                    requestAnimationFrame(() => {
                      const activeElement = document.activeElement
                      if (activeElement !== filterInputRef.current) {
                        setIsFilterFocused(false)
                      }
                    })
                  }}
                  onClick={() => {
                    setCompletionSession(null)
                    syncFilterCursor()
                  }}
                  onKeyUp={() => syncFilterCursor()}
                  onSelect={handleFilterSelect}
                  className="font-mono text-sm tracking-normal focus-visible:outline-none!"
                  onChange={(event) => handleFilterValueChange(event.target.value)}
                />
                {filter && (
                  <InputGroup.Suffix>
                    <Button
                      size="sm"
                      variant="ghost"
                      isIconOnly
                      aria-label="清空"
                      onPress={(event) => {
                        handleFilterValueChange('')
                        event.target
                          .closest('[data-slot="input-group"]')
                          ?.querySelector('input')
                          ?.focus()
                      }}
                    >
                      ×
                    </Button>
                  </InputGroup.Suffix>
                )}
              </InputGroup>
              {inlineCompletionSuffix ? (
                <div className="pointer-events-none absolute top-1/2 left-3 right-10 z-10 flex -translate-y-1/2 items-center overflow-hidden font-mono text-sm tracking-normal">
                  <div
                    className="flex items-center whitespace-pre"
                    style={{ transform: `translateX(-${filterScrollLeft}px)` }}
                  >
                    <span className="invisible whitespace-pre">{filter}</span>
                    <span className="whitespace-pre text-foreground-400/55">
                      {inlineCompletionSuffix}
                    </span>
                  </div>
                </div>
              ) : null}
            </Tooltip.Trigger>
            <Tooltip.Content placement="left" showArrow={true} offset={10} data-color="danger">
              <Tooltip.Arrow />
              {compiledFilter.error ?? '格式错误'}
            </Tooltip.Content>
          </Tooltip>

          <Select
            aria-label="排序字段"
            className={['w-34 min-w-24 shrink-0'].filter(Boolean).join(' ')}
            data-size="sm"
            value={connectionOrderBy ?? null}
            onChange={handleOrderByChange}
          >
            <Select.Trigger className="data-[hover=true]:bg-default-200">
              <Select.Value />
              <Select.Indicator />
            </Select.Trigger>
            <Select.Popover placement="bottom" shouldFlip containerPadding={56}>
              <ListBox>
                <ListBox.Item key="upload" id="upload" textValue="上传量">
                  上传量
                  <ListBox.ItemIndicator />
                </ListBox.Item>
                <ListBox.Item key="download" id="download" textValue="下载量">
                  下载量
                  <ListBox.ItemIndicator />
                </ListBox.Item>
                <ListBox.Item key="uploadSpeed" id="uploadSpeed" textValue="上传速度">
                  上传速度
                  <ListBox.ItemIndicator />
                </ListBox.Item>
                <ListBox.Item key="downloadSpeed" id="downloadSpeed" textValue="下载速度">
                  下载速度
                  <ListBox.ItemIndicator />
                </ListBox.Item>
                <ListBox.Item key="time" id="time" textValue="时间">
                  时间
                  <ListBox.ItemIndicator />
                </ListBox.Item>
                <ListBox.Item key="process" id="process" textValue="进程名称">
                  进程名称
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              </ListBox>
            </Select.Popover>
          </Select>
          <Button
            size="sm"
            isIconOnly
            aria-label={connectionDirection === 'asc' ? '升序' : '降序'}
            onPress={handleDirectionToggle}
            variant="primary"
            data-color="default"
            className="bg-content2"
          >
            {connectionDirection === 'asc' ? (
              <HiSortAscending className="text-lg" />
            ) : (
              <HiSortDescending className="text-lg" />
            )}
          </Button>
        </div>
        <Separator />
      </div>
      <div className="h-[calc(100vh-100px)] mt-px">
        {grouped ? (
          connectionGroups.length > 0 ? (
            <GroupedVirtuoso
              key="connections-grouped"
              groupCounts={groupCounts}
              groupContent={renderGroupHeader}
              itemContent={renderGroupMember}
              defaultItemHeight={80}
              overscan={200}
            />
          ) : (
            <div className="h-full flex items-center justify-center text-foreground-500">
              {filter === '' ? '暂无连接' : '没有匹配的进程'}
            </div>
          )
        ) : (
          <Virtuoso
            key="connections-flat"
            data={filteredConnections}
            itemContent={renderConnectionItem}
          />
        )}
      </div>
    </BasePage>
  )
}

export default Connections
