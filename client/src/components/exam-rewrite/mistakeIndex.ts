import type { RewriteRound } from './records'

export type MistakeLocation = { year: number; number: number; part: number; roundId: string; count: number }

export function buildMistakeIndex(rounds: RewriteRound[]) {
  const groups = new Map<string, Map<string, MistakeLocation>>()
  for (const round of rounds) {
    for (const mistake of round.mistakes) {
      const indexed = new Set<string>()
      for (const topic of mistake.topics ?? []) {
        const name = topic.name.trim()
        const key = `${round.year}:${mistake.number}:${topic.part}`
        const entry = `${name}:${key}`
        if (!name || indexed.has(entry)) continue
        indexed.add(entry)
        const locations = groups.get(name) ?? new Map<string, MistakeLocation>()
        const count = (locations.get(key)?.count ?? 0) + 1
        locations.set(key, { year: round.year, number: mistake.number, part: topic.part, roundId: round.id, count })
        groups.set(name, locations)
      }
    }
  }
  return [...groups].map(([name, result]) => ({
    name,
    locations: [...result.values()].sort((a, b) => b.year - a.year || a.number - b.number || a.part - b.part),
  })).sort((a, b) => b.locations.length - a.locations.length || a.name.localeCompare(b.name, 'zh-CN'))
}
