import type { Exam } from '@/types'
import { containsExamExcerpt, normalizeExamExcerpt } from '@/components/exams-page/examTextHighlights'

export type MistakeExcerpt = { part: number; text: string; note?: string }
export type MistakeSolution = { part: number; markdown: string; codeBasis?: string; figure?: string }
export type MistakeTopic = { part: number; name: string }
export type MistakePartNote = { part: number; text: string }
export type Mistake = {
  number: number
  parts: number[]
  note: string
  wholeParts?: number[]
  partNotes?: MistakePartNote[]
  excerpts?: MistakeExcerpt[]
  solutions?: MistakeSolution[]
  topics?: MistakeTopic[]
}
export type RoundScope = 'paper' | 'remaining'
export type RewriteRound = {
  id: string
  year: number
  date: string
  updatedAt: string
  scope: RoundScope
  checked: number[]
  mistakes: Mistake[]
  sourceUrl?: string
}
export type ReviewDisposition = 'mastered' | 'removed' | 'pending'
type QuestionDisposition = { year: number; number: number; at: string; state?: ReviewDisposition }
// Older backups use this property exclusively for choice mastery and omit state.
export type RewriteRecords = { rounds: RewriteRound[]; masteredChoices: QuestionDisposition[] }
export type ReviewQuestion = {
  exam: Exam
  stem: string
  parts: Array<{ number: number; text: string }>
}
export type ReviewMistake = Mistake & {
  times: number
  partTimes: Record<number, number>
  markedExcerpts: Array<MistakeExcerpt & { times: number }>
}

export type QuestionMistakeAttempt = { roundId: string; roundNumber: number; date: string; mistake: ReviewMistake; sourceUrl?: string }
export type MistakeNoteTarget = { part: number; text?: string }
export type SaveMistakeNote = (roundId: string, number: number, target: MistakeNoteTarget, previous: string, text: string) => Promise<void>

export const storageKey = '408-exam-rewrite-v1'
export const noteLimit = 10_000
export const excerptLimit = 240
const maxExcerpts = 12
const solutionLimit = 5000
const topicLimit = 30

export function reviewQuestion(exam: Exam): ReviewQuestion {
  const question: ReviewQuestion = { exam, stem: exam.stem, parts: [] }
  if (exam.questionType === 'choice') return question

  // 以原题中的编号切分，保留共用题干、图表和小问原文。
  const starts: Array<{ number: number; line: number }> = []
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
    if (prefix) starts.push({ number: Number(prefix[1]), line: index })
  })
  if (!starts.length || starts.some((start, index) => start.number !== index + 1)) return question

  question.stem = lines.slice(0, starts[0].line).join('\n').trim()
  question.parts = starts.map((start, index) => ({
    number: start.number,
    text: lines.slice(start.line, starts[index + 1]?.line).join('\n').trim(),
  }))
  return question
}

