import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

async function saveRound(page: Page) {
  await page.getByRole('checkbox', { name: /我已批改本轮/ }).check()
  await page.getByRole('button', { name: '保存本轮' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

test('知识点和真题重刷可以直接往返，刷新后仍回到原章节', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/#/knowledge/operating-systems/os-section-deadlock')
  await expect(page.getByRole('heading', { name: '死锁', exact: true })).toBeVisible()
  await page.getByRole('navigation', { name: '阅读导航' }).getByRole('link', { name: '真题重刷' }).click()
  await expect(page).toHaveURL(/#\/exam-rewrite$/)
  await page.reload()
  await page.getByRole('link', { name: '返回知识点' }).click()
  await expect(page).toHaveURL(/#\/knowledge\/operating-systems\/os-section-deadlock$/)
  await expect(page.getByRole('heading', { name: '死锁', exact: true })).toBeVisible()
})

test('单一问题连同编号和理由要求整段变色，并列问题只标原句', async ({ page }) => {
  await page.goto('/#/exam-rewrite?year=2021')
  await page.getByRole('button', { name: '记录第一刷' }).click()
  await page.getByText('批量粘贴错题', { exact: true }).click()
  await page.locator('#rewrite-batch').fill('原文：44(2)「哪几位是 TLB 组号？」\n整段：44(3)\n错因：44(3)「LRU 要在同一组内比较。」')
  await saveRound(page)

  const essay = page.getByRole('article', { name: '第 44 题', exact: true })
  const part = essay.getByRole('button', { name: '查看第 3 问错因' })
  await expect(part).toHaveAttribute('data-rewrite-tone', 'first')
  await expect(part.locator('.paper-subquestion-number')).toHaveCSS('color', 'rgb(165, 34, 56)')
  await expect(part.getByText(/说明理由/)).toHaveCSS('color', 'rgb(165, 34, 56)')
  const twoAsks = essay.locator('[data-question-part="2"]')
  await expect(twoAsks.locator('br.paper-question-break')).toHaveCount(1)
  await expect(twoAsks.locator('mark')).toHaveText('哪几位是 TLB 组号？')
  await part.click()
  await expect(essay.getByRole('list', { name: '错因记录' })).toContainText('LRU 要在同一组内比较。')
})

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
  const essay = pending.getByRole('article', { name: '第 44 题' })
  await expect(essay.locator('[data-question-part="2"] p').first()).toBeVisible()
  await expect(essay.locator('[data-question-part="2"]')).not.toHaveAttribute('data-rewrite-tone')
  await expect(essay.locator('[data-question-part="2"] p').first()).toHaveCSS('color', 'rgb(33, 41, 35)')
  await expect(essay.locator('.parts-preview').getByText('第 2 问 · 错 1 次')).toHaveAttribute('data-rewrite-tone', 'first')
  await expect(essay.locator('[data-question-part="3"]')).not.toHaveAttribute('data-rewrite-tone')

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
    if (number === 2) {
      const retained = pending.getByRole('article', { name: '第 24 题' })
      await expect(retained.getByText('已做对 · 待确认')).toBeVisible()
      await pending.getByRole('button', { name: '删除第 8 题' }).click()
      await retained.getByRole('button', { name: '删除第 24 题' }).click()
    }
    await expect(pending.getByRole('article', { name: '第 24 题' })).toHaveCount(0)
  }

  await essay.getByRole('button', { name: '错因', exact: true }).click()
  await expect(essay.locator('.question-note')).toContainText('把小端和大端写反了。')
  await expect(essay.locator('.question-note header strong')).toHaveText(['第 1 刷', '第 2 刷', '第 3 刷', '第 4 刷'])
  await page.reload()
  await page.getByRole('button', { name: '记录第 5 刷' }).click()
  await saveRound(page)
  await expect(pending.getByText('这张卷已经全部掌握')).toBeVisible()
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '47')
  await page.getByRole('button', { name: /^刷题记录/ }).click()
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
  await expect(page.getByRole('region', { name: '刷题记录' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '导入备份' })).toHaveCount(0)
  await page.locator('.rewrite-tools > summary').click()
  await page.getByRole('button', { name: '查看三刷示例' }).click()
  const pending = page.getByRole('region', { name: '待重刷' })
  await expect(pending.getByText('第 3 问 · 错 3 次')).toBeVisible()
  const essayJumps = page.getByRole('navigation', { name: '跳到待重刷大题' })
  await essayJumps.getByRole('button', { name: '跳到第 42 题' }).click()
  const essay = pending.getByRole('article', { name: '第 42 题' })
  await expect(essay).toBeFocused()
  await expect.poll(() => essay.evaluate((node) =>
    node.getBoundingClientRect().top >= document.querySelector('.rewrite-nav')!.getBoundingClientRect().bottom,
  )).toBe(true)
  await essay.getByRole('button', { name: '错题讲解' }).click()
  await expect(essay.locator('.solution h5')).toHaveText(['第 1 问', '第 3 问'])
  await expect(essay.locator('.solution figure')).toHaveCount(2)
  const bounds = await page.evaluate(() => ({ screen: innerWidth, content: document.documentElement.scrollWidth }))
  expect(bounds.content).toBeLessThanOrEqual(bounds.screen)
  await page.getByRole('button', { name: '返回我的记录' }).click()
  await expect(page.getByText('这张卷还没有刷题记录')).toBeVisible()

  const yearPicker = page.getByRole('button', { name: /^试卷年份/ })
  await yearPicker.focus()
  await yearPicker.press('ArrowDown')
  const yearOptions = page.getByRole('group', { name: '试卷年份', exact: true })
  await expect(yearOptions.locator('[aria-current="true"]')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(yearPicker).toBeFocused()
  await expect(yearOptions).toBeHidden()
  await yearPicker.click()
  await yearOptions.getByRole('button', { name: '2024 年' }).click()
  await page.getByRole('button', { name: '记录第一刷' }).click()
  await page.getByRole('button', { name: '选择题第 8 题' }).click()
  await saveRound(page)
  await page.getByRole('button', { name: /^刷题记录/ }).click()
  await page.locator('.history-round > summary').click()
  await page.getByRole('button', { name: '编辑本轮' }).click()
  await page.getByRole('button', { name: '选择题第 8 题' }).click()
  await page.getByRole('button', { name: '选择题第 9 题' }).click()
  await saveRound(page)
  await expect(pending.getByRole('article', { name: '第 9 题' })).toBeVisible()
  await expect(pending.getByRole('article', { name: '第 8 题' })).toHaveCount(0)

  await page.locator('.rewrite-tools > summary').click()
  const downloaded = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出备份' }).click()
  const file = await (await downloaded).path()
  await page.locator('input[type=file]').setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{"version":1}') })
  await expect(page.getByText(/无法导入该文件/)).toBeVisible()
  await page.locator('input[type=file]').setInputFiles(file)
  await expect(page.getByText(/已合并备份中的 1 轮记录/)).toBeVisible()
  await expect(page.locator('.history-round')).toHaveCount(1)
  await page.locator('.rewrite-tools > summary').click()
  await page.getByRole('button', { name: '粘贴备份' }).click()
  await page.getByRole('textbox', { name: '备份 JSON' }).fill('{"version":2,"rounds":[],"masteredChoices":[]}')
  await page.getByRole('button', { name: '合并备份' }).click()
  await expect(page.getByRole('dialog', { name: '粘贴备份' })).toBeHidden()
  await expect(page.getByText(/已合并备份中的 0 轮记录/)).toBeVisible()
  await expect(page.locator('.history-round')).toHaveCount(1)
})


test('将 2021 年 TLB 题的原文半句标色，其他原文保持原色，重刷记录同一片段的次数', async ({ page }) => {
  await page.goto('/#/exam-rewrite?year=2021')
  await page.getByRole('button', { name: '记录第一刷' }).click()
  await page.getByRole('button', { name: '第 44 题第 2 问' }).click()
  await page.getByText('第 44 题第 2 问 · 标记题干原文', { exact: true }).click()
  const input = page.locator('#excerpt-44-2')
  await input.fill('题干里没有这一段')
  await page.getByRole('button', { name: '标记这段' }).click()
  await expect(page.getByRole('alert')).toContainText('没有在对应小问的题干中找到')
  await input.clear()
  await page.locator('.excerpt-source p').evaluate((node) => {
    const phrase = '哪几位是 TLB 组号？'
    const text = Array.from(node.childNodes).find((child): child is Text =>
      child instanceof Text && child.data.includes(phrase),
    )
    if (!text) throw new Error('未找到分行后的 TLB 组号问句')
    const start = text.data.indexOf(phrase)
    const selection = window.getSelection()!
    selection.setBaseAndExtent(text, start, text, start + phrase.length)
  })
  await page.getByRole('button', { name: '标记这段' }).click()
  await expect(page.getByRole('button', { name: '移除标记：哪几位是 TLB 组号？' })).toBeVisible()
  await saveRound(page)

  const stem = page.locator('.question-stem')
  const part = stem.locator('[data-question-part="2"]')
  const fragment = part.locator('mark')
  await expect(part.locator('p')).toContainText('(2) 已知访问 TLB')
  await expect(part).not.toHaveAttribute('data-rewrite-tone')
  await expect(fragment).toHaveText('哪几位是 TLB 组号？')
  await expect(fragment).toHaveCSS('color', 'rgb(165, 34, 56)')
  await expect(part.locator('p')).toHaveCSS('color', 'rgb(33, 41, 35)')
  await expect(stem.locator('mark')).toHaveCount(1)
  await fragment.press('Enter')
  await expect(page.getByRole('list', { name: '错因记录' })).toContainText('第 1 刷')
  const closed = page.getByRole('button', { name: '闭卷', exact: true })
  await closed.click()
  await expect(stem.locator('mark')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '错题讲解' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '跳到第 44 题' })).toBeVisible()
  await closed.click()
  await expect(fragment).toHaveText('哪几位是 TLB 组号？')
  await page.getByRole('button', { name: '错题讲解' }).click()
  const solution = page.locator('.solution')
  await expect(solution.locator('h5')).toHaveText(['第 2 问'])
  await expect(solution).toContainText('第 14～12 位')
  await expect(solution).not.toContainText('TLB 标记 15 位')
  await expect(solution.locator('figure')).toContainText('A₁₄ A₁₃ A₁₂')

  await page.reload()
  await expect(fragment).toHaveText('哪几位是 TLB 组号？')
  await page.getByRole('button', { name: '记录第 2 刷' }).click()
  await page.getByText('批量粘贴错题', { exact: true }).click()
  await page.locator('#rewrite-batch').fill([
    '原文：44(2)「哪几位是 TLB 组号?」',
    '错因：44(2)「忘了给页内偏移预留低位」',
    '错点：44(2)「TLB 组号」',
    '解析：44(2)「**答案**：第 14 到 12 位。⏎**讲解**：从第 12 位起数三位。⏎![组号图](/notes/tlb-cache-address-fields.png)」',
  ].join('\n'))
  await saveRound(page)
  await expect(fragment).toHaveCSS('color', 'rgb(97, 50, 152)')
  await page.getByRole('button', { name: /^刷题记录/ }).click()
  await page.locator('.history-round > summary').filter({ hasText: '第 2 刷' }).click()
  const round = page.locator('.history-round[open]')
  await expect(round.locator('.history-excerpt')).toContainText('错 2 次')
  await expect(round).toContainText('忘了给页内偏移预留低位')
  await round.getByText('错题讲解', { exact: true }).click()
  await expect(round.getByText('从第 12 位起数三位。')).toBeVisible()
  await expect(round.getByRole('img', { name: '组号图' })).toBeVisible()

  await page.goto('/#/exam-rewrite?year=2020')
  await page.getByRole('button', { name: '错点索引' }).click()
  const index = page.getByRole('region', { name: '错点索引' })
  await index.getByRole('searchbox').fill('TLB')
  await index.locator('summary').filter({ hasText: 'TLB 组号' }).click()
  await index.getByRole('button', { name: /2021 年 · 第 44 题/ }).click()
  await expect(page.locator('#rewrite-question-44 [data-question-part="2"]')).toBeFocused()
})

