import fs from 'fs'
import net from 'net'

const METADATA_MARKER = Buffer.from([
  0xab, 0xcd, 0xef, 0x4d, 0x61, 0x78, 0x4d, 0x69, 0x6e, 0x64, 0x2e, 0x63, 0x6f, 0x6d
])

interface MMDBMetadata {
  node_count: number
  record_size: number
  ip_version: number
  database_type?: string
}

interface DecodeResult {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  value: any
  nextOffset: number
}

/**
 * Pure-TS zero-dependency MaxMind DB v2 (.mmdb / .metadb) reader.
 * Directly reads Sparkle's bundled geoip.metadb, country.mmdb, and ASN.mmdb.
 */
export class MMDBReader {
  private readonly buf: Buffer
  public readonly metadata: MMDBMetadata
  private readonly nodeCount: number
  private readonly recordSize: number
  private readonly ipVersion: number
  private readonly nodeByteSize: number
  private readonly treeSize: number
  private readonly dataSectionStart: number
  private readonly ipv4StartNode: number

  constructor(filePath: string) {
    this.buf = fs.readFileSync(filePath)
    const searchStart = Math.max(0, this.buf.length - 131072)
    const markerIdx = this.buf.lastIndexOf(METADATA_MARKER)
    if (markerIdx === -1 || markerIdx < searchStart) {
      throw new Error(`Invalid MMDB file: ${filePath}`)
    }

    const metaStart = markerIdx + METADATA_MARKER.length
    const { value: metadata } = this.decodeAt(metaStart, metaStart)
    this.metadata = metadata as MMDBMetadata
    this.nodeCount = this.metadata.node_count
    this.recordSize = this.metadata.record_size
    this.ipVersion = this.metadata.ip_version
    this.nodeByteSize = (this.recordSize * 2) / 8
    this.treeSize = this.nodeCount * this.nodeByteSize
    this.dataSectionStart = this.treeSize + 16

    let v4Start = 0
    if (this.ipVersion === 6) {
      let node = 0
      for (let i = 0; i < 96 && node < this.nodeCount; i++) {
        node = this.readRecord(node, 0)
      }
      v4Start = node
    }
    this.ipv4StartNode = v4Start
  }

  private readRecord(nodeNumber: number, bit: number): number {
    const base = nodeNumber * this.nodeByteSize
    if (this.recordSize === 24) {
      const off = bit === 0 ? base : base + 3
      return (this.buf[off] << 16) | (this.buf[off + 1] << 8) | this.buf[off + 2]
    }
    if (this.recordSize === 28) {
      const middle = this.buf[base + 3]
      if (bit === 0) {
        return (
          (((middle & 0xf0) << 20) |
            (this.buf[base] << 16) |
            (this.buf[base + 1] << 8) |
            this.buf[base + 2]) >>>
          0
        )
      }
      return (
        (((middle & 0x0f) << 24) |
          (this.buf[base + 4] << 16) |
          (this.buf[base + 5] << 8) |
          this.buf[base + 6]) >>>
        0
      )
    }
    if (this.recordSize === 32) {
      return this.buf.readUInt32BE(bit === 0 ? base : base + 4)
    }
    throw new Error(`Unsupported MMDB record_size: ${this.recordSize}`)
  }

  private parseIPv4Bytes(ip: string): Uint8Array | null {
    const parts = ip.split('.')
    if (parts.length !== 4) return null
    const out = new Uint8Array(4)
    for (let i = 0; i < 4; i++) {
      const n = Number(parts[i])
      if (!Number.isInteger(n) || n < 0 || n > 255) return null
      out[i] = n
    }
    return out
  }