export function buildReview(rounds: RewriteRound[], choiceNumbers: Set<number>, dispositions: QuestionDisposition[]) {
  const latestWrong = new Set<number>()
  const byQuestion = new Map<number, QuestionMistakeAttempt[]>()
  const dispositionByQuestion = new Map(dispositions.map((entry) => [entry.number, entry]))
  const recordedAttempts = new Map<number, { count: number; roundNumber: number }>()
  const completed = new Map<number, 'mastered' | 'removed'>()
  const wrongCounts = new Map<number, number>()
  const partCounts = new Map<string, number>()
  const excerptCounts = new Map<string, number>()
  const history = rounds.map((round, index) => {
    const wrong = new Set(round.mistakes.map(({ number }) => number))
    let fixed = 0
    for (const number of round.checked) {
      recordedAttempts.set(number, { count: (recordedAttempts.get(number)?.count ?? 0) + 1, roundNumber: index + 1 })
      if (!wrong.has(number) && latestWrong.delete(number)) fixed++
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
      const markedExcerpts = (mistake.excerpts ?? []).map((excerpt) => {
        const key = `${number}.${excerpt.part}:${normalizeExamExcerpt(excerpt.text)}`
        const occurrences = (excerptCounts.get(key) ?? 0) + 1
        excerptCounts.set(key, occurrences)
        return { ...excerpt, times: occurrences }
      })
      const tagged = { ...mistake, times, partTimes, markedExcerpts }
      latestWrong.add(number)
      const attempts = byQuestion.get(number) ?? []
      attempts.push({ roundId: round.id, roundNumber: index + 1, date: round.date, mistake: tagged, sourceUrl: gradingSource(round.sourceUrl) })
      byQuestion.set(number, attempts)
      return tagged
    })
    return { round, mistakes, fixed, number: index + 1 }
  })
  const pending = [...byQuestion.values()].flatMap((attempts) => {
    const { mistake, date } = attempts[attempts.length - 1]
    const { number } = mistake
    const corrected = !latestWrong.has(number)
    const disposition = dispositionByQuestion.get(number)
    const state = disposition?.state ?? 'mastered'
    if (disposition && state !== 'pending' && Date.parse(disposition.at) >= Date.parse(date)) {
      completed.set(number, state)
      return []
    }
    if (!choiceNumbers.has(number) && corrected) return []
    return [{ ...mistake, corrected }]
  })
  return { pending: pending.sort((a, b) => a.number - b.number), history, byQuestion, attempts: recordedAttempts, completed }
}

export function mistakeNote(mistake: Mistake, target: MistakeNoteTarget): string | undefined {
  if (target.text !== undefined) {
    const excerpt = mistake.excerpts?.find(({ part, text }) => part === target.part && text === target.text)
    return excerpt ? excerpt.note ?? '' : undefined
  }
  if (target.part === 0) return mistake.note
  if (mistake.parts.includes(target.part)) return mistake.partNotes?.find(({ part }) => part === target.part)?.text ?? ''
}

export function updateMistakeNote(mistake: Mistake, target: MistakeNoteTarget, note: string): Mistake {
  if (target.text !== undefined) {
    const excerpts = mistake.excerpts?.map((entry) => entry.part === target.part && entry.text === target.text
      ? { ...entry, note: note || undefined } : entry)
    return { ...mistake, excerpts }
  }
  if (target.part === 0) return { ...mistake, note }
  const partNotes = (mistake.partNotes ?? []).filter(({ part }) => part !== target.part)
  if (note) partNotes.push({ part: target.part, text: note })
  return { ...mistake, partNotes: partNotes.sort((a, b) => a.part - b.part) }
}

export function mergeExcerpts(current: MistakeExcerpt[], incoming: MistakeExcerpt[]) {
  const unique = new Map<string, MistakeExcerpt>()
  for (const excerpt of [...current, ...incoming]) {
    const key = `${excerpt.part}:${normalizeExamExcerpt(excerpt.text)}`
    unique.set(key, { ...unique.get(key), ...excerpt })
  }
  if (unique.size > maxExcerpts) throw new Error(`每道大题最多标记 ${maxExcerpts} 段原文。`)
  return [...unique.values()]
}

export function verifyExcerpt(source: string, excerpt: string) {
  const text = excerpt.trim()
  if (!text || text.length > excerptLimit) throw new Error(`请选择或粘贴 1–${excerptLimit} 字的题干原文。`)
  if (!containsExamExcerpt(source, text)) throw new Error('这段文字没有在对应小问的题干中找到，请直接选取或复制原文。')
  return text
}

