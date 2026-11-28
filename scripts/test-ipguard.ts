import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { OfflineGeoLookup } from '../src/main/core/ipGuard/mmdb'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

async function main(): Promise<void> {
  let passed = 0
  async function test(name: string, fn: () => void | Promise<void>): Promise<void> {
    try {
      await fn()
      passed += 1
      console.log(`  PASS  ${name}`)
    } catch (err) {
      console.error(`  FAIL  ${name}`)
      console.error(err)
      process.exitCode = 1
    }
  }

  const rootDir = path.resolve(__dirname, '..')
  console.log('Running Sparkle Native IP Guard System Tests...\n')

  await test('1. Sparkle bundled geoip.metadb + country.mmdb + ASN.mmdb offline lookup', () => {
    const filesDir = path.join(rootDir, 'extra', 'files')
    const geo = new OfflineGeoLookup({
      metaDbPath: path.join(filesDir, 'geoip.metadb'),
      countryDbPath: path.join(filesDir, 'country.mmdb'),
      asnDbPath: path.join(filesDir, 'ASN.mmdb')
    })
    assert.strictEqual(geo.errors.length, 0, `MMDB load errors: ${geo.errors.join(', ')}`)

    const us = geo.lookup('8.8.8.8')
    assert.strictEqual(us.countryCode, 'US')
    assert.strictEqual(us.asn, 15169)

    const cn = geo.lookup('223.5.5.5')
    assert.strictEqual(cn.countryCode, 'CN')

    const cf = geo.lookup('1.1.1.1')
    assert.strictEqual(cf.asn, 13335)
  })

  await test('2. Proxies toolbar has purity check button and ProxyItem displays purity badge', () => {
    const proxiesSrc = fs.readFileSync(
      path.join(rootDir, 'src/renderer/src/pages/proxies.tsx'),
      'utf8'
    )
    assert.ok(
      proxiesSrc.includes('ipGuardCheckGroupPurity'),
      'proxies.tsx must call ipGuardCheckGroupPurity'
    )
    assert.ok(proxiesSrc.includes('LuShieldCheck'), 'proxies.tsx must render purity shield button')
    assert.ok(
      proxiesSrc.includes('aria-label="检测纯净度"'),
      'proxies.tsx must expose purity button'
    )

    const itemSrc = fs.readFileSync(
      path.join(rootDir, 'src/renderer/src/components/proxies/proxy-item.tsx'),
      'utf8'
    )
    assert.ok(itemSrc.includes('purity?: IpGuardNodePurity'), 'ProxyItem must accept purity prop')
    assert.ok(itemSrc.includes('purity.label'), 'ProxyItem must render purity label badge')
  })

  await test('3. IP Guard page removed export card, keeps click-to-start, no forbidden text', () => {
    const serviceSrc = fs.readFileSync(
      path.join(rootDir, 'src/main/core/ipGuard/service.ts'),
      'utf8'
    )
    assert.ok(serviceSrc.includes('enabled: false'), 'Default enabled must be false')
    assert.ok(serviceSrc.includes('checkGroupPurity('), 'Service must expose checkGroupPurity')

    const pageSrc = fs.readFileSync(
      path.join(rootDir, 'src/renderer/src/pages/ipguard.tsx'),
      'utf8'
    )
    assert.ok(
      !pageSrc.includes('防泄漏配置导出'),
      'Removed multi-client export card must not exist'
    )
    assert.ok(!pageSrc.includes('127.0.0.1:7890'), 'UI must not display 127.0.0.1:7890')
    assert.ok(!pageSrc.includes('绝不刷爆'), 'UI must not contain removed text')
    assert.ok(pageSrc.includes('启动 IP 防护') && pageSrc.includes('取消防护'))
  })

  console.log(`\n${passed} Sparkle native IP Guard test(s) passed.`)
}

void main()