test('空白题不计入批改，代码讲解仅展示有原答依据的内容', async ({ page }) => {
  await page.goto('/#/exam-rewrite?year=2021')
  await page.getByRole('button', { name: '记录第一刷' }).click()
  await page.getByText('批量粘贴错题', { exact: true }).click()
  const batch = page.locator('#rewrite-batch')
  await batch.fill('大题：41(2)\n未作答：42\n解析：41(2)「缺原答时不应显示」')
  await page.getByRole('button', { name: '标记这些题' }).click()
  await expect(page.getByText(/未作答（不计）42/)).toBeVisible()
  await saveRound(page)
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '45')
  await page.getByRole('button', { name: '错题讲解' }).click()
  await expect(page.locator('.solution')).toContainText('有原答后可以补上')
  await expect(page.locator('.solution')).not.toContainText('缺原答时不应显示')
  await page.getByRole('button', { name: '记录第 2 刷' }).click()
  await page.getByText('批量粘贴错题', { exact: true }).click()
  await batch.fill('大题：41(2)\n原答：41(2)「循环用了 numEdges」\n解析：41(2)「换成 numVertices」')
  await saveRound(page)
  const answer = page.getByRole('button', { name: '错题讲解' })
  if (await answer.getAttribute('aria-expanded') !== 'true') await answer.click()
  await expect(page.locator('.solution')).toContainText('循环用了 numEdges')
  await expect(page.locator('.solution')).toContainText('换成 numVertices')
})