export function parseMistakes(input: string, questions: ReviewQuestion[]): Mistake[] {
  const byNumber = new Map(questions.map((question) => [question.exam.number, question]))
  const lines = input.split(/\r?\n/)
  const isDetailLine = (line: string) => /^\s*(?:原文|整段|错因|解析|原答|错点|未作答)\s*[:：]/.test(line)
  const tokens = lines.filter((line) => !isDetailLine(line))
    .map((line) => line.normalize('NFKC'))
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
  for (const line of lines.filter((line) => /^\s*原文\s*[:：]/.test(line))) {
    const match = /^\s*原文\s*[:：]\s*(\d+)\s*(?:[（(](\d+)[）)])?\s*「(.+)」\s*$/.exec(line)
    if (!match) throw new Error('原文标记请单独写一行，例如：原文：44(2)「哪几位是 TLB 组号？」')
    const number = Number(match[1])
    const partNumber = match[2] === undefined ? 0 : Number(match[2])
    const question = byNumber.get(number)
    if (!question) throw new Error(`第 ${number} 题不在本轮批改范围内。`)
    const source = partNumber === 0 ? question.stem : question.parts.find(({ number }) => number === partNumber)?.text
    if (question.exam.questionType !== 'comprehensive' || source === undefined) {
      throw new Error(`第 ${number} 题的小问编号有误，请核对原题。`)
    }

    const text = verifyExcerpt(source, match[3])
    const previous = mistakes.get(number)
    const parts = [...new Set([...(previous?.parts ?? []), partNumber])].filter(Boolean).sort((a, b) => a - b)
    const excerpts = mergeExcerpts(previous?.excerpts ?? [], [{ part: partNumber, text }])
    mistakes.set(number, { number, parts, excerpts, note: '' })
  }
  for (const line of lines.filter((line) => /^\s*整段\s*[:：]/.test(line))) {
    const match = /^\s*整段:\s*(\d+)\s*\(([1-9]\d?)\)\s*$/.exec(line.normalize('NFKC'))
    if (!match) throw new Error('整段标记请单独写一行，例如：整段：44(3)。')
    const number = Number(match[1])
    const part = Number(match[2])
    const question = byNumber.get(number)
    if (!question?.parts.some((item) => item.number === part)) {
      throw new Error(`第 ${number} 题的小问编号有误，请核对原题和本轮范围。`)
    }
    const mistake = mistakes.get(number) ?? { number, parts: [], note: '' }
    mistake.parts = [...new Set([...mistake.parts, part])].sort((a, b) => a - b)
    mistake.wholeParts = [...new Set([...(mistake.wholeParts ?? []), part])].sort((a, b) => a - b)
    mistakes.set(number, mistake)
  }
  const codeBases: { mistake: Mistake; part: number; text: string }[] = []
  for (const line of lines.filter((line) => /^\s*(?:错因|解析|原答|错点)\s*[:：]/.test(line))) {
    const match = /^\s*(错因|解析|原答|错点)\s*[:：]\s*(\d+)\s*(?:[（(]([1-9]\d?)[）)])?\s*「(.+)」\s*$/.exec(line)
    if (!match) throw new Error('每条内容请单独写一行，例如：错因：44「把两种位号记反了」')
    const [, kind, number, subquestion, raw] = match
    const mistake = mistakes.get(Number(number))
    const part = subquestion ? Number(subquestion) : 0
    const text = raw.replace(/⏎/g, '\n').trim()
    if (!mistake || !text || (part && !mistake.parts.includes(part))) {
      throw new Error(`第 ${number} 题的${kind}必须对应本轮已经标错的题或小问。`)
    }
    if (kind === '错因') {
      const existing = mistake.partNotes?.find((item) => item.part === part)
      const note = [part ? existing?.text : mistake.note, text].filter(Boolean).join('\n')
      if (note.length > noteLimit) throw new Error(`第 ${number} 题的错因超过 ${noteLimit} 字。`)
      if (!part) mistake.note = note
      else if (existing) existing.text = note
      else (mistake.partNotes ??= []).push({ part, text: note })
      const excerpts = mistake.excerpts?.filter((excerpt) => excerpt.part === part) ?? []
      if (excerpts.length === 1) excerpts[0].note = text
      continue
    }
    if (kind === '错点') {
      if (text.length > topicLimit || text.includes('\n')) throw new Error('每条错点请写成简短的考点名称。')
      const topics = mistake.topics ??= []
      if (!topics.some((entry) => entry.part === part && entry.name === text)) topics.push({ part, name: text })
      continue
    }
    if (!part && mistake.parts.length) throw new Error(`请给第 ${number} 题的${kind}注明小问编号。`)
    if (kind === '原答') {
      if (text.length > solutionLimit) throw new Error(`第 ${number} 题的原答超过 ${solutionLimit} 字。`)
      codeBases.push({ mistake, part, text })
      continue
    }
    const solutions = mistake.solutions ??= []
    const existing = solutions.find((item) => item.part === part)
    const markdown = [existing?.markdown, text].filter(Boolean).join('\n\n')
    if (markdown.length > solutionLimit) throw new Error(`第 ${number} 题的单条解析超过 ${solutionLimit} 字。`)
    if (existing) existing.markdown = markdown
    else solutions.push({ part, markdown })
  }
  for (const { mistake, part, text } of codeBases) {
    const solution = mistake.solutions?.find((item) => item.part === part)
    if (!solution) throw new Error(`请为第 ${mistake.number} 题的原答附上一条对应的解析。`)
    solution.codeBasis = text
  }
  return [...mistakes.values()].sort((a, b) => a.number - b.number)
}

