const plainSubscript = /\b([A-Za-z])_([A-Za-z]|\d+)\b/g
const questionMark = /[？?]/
const questionEnding = /[？?！!」』”’）)】》]/
const protectedQuestionContent = 'pre, code, a, .katex, .code-line, math, mjx-container'

export function splitPaperQuestionLines(html: string) {
  if (!questionMark.test(html)) return html
  const template = document.createElement('template')
  template.innerHTML = html

  for (const block of template.content.querySelectorAll('p, li')) {
    if (block.closest('table, pre')) continue
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
    let pending: { node: Text; offset: number } | undefined
    const breaks = new Map<Text, number[]>()

    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node instanceof Element) {
        if (node.matches('br') && node.closest('p, li') === block) pending = undefined
        continue
      }
      const text = node as Text
      if (text.parentElement?.closest('p, li') !== block) continue
      const literal = Boolean(text.parentElement.closest(protectedQuestionContent))
      for (let index = 0; index < text.length; index++) {
        const character = text.data[index]
        if (/\s/.test(character)) continue
        if (!literal && (questionMark.test(character) || (pending && questionEnding.test(character)))) {
          pending = { node: text, offset: index + 1 }
        } else if (pending) {
          const offsets = breaks.get(pending.node) ?? []
          offsets.push(pending.offset)
          breaks.set(pending.node, offsets)
          pending = undefined
        }
      }
    }

    for (const [node, offsets] of breaks) {
      const output = document.createDocumentFragment()
      let cursor = 0
      for (const offset of offsets) {
        output.append(node.data.slice(cursor, offset))
        const lineBreak = document.createElement('br')
        lineBreak.className = 'paper-question-break'
        output.append(lineBreak)
        cursor = offset
      }
      output.append(node.data.slice(cursor))
      node.replaceWith(output)
    }
  }
  return template.innerHTML
}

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
