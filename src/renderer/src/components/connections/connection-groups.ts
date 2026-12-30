import { deviceAddressKey } from '@renderer/utils/gateway-devices'
import { orderRows, type OrderHistory } from './connection-order'

export type ConnectionGroupSort =
  'name' | 'count' | 'upload' | 'download' | 'uploadSpeed' | 'downloadSpeed'

export interface ConnectionGroup {
  key: string
  label: string
  process: string
  processPath: string
  sourceIP: string
  count: number
  upload: number
  download: number
  uploadSpeed: number
  downloadSpeed: number
  connections: ControllerConnectionDetail[]
}

export function groupKey(conn: ControllerConnectionDetail): string {
  const process = conn.metadata.process || ''
  return process !== '' ? process : conn.metadata.sourceIP || ''
}

export interface GroupOrderHistory {
  groups: OrderHistory
  members: Map<string, OrderHistory>
}

export function buildConnectionGroups(
  connections: ControllerConnectionDetail[],
  sort: ConnectionGroupSort,
  asc: boolean,
  deviceNames: ReadonlyMap<string, string>,
  compare: (a: ControllerConnectionDetail, b: ControllerConnectionDetail) => number,
  previous?: GroupOrderHistory
): { rows: ConnectionGroup[]; history: GroupOrderHistory } {
  const groups = new Map<string, ConnectionGroup>()

  for (const conn of connections) {
    const key = groupKey(conn)
    const process = conn.metadata.process || ''
    let group = groups.get(key)
    if (!group) {
      group = {
        key,
        label:
          process ||
          deviceNames.get(deviceAddressKey(conn.metadata.sourceIP || '')) ||
          conn.metadata.sourceIP ||
          '',
        process,
        processPath: conn.metadata.processPath || '',
        sourceIP: conn.metadata.sourceIP || '',
        count: 0,
        upload: 0,
        download: 0,
        uploadSpeed: 0,
        downloadSpeed: 0,
        connections: []
      }
      groups.set(key, group)
    }

    group.count += 1
    group.upload += conn.upload || 0
    group.download += conn.download || 0
    group.uploadSpeed += conn.uploadSpeed || 0
    group.downloadSpeed += conn.downloadSpeed || 0
    group.connections.push(conn)
    if (!group.processPath && conn.metadata.processPath) {
      group.processPath = conn.metadata.processPath
    }
  }

  const members = new Map<string, OrderHistory>()
  for (const group of groups.values()) {
    const ordered = orderRows(
      group.connections,
      (conn) => conn.id,
      compare,
      previous?.members.get(group.key)
    )
    group.connections = ordered.rows
    members.set(group.key, ordered.history)
  }

  const ordered = orderRows(
    Array.from(groups.values()),
    (group) => group.key,
    groupComparator(sort, asc),
    previous?.groups
  )
  return { rows: ordered.rows, history: { groups: ordered.history, members } }
}

function groupComparator(
  sort: ConnectionGroupSort,
  asc: boolean
): (a: ConnectionGroup, b: ConnectionGroup) => number {
  const dir = asc ? 1 : -1
  switch (sort) {
    case 'count':
    case 'upload':
    case 'download':
    case 'uploadSpeed':
    case 'downloadSpeed':
      return (a, b) => (a[sort] - b[sort]) * dir
    case 'name':
    default:
      return (a, b) => a.label.toLowerCase().localeCompare(b.label.toLowerCase()) * dir
  }
}