export function parseUnattempted(input: string, questions: ReviewQuestion[]) {
  const numbers = new Set<number>()
  for (const line of input.normalize('NFKC').split(/\r?\n/)) {
    const match = /^\s*未作答\s*:\s*(.*)$/.exec(line)
    if (!match || match[1] === '无') continue
    const entries = match[1].trim().split(/[、,\s]+/)
    for (const entry of entries) {
      const number = Number(entry)
      if (!/^\d+$/.test(entry) || !questions.some(({ exam }) => exam.number === number)) {
        throw new Error('未作答只填本轮批改范围内的题号，例如：未作答：41、43')
      }
      numbers.add(number)
    }
  }
  return [...numbers]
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

export function gradingSource(value?: string) {
  if (value && /^https:\/\/chatgpt\.com\/(?:g\/g-p-[a-z0-9-]+\/)?c\/[a-f0-9-]{36}$/i.test(value)) return value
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
    const { parts, excerpts, wholeParts, partNotes } = mistake
    if (wholeParts !== undefined && (!isNumberList(wholeParts, true) ||
      !wholeParts.every((part: unknown) => typeof part === 'number' && parts.includes(part)))) return false
    if (partNotes !== undefined && (!Array.isArray(partNotes) || !partNotes.every((entry: unknown) =>
      isObject(entry) && typeof entry.part === 'number' && parts.includes(entry.part) &&
      typeof entry.text === 'string' && !!entry.text.trim() && entry.text.length <= noteLimit) ||
      new Set(partNotes.map(({ part }) => part)).size !== partNotes.length)) return false
    if (excerpts !== undefined) {
      if (!Array.isArray(excerpts) || excerpts.length > maxExcerpts || !excerpts.every((excerpt: unknown) =>
        isObject(excerpt) && typeof excerpt.part === 'number' && (excerpt.part === 0 || parts.includes(excerpt.part)) &&
        typeof excerpt.text === 'string' && Boolean(normalizeExamExcerpt(excerpt.text)) &&
        excerpt.text.length <= excerptLimit && (excerpt.note === undefined ||
          (typeof excerpt.note === 'string' && excerpt.note.length <= noteLimit)))) return false
      if (new Set(excerpts.map(({ part, text }) => `${part}:${normalizeExamExcerpt(text)}`)).size !== excerpts.length) return false
    }
    const { solutions, topics } = mistake
    if (topics !== undefined && (!Array.isArray(topics) || !topics.every((topic: unknown) =>
      isObject(topic) && typeof topic.part === 'number' && (topic.part === 0 || parts.includes(topic.part)) &&
      typeof topic.name === 'string' && Boolean(topic.name.trim()) && topic.name.length <= topicLimit))) return false
    if (solutions !== undefined && (!Array.isArray(solutions) || !solutions.every((solution: unknown) =>
      isObject(solution) && typeof solution.part === 'number' &&
      (parts.length ? parts.includes(solution.part) : solution.part === 0) &&
      typeof solution.markdown === 'string' && Boolean(solution.markdown.trim()) &&
      solution.markdown.length <= solutionLimit && (solution.figure === undefined ||
        (typeof solution.figure === 'string' && Boolean(solution.figure.trim()) && solution.figure.length <= solutionLimit)) &&
      (solution.codeBasis === undefined ||
        (typeof solution.codeBasis === 'string' && Boolean(solution.codeBasis.trim()) && solution.codeBasis.length <= solutionLimit))) ||
      new Set(solutions.map(({ part }) => part)).size !== solutions.length)) return false
    seen.add(mistake.number)
    return true
  })
}