  private parseIPv6Bytes(ip: string): Uint8Array | null {
    let addr = ip.toLowerCase()
    const lastColon = addr.lastIndexOf(':')
    if (addr.includes('.')) {
      const v4 = this.parseIPv4Bytes(addr.slice(lastColon + 1))
      if (!v4) return null
      const hi = ((v4[0] << 8) | v4[1]).toString(16)
      const lo = ((v4[2] << 8) | v4[3]).toString(16)
      addr = `${addr.slice(0, lastColon)}:${hi}:${lo}`
    }

    const halves = addr.split('::')
    if (halves.length > 2) return null
    const left = halves[0] ? halves[0].split(':') : []
    const right = halves.length === 2 && halves[1] ? halves[1].split(':') : []
    const missing = 8 - (left.length + right.length)
    if (missing < 0) return null

    const groups = [...left, ...Array(halves.length === 2 ? missing : 0).fill('0'), ...right]
    if (groups.length !== 8) return null

    const out = new Uint8Array(16)
    for (let i = 0; i < 8; i++) {
      const val = parseInt(groups[i], 16)
      if (Number.isNaN(val) || val < 0 || val > 0xffff) return null
      out[i * 2] = (val >> 8) & 0xff
      out[i * 2 + 1] = val & 0xff
    }
    return out
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  public lookup(ip: string): any {
    if (!ip || typeof ip !== 'string') return null
    const trimmed = ip.trim()
    const ipType = net.isIP(trimmed)
    if (ipType === 0) return null

    let bytes: Uint8Array | null
    let node: number
    if (ipType === 4) {
      bytes = this.parseIPv4Bytes(trimmed)
      node = this.ipVersion === 6 ? this.ipv4StartNode : 0
    } else {
      if (this.ipVersion !== 6) return null
      bytes = this.parseIPv6Bytes(trimmed)
      node = 0
    }
    if (!bytes) return null

    const bitCount = bytes.length * 8
    for (let bitIdx = 0; bitIdx < bitCount; bitIdx++) {
      if (node >= this.nodeCount) break
      const byte = bytes[bitIdx >> 3]
      const bit = (byte >> (7 - (bitIdx & 7))) & 1
      node = this.readRecord(node, bit)
    }

    if (node === this.nodeCount) return null
    if (node > this.nodeCount) {
      const dataOffset = node - this.nodeCount + this.treeSize
      if (dataOffset >= this.buf.length) return null
      return this.decodeAt(dataOffset, this.dataSectionStart).value
    }
    return null
  }

  private readUnsignedInt(offset: number, size: number): number {
    let val = 0
    for (let i = 0; i < size; i++) {
      val = val * 256 + this.buf[offset + i]
    }
    return val
  }

  private decodeAt(offset: number, baseOffset: number): DecodeResult {
    const ctrl = this.buf[offset++]
    let type = ctrl >> 5
    let size = ctrl & 0x1f

    if (type === 1) {
      const ptrSize = (ctrl >> 3) & 0x03
      const val = ctrl & 0x07
      let ptr: number
      if (ptrSize === 0) {
        ptr = (val << 8) + this.buf[offset++]
      } else if (ptrSize === 1) {
        ptr = (val << 16) + this.buf.readUInt16BE(offset) + 2048
        offset += 2
      } else if (ptrSize === 2) {
        ptr = (val << 24) + (this.buf[offset] << 16) + this.buf.readUInt16BE(offset + 1) + 526336
        offset += 3
      } else {
        ptr = this.buf.readUInt32BE(offset)
        offset += 4
      }
      const resolved = this.decodeAt(baseOffset + ptr, baseOffset)
      return { value: resolved.value, nextOffset: offset }
    }

    if (type === 0) {
      type = this.buf[offset++] + 7
    }

    if (type === 14) return { value: size !== 0, nextOffset: offset }
    if (type === 13) return { value: null, nextOffset: offset }

    if (size === 29) {
      size = 29 + this.buf[offset++]
    } else if (size === 30) {
      size = 285 + this.buf.readUInt16BE(offset)
      offset += 2
    } else if (size === 31) {
      size = 65821 + (this.buf[offset] << 16) + this.buf.readUInt16BE(offset + 1)
      offset += 3
    }

    switch (type) {
      case 2:
        return {
          value: this.buf.toString('utf8', offset, offset + size),
          nextOffset: offset + size
        }
      case 3:
        return { value: this.buf.readDoubleBE(offset), nextOffset: offset + size }
      case 4:
        return { value: this.buf.subarray(offset, offset + size), nextOffset: offset + size }
      case 5:
      case 6:
        return { value: this.readUnsignedInt(offset, size), nextOffset: offset + size }
      case 7: {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const map: Record<string, any> = {}
        let cur = offset
        for (let i = 0; i < size; i++) {
          const k = this.decodeAt(cur, baseOffset)
          const v = this.decodeAt(k.nextOffset, baseOffset)
          map[String(k.value)] = v.value
          cur = v.nextOffset
        }
        return { value: map, nextOffset: cur }
      }
      case 8:
        return {
          value: size === 0 ? 0 : this.buf.readIntBE(offset, size),
          nextOffset: offset + size
        }
      case 9: {
        let val = 0n
        for (let i = 0; i < size; i++) {
          val = (val << 8n) | BigInt(this.buf[offset + i])
        }
        return {
          value: val <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(val) : val.toString(),
          nextOffset: offset + size
        }
      }
      case 10:
        return {
          value: this.buf.subarray(offset, offset + size).toString('hex'),
          nextOffset: offset + size
        }
      case 11: {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const arr: any[] = []
        let cur = offset
        for (let i = 0; i < size; i++) {
          const elem = this.decodeAt(cur, baseOffset)
          arr.push(elem.value)
          cur = elem.nextOffset
        }
        return { value: arr, nextOffset: cur }
      }
      case 15:
        return { value: this.buf.readFloatBE(offset), nextOffset: offset + size }
      default:
        return { value: null, nextOffset: offset + size }
    }
  }
}

export interface OfflineGeoResult {
  ip: string
  countryCode: string | null
  countryName: string | null
  tags: string[]
  asn: number | null
  asnOrg: string | null
}

export class OfflineGeoLookup {
  public readonly metaReader: MMDBReader | null = null
  public readonly countryReader: MMDBReader | null = null
  public readonly asnReader: MMDBReader | null = null
  public readonly errors: string[] = []

