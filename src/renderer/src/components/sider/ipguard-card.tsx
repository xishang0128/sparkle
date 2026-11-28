import { Button, Card } from '@heroui/react'
import BorderSwitch from '@renderer/components/base/border-swtich'
import { useLocation } from 'react-router-dom'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { ipGuardGetStatus, ipGuardToggle } from '@renderer/utils/ipc'
import React, { useEffect } from 'react'
import { LuShieldAlert, LuShieldCheck, LuShieldOff } from 'react-icons/lu'
import useSWR from 'swr'
import SiderItem from './sider-item'

interface Props {
  iconOnly?: boolean
  expanded?: boolean
}

const IpGuardCard: React.FC<Props> = (props) => {
  const { appConfig } = useAppConfig()
  const { iconOnly, expanded } = props
  const { ipguardCardStatus = 'col-span-1', disableAnimation = false } = appConfig || {}
  const location = useLocation()
  const match = location.pathname.includes('/ipguard')

  const { data: status, mutate } = useSWR('ipGuardStatus', ipGuardGetStatus, {
    refreshInterval: 4000,
    shouldRetryOnError: false
  })

  useEffect(() => {
    const handler = (_e: unknown, next: IpGuardStatus): void => {
      void mutate(next, false)
    }
    window.electron.ipcRenderer.on('ipguard-status', handler)
    return (): void => {
      window.electron.ipcRenderer.removeListener('ipguard-status', handler)
    }
  }, [mutate])

  const {
    attributes,
    listeners,
    setNodeRef,
    transform: tf,
    transition,
    isDragging
  } = useSortable({
    id: 'ipguard'
  })
  const transform = tf ? { x: tf.x, y: tf.y, scaleX: 1, scaleY: 1 } : null

  const isEnabled = Boolean(status?.enabled)
  const isBlocked = isEnabled && status?.state === 'BLOCKED'

  const onToggle = async (nextEnabled: boolean): Promise<void> => {
    const next = await ipGuardToggle(nextEnabled)
    await mutate(next, false)
  }

  const renderIcon = (className: string): React.JSX.Element => {
    if (!isEnabled) return <LuShieldOff className={className} />
    if (isBlocked) return <LuShieldAlert className={className} />
    return <LuShieldCheck className={className} />
  }

  if (iconOnly) {
    return (
      <SiderItem
        className={ipguardCardStatus}
        title="IP 防护"
        route="/ipguard"
        icon={renderIcon('text-[20px]')}
        expanded={expanded}
      >
        <BorderSwitch
          isShowBorder={match && isEnabled}
          isSelected={isEnabled}
          onValueChange={onToggle}
        />
      </SiderItem>
    )
  }

  return (
    <div
      ref={setNodeRef}
      style={{
        position: 'relative',
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 'calc(infinity)' : undefined
      }}
      className={`${ipguardCardStatus} ipguard-card`}
    >
      <Card
        {...attributes}
        {...listeners}
        className={[
          'w-full',
          `${match ? 'bg-primary' : 'hover:bg-primary/30'} ${isDragging ? `${disableAnimation ? '' : 'scale-[0.95]'} tap-highlight-transparent` : ''}`
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <Card.Content className="pb-1 pt-0 px-0 overflow-y-visible">
          <div className="flex justify-between">
            <Button
              isIconOnly
              variant="secondary"
              data-color="default"
              className="bg-transparent pointer-events-none"
            >
              {renderIcon(
                `${match ? 'text-primary-foreground' : isBlocked ? 'text-danger' : 'text-foreground'} text-[22px] font-bold`
              )}
            </Button>
            <BorderSwitch
              isShowBorder={match && isEnabled}
              isSelected={isEnabled}
              onValueChange={onToggle}
            />
          </div>
        </Card.Content>
        <Card.Footer className="pt-1">
          <h3
            className={`text-md font-bold ${match ? 'text-primary-foreground' : 'text-foreground'}`}
          >
            IP 防护
          </h3>
        </Card.Footer>
      </Card>
    </div>
  )
}

export default IpGuardCard
