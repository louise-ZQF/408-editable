import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

async function saveRound(page: Page) {
  await page.getByRole('checkbox', { name: /我已批改本轮/ }).check()
  await page.getByRole('button', { name: '保存本轮' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

test('重刷错题逐轮保存，单独标记小问，第四次错仍计数，做对后保留历史', async ({ page }) => {
  await page.goto('/#/exam-rewrite?year=2024')
  await page.getByRole('button', { name: '记录第一刷' }).click()
  await page.getByText('批量粘贴错题', { exact: true }).click()
  await page.getByText('给网页助手的录入说明', { exact: true }).click()
  await expect(page.getByText(/只有确认该范围内所有题都批改完毕后/)).toBeVisible()
  const batch = page.locator('#rewrite-batch')
  await batch.fill('大题：44(8)')
  await page.getByRole('button', { name: '标记这些题' }).click()
  await expect(page.getByRole('alert')).toContainText('小问编号有误')
  await batch.fill('选择：8、24\n大题：44（1、2）')
  await page.getByRole('button', { name: '标记这些题' }).click()
  await expect(page.getByRole('button', { name: '第 44 题第 2 问' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByText('写错因（选填）', { exact: true }).click()
  await page.getByRole('textbox', { name: '第 44 题错因' }).fill('把小端和大端写反了。')
  await saveRound(page)

  const pending = page.getByRole('region', { name: '待重刷' })
  const essay = pending.locator('.question-card').filter({ hasText: '第 44 题' })
  await essay.locator('summary').first().click()
  await expect(essay.locator('.part').filter({ hasText: '第 2 问' })).toHaveAttribute('data-rewrite-tone', 'first')
  await expect(essay.locator('.part').filter({ hasText: '第 3 问' })).not.toHaveAttribute('data-rewrite-tone')

  for (const [number, tone] of [[2, 'second'], [3, 'third'], [4, 'repeated']] as const) {
    await page.getByRole('button', { name: `记录第 ${number} 刷` }).click()
    await expect(page.getByRole('radio', { name: /只刷剩余错题/ })).toBeChecked()
    await expect(page.getByRole('button', { name: '选择题第 1 题' })).toHaveCount(0)
    await page.getByRole('button', { name: '第 44 题第 2 问' }).click()
    if (number === 2) {
      await page.getByText('批量粘贴错题', { exact: true }).click()
      await batch.fill('选择：无\n大题：44（3）')
      await page.getByRole('button', { name: '标记这些题' }).click()
    }
    await saveRound(page)
    await expect(essay.locator('.parts-preview').getByText(`第 2 问 · 错 ${number} 次`)).toHaveAttribute('data-rewrite-tone', tone)
    await expect(pending.getByText('第 24 题', { exact: true })).toHaveCount(0)
  }

  await page.reload()
  await page.getByRole('button', { name: '记录第 5 刷' }).click()
  await saveRound(page)
  await expect(pending.getByText('这张卷已经全部做对')).toBeVisible()
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '47')
  const history = page.getByRole('region', { name: '刷题记录' })
  await history.locator('summary').filter({ hasText: '第 1 刷' }).click()
  await expect(history.getByText('把小端和大端写反了。')).toBeVisible()
  await expect(history.getByText('第 1 问 · 错 1 次')).toBeVisible()
  await history.locator('summary').filter({ hasText: '第 2 刷' }).click()
  await expect(history.getByText('第 3 问 · 错 1 次')).toBeVisible()
})

test('演示与个人数据隔离，手机可用，支持编辑最近一轮和合并备份', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  await page.getByRole('link', { name: '真题重刷', exact: true }).click()
  await page.getByRole('button', { name: '查看三刷示例' }).click()
  const pending = page.getByRole('region', { name: '待重刷' })
  await expect(pending.getByText('第 3 问 · 错 3 次')).toBeVisible()
  const bounds = await page.evaluate(() => ({ screen: innerWidth, content: document.documentElement.scrollWidth }))
  expect(bounds.content).toBeLessThanOrEqual(bounds.screen)
  await page.getByRole('button', { name: '返回我的记录' }).click()
  await expect(page.getByText('这张卷还没有刷题记录')).toBeVisible()

  await page.getByLabel('试卷年份').selectOption('2024')
  await page.getByRole('button', { name: '记录第一刷' }).click()
  await page.getByRole('button', { name: '选择题第 8 题' }).click()
  await saveRound(page)
  await page.locator('.history-round summary').click()
  await page.getByRole('button', { name: '编辑本轮' }).click()
  await page.getByRole('button', { name: '选择题第 8 题' }).click()
  await page.getByRole('button', { name: '选择题第 9 题' }).click()
  await saveRound(page)
  await expect(pending.getByText('第 9 题', { exact: true })).toBeVisible()
  await expect(pending.getByText('第 8 题', { exact: true })).toHaveCount(0)

  const downloaded = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出备份' }).click()
  const file = await (await downloaded).path()
  await page.locator('input[type=file]').setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{"version":1}') })
  await expect(page.getByText(/无法导入该文件/)).toBeVisible()
  await page.locator('input[type=file]').setInputFiles(file)
  await expect(page.getByText(/已合并备份中的 1 轮记录/)).toBeVisible()
  await expect(page.locator('.history-round')).toHaveCount(1)
})