  constructor(paths: { metaDbPath?: string; countryDbPath?: string; asnDbPath?: string }) {
    if (paths.metaDbPath && fs.existsSync(paths.metaDbPath)) {
      try {
        this.metaReader = new MMDBReader(paths.metaDbPath)
      } catch (err) {
        this.errors.push(`geoip.metadb: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
    if (paths.countryDbPath && fs.existsSync(paths.countryDbPath)) {
      try {
        this.countryReader = new MMDBReader(paths.countryDbPath)
      } catch (err) {
        this.errors.push(`country.mmdb: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
    if (paths.asnDbPath && fs.existsSync(paths.asnDbPath)) {
      try {
        this.asnReader = new MMDBReader(paths.asnDbPath)
      } catch (err) {
        this.errors.push(`ASN.mmdb: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
  }

  public lookup(ip: string): OfflineGeoResult {
    const result: OfflineGeoResult = {
      ip,
      countryCode: null,
      countryName: null,
      tags: [],
      asn: null,
      asnOrg: null
    }

    if (this.metaReader) {
      const raw = this.metaReader.lookup(ip)
      const items = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : []
      for (const item of items) {
        const s = String(item || '')
          .trim()
          .toUpperCase()
        if (!s) continue
        if (!result.countryCode && /^[A-Z]{2}$/.test(s)) {
          result.countryCode = s
        } else if (!result.tags.includes(s)) {
          result.tags.push(s)
        }
      }
    }

    if (this.countryReader && (!result.countryCode || !result.countryName)) {
      const c = this.countryReader.lookup(ip)
      const country = c?.country || c?.registered_country || c
      if (country && typeof country === 'object') {
        const code = country.iso_code ? String(country.iso_code).toUpperCase() : null
        if (code && /^[A-Z]{2}$/.test(code) && !result.countryCode) {
          result.countryCode = code
        } else if (code && !/^[A-Z]{2}$/.test(code) && !result.tags.includes(code)) {
          result.tags.push(code)
        }
        if (!result.countryName && country.names) {
          result.countryName = country.names['zh-CN'] || country.names.en || null
        }
      }
    }

    if (this.asnReader) {
      const a = this.asnReader.lookup(ip)
      if (a) {
        result.asn = a.autonomous_system_number || null
        result.asnOrg = a.autonomous_system_organization || null
      }
    }

    return result
  }
}
