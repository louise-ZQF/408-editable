const plainSubscript = /\b([A-Za-z])_([A-Za-z]|\d+)\b/g

export function formatPaperQuestionNumber(html: string) {
  return html.replace(
    /^<p>([（(]\d+[）)])([ \t]*)/,
    (_, label: string, spacing: string) => {
      const width = label.startsWith('（') ? ' paper-subquestion-number--wide' : ''
      return `<p><span class="paper-subquestion-number${width}">${label}</span>${spacing}`
    },
  )
}

export function formatExamPaperTypography(html: string, score?: number) {
  if (!score && !html.match(plainSubscript)) return html

  const template = document.createElement('template')
  template.innerHTML = html
  if (score && template.content.firstElementChild) {
    const label = document.createElement('span')
    label.className = 'paper-question-score'
    label.textContent = `（${score} 分）`
    const first = template.content.firstElementChild
    if (first.tagName === 'P') first.prepend(label)
    else template.content.prepend(label)
  }

  // 先按原文定位错句，再调整下标的外观。
  const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!(node as Text).parentElement?.closest('pre, code, a, .katex')) nodes.push(node as Text)
  }
  for (const node of nodes) {
    const matches = [...node.data.matchAll(plainSubscript)]
    if (!matches.length) continue
    const fragment = document.createDocumentFragment()
    let cursor = 0
    for (const match of matches) {
      fragment.append(node.data.slice(cursor, match.index))
      const symbol = document.createElement('var')
      const subscript = document.createElement('sub')
      subscript.textContent = match[2]
      symbol.append(match[1], subscript)
      fragment.append(symbol)
      cursor = match.index + match[0].length
    }
    fragment.append(node.data.slice(cursor))
    node.replaceWith(fragment)
  }
  return template.innerHTML
}
