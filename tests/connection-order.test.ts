import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  orderRows,
  type OrderHistory
} from '../src/renderer/src/components/connections/connection-order'
import { buildConnectionGroups } from '../src/renderer/src/components/connections/connection-groups'

function snapshot(ids: string, previous?: OrderHistory) {
  const rows = [...ids].map((id, index) => ({ id, speed: ids.length - index }))
  const result = orderRows(
    rows,
    (row) => row.id,
    (a, b) => b.speed - a.speed,
    previous
  )
  for (const row of result.rows)
    assert.equal(
      row,
      rows.find((item) => item.id === row.id)
    )
  return { order: result.rows.map((row) => row.id).join(''), history: result.history }
}

test('one-sample reversals leave rows in place but refresh their values', () => {
  let state = snapshot('ab')
  for (const order of ['ba', 'ab', 'ba', 'ab', 'ba']) {
    state = snapshot(order, state.history)
    assert.equal(state.order, 'ab')
  }
  assert.equal(snapshot('ba', state.history).order, 'ba')
})

test('a sustained jump moves in stages and settles at the exact rank', () => {
  const target = 'habcdefg'
  let state = snapshot(target, snapshot('abcdefgh').history)
  assert.equal(state.order, 'abcdefgh')
  state = snapshot(target, state.history)
  assert.ok(state.order.indexOf('h') > 0 && state.order.indexOf('h') < 7)
  for (let i = 0; i < 6; i++) state = snapshot(target, state.history)
  assert.equal(state.order, target)
})

test('insertions use current slots, removals are pruned and resets apply immediately', () => {
  const first = snapshot('abcd')
  const next = snapshot('cxad', first.history)
  assert.equal(next.order, 'axcd')
  assert.equal(next.history.displayed.has('b'), false)
  assert.equal(snapshot('cxad', next.history).order, 'cxad')
  assert.equal(snapshot('dcxa').order, 'dcxa')
  assert.equal(snapshot('', next.history).history.displayed.size, 0)
})

test('equal values preserve visible order even with a shuffled source and a text comparator', () => {
  const names = (ids: string, previous?: OrderHistory) =>
    orderRows(
      [...ids],
      (id) => id,
      (a, b) => a.toLowerCase().localeCompare(b.toLowerCase()),
      previous
    )
  const first = names('bAa')
  assert.deepEqual(first.rows, ['A', 'a', 'b'])
  const tied = names('aAb', first.history)
  assert.deepEqual(names('aAb', tied.history).rows, first.rows)
})

test('groups and members settle independently without delaying aggregate values', () => {
  const conn = (id: string, download: number) =>
    ({
      id,
      download,
      upload: 0,
      metadata: { process: id[0] }
    }) as ControllerConnectionDetail
  const groups = (
    a: number,
    b: number,
    previous?: ReturnType<typeof buildConnectionGroups>['history']
  ) =>
    buildConnectionGroups(
      [conn('a1', a), conn('a2', b), conn('b1', 10)],
      'download',
      false,
      new Map(),
      (x, y) => y.download - x.download,
      previous
    )
  const first = groups(12, 3)
  const spike = groups(1, 2, first.history)
  assert.equal(spike.rows[0].key, 'a')
  assert.equal(spike.rows[0].download, 3)
  assert.equal(spike.rows[0].connections[0].download, 1)
  const next = groups(3, 2, spike.history)
  assert.equal(next.rows[0].key, 'b')
  assert.equal(next.rows[1].connections[0].id, 'a1')
  const swapped = groups(2, 3, groups(1, 4, next.history).history)
  assert.equal(swapped.rows[1].connections[0].id, 'a2')
})
