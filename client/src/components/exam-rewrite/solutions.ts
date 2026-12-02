import type { ReviewMistake, ReviewQuestion } from './records'

type SolutionSection = { part: number; markdown: string; figure?: string; codeBasis?: string; needsOriginal?: boolean }

function splitByQuestion(source: string, parts: number[]) {
  const body = source.trim().replace(/^(?:参考)?(?:答案|解析)\s*[:：]\s*/, '')
  // 代码里的小问编号不参与分段。
  const masked = body.replace(/(^|\n) {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n {0,3}\2[^\n]*(?=\n|$)|$)/g,
    (code) => code.replace(/[^\n]/g, ' '))
  const markers = [
    /(^|[。；\n])[ \t]*(?:#{1,6}[ \t]+)?(?:\*\*)?(\d{1,2})[、．.](?!\d)(?:\*\*)?[ \t]*/g,
    /(^|[。；\n])[ \t]*(?:#{1,6}[ \t]+)?(?:\*\*)?[（(](\d{1,2})[）)](?:\*\*)?[ \t]*/g,
    /(^|[。；\n])[ \t]*(?:#{1,6}[ \t]+)?(?:\*\*)?第\s*(\d{1,2})\s*(?:小)?问\s*[:：](?:\*\*)?[ \t]*/g,
  ]
  for (const marker of markers) {
    const starts = [...masked.matchAll(marker)]
    if (starts.length !== parts.length || starts.some((entry, index) => Number(entry[2]) !== parts[index])) continue
    return new Map(starts.map((entry, index) => [
      parts[index],
      body.slice(entry.index + entry[0].length, starts[index + 1] ? starts[index + 1].index + starts[index + 1][1].length : undefined).trim(),
    ]))
  }
  return new Map<number, string>()
}

function withoutOtherParts(code: string, selected: Set<number>) {
  return code.replace(/(^|\n) {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n {0,3}\2[^\n]*(?=\n|$)|$)/g, (block) => {
    const labels = [...block.matchAll(/(?:\/\/|#)[ \t]*[（(](\d{1,2})[）)]/g)]
    return labels.some((label) => !selected.has(Number(label[1]))) ? '' : block
  }).trim()
}

const hashFigures: Record<number, string> = {
  1: '| 地址 | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |\n|---|---|---|---|---|---|---|---|---|---|---|---|\n| 关键字 | 11 | 空 | 14 | 7 | 空 | 20 | 9 | 空 | 空 | 3 | 18 |',
  2: '| 探测顺序 | 1 | 2 | 3 |\n|---|---|---|---|\n| 访问地址 | 9 | 10 | 2 |\n| 读到的值 | 3 | 18 | 14（命中） |',
  3: '| 探测顺序 | 1 | 2 | 3 | 4 | 5 |\n|---|---|---|---|---|---|\n| 访问地址 | 2 | 3 | 6 | 0 | 7 |\n| 读到的值 | 14 | 7 | 9 | 11 | 空（失败） |',
}

function figureFor(question: ReviewQuestion, part: number) {
  if (question.exam.year === 2024 && question.exam.number === 42) return hashFigures[part]
  if (question.exam.year === 2021 && question.exam.number === 44 && part === 2) {
    return '| 虚拟地址高位 | 放组号的位置 | 虚拟地址低位 |\n|:---:|:---:|:---:|\n| 其余高位 | **A₁₄ A₁₃ A₁₂** | 12 位页内偏移 |'
  }
  return undefined
}

export function wrongSolutions(question: ReviewQuestion, mistake: ReviewMistake): SolutionSection[] {
  const { answer, explanation } = question.exam
  const notes = new Map(mistake.solutions?.map((solution) => [solution.part, solution]) ?? [])
  const codePrompt = /(?:采用|使用|用)[^。\n]{0,44}(?:C\+\+|Java|程序设计语言)[^。\n]{0,28}(?:描述|实现|定义|注释)|(?:用|以)伪代码(?:描述|实现)|(?:请|要求)[^。\n]{0,55}(?:信号量[^。\n]{0,18}(?:实现|P[、，,]\s*V|wait\()|P[、，,]\s*V[^。\n]{0,18}操作)/
  function personalSection(part: number, source: string): SolutionSection | undefined {
    const own = notes.get(part)
    const requiresOriginal = codePrompt.test(source) ||
      question.exam.subQuestions?.some((sub) => sub.number === part && sub.tags.includes('编程实现'))
    if (requiresOriginal && !own?.codeBasis) return { part, markdown: '', needsOriginal: true }
    return own
  }
  if (!mistake.parts.length) {
    const whole = personalSection(0, question.stem)
    if (whole) return [whole]
    if (question.parts.length) return []
    const combined = [...new Set([answer, explanation].filter(Boolean))].join('\n\n')
    return combined ? [{ part: 0, markdown: combined }] : []
  }

  const knownParts = question.parts.map(({ number }) => number)
  const answerByPart = splitByQuestion(answer ?? '', knownParts)
  const explanationByPart = splitByQuestion(explanation ?? '', knownParts)
  const selected = new Set(mistake.parts)
  return mistake.parts.map((part) => {
    const ownSolution = personalSection(part, question.parts.find(({ number }) => number === part)?.text ?? '')
    if (ownSolution?.needsOriginal) return ownSolution
    const excerpts = mistake.excerpts?.filter((entry) => entry.part === part) ?? []
    const groupOnly = question.exam.year === 2021 && question.exam.number === 44 && part === 2 &&
      excerpts.length > 0 && excerpts.every(({ text }) => text.includes('组号') && !text.includes('标记'))
    const builtIn = groupOnly
      ? '**答案**：虚拟地址的第 14～12 位（最低位编号为 0）。\n\n页大小 4 KB，所以低 12 位是页内偏移。TLB 有 8 组，组号需要 3 位，从虚页号的最低位取这 3 位。'
      : [...new Set([answerByPart.get(part), explanationByPart.get(part)].filter(Boolean))].join('\n\n')
    return {
      part,
      markdown: ownSolution?.markdown ?? withoutOtherParts(builtIn, selected),
      codeBasis: ownSolution?.codeBasis,
      figure: ownSolution?.figure ?? (
        ownSolution && /!\[|<img\s|^\s*\|.*\|/m.test(ownSolution.markdown) ? undefined : figureFor(question, part)
      ),
    }
  })
}
