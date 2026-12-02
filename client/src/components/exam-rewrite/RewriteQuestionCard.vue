<script setup lang="ts">
import { computed, ref } from 'vue'
import { Document, View } from '@element-plus/icons-vue'
import type { ExamTextHighlight } from '@/components/exams-page/examTextHighlights'
import ExamMarkdown from '@/components/exams-page/ExamMarkdown.vue'
import { mistakeTone, type ReviewMistake, type ReviewQuestion } from './records'

const props = defineProps<{ mistake: ReviewMistake; question?: ReviewQuestion }>()

const openPanel = ref<'note' | 'answer'>()
const partHighlights = computed(() => {
  const byPart = new Map<number, ExamTextHighlight[]>()
  const excerpts = [...props.mistake.markedExcerpts].sort((a, b) => a.times - b.times)
  for (const { part, text, times } of excerpts) {
    const marks = byPart.get(part) ?? []
    marks.push({ text, tone: mistakeTone(times) ?? 'first' })
    byPart.set(part, marks)
  }
  return byPart
})
</script>

<template>
  <article :id="`rewrite-question-${mistake.number}`" class="question-card" :aria-labelledby="`rewrite-title-${mistake.number}`" tabindex="-1">
    <header class="question-meta">
      <h4 :id="`rewrite-title-${mistake.number}`" class="question-index" :aria-label="`第 ${mistake.number} 题`">{{ mistake.number }}</h4>
      <span v-if="question?.exam.chapterName" class="question-topic">{{ question.exam.chapterName }}</span>
      <span class="question-mark" :data-rewrite-tone="mistakeTone(mistake.times)">错 {{ mistake.times }} 次</span>
    </header>
    <div class="question-content">
      <template v-if="question">
        <div class="question-stem">
          <ExamMarkdown v-if="question.stem" :source="question.stem" :highlights="partHighlights.get(0)" />
          <ExamMarkdown
            v-for="part in question.parts" :key="part.number" :source="part.text"
            :data-question-part="part.number" class="stem-part"
            :highlights="partHighlights.get(part.number)"
            :data-rewrite-tone="partHighlights.has(part.number) ? undefined : mistakeTone(mistake.partTimes[part.number] ?? 0)"
          />
        </div>
        <ol v-if="question.exam.options.length" class="options">
          <li v-for="option in question.exam.options" :key="option.key">
            <strong>{{ option.key }}.</strong> <ExamMarkdown :source="option.text" inline />
          </li>
        </ol>
        <p v-if="question.exam.questionType === 'comprehensive' && !mistake.parts.length && !mistake.markedExcerpts.length" class="whole-note">本轮整题未全对，未标具体小问。</p>
      </template>
      <p v-else>题库目前没有这道题的题干，原有错题记录仍可查看。</p>
    </div>
    <div v-if="mistake.note || question?.exam.answer || question?.exam.explanation || mistake.parts.length" class="question-actions">
      <button
        v-if="mistake.note" type="button" :aria-expanded="openPanel === 'note'"
        :aria-controls="`rewrite-note-${mistake.number}`"
        @click="openPanel = openPanel === 'note' ? undefined : 'note'"
      ><Document aria-hidden="true" />错因</button>
      <button
        v-if="question?.exam.answer || question?.exam.explanation" type="button" :aria-expanded="openPanel === 'answer'"
        :aria-controls="`rewrite-answer-${mistake.number}`"
        @click="openPanel = openPanel === 'answer' ? undefined : 'answer'"
      ><View aria-hidden="true" />参考答案</button>
      <div v-if="mistake.parts.length" class="parts-preview">
        <span v-for="part in mistake.parts" :key="part" :data-rewrite-tone="mistakeTone(mistake.partTimes[part])">
          第 {{ part }} 问 · 错 {{ mistake.partTimes[part] }} 次
        </span>
      </div>
    </div>
    <p v-if="mistake.note && openPanel === 'note'" :id="`rewrite-note-${mistake.number}`" class="question-note">{{ mistake.note }}</p>
    <div v-if="question && openPanel === 'answer'" :id="`rewrite-answer-${mistake.number}`" class="solution">
      <ExamMarkdown v-if="question.exam.answer && question.exam.answer !== question.exam.explanation" :source="question.exam.answer" />
      <ExamMarkdown v-if="question.exam.explanation" :source="question.exam.explanation" />
    </div>
  </article>
