import { renderExamMarkdown } from './examMarkdown'

export type ExamTextHighlight = { text: string; tone: string; interactive?: boolean }

type TextOffset = { node: Text; start: number; end: number }
type MarkedOffset = { start: number; end: number; highlight: ExamTextHighlight }

function normalizeCharacter(character: string) {
  return character.normalize('NFKC').replace(/\s/g, '')
}

export function normalizeExamExcerpt(text: string) {
  return Array.from(text, normalizeCharacter).join('')
}

function getTextIndex(html: string) {
  const container = document.createElement('template')
  container.innerHTML = html
  const fragment = container.content
  const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT)
  const offsets: TextOffset[] = []
  let plain = ''
  for (let current = walker.nextNode(); current; current = walker.nextNode()) {
    const node = current as Text
    if (node.parentElement?.closest('.katex-mathml')) continue
    let start = 0
    for (const character of node.data) {
      const end = start + character.length
      const normalized = normalizeCharacter(character)
      plain += normalized
      for (let index = 0; index < normalized.length; index++) offsets.push({ node, start, end })
      start = end
    }
  }
  return { container, offsets, plain }
}

export function containsExamExcerpt(source: string, excerpt: string) {
  const query = normalizeExamExcerpt(excerpt)
  return query.length > 0 && getTextIndex(renderExamMarkdown(source)).plain.includes(query)
}

export function highlightExamText(html: string, highlights: ExamTextHighlight[]) {
  const { container, offsets, plain } = getTextIndex(html)
  const matches = new Map<number, ExamTextHighlight>()
  for (const highlight of highlights) {
    const query = normalizeExamExcerpt(highlight.text)
    if (!query) continue
    for (let index = plain.indexOf(query); index >= 0; index = plain.indexOf(query, index + query.length)) {
      for (let offset = index; offset < index + query.length; offset++) matches.set(offset, highlight)
    }
  }

  const marks = new Map<Text, MarkedOffset[]>()
  for (let index = 0; index < offsets.length; index++) {
    const { node, start, end } = offsets[index]
    const highlight = matches.get(index)
    if (!highlight) continue
    const ranges = marks.get(node) ?? []
    const last = ranges.at(-1)
    if (last && last.start <= start && last.end >= end) continue
    const gap = last ? node.data.slice(last.end, start) : ''
    if (last?.highlight === highlight && !gap.trim()) last.end = end
    else ranges.push({ start, end, highlight })
    marks.set(node, ranges)
  }

  const focusable = new Set<ExamTextHighlight>()
  for (const [node, ranges] of marks) {
    const output = document.createDocumentFragment()
    let cursor = 0
    for (const { start, end, highlight } of ranges) {
      output.append(node.data.slice(cursor, start))
      const mark = document.createElement('mark')
      mark.dataset.rewriteTone = highlight.tone
      if (highlight.interactive && !node.parentElement?.closest('a,button')) {
        mark.dataset.rewriteExcerpt = highlight.text
        if (!focusable.has(highlight)) {
          mark.setAttribute('role', 'button')
          mark.setAttribute('aria-label', `查看错因：${highlight.text}`)
          mark.tabIndex = 0
          focusable.add(highlight)
        }
      }
      mark.textContent = node.data.slice(start, end)
      output.append(mark)
      cursor = end
    }
    output.append(node.data.slice(cursor))
    node.replaceWith(output)
  }
  return container.innerHTML
}
