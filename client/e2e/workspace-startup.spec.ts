import { expect, test, type Page } from '@playwright/test'

const busUrl = '/#/knowledge/computer-organization/co-section-bus'
const publishedUrl = '**/editor/content.json*'
const originalTime = Date.now() - 30_000
const paragraphId = 'kb-startup-test'

function version(updatedAt: number, text: string, pointId = 'co-bus') {
  return {
    format: '408-editable-v1', updatedAt, books: null, exams: {}, deletedExams: [], trash: [], settings: {},
    articles: {
      [pointId]: {
        pointId,
        subpoints: [
          { id: 'startup-test', title: '启动测试', blocks: [{ id: paragraphId, type: 'paragraph', text }] },
        ],
      },
    },
  }
}

async function holdPublished(page: Page, body: unknown, status = 200) {
  let requested!: () => void
  let release!: () => void
  const request = new Promise<void>(resolve => { requested = resolve })
  const waiting = new Promise<void>(resolve => { release = resolve })
  await page.route(publishedUrl, async route => {
    requested()
    await waiting
    await route.fulfill({ json: body, status })
  })
  return { request, release }
}

async function persistedTime(page: Page) {
  return page.evaluate(() => new Promise<number | undefined>((resolve, reject) => {
    const open = indexedDB.open('408-editable-v1', 1)
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction('workspace')
      const request = tx.objectStore('workspace').get('current')
      tx.oncomplete = () => { db.close(); resolve(request.result?.updatedAt) }
      tx.onerror = () => { db.close(); reject(tx.error) }
    }
  }))
}

test('首次访问先显示基础正文，个人知识块到达后定位原链接', async ({ page }) => {
  const remote = await holdPublished(page, version(originalTime, '下载后才有的总线知识点'))
  await page.goto(busUrl + '?block=' + paragraphId)
  await remote.request
  await expect(page.getByRole('heading', { name: '总线', exact: true, level: 1 })).toBeVisible()
  await expect(page.locator('#kb-co-bus-4-1')).toBeVisible()
  await expect(page.locator('#' + paragraphId)).toHaveCount(0)

  remote.release()
  const target = page.locator('#' + paragraphId)
  await expect(target).toHaveText('下载后才有的总线知识点')
  await expect(target).toBeFocused()
  await expect(page).toHaveURL(new RegExp('co-section-bus\\?block=' + paragraphId + '$'))
})

test('个人章节下载失败时保留原地址，网络恢复后进入并定位', async ({ page }) => {
  const pointId = 'startup-custom-point'
  const body = {
    ...version(originalTime, '个人章节的正文', pointId),
    books: [{
      id: 'computer-organization',
      title: '计算机组成原理',
      subtitle: '计组',
      subject: 'COMPUTER_ORGANIZATION',
      chapters: [{
        id: 'startup-custom-chapter',
        title: '个人章节',
        layer: 'L1',
        sections: [{
          id: 'startup-custom-section',
          title: '我的章节',
          points: [{ id: pointId, title: '我的章节', summary: '', importance: 3 }],
        }],
      }],
    }],
  }
  const url = '/#/knowledge/computer-organization/startup-custom-section?block=' + paragraphId
  const remote = await holdPublished(page, {}, 503)
  await page.goto(url)
  await remote.request
  await expect(page.getByText('知识内容正在加载…', { exact: true })).toBeVisible()
  await expect(page).toHaveURL(new RegExp('startup-custom-section\\?block=' + paragraphId + '$'))

  remote.release()
  await expect(page.getByText('暂时无法下载这个知识页。', { exact: false })).toBeVisible()
  await expect(page).toHaveURL(new RegExp('startup-custom-section\\?block=' + paragraphId + '$'))
  await page.unroute(publishedUrl)
  await page.route(publishedUrl, route => route.fulfill({ json: body }))
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(page.getByRole('heading', { name: '我的章节', exact: true, level: 1 })).toBeVisible()
  await expect(page.locator('#' + paragraphId)).toBeFocused()
})

test('先读取浏览器副本，后台更新到达时保留正在编辑和已经保存的正文', async ({ page }) => {
  await page.route(publishedUrl, route => route.fulfill({ json: version(originalTime, '浏览器中已有的个人正文') }))
  await page.goto(busUrl)
  const block = page.locator('#' + paragraphId)
  await expect(block).toHaveText('浏览器中已有的个人正文')
  await expect.poll(() => persistedTime(page)).toBe(originalTime)

  await page.unroute(publishedUrl)
  const remote = await holdPublished(page, version(originalTime + 1000, '其他设备发布的新正文'))
  await page.reload()
  await remote.request
  await expect(block).toHaveText('浏览器中已有的个人正文')

  await page.getByRole('button', { name: '编辑模式', exact: true }).click()
  await block.locator('.inline-clickable').click()
  const draft = page.getByLabel('直接编辑正文', { exact: true })
  await draft.fill('正在编辑的个人笔记')
  const downloaded = page.waitForResponse(response => response.url().includes('/editor/content.json'))
  remote.release()
  await (await downloaded).finished()
  await expect(draft).toHaveText('正在编辑的个人笔记')
  await page.getByRole('button', { name: '完成编辑', exact: true }).click()
  await expect(block).toHaveText('正在编辑的个人笔记')

  await expect.poll(() => persistedTime(page)).toBeGreaterThan(originalTime + 1000)
  await page.reload()
  await expect(block).toHaveText('正在编辑的个人笔记')
})

test('本机自动同步请求卡住时首页仍然可以使用', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('408-editable:automatic-sync', 'true'))
  await page.route(publishedUrl, route => route.fulfill({ json: version(originalTime, '测试教材版本') }))
  await page.route('**/__editor/sync', () => {})
  const connecting = page.waitForRequest(request => request.url().endsWith('/__editor/sync') && request.method() === 'POST')
  await page.goto('/#/')
  await connecting
  await expect(page.locator('.search-btn')).toBeVisible()
})

test('后台刷新不覆盖另一个标签页刚保存的浏览器副本', async ({ page, context }) => {
  const published = await holdPublished(page, version(originalTime, '已发布的总线正文'))
  await page.goto(busUrl)
  await published.request
  await expect(page.getByRole('heading', { name: '总线', exact: true, level: 1 })).toBeVisible()

  const other = await context.newPage()
  await other.goto('/favicon.svg')
  const newer = version(originalTime + 1000, '另一标签页刚保存的个人笔记')
  await other.evaluate(data => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('408-editable-v1', 1)
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction('workspace', 'readwrite')
      tx.objectStore('workspace').put(data, 'current')
      tx.oncomplete = () => { db.close(); resolve() }
      tx.onerror = () => { db.close(); reject(tx.error) }
    }
  }), newer)

  published.release()
  await expect(page.locator('#' + paragraphId)).toHaveText('已发布的总线正文')
  expect(await persistedTime(page)).toBe(newer.updatedAt)
  await page.reload()
  await expect(page.locator('#' + paragraphId)).toHaveText('另一标签页刚保存的个人笔记')
})
