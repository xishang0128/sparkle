import { Chip, Button, Spinner, Card, Avatar } from '@heroui/react'
import { Pressable } from 'react-aria'

import BasePage from '@renderer/components/base/base-page'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import {
  getImageDataURL,
  ipGuardCheckGroupPurity,
  mihomoChangeProxy,
  mihomoCloseConnections,
  mihomoGroupDelay,
  mihomoProxyDelay
} from '@renderer/utils/ipc'
import { FaLocationCrosshairs } from 'react-icons/fa6'
import { LuShieldCheck } from 'react-icons/lu'
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react'
import { GroupedVirtuoso, GroupedVirtuosoHandle } from 'react-virtuoso'
import ProxyItem from '@renderer/components/proxies/proxy-item'
import ProxySettingDrawer from '@renderer/components/proxies/proxy-setting-drawer'
import { IoIosArrowBack } from 'react-icons/io'
import { MdDoubleArrow, MdOutlineSpeed, MdTune } from 'react-icons/md'
import { useGroups } from '@renderer/hooks/use-groups'
import CollapseInput from '@renderer/components/base/collapse-input'
import { includesIgnoreCase } from '@renderer/utils/includes'
import { useControledMihomoConfig } from '@renderer/hooks/use-controled-mihomo-config'
import { runDelayTestsWithConcurrency } from '@renderer/utils/delay-test'

type ProxyLike = ControllerProxiesDetail | ControllerGroupDetail

const EMPTY_PROXIES: ProxyLike[] = []

function getProxyDelay(proxy: ProxyLike): number {
  return proxy.history.length > 0 ? proxy.history[proxy.history.length - 1].delay : -1
}

function compareProxyDelay(a: ProxyLike, b: ProxyLike): number {
  const delayA = getProxyDelay(a)
  const delayB = getProxyDelay(b)
  if (delayA === -1) return -1
  if (delayB === -1) return 1
  if (delayA === 0) return 1
  if (delayB === 0) return -1
  return delayA - delayB
}

function getProviderName(proxy: ProxyLike): string | undefined {
  return 'provider-name' in proxy ? proxy['provider-name'] : undefined
}

interface GroupHeaderProps {
  index: number
  group: ControllerMixedGroup
  isOpen: boolean
  isLast: boolean
  groupDisplayLayout: 'hidden' | 'single' | 'double'
  searchValue: string
  delaying: boolean
  checkingPurity: boolean
  onToggle: (index: number, currentlyOpen: boolean) => void
  onUpdateSearch: (index: number, value: string) => void
  onScrollToProxy: (index: number) => void
  onGroupDelay: (index: number) => void
  onGroupPurity: (index: number) => void
}

