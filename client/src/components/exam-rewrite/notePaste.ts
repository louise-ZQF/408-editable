/** Preserve the material ChatGPT puts in the HTML clipboard when copying a selection. */
export function noteFromClipboard(html: string, plain: string): string {
  const hasMarkdown = /^(?:#{1,6} |```|~~~| *\|.+\|)|\$\$|\\[([]|(?:^|\s)\$[^$\n]+\$/m.test(plain)
  if (!html || hasMarkdown) return plain

  const fragment = document.createElement('template')
  fragment.innerHTML = html
  const root = fragment.content
  if (!root.querySelector('strong,b,em,i,ul,ol,pre,code,table,blockquote,img,h1,h2,h3,h4,h5,h6,.katex,[data-latex],annotation')) return plain

  function children(node: Node): string {
    return Array.from(node.childNodes, render).join('')
  }

  function render(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? ''
    if (!(node instanceof Element)) return ''
    const tag = node.localName
    if (['script', 'style', 'button'].includes(tag) || node.getAttribute('aria-hidden') === 'true') return ''

    if (node.matches('.katex-display, .katex, math, [data-latex]')) {
      const formula = (node.getAttribute('data-latex') ?? node.querySelector('annotation[encoding="application/x-tex"]')?.textContent)?.trim()
      if (formula) {
        const display = node.matches('.katex-display, [display="block"]')
        return display ? '\n\n$$\n' + formula + '\n$$\n\n' : '$' + formula + '$'
      }
    }
    if (tag === 'pre') {
      const code = node.querySelector('code')
      const language = code?.className.match(/(?:^|\s)language-([\w+-]+)/)?.[1] ?? ''
      return '\n\n```' + language + '\n' + (node.textContent ?? '').trimEnd() + '\n```\n\n'
    }
    if (tag === 'table' && node instanceof HTMLTableElement) {
      const rows = Array.from(node.rows, (row) => Array.from(row.cells, (cell) => children(cell).trim().replace(/\s*\n+\s*/g, ' ').replace(/\|/g, '\\|')))
      const width = Math.max(0, ...rows.map((row) => row.length))
      if (!width) return ''
      rows.splice(1, 0, Array<string>(width).fill('---'))
      return '\n\n' + rows.map((row) => '| ' + Array.from({ length: width }, (_, index) => row[index] ?? '').join(' | ') + ' |').join('\n') + '\n\n'
    }
    if (tag === 'ul' || tag === 'ol') {
      return '\n\n' + Array.from(node.children, (item, index) => {
        const prefix = tag === 'ol' ? String(index + 1) + '. ' : '- '
        return prefix + children(item).trim().replace(/\n/g, '\n' + ' '.repeat(prefix.length))
      }).join('\n') + '\n\n'
    }
    if (tag === 'img' || tag === 'a') {
      const url = node.getAttribute(tag === 'img' ? 'src' : 'href') ?? ''
      const label = tag === 'img' ? node.getAttribute('alt') || '图片' : children(node)
      return /^https?:\/\/[^\r\n<>]+$/i.test(url) ? (tag === 'img' ? '!' : '') + '[' + label.replace(/[[\]]/g, '\\$&') + '](<' + url + '>)' : label
    }
    if (tag === 'br') return '\n'

    const value = children(node)
    if (tag === 'code') return '`' + value + '`'
    if (tag === 'strong' || tag === 'b') return '**' + value + '**'
    if (tag === 'em' || tag === 'i') return '*' + value + '*'
    if (/^h[1-6]$/.test(tag)) return '\n\n' + '#'.repeat(Number(tag[1])) + ' ' + value.trim() + '\n\n'
    if (tag === 'blockquote') return '\n\n' + value.trim().split('\n').map((line) => '> ' + line).join('\n') + '\n\n'
    return ['p', 'div', 'section', 'article'].includes(tag) ? '\n' + value + '\n' : value
  }

  return children(root).trim() || plain
}

/** Marked consumes escaped brackets, so pass LaTeX in dollar delimiters. */
export function noteMarkdown(source: string): string {
  return source.replace(/(^ {0,3}(```+|~~~+)[^\n]*\n[\s\S]*?^ {0,3}\2[ \t]*(?=\n|$)|(`+)[^\n]*?\3)|\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]/gm,
    (match, code: string | undefined, _fence, _ticks, inline: string | undefined, block: string | undefined) => {
      if (code !== undefined) return match
      return inline !== undefined ? '$' + inline + '$' : '$$\n' + block + '\n$$'
    })
}