</template>

<style scoped>
.question-card { min-width: 0; scroll-margin-top: 81px; padding: 18px 24px 8px; border: 1px solid var(--rewrite-line); border-radius: 12px; background: white; color: var(--rewrite-ink); box-shadow: 0 1px 2px #26342608; }
.question-card:focus-visible { outline: 2px solid var(--rewrite-accent); outline-offset: 2px; }
.question-meta { display: flex; align-items: center; gap: 10px; min-height: 38px; }
.question-index { display: grid; min-width: 36px; height: 34px; flex: none; place-items: center; margin: 0; padding-inline: 4px; border-radius: 6px; background: var(--rewrite-surface); color: var(--rewrite-accent-dark); font-size: .88rem; font-weight: 680; font-variant-numeric: tabular-nums; }
.question-topic { min-width: 0; color: var(--rewrite-muted); font-size: .84rem; }
.question-mark { flex: none; margin-left: auto; color: var(--tone); font-size: .82rem; font-weight: 650; }
.question-content { display: grid; min-width: 0; gap: 14px; margin: 15px 0 16px; }
.question-stem { display: grid; min-width: 0; gap: 10px; }
.question-stem :deep(.code-lined-markdown), .solution :deep(.code-lined-markdown) { min-width: 0; overflow-x: auto; color: var(--rewrite-ink); font-size: 1.1rem; line-height: 1.8; }
.question-stem :deep(mark[data-rewrite-tone]) { color: var(--tone); background: transparent; }
.question-stem .stem-part[data-rewrite-tone], .stem-part[data-rewrite-tone] :deep(*) { color: var(--tone); }
.options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 12px; margin: 0; padding: 0; list-style: none; overflow-wrap: anywhere; }
.options li { display: flex; align-items: baseline; min-width: 0; min-height: 44px; gap: 8px; padding: 7px 12px; border: 1px solid var(--rewrite-line); border-radius: 7px; }
.options strong { flex: none; color: var(--rewrite-muted); font-size: .85rem; }
.options :deep(.code-lined-markdown) { min-width: 0; color: var(--rewrite-ink); font-size: 1rem; line-height: 1.65; }
.question-note, .whole-note { margin: 0; color: var(--rewrite-muted); font-size: .9rem; overflow-wrap: anywhere; white-space: pre-wrap; }
.question-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 0 11px; min-height: 46px; border-top: 1px solid var(--rewrite-line); }
.question-actions button { display: inline-flex; align-items: center; gap: 5px; min-height: 44px; padding: 0 6px; border-radius: 5px; color: var(--rewrite-ink); font-size: .85rem; font-weight: 630; cursor: pointer; }
.question-actions button:focus-visible { outline: 2px solid var(--rewrite-accent); outline-offset: 2px; }
.question-actions button:hover, .question-actions button[aria-expanded="true"] { color: var(--rewrite-accent-dark); background: var(--rewrite-surface); }
.question-actions svg { width: 15px; height: 15px; flex: none; }
.parts-preview { display: flex; flex-wrap: wrap; gap: 4px 9px; margin-left: auto; }
.parts-preview span { color: var(--tone); font-size: .76rem; }
.question-note, .solution { min-width: 0; padding: 10px 0 12px; border-top: 1px solid var(--rewrite-line); }
.solution { display: grid; gap: 8px; }
@media (max-width: 600px) {
  .question-card { scroll-margin-top: 73px; padding: 12px 15px 6px; }
  .question-index { min-width: 30px; }
  .question-meta { gap: 7px; }
  .question-content { margin: 10px 0 12px; }
  .question-stem :deep(.code-lined-markdown), .solution :deep(.code-lined-markdown) { font-size: 1rem; }
  .options { grid-template-columns: minmax(0, 1fr); }
  .question-actions { gap: 0 5px; }
}
</style>
