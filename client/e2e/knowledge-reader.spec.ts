import { expect, test } from '@playwright/test'

const syncSection = '/#/knowledge/operating-systems/os-section-sync'
const semaphore = '#os-sync-semaphore'

test('桌面目录预览保持正文列宽，目录导航对齐到阅读起点', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(syncSection)
  const article = page.getByTestId('knowledge-article-column')
  await expect(article).toBeVisible()
  await expect(page.getByRole('button', { name: '书籍目录', exact: true })).toHaveAttribute('aria-expanded', 'true')

  const before = await article.boundingBox()
  const tocButton = page.getByRole('button', { name: '本节目录', exact: true })
  await tocButton.hover()
  await expect(tocButton).toHaveAttribute('aria-expanded', 'true')
  const after = await article.boundingBox()
  expect(after?.x).toBe(before?.x)
  expect(after?.width).toBe(before?.width)

  await page.getByTestId('knowledge-toc').getByRole('link', { name: '信号量与经典同步问题' }).click()
  await expect(tocButton).toHaveAttribute('aria-expanded', 'false')
  await expect.poll(async () => {
    return page.locator(semaphore).evaluate((el) => Math.abs(
      el.getBoundingClientRect().top - Number.parseFloat(getComputedStyle(el).scrollMarginTop)
    ))
  }).toBeLessThan(3)

  await page.setViewportSize({ width: 1536, height: 900 })
  await expect(tocButton).toHaveAttribute('aria-expanded', 'true')
  const column = await article.boundingBox()
  const dock = await page.locator('#reader-drawer-right').boundingBox()
  expect(column!.x + column!.width).toBeLessThan(dock!.x)
})

test('手机打开和关闭本节目录后可以直接定位，正文不横向溢出', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(syncSection)
  await expect(page.getByRole('heading', { level: 1, name: '同步与互斥' })).toBeVisible()
  const tocButton = page.getByRole('button', { name: '本节目录', exact: true })
  await expect(tocButton).toHaveAttribute('aria-expanded', 'false')

  await tocButton.click()
  await page.getByTestId('knowledge-toc').getByRole('link', { name: '信号量与经典同步问题' }).click()
  await expect(tocButton).toHaveAttribute('aria-expanded', 'false')
  await expect.poll(() => page.locator(semaphore).evaluate((el) => Math.abs(
    el.getBoundingClientRect().top - Number.parseFloat(getComputedStyle(el).scrollMarginTop)
  ))).toBeLessThan(3)
  const horizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(horizontalOverflow).toBe(0)
})

test('题库仍在加载时可以阅读和切换知识章节', async ({ page }) => {
  let releaseIndex!: () => void
  const waitForIndex = new Promise<void>((resolve) => { releaseIndex = resolve })
  await page.route('**/exams/index.json', async (route) => {
    await waitForIndex
    await route.continue()
  })

  try {
    await page.goto(syncSection)
    await expect(page.getByRole('heading', { level: 1, name: '同步与互斥' })).toBeVisible({ timeout: 10_000 })
    await page.getByRole('button', { name: '死锁', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: '死锁' })).toBeVisible()
    await expect(page.locator('#os-deadlock-basic')).toBeVisible()
  } finally {
    releaseIndex()
  }
  await expect(page.getByRole('heading', { level: 1, name: '死锁' })).toBeVisible()
})
