import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { prepareSessionProxyCleanup } from '../src/main/sys/sessionProxy.ts'

const cases = [
  ['confirm once despite duplicate queries', {}, 'query query confirm cancel', ['disable']],
  [
    'cancel once then retry shutdown',
    {},
    'cancel query cancel cancel query confirm',
    ['disable', 'restore', 'disable']
  ],
  [
    'respect a user disabling the proxy before cancellation',
    {},
    'query disable cancel',
    ['disable']
  ],
  ['skip disabled proxy', { enable: false }, 'query cancel', []],
  ['skip PAC', { mode: 'auto' }, 'query cancel', []],
  ['skip service mode', { settingMode: 'service' }, 'query cancel', []]
]

for (const [name, options, sequence, expected] of cases) {
  test(name, () => {
    const proxy = { enable: true, mode: 'manual', ...options }
    const calls = []
    const window = new EventEmitter()
    window.hookWindowMessage = (id, callback) => {
      assert.equal(id, 0x0016)
      window.on('end', callback)
    }
    prepareSessionProxyCleanup(
      window,
      () => proxy,
      () => calls.push('disable'),
      async () => calls.push('restore'),
      assert.fail
    )

    for (const step of sequence.split(' ')) {
      if (step === 'query') window.emit('query-session-end')
      if (step === 'disable') proxy.enable = false
      if (step === 'confirm') window.emit('end', Buffer.from([1, 0, 0, 0]))
      if (step === 'cancel') window.emit('end', Buffer.alloc(8))
    }
    assert.deepEqual(calls, expected)
  })
}
