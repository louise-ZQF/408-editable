<script setup lang="ts">
import { computed } from 'vue'
import { ArrowDown } from '@element-plus/icons-vue'
import type { ExamTextHighlight } from '@/components/exams-page/examTextHighlights'
import ExamMarkdown from '@/components/exams-page/ExamMarkdown.vue'
import { mistakeTone, type ReviewMistake, type ReviewQuestion } from './records'

const props = defineProps<{ mistake: ReviewMistake; question?: ReviewQuestion; expanded?: boolean }>()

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
  <details class="question-card" :open="expanded">
    <summary>
      <span class="question-number">{{ mistake.number }}</span>
      <span class="question-heading">
        <strong>第 {{ mistake.number }} 题</strong>
        <span v-if="question" class="question-type">{{ question.exam.questionType === 'choice' ? '选择题' : '大题' }}<template v-if="question.exam.chapterName"> · {{ question.exam.chapterName }}</template></span>
        <span v-if="mistake.parts.length" class="parts-preview">
          <span v-for="part in mistake.parts" :key="part" class="mark" :data-rewrite-tone="mistakeTone(mistake.partTimes[part])">第 {{ part }} 问 · 错 {{ mistake.partTimes[part] }} 次</span>
        </span>
      </span>
      <span class="mark question-mark" :data-rewrite-tone="mistakeTone(mistake.times)">错 {{ mistake.times }} 次</span>
      <ArrowDown class="arrow" aria-hidden="true" />
    </summary>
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
      <p v-if="mistake.note" class="question-note"><strong>最近错因</strong>{{ mistake.note }}</p>
      <details v-if="question?.exam.answer || question?.exam.explanation" class="solution">
        <summary>查看参考答案</summary>
        <ExamMarkdown v-if="question.exam.answer && question.exam.answer !== question.exam.explanation" :source="question.exam.answer" />
        <ExamMarkdown v-if="question.exam.explanation" :source="question.exam.explanation" />
      </details>
    </div>
  </details>
</template>

<style scoped>
.question-card { min-width: 0; border: 1px solid #dfe7f2; border-radius: 13px; background: #fff; }
.question-card > summary { display: flex; min-height: 68px; gap: 12px; align-items: center; padding: 12px 14px; list-style: none; cursor: pointer; }
.question-card > summary::-webkit-details-marker { display: none; }
.question-card > summary:hover { background: #f8faff; border-radius: 13px; }
summary:focus-visible { outline: 2px solid #315ca5; outline-offset: 2px; border-radius: 8px; }
.question-number { display: grid; width: 38px; height: 38px; place-items: center; flex: none; border: 1px solid #dce6f4; border-radius: 8px; background: #f4f7fc; color: #25477a; font-weight: 750; font-variant-numeric: tabular-nums; }
.question-heading { display: flex; flex: 1; flex-direction: column; min-width: 0; }
.question-type { color: #516482; font-size: .82rem; overflow-wrap: anywhere; }
.parts-preview { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
.mark { display: inline-flex; width: fit-content; border: 1px solid var(--tone-outline); border-radius: 6px; padding: 2px 6px; color: var(--tone); background: var(--tone-bg); font-size: .76rem; font-weight: 700; white-space: nowrap; }
.arrow { width: 15px; height: 15px; flex: none; color: #526787; }
.question-card[open] > summary .arrow { transform: rotate(180deg); }
.question-content { display: grid; min-width: 0; gap: 12px; padding: 14px; border-top: 1px solid #e4ebf5; }
.question-stem { display: grid; min-width: 0; gap: 11px; }
.question-stem :deep(.code-lined-markdown) { overflow-x: auto; font-size: 1rem; line-height: 1.8; }
.options { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; overflow-wrap: anywhere; }
.options li { display: flex; gap: 7px; }
.options strong { padding-top: 4px; }
.question-stem :deep(mark[data-rewrite-tone]) { color: var(--tone); background: transparent; }
.stem-part[data-rewrite-tone], .stem-part[data-rewrite-tone] :deep(*) { color: var(--tone); }
.question-note, .whole-note { margin: 0; color: #49617f; font-size: .9rem; overflow-wrap: anywhere; white-space: pre-wrap; }
.question-note { padding: 10px 12px; border-radius: 8px; background: #f4f7fc; }
.question-note strong { display: block; margin-bottom: 3px; color: #25477a; }
.solution { min-width: 0; overflow-x: auto; border-top: 1px solid #e4ebf5; }
.solution summary { min-height: 44px; padding-block: 10px; color: #234a8d; cursor: pointer; font-weight: 650; }
.solution > :deep(.code-lined-markdown) { margin-bottom: 10px; overflow-x: auto; font-size: 1rem; }
@media (max-width: 480px) {
  .question-card > summary { gap: 8px; padding: 10px; }
  .question-content { padding: 10px; }
}
</style>