const GroupHeader = memo(function GroupHeader({
  index,
  group,
  isOpen,
  isLast,
  groupDisplayLayout,
  searchValue,
  delaying,
  checkingPurity,
  onToggle,
  onUpdateSearch,
  onScrollToProxy,
  onGroupDelay,
  onGroupPurity
}: GroupHeaderProps) {
  return (
    <div className={`w-full pt-2 ${isLast && !isOpen ? 'pb-2' : ''} px-2`}>
      <Pressable onPress={() => onToggle(index, isOpen)}>
        <Card className="w-full" data-pressable="true" role="button" tabIndex={0}>
          <Card.Content
            className={`h-14 w-full overflow-hidden py-2 pr-3 ${group.icon ? 'pl-2' : 'pl-3'}`}
          >
            <div className="flex h-full min-h-0 justify-between">
              <div className="flex h-full min-w-0 items-center overflow-hidden whitespace-nowrap">
                {group.icon ? (
                  <Avatar
                    className="mr-3 h-10 w-10 shrink-0 bg-transparent overflow-visible! rounded-none!"
                    size="md"
                  >
                    <Avatar.Image
                      className="object-contain"
                      src={
                        group.icon.startsWith('<svg')
                          ? `data:image/svg+xml;utf8,${group.icon}`
                          : localStorage.getItem(group.icon) || group.icon
                      }
                    />
                  </Avatar>
                ) : null}
                <div className="flex min-w-0 flex-col justify-center">
                  <div
                    className={`truncate ${groupDisplayLayout === 'double' ? 'text-md leading-5' : 'text-lg leading-tight'}`}
                  >
                    <span className="flag-emoji inline-block">{group.name}</span>
                    {groupDisplayLayout === 'single' && (
                      <>
                        <div className="inline ml-2 text-sm text-foreground-500">{group.type}</div>
                        <div className="inline flag-emoji ml-2 text-sm text-foreground-500">
                          {group.now}
                        </div>
                      </>
                    )}
                  </div>
                  {groupDisplayLayout === 'double' && (
                    <div className="truncate text-[10px] leading-4 text-foreground-500">
                      <span>{group.type}</span>
                      <span className="flag-emoji ml-1 inline-block">{group.now}</span>
                    </div>
                  )}
                </div>
              </div>
              <div className="flex shrink-0 items-center">
                <div
                  className="flex items-center"
                  onClick={(e) => e.stopPropagation()}
                  onPointerDown={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.stopPropagation()}
                >
                  <Chip
                    size="sm"
                    data-color="default"
                    variant="primary"
                    className={['my-1 mr-2'].filter(Boolean).join(' ')}
                  >
                    <Chip.Label>{group.all.length}</Chip.Label>
                  </Chip>
                  <CollapseInput
                    value={searchValue}
                    onValueChange={(v) => onUpdateSearch(index, v)}
                  />
                  <Button
                    size="sm"
                    isIconOnly
                    onPress={() => onScrollToProxy(index)}
                    variant="ghost"
                    data-color="default"
                  >
                    <FaLocationCrosshairs className="text-lg text-foreground-500" />
                  </Button>
                  <Button
                    size="sm"
                    isIconOnly
                    onPress={() => onGroupDelay(index)}
                    variant="ghost"
                    data-color="default"
                    isPending={delaying}
                    isDisabled={delaying}
                    aria-label="延迟测速"
                  >
                    {delaying ? (
                      <Spinner size="sm" color="current" />
                    ) : (
                      <MdOutlineSpeed className="text-lg text-foreground-500" />
                    )}
                  </Button>
                  <Button
                    size="sm"
                    isIconOnly
                    onPress={() => onGroupPurity(index)}
                    variant="ghost"
                    data-color="default"
                    isPending={checkingPurity}
                    isDisabled={checkingPurity}
                    aria-label="检测纯净度"
                  >
                    {checkingPurity ? (
                      <Spinner size="sm" color="current" />
                    ) : (
                      <LuShieldCheck className="text-lg text-foreground-500" />
                    )}
                  </Button>
                </div>
                <IoIosArrowBack
                  className={`transition duration-200 ml-2 h-8 text-lg text-foreground-500 flex items-center ${isOpen ? '-rotate-90' : ''}`}
                />
              </div>
            </div>
          </Card.Content>
        </Card>
      </Pressable>
    </div>
  )
})

interface ProxyGroupPageCache {
  isOpen: Record<string, boolean>
  searchValue: Record<string, string>
  purityMap: Record<string, IpGuardNodePurity>
  scrollTop: number
}

const proxyGroupPageCache: ProxyGroupPageCache = {
  isOpen: {},
  searchValue: {},
  purityMap: {},
  scrollTop: 0
}

