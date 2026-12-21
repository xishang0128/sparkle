import { getAppConfig } from '../config'
import dayjs from 'dayjs'
import AdmZip from 'adm-zip'
import {
  appConfigPath,
  controledMihomoConfigPath,
  dataDir,
  overrideConfigPath,
  overrideDir,
  profileConfigPath,
  profilesDir,
  subStoreDir,
  themesDir
} from '../utils/dirs'

export async function webdavBackup(): Promise<boolean> {
  const { createClient } = await import('webdav/dist/node/index.js')
  const {
    webdavUrl = '',
    webdavUsername = '',
    webdavPassword = '',
    webdavDir = 'sparkle'
  } = await getAppConfig()
  const zip = new AdmZip()

  zip.addLocalFile(appConfigPath())
  zip.addLocalFile(controledMihomoConfigPath())
  zip.addLocalFile(profileConfigPath())
  zip.addLocalFile(overrideConfigPath())
  zip.addLocalFolder(themesDir(), 'themes')
  zip.addLocalFolder(profilesDir(), 'profiles')
  zip.addLocalFolder(overrideDir(), 'override')
  zip.addLocalFolder(subStoreDir(), 'substore')
  const date = new Date()
  const zipFileName = `${process.platform}_${dayjs(date).format('YYYY-MM-DD_HH-mm-ss')}.zip`

  const client = createClient(webdavUrl, {
    username: webdavUsername,
    password: webdavPassword
  })
  try {
    await client.createDirectory(webdavDir)
  } catch {
    // ignore
  }

  return await client.putFileContents(`${webdavDir}/${zipFileName}`, zip.toBuffer())
}

export async function webdavRestore(filename: string): Promise<void> {
  const { createClient } = await import('webdav/dist/node/index.js')
  const {
    webdavUrl = '',
    webdavUsername = '',
    webdavPassword = '',
    webdavDir = 'sparkle'
  } = await getAppConfig()

  const client = createClient(webdavUrl, {
    username: webdavUsername,
    password: webdavPassword
  })
  const zipData = await client.getFileContents(`${webdavDir}/${filename}`)
  const zip = new AdmZip(zipData as Buffer)
  zip.extractAllTo(dataDir(), true)
}

export async function listWebdavBackups(): Promise<string[]> {
  const { createClient, parseXML, prepareFileFromProps } = await import('webdav/dist/node/index.js')
  const {
    webdavUrl = '',
    webdavUsername = '',
    webdavPassword = '',
    webdavDir = 'sparkle'
  } = await getAppConfig()

  const client = createClient(webdavUrl, {
    username: webdavUsername,
    password: webdavPassword
  })
  // webdav 的 getDirectoryContents 调用 3 参数 joinURL(..., "/")，url-join 5.1.0+
  // 会丢弃末尾独立的 "/"，导致 PROPFIND 集合 URL 缺失尾斜杠（截至 webdav@5.12.0 /
  // url-join@6.0.1 未修复）。上游修复后删除此兼容块，恢复
  // client.getDirectoryContents(webdavDir, { glob: '*.zip' })。
  const segments = webdavDir.split('/').filter(Boolean)
  const collectionUrl = new URL(webdavUrl)
  collectionUrl.pathname = `${collectionUrl.pathname.replace(/\/?$/, '/')}${segments
    .map((segment) => `${encodeURIComponent(segment)}/`)
    .join('')}`
  const selfPath = collectionUrl.pathname.replace(/\/$/, '')
  const response = await client.customRequest(`${segments.join('/')}/`, {
    url: collectionUrl.href,
    method: 'PROPFIND',
    headers: {
      Accept: 'text/plain,application/xml',
      Depth: '1'
    }
  } as Parameters<typeof client.customRequest>[1] & { url: string })
  const responseData = await response.text()
  if (!responseData) {
    throw new Error('Failed parsing directory contents: Empty response')
  }
  const davResp = await parseXML(responseData)
  const files: string[] = []
  for (const item of davResp.multistatus.response) {
    if (!item.href || !('propstat' in item) || !item.propstat?.prop) continue
    const hrefPath = new URL(item.href, collectionUrl).pathname.replace(/\/$/, '')
    if (hrefPath === selfPath) continue
    const file = prepareFileFromProps(item.propstat.prop, hrefPath)
    if (file.type !== 'file') continue
    const filename = decodeURIComponent(file.basename)
    if (filename.endsWith('.zip')) files.push(filename)
  }
  return files
}

export async function webdavDelete(filename: string): Promise<void> {
  const { createClient } = await import('webdav/dist/node/index.js')
  const {
    webdavUrl = '',
    webdavUsername = '',
    webdavPassword = '',
    webdavDir = 'sparkle'
  } = await getAppConfig()

  const client = createClient(webdavUrl, {
    username: webdavUsername,
    password: webdavPassword
  })
  await client.deleteFile(`${webdavDir}/${filename}`)
}
