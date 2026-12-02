import type { Exam } from '@/types'

export type Mistake = { number: number; parts: number[]; note: string }
export type RoundScope = 'paper' | 'remaining'
export type RewriteRound = {
  id: string
  year: number
  date: string
  updatedAt: string
  scope: RoundScope
  checked: number[]
  mistakes: Mistake[]
}
export type ReviewQuestion = {
  exam: Exam
  stem: string
  parts: Array<{ number: number; text: string }>
}
export type ReviewMistake = Mistake & { times: number; partTimes: Record<number, number> }

export const storageKey = '408-exam-rewrite-v1'
export const noteLimit = 800

export function reviewQuestion(exam: Exam): ReviewQuestion {
  const question: ReviewQuestion = { exam, stem: exam.stem, parts: [] }
  if (exam.questionType === 'choice') return question

  // 以原题中的编号切分，保留共用题干、图表和小问原文。
  const starts: Array<{ number: number; line: number; prefix: number }> = []
  const lines = exam.stem.split('\n')
  let fence: string | undefined
  lines.forEach((line, index) => {
    const delimiter = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
    if (delimiter) {
      if (!fence) fence = delimiter[1]
      else if (delimiter[1][0] === fence[0] && delimiter[1].length >= fence.length && !delimiter[2].trim()) fence = undefined
      return
    }
    if (fence) return
    const prefix = /^ {0,3}[（(]([1-9]\d?)[）)][ \t]*/.exec(line)
    if (prefix) starts.push({ number: Number(prefix[1]), line: index, prefix: prefix[0].length })
  })
  if (!starts.length || starts.some((start, index) => start.number !== index + 1)) return question

  question.stem = lines.slice(0, starts[0].line).join('\n').trim()
  question.parts = starts.map((start, index) => ({
    number: start.number,
    text: [lines[start.line].slice(start.prefix), ...lines.slice(start.line + 1, starts[index + 1]?.line)].join('\n').trim(),
  }))
  return question
}

export function buildReview(rounds: RewriteRound[]) {
  const pending = new Map<number, ReviewMistake>()
  const wrongCounts = new Map<number, number>()
  const partCounts = new Map<string, number>()
  const history = rounds.map((round) => {
    const wrong = new Set(round.mistakes.map(({ number }) => number))
    let fixed = 0
    for (const number of round.checked) {
      if (!wrong.has(number) && pending.delete(number)) fixed++
    }
    const mistakes = round.mistakes.map((mistake) => {
      const { number } = mistake
      const times = (wrongCounts.get(number) ?? 0) + 1
      wrongCounts.set(number, times)
      const partTimes: Record<number, number> = {}
      for (const part of mistake.parts) {
        const key = `${number}.${part}`
        const count = (partCounts.get(key) ?? 0) + 1
        partCounts.set(key, count)
        partTimes[part] = count
      }
      const tagged = { ...mistake, times, partTimes }
      pending.set(number, tagged)
      return tagged
    })
    return { round, mistakes, fixed }
  })
  return {
    pending: [...pending.values()].sort((a, b) => a.number - b.number),
    history,
  }
}

export function parseMistakes(input: string, questions: ReviewQuestion[]): Mistake[] {
  const byNumber = new Map(questions.map((question) => [question.exam.number, question]))
  const tokens = input.normalize('NFKC')
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:选择题?|大题|综合题|错题)\s*:/, '').trim())
    .filter((line) => !/^(?:无(?:错题)?|全对|本轮全对)$/.test(line))
    .join('\n')
    .match(/\d+(?:[ \t]*\([^()]*\))*|[^\s,、;]+/g) ?? []
  const mistakes = new Map<number, Mistake>()
  for (const token of tokens) {
    const entry = /^(\d+)((?:[ \t]*\([^()]*\))*)$/.exec(token)
    if (!entry) throw new Error(`无法识别「${token}」，请用 12 或 44(2) 的格式。`)
    const number = Number(entry[1])
    const question = byNumber.get(number)
    if (!question) throw new Error(`第 ${number} 题不在本轮批改范围内。`)

    const parts = [...entry[2].matchAll(/\(([^()]*)\)/g)].flatMap(([, list]) =>
      list.trim().split(/[,、\s]+/).map((part) => /^\d+$/.test(part) ? Number(part) : NaN),
    )
    if (parts.some((part) => !question.parts.some((item) => item.number === part))) {
      throw new Error(`第 ${number} 题的小问编号有误，请核对原题。`)
    }
    const previous = mistakes.get(number)?.parts ?? []
    mistakes.set(number, { number, parts: [...new Set([...previous, ...parts])].sort((a, b) => a - b), note: '' })
  }
  return [...mistakes.values()].sort((a, b) => a.number - b.number)
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isNumberList(value: unknown, allowEmpty = false): value is number[] {
  return Array.isArray(value) && (allowEmpty || value.length > 0) &&
    value.every((n) => Number.isInteger(n) && n > 0 && n <= 999) &&
    new Set(value).size === value.length
}

function isDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value))
}

function isRound(value: unknown): value is RewriteRound {
  if (!isObject(value)) return false
  const { id, year, date, updatedAt, scope, checked, mistakes } = value
  if (typeof id !== 'string' || !/^[a-zA-Z0-9-]{1,100}$/.test(id) ||
      typeof year !== 'number' || !Number.isInteger(year) || year < 2009 || year > 9999 ||
      !isDate(date) || !isDate(updatedAt) || (scope !== 'paper' && scope !== 'remaining') ||
      !isNumberList(checked) || !Array.isArray(mistakes)) return false
  const seen = new Set<number>()
  return mistakes.every((mistake: unknown) => {
    if (!isObject(mistake) || typeof mistake.number !== 'number' || !checked.includes(mistake.number) ||
        seen.has(mistake.number) || !isNumberList(mistake.parts, true) ||
        typeof mistake.note !== 'string' || mistake.note.length > noteLimit) return false
    seen.add(mistake.number)
    return true
  })
}

export function parseBackup(source: string): RewriteRound[] {
  const data: unknown = JSON.parse(source)
  if (!isObject(data) || data.version !== 1 || !Array.isArray(data.rounds) ||
      !data.rounds.every(isRound) || new Set(data.rounds.map(({ id }) => id)).size !== data.rounds.length) {
    throw new Error('备份格式有误。请选择从真题重刷导出的 JSON 文件。')
  }
  return mergeRounds([], data.rounds)
}

export function mergeRounds(current: RewriteRound[], incoming: RewriteRound[]) {
  const byId = new Map(current.map((round) => [round.id, round]))
  for (const round of incoming) {
    const saved = byId.get(round.id)
    if (!saved || Date.parse(round.updatedAt) > Date.parse(saved.updatedAt)) byId.set(round.id, round)
  }
  return [...byId.values()].sort((a, b) => Date.parse(a.date) - Date.parse(b.date) || a.id.localeCompare(b.id))
}

export function serializeRounds(rounds: RewriteRound[]) {
  return JSON.stringify({ version: 1, rounds })
}

export function loadRounds() {
  const data = localStorage.getItem(storageKey)
  return data === null ? [] : parseBackup(data)
}

export async function updateRounds(update: (current: RewriteRound[]) => RewriteRound[]) {
  const write = () => {
    const next = update(loadRounds())
    localStorage.setItem(storageKey, serializeRounds(next))
    return next
  }
  return navigator.locks ? navigator.locks.request(storageKey, write) : write()
}

export const sampleYear = 2024
export const sampleRounds: RewriteRound[] = [
  {
    id: 'example-1', year: sampleYear, date: '2026-11-24T12:20:00Z', updatedAt: '2026-11-24T12:20:00Z',
    scope: 'paper', checked: Array.from({ length: 47 }, (_, index) => index + 1),
    mistakes: [
      { number: 8, parts: [], note: '漏看题干里的限定条件。' },
      { number: 42, parts: [3], note: '计算散列地址时漏写了一步冲突探测。' },
    ],
  },
  {
    id: 'example-2', year: sampleYear, date: '2026-11-27T11:05:00Z', updatedAt: '2026-11-27T11:05:00Z',
    scope: 'paper', checked: Array.from({ length: 47 }, (_, index) => index + 1),
    mistakes: [
      { number: 24, parts: [], note: '再梳理一下终止进程时会处理哪些子进程和资源。' },
      { number: 42, parts: [2, 3], note: '第 2 问漏写一个比较对象，第 3 问提前停止了探测。' },
    ],
  },
  {
    id: 'example-3', year: sampleYear, date: '2026-11-30T11:10:00Z', updatedAt: '2026-11-30T11:10:00Z',
    scope: 'remaining', checked: [24, 42],
    mistakes: [
      { number: 24, parts: [], note: '重做时漏看「不一定执行」这几个字。' },
      { number: 42, parts: [1, 3], note: '第 1 问装填因子写错了，第 3 问还是提前结束了探测。' },
    ],
  },
]

export function mistakeTone(times: number) {
  if (times < 1) return undefined
  return ['first', 'second', 'third', 'repeated'][Math.min(times, 4) - 1]
}