test('旧版已做对的选择题等待手动删除，历史仍保存，再次做错后重新出现', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('408-exam-rewrite-v1')) return
    localStorage.setItem('408-exam-rewrite-v1', JSON.stringify({
      version: 1,
      rounds: [
        {
          id: 'round-1', year: 2024, date: '2026-11-29T10:00:00Z', updatedAt: '2026-11-29T10:00:00Z',
          scope: 'paper', checked: Array.from({ length: 47 }, (_, index) => index + 1),
          mistakes: [{ number: 24, parts: [], note: '首刷看漏否定词。' }],
        },
        {
          id: 'round-2', year: 2024, date: '2026-11-30T10:00:00Z', updatedAt: '2026-11-30T10:00:00Z',
          scope: 'remaining', checked: [24], mistakes: [],
        },
      ],
    }))
  })
  await page.goto('/#/exam-rewrite?year=2024')
  const question = page.getByRole('article', { name: '第 24 题' })
  await expect(question.getByText('已做对 · 待确认')).toBeVisible()
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '46')
  await question.getByRole('button', { name: '删除第 24 题' }).click()
  await expect(question).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '47')
  await expect(question).toHaveCount(0)
  await page.getByRole('button', { name: /^刷题记录/ }).click()
  await page.locator('.history-round > summary').filter({ hasText: '第 1 刷' }).click()
  await expect(page.getByText('首刷看漏否定词。')).toBeVisible()
  await page.getByRole('button', { name: '记录第 3 刷' }).click()
  await page.getByRole('button', { name: '选择题第 24 题' }).click()
  await page.getByText('写错因（选填）', { exact: true }).click()
  await page.getByRole('textbox', { name: '第 24 题错因' }).fill('三刷混淆进程终止条件。')
  await saveRound(page)
  await question.getByRole('button', { name: '错因', exact: true }).click()
  await expect(question.locator('.question-note header strong')).toHaveText(['第 1 刷', '第 3 刷'])
  await expect(question.getByText('三刷混淆进程终止条件。')).toBeVisible()
})