function isQuestionDisposition(value: unknown): value is QuestionDisposition {
  return isObject(value) && typeof value.year === 'number' && Number.isInteger(value.year) &&
    value.year >= 2009 && value.year <= 9999 && typeof value.number === 'number' &&
      Number.isInteger(value.number) && value.number > 0 && value.number <= 999 && isDate(value.at) &&
      (value.state === undefined || value.state === 'mastered' || value.state === 'removed' || value.state === 'pending')
}

export function parseBackup(source: string): RewriteRecords {
  const data: unknown = JSON.parse(source)
  if (!isObject(data) || (data.version !== 1 && data.version !== 2) || !Array.isArray(data.rounds) ||
      !data.rounds.every(isRound) || new Set(data.rounds.map(({ id }) => id)).size !== data.rounds.length) {
    throw new Error('备份格式有误。请选择从真题重刷导出的 JSON 文件。')
  }
  const masteredChoices: unknown = data.version === 1 ? [] : data.masteredChoices
  if (!Array.isArray(masteredChoices) || !masteredChoices.every(isQuestionDisposition)) {
    throw new Error('备份中的题目进度记录格式有误。')
  }
  return mergeRecords({ rounds: [], masteredChoices: [] }, { rounds: data.rounds, masteredChoices })
}

export function mergeRecords(current: RewriteRecords, incoming: RewriteRecords): RewriteRecords {
  const byId = new Map(current.rounds.map((round) => [round.id, round]))
  for (const round of incoming.rounds) {
    const saved = byId.get(round.id)
    if (!saved || Date.parse(round.updatedAt) > Date.parse(saved.updatedAt)) byId.set(round.id, round)
  }
  const mastery = new Map<string, QuestionDisposition>()
  for (const entry of [...current.masteredChoices, ...incoming.masteredChoices]) {
    const key = `${entry.year}.${entry.number}`
    const saved = mastery.get(key)
    if (!saved || Date.parse(entry.at) > Date.parse(saved.at)) mastery.set(key, entry)
  }
  return {
    rounds: [...byId.values()].sort((a, b) => Date.parse(a.date) - Date.parse(b.date) || a.id.localeCompare(b.id)),
    masteredChoices: [...mastery.values()],
  }
}

export function serializeRecords(records: RewriteRecords) {
  return JSON.stringify({ version: 2, ...records })
}

export function loadRecords() {
  const data = localStorage.getItem(storageKey)
  return data === null ? { rounds: [], masteredChoices: [] } : parseBackup(data)
}

export async function updateRecords(update: (current: RewriteRecords) => RewriteRecords) {
  const write = () => {
    const next = update(loadRecords())
    localStorage.setItem(storageKey, serializeRecords(next))
    return next
  }
  return navigator.locks ? navigator.locks.request(storageKey, write) : write()
}

export function recordTimestamp(current: RewriteRecords, year: number) {
  const lastRound = current.rounds.filter((round) => round.year === year).at(-1)
  const latestChoice = current.masteredChoices
    .filter((entry) => entry.year === year)
    .reduce((latest, entry) => Math.max(latest, Date.parse(entry.at)), 0)
  return new Date(Math.max(Date.now(), latestChoice + 1, lastRound ? Date.parse(lastRound.updatedAt) + 1 : 0)).toISOString()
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

export const sampleMasteredChoices = [{ year: sampleYear, number: 8, at: sampleRounds[1].date }]

export function mistakeTone(times: number) {
  if (times < 1) return undefined
  return ['first', 'second', 'third', 'repeated'][Math.min(times, 4) - 1]
}