const Proxies: React.FC = () => {
  const { controledMihomoConfig } = useControledMihomoConfig()
  const { mode = 'rule' } = controledMihomoConfig || {}
  const { groups = [], mutate } = useGroups()
  const { appConfig } = useAppConfig()
  const {
    proxyDisplayLayout = 'double',
    groupDisplayLayout = 'double',
    showGroupSelectedProxy = false,
    showProxyDetailTooltip = false,
    proxyDisplayOrder = 'default',
    autoCloseConnection = true,
    closeMode = 'all',
    proxyCols = 'auto',
    delayTestUrlScope = 'group',
    delayTestUseGroupApi = false,
    delayTestConcurrency,
    rememberProxyGroupOpenState = false
  } = appConfig || {}
  const [cols, setCols] = useState(1)
  const [isOpen, setIsOpen] = useState<boolean[]>(() => {
    if (
      rememberProxyGroupOpenState &&
      groups.length > 0 &&
      Object.keys(proxyGroupPageCache.isOpen).length > 0
    ) {
      return groups.map((group) => proxyGroupPageCache.isOpen[group.name] ?? false)
    }
    return Array(groups.length).fill(false)
  })
  const [isOpenContent, setIsOpenContent] = useState<boolean[]>(isOpen)
  const isOpenContentRef = useRef<boolean[]>(isOpen)
  isOpenContentRef.current = isOpenContent
  const [delaying, setDelaying] = useState(Array(groups.length).fill(false))
  const [checkingPurity, setCheckingPurity] = useState(Array(groups.length).fill(false))
  const [purityMap, setPurityMap] = useState<Record<string, IpGuardNodePurity>>(
    () => proxyGroupPageCache.purityMap
  )
  const [searchValue, setSearchValue] = useState<string[]>(() => {
    if (
      rememberProxyGroupOpenState &&
      groups.length > 0 &&
      Object.keys(proxyGroupPageCache.searchValue).length > 0
    ) {
      return groups.map((group) => proxyGroupPageCache.searchValue[group.name] ?? '')
    }
    return Array(groups.length).fill('')
  })
  const [isSettingDrawerOpen, setIsSettingDrawerOpen] = useState(false)
  const [settingDrawerReopenSignal, setSettingDrawerReopenSignal] = useState(0)
  const [initialScrollTop] = useState(() =>
    rememberProxyGroupOpenState ? proxyGroupPageCache.scrollTop : 0
  )
  const virtuosoRef = useRef<GroupedVirtuosoHandle>(null)
  const pendingScrollRef = useRef<number | null>(null)
  const scrollerElRef = useRef<HTMLElement | null>(null)
  const rememberProxyGroupOpenStateRef = useRef(rememberProxyGroupOpenState)
  rememberProxyGroupOpenStateRef.current = rememberProxyGroupOpenState
  const previousGroupsRef = useRef(groups)

  const scrollerRef = useCallback((el: Window | HTMLElement | null) => {
    if (scrollerElRef.current) {
      if (rememberProxyGroupOpenStateRef.current && scrollerElRef.current.isConnected) {
        proxyGroupPageCache.scrollTop = scrollerElRef.current.scrollTop
      }
      scrollerElRef.current.onscroll = null
    }
    scrollerElRef.current = el instanceof HTMLElement ? el : null
    if (scrollerElRef.current) {
      const htmlEl = scrollerElRef.current
      htmlEl.onscroll = () => {
        if (rememberProxyGroupOpenStateRef.current) {
          proxyGroupPageCache.scrollTop = htmlEl.scrollTop
        }
      }
    }
  }, [])

  useLayoutEffect(() => {
    const previousGroups = previousGroupsRef.current
    previousGroupsRef.current = groups
    if (
      previousGroups.length === groups.length &&
      previousGroups.every((group, index) => group.name === groups[index].name)
    ) {
      return
    }

    const remapByGroupName = <T,>(
      prev: T[],
      getFallback: (group: ControllerMixedGroup) => T
    ): T[] => {
      const previousValues = new Map(
        previousGroups.map((group, index) => [group.name, prev[index]] as const)
      )
      return groups.map((group) => previousValues.get(group.name) ?? getFallback(group))
    }

    const getOpenFallback = (group: ControllerMixedGroup): boolean =>
      rememberProxyGroupOpenStateRef.current
        ? (proxyGroupPageCache.isOpen[group.name] ?? false)
        : false
    setIsOpen((prev) => remapByGroupName(prev, getOpenFallback))
    setIsOpenContent((prev) => remapByGroupName(prev, getOpenFallback))
    setSearchValue((prev) =>
      remapByGroupName(prev, (group) =>
        rememberProxyGroupOpenStateRef.current
          ? (proxyGroupPageCache.searchValue[group.name] ?? '')
          : ''
      )
    )
    setDelaying((prev) => remapByGroupName(prev, () => false))
    setCheckingPurity((prev) => remapByGroupName(prev, () => false))
  }, [groups])

  const { groupCounts, allProxies } = useMemo(() => {
    const groupCounts: number[] = []
    const allProxies: ProxyLike[][] = []
    groups.forEach((group, index) => {
      if (isOpenContent[index]) {
        const searchText = searchValue[index] || ''
        let groupProxies = searchText
          ? group.all.filter((proxy) => proxy && includesIgnoreCase(proxy.name, searchText))
          : (group.all as ProxyLike[])

        if (proxyDisplayOrder === 'delay') {
          groupProxies = [...groupProxies].sort(compareProxyDelay)
        }
        if (proxyDisplayOrder === 'name') {
          groupProxies = [...groupProxies].sort((a, b) => a.name.localeCompare(b.name))
        }

        groupCounts.push(Math.ceil(groupProxies.length / cols))
        allProxies.push(groupProxies)
      } else {
        groupCounts.push(0)
        allProxies.push(EMPTY_PROXIES)
      }
    })
    return { groupCounts, allProxies }
  }, [groups, isOpenContent, proxyDisplayOrder, cols, searchValue])

  const onChangeProxy = useCallback(
    async (group: string, proxy: string): Promise<void> => {
      await mihomoChangeProxy(group, proxy)
      if (autoCloseConnection) {
        if (closeMode === 'all') {
          await mihomoCloseConnections()
        } else if (closeMode === 'group') {
          await mihomoCloseConnections(group)
        }
      }
      mutate()
    },
    [autoCloseConnection, closeMode, mutate]
  )

  const getDelayTestUrl = useCallback(
    (group?: ControllerMixedGroup): string | undefined => {
      if (delayTestUrlScope === 'global') return undefined
      return group?.testUrl
    },
    [delayTestUrlScope]
  )

  const onProxyDelay = useCallback(
    async (proxy: ProxyLike, group?: ControllerMixedGroup): Promise<ControllerProxiesDelay> => {
      return await mihomoProxyDelay(proxy.name, getDelayTestUrl(group), getProviderName(proxy))
    },
    [getDelayTestUrl]
  )

  const setGroupDelaying = useCallback((index: number, value: boolean): void => {
    setDelaying((prev) => {
      const newDelaying = [...prev]
      newDelaying[index] = value
      return newDelaying
    })
  }, [])

  const onGroupDelay = useCallback(
    async (index: number): Promise<void> => {
      const group = groups[index]
      if (!group) return

      const openedProxies = allProxies[index] || EMPTY_PROXIES
      const proxies = openedProxies.length > 0 ? openedProxies : group.all
      if (proxies.length === 0) return

      if (openedProxies.length === 0) {
        if (rememberProxyGroupOpenStateRef.current) {
          proxyGroupPageCache.isOpen[group.name] = true
        }
        setIsOpen((prev) => {
          const newOpen = [...prev]
          newOpen[index] = true
          return newOpen
        })
        setTimeout(() => {
          setIsOpenContent((prev) => {
            const newOpen = [...prev]
            newOpen[index] = true
            return newOpen
          })
        }, 0)
      }

      const testUrl = getDelayTestUrl(group)
      setGroupDelaying(index, true)

      try {
        if (delayTestUseGroupApi) {
          await mihomoGroupDelay(group.name, testUrl)
          return
        }

        await runDelayTestsWithConcurrency(proxies, delayTestConcurrency, async (proxy) => {
          try {
            await mihomoProxyDelay(proxy.name, testUrl, getProviderName(proxy))
          } catch {
            // ignore
          }
        })
      } catch {
        // ignore
      } finally {
        mutate()
        setGroupDelaying(index, false)
      }
    },
    [
      allProxies,
      groups,
      delayTestUseGroupApi,
      delayTestConcurrency,
      mutate,
      getDelayTestUrl,
      setGroupDelaying
    ]
  )

  const setGroupCheckingPurity = useCallback((index: number, value: boolean): void => {
    setCheckingPurity((prev) => {
      const next = [...prev]
      next[index] = value
      return next
    })
  }, [])

  const onGroupPurity = useCallback(
    async (index: number): Promise<void> => {
      const group = groups[index]
      if (!group) return

      const openedProxies = allProxies[index] || EMPTY_PROXIES
      const proxies = openedProxies.length > 0 ? openedProxies : group.all
      if (proxies.length === 0) return

      if (openedProxies.length === 0) {
        if (rememberProxyGroupOpenStateRef.current) {
          proxyGroupPageCache.isOpen[group.name] = true
        }
        setIsOpen((prev) => {
          const newOpen = [...prev]
          newOpen[index] = true
          return newOpen
        })
        setTimeout(() => {
          setIsOpenContent((prev) => {
            const newOpen = [...prev]
            newOpen[index] = true
            return newOpen
          })
        }, 0)
      }

      setGroupCheckingPurity(index, true)
      try {
        const res = await ipGuardCheckGroupPurity(
          group.name,
          proxies.map((p) => p.name),
          group.now
        )
        setPurityMap((prev) => {
          const merged = { ...prev, ...res }
          proxyGroupPageCache.purityMap = merged
          return merged
        })
      } catch {
        // ignore
      } finally {
        setGroupCheckingPurity(index, false)
      }
    },
    [allProxies, groups, setGroupCheckingPurity]
  )

  const calcCols = useCallback((): number => {
    if (window.matchMedia('(min-width: 1536px)').matches) {
      return 5
    } else if (window.matchMedia('(min-width: 1280px)').matches) {
      return 4
    } else if (window.matchMedia('(min-width: 1024px)').matches) {
      return 3
    } else {
      return 2
    }
  }, [])

  const toggleOpen = useCallback((index: number, currentlyOpen: boolean) => {
    const newVal = !currentlyOpen
    if (rememberProxyGroupOpenStateRef.current) {
      const groupName = groupsRef.current[index]?.name
      if (groupName) proxyGroupPageCache.isOpen[groupName] = newVal
    }
    setIsOpen((prev) => {
      const newOpen = [...prev]
      newOpen[index] = newVal
      return newOpen
    })
    if (currentlyOpen) {
      setIsOpenContent((prev) => {
        const newOpen = [...prev]
        newOpen[index] = false
        return newOpen
      })
    } else {
      setTimeout(() => {
        setIsOpenContent((prev) => {
          const newOpen = [...prev]
          newOpen[index] = true
          return newOpen
        })
      }, 0)
    }
  }, [])

  const updateSearchValue = useCallback((index: number, value: string) => {
    if (rememberProxyGroupOpenStateRef.current) {
      const groupName = groupsRef.current[index]?.name
      if (groupName) proxyGroupPageCache.searchValue[groupName] = value
    }
    setSearchValue((prev) => {
      const newSearchValue = [...prev]
      newSearchValue[index] = value
      return newSearchValue
    })
    if (value) {
      setIsOpen((prev) => {
        if (prev[index]) return prev
        if (rememberProxyGroupOpenStateRef.current) {
          const groupName = groupsRef.current[index]?.name
          if (groupName) proxyGroupPageCache.isOpen[groupName] = true
        }
        const newOpen = [...prev]
        newOpen[index] = true
        return newOpen
      })
      setTimeout(() => {
        setIsOpenContent((prev) => {
          if (prev[index]) return prev
          const newOpen = [...prev]
          newOpen[index] = true
          return newOpen
        })
      }, 0)
    }
  }, [])

  const doScrollToCurrentProxy = useCallback(
    (index: number) => {
      let i = 0
      for (let j = 0; j < index; j++) {
        i += groupCounts[j]
      }
      const proxies = allProxies[index].length > 0 ? allProxies[index] : groups[index].all
      i += Math.floor(proxies.findIndex((proxy) => proxy.name === groups[index].now) / cols)
      virtuosoRef.current?.scrollToIndex({
        index: Math.floor(i),
        align: 'start',
        behavior: 'smooth'
      })
    },
    [groupCounts, allProxies, groups, cols]
  )

  useEffect(() => {
    if (pendingScrollRef.current !== null && isOpenContent[pendingScrollRef.current]) {
      const index = pendingScrollRef.current
      pendingScrollRef.current = null
      setTimeout(() => doScrollToCurrentProxy(index), 150)
    }
  }, [isOpenContent, doScrollToCurrentProxy])

  const scrollToCurrentProxy = useCallback(
    (index: number) => {
      if (!isOpenContentRef.current[index]) {
        pendingScrollRef.current = index
        setIsOpen((prev) => {
          const newOpen = [...prev]
          newOpen[index] = true
          return newOpen
        })
        setTimeout(() => {
          setIsOpenContent((prev) => {
            const newOpen = [...prev]
            newOpen[index] = true
            return newOpen
          })
        }, 0)
      } else {
        doScrollToCurrentProxy(index)
      }
    },
    [doScrollToCurrentProxy]
  )

  const onGroupDelayRef = useRef(onGroupDelay)
  onGroupDelayRef.current = onGroupDelay
  const onGroupDelayStable = useCallback((i: number) => {
    onGroupDelayRef.current(i)
  }, [])

  const onGroupPurityRef = useRef(onGroupPurity)
  onGroupPurityRef.current = onGroupPurity
  const onGroupPurityStable = useCallback((i: number) => {
    onGroupPurityRef.current(i)
  }, [])

  const scrollToCurrentProxyRef = useRef(scrollToCurrentProxy)
  scrollToCurrentProxyRef.current = scrollToCurrentProxy
  const scrollToCurrentProxyStable = useCallback((i: number) => {
    scrollToCurrentProxyRef.current(i)
  }, [])

  // stable refs for Virtuoso callbacks
  const groupsRef = useRef(groups)
  groupsRef.current = groups
  const groupDisplayLayoutRef = useRef(groupDisplayLayout)
  groupDisplayLayoutRef.current = groupDisplayLayout
  const searchValueRef = useRef(searchValue)
  searchValueRef.current = searchValue
  const delayingRef = useRef(delaying)
  delayingRef.current = delaying
  const checkingPurityRef = useRef(checkingPurity)
  checkingPurityRef.current = checkingPurity
  const purityMapRef = useRef(purityMap)
  purityMapRef.current = purityMap
  const groupCountsRef = useRef(groupCounts)
  groupCountsRef.current = groupCounts
  const allProxiesRef = useRef(allProxies)
  allProxiesRef.current = allProxies
  const colsRef = useRef(cols)
  colsRef.current = cols
  const mutateRef = useRef(mutate)
  mutateRef.current = mutate
  const onProxyDelayRef = useRef(onProxyDelay)
  onProxyDelayRef.current = onProxyDelay
  const onChangeProxyRef = useRef(onChangeProxy)
  onChangeProxyRef.current = onChangeProxy
  const proxyDisplayLayoutRef = useRef(proxyDisplayLayout)
  proxyDisplayLayoutRef.current = proxyDisplayLayout
  const showGroupSelectedProxyRef = useRef(showGroupSelectedProxy)
  showGroupSelectedProxyRef.current = showGroupSelectedProxy
  const showProxyDetailTooltipRef = useRef(showProxyDetailTooltip)
  showProxyDetailTooltipRef.current = showProxyDetailTooltip
  const proxyCols2Ref = useRef(proxyCols)
  proxyCols2Ref.current = proxyCols
  const toggleOpenRef = useRef(toggleOpen)
  toggleOpenRef.current = toggleOpen
  const updateSearchValueRef = useRef(updateSearchValue)
  updateSearchValueRef.current = updateSearchValue

  useEffect(() => {
    groups.forEach((group) => {
      if (group.icon && group.icon.startsWith('http') && !localStorage.getItem(group.icon)) {
        getImageDataURL(group.icon).then((dataURL) => {
          localStorage.setItem(group.icon, dataURL)
          mutate()
        })
      }
    })
  }, [groups, mutate])

  useEffect(() => {
    if (proxyCols !== 'auto') {
      setCols(parseInt(proxyCols))
      return
    }
    setCols(calcCols())
    const handleResize = (): void => {
      setCols(calcCols())
    }
    window.addEventListener('resize', handleResize)
    return (): void => {
      window.removeEventListener('resize', handleResize)
    }
  }, [proxyCols, calcCols])

  const groupContent = useCallback(
    (index: number) => {
      const g = groupsRef.current
      return g[index] ? (
        <GroupHeader
          index={index}
          group={g[index]}
          isOpen={isOpen[index]}
          isLast={index === g.length - 1}
          groupDisplayLayout={groupDisplayLayoutRef.current}
          searchValue={searchValueRef.current[index]}
          delaying={delayingRef.current[index]}
          checkingPurity={checkingPurityRef.current[index]}
          onToggle={toggleOpenRef.current}
          onUpdateSearch={updateSearchValueRef.current}
          onScrollToProxy={scrollToCurrentProxyStable}
          onGroupDelay={onGroupDelayStable}
          onGroupPurity={onGroupPurityStable}
        />
      ) : (
        <div>Never See This</div>
      )
    },
    [
      isOpen,
      delaying,
      checkingPurity,
      scrollToCurrentProxyStable,
      onGroupDelayStable,
      onGroupPurityStable
    ]
  )

  const itemContent = useCallback(
    (index: number, groupIndex: number) => {
      const gc = groupCountsRef.current
      const ap = allProxiesRef.current
      const grps = groupsRef.current
      const c = colsRef.current
      const pCols = proxyCols2Ref.current
      const pLayout = proxyDisplayLayoutRef.current
      const showGroupSelected = showGroupSelectedProxyRef.current
      const showTooltip = showProxyDetailTooltipRef.current
      const pMap = purityMapRef.current
      let innerIndex = index
      for (let i = 0; i < groupIndex; i++) {
        innerIndex -= gc[i]
      }
      const proxies = ap[groupIndex]
      const items: ReactNode[] = []
      for (let i = 0; i < c; i++) {
        const proxy = proxies[innerIndex * c + i]
        if (!proxy) continue
        items.push(
          <ProxyItem
            key={proxy.name}
            mutateProxies={mutateRef.current}
            onProxyDelay={onProxyDelayRef.current}
            onSelect={onChangeProxyRef.current}
            proxy={proxy}
            group={grps[groupIndex]}
            proxyDisplayLayout={pLayout}
            showGroupSelectedProxy={showGroupSelected}
            showProxyDetailTooltip={showTooltip}
            selected={proxy.name === grps[groupIndex].now}
            purity={pMap[proxy.name]}
          />
        )
      }
      return proxies ? (
        <div
          style={{
            animation: 'proxy-row-in 0.15s ease both',
            ...(pCols !== 'auto' ? { gridTemplateColumns: `repeat(${pCols}, minmax(0, 1fr))` } : {})
          }}
          className={`grid ${
            pCols === 'auto'
              ? 'sm:grid-cols-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5'
              : ''
          } ${groupIndex === gc.length - 1 && innerIndex === gc[groupIndex] - 1 ? 'pb-2' : ''} gap-2 pt-2 mx-2`}
        >
          {items}
        </div>
      ) : (
        <div>Never See This</div>
      )
    },
    [purityMap]
  )

  return (
    <BasePage
      title="代理组"
      header={
        <Button
          size="sm"
          isIconOnly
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
      }
    >
      {isSettingDrawerOpen && (
        <ProxySettingDrawer
          reopenSignal={settingDrawerReopenSignal}
          onClose={() => setIsSettingDrawerOpen(false)}
        />
      )}
      {mode === 'direct' ? (
        <div className="h-full w-full flex justify-center items-center">
          <div className="flex flex-col items-center">
            <MdDoubleArrow className="text-foreground-500 text-[100px]" />
            <h2 className="text-foreground-500 text-[20px]">直连模式</h2>
          </div>
        </div>
      ) : (
        <div className="h-[calc(100vh-50px)]">
          <GroupedVirtuoso
            ref={virtuosoRef}
            scrollerRef={scrollerRef}
            initialScrollTop={initialScrollTop}
            groupCounts={groupCounts}
            groupContent={groupContent}
            itemContent={itemContent}
            defaultItemHeight={72}
            overscan={200}
          />
        </div>
      )}
    </BasePage>
  )
}

export default Proxies
