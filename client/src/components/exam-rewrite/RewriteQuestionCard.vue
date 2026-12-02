<script setup lang="ts">
import { computed, ref } from 'vue'
import { Delete, Document, View } from '@element-plus/icons-vue'
import type { ExamTextHighlight } from '@/components/exams-page/examTextHighlights'
import ExamMarkdown from '@/components/exams-page/ExamMarkdown.vue'
import { mistakeTone, type QuestionMistakeAttempt, type ReviewMistake, type ReviewQuestion } from './records'
import RewriteSolutionPanel from './RewriteSolutionPanel.vue'

const props = defineProps<{
  mistake: ReviewMistake & { corrected: boolean }
  question?: ReviewQuestion
  attempts: QuestionMistakeAttempt[]
  canMaster?: boolean
  mastering?: boolean
}>()
const emit = defineEmits<{ master: [] }>()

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
    <h4 :id="`rewrite-title-${mistake.number}`" class="question-index" :aria-label="`第 ${mistake.number} 题`">{{ mistake.number }}.</h4>
    <div class="question-content">
      <template v-if="question">
        <div class="question-stem">
          <ExamMarkdown
            v-if="question.stem" :source="question.stem" :highlights="partHighlights.get(0)"
            :paper="{ score: question.exam.questionType === 'comprehensive' ? question.exam.score : undefined }"
          />
          <ExamMarkdown
            v-for="part in question.parts" :key="part.number" :source="part.text"
            :data-question-part="part.number" class="stem-part" :paper="{ numbered: true }"
            :highlights="partHighlights.get(part.number)"
            :data-rewrite-tone="partHighlights.has(part.number) ? undefined : mistakeTone(mistake.partTimes[part.number] ?? 0)"
          />
        </div>
        <ol v-if="question.exam.options.length" class="options">
          <li v-for="option in question.exam.options" :key="option.key">
            <span class="option-key">{{ option.key }}.</span> <ExamMarkdown :source="option.text" inline paper />
          </li>
        </ol>
        <p v-if="question.exam.questionType === 'comprehensive' && !mistake.parts.length && !mistake.markedExcerpts.length" class="whole-note">本轮整题未全对，未标具体小问。</p>
      </template>
      <p v-else>题库目前没有这道题的题干，原有错题记录仍可查看。</p>
    </div>
    <div class="question-actions">
      <button
        v-if="attempts.length" type="button" :aria-expanded="openPanel === 'note'"
        :aria-controls="`rewrite-note-${mistake.number}`"
        @click="openPanel = openPanel === 'note' ? undefined : 'note'"
      ><Document aria-hidden="true" />错因</button>
      <button
        v-if="question" type="button" :aria-expanded="openPanel === 'answer'"
        :aria-controls="`rewrite-answer-${mistake.number}`"
        @click="openPanel = openPanel === 'answer' ? undefined : 'answer'"
      ><View aria-hidden="true" />错题讲解</button>
      <button
        v-if="canMaster" type="button" class="master-choice" :disabled="mastering"
        :aria-label="`删除第 ${mistake.number} 题`" title="标记为学会，移出待重刷" @click="emit('master')"
      ><Delete aria-hidden="true" />删除</button>
      <div v-if="mistake.parts.length" class="parts-preview">
        <span v-for="part in mistake.parts" :key="part" :data-rewrite-tone="mistakeTone(mistake.partTimes[part])">
          第 {{ part }} 问 · 错 {{ mistake.partTimes[part] }} 次
        </span>
      </div>
      <span v-if="mistake.corrected" class="question-mark pending-mastery">已做对 · 待确认</span>
      <span v-else class="question-mark" :data-rewrite-tone="mistakeTone(mistake.times)">错 {{ mistake.times }} 次</span>
    </div>
    <ol v-if="openPanel === 'note'" :id="`rewrite-note-${mistake.number}`" class="question-note">
      <li v-for="attempt in attempts" :key="attempt.roundNumber">
        <header>
          <strong>第 {{ attempt.roundNumber }} 刷</strong>
          <span v-if="attempt.mistake.parts.length">{{ attempt.mistake.parts.map((part) => `第 ${part} 问`).join('、') }}</span>
        </header>
        <p v-for="excerpt in attempt.mistake.markedExcerpts" :key="`${excerpt.part}:${excerpt.text}`">
          <mark :data-rewrite-tone="mistakeTone(excerpt.times)">「{{ excerpt.text }}」</mark>
        </p>
        <p v-if="attempt.mistake.note">{{ attempt.mistake.note }}</p>
        <p v-else-if="!attempt.mistake.markedExcerpts.length" class="note-empty">这次未写错因</p>
      </li>
    </ol>
    <RewriteSolutionPanel
      v-if="question && openPanel === 'answer'" :id="`rewrite-answer-${mistake.number}`"
      class="solution" :question="question" :mistake="mistake"
    />
  </article>
</template>

<style scoped>
.question-card {
  --exam-paper-font: "Times New Roman", "Songti SC", SimSun, "Noto Serif CJK SC", "Source Han Serif SC", serif;
  display: grid;
  grid-template-columns: 2.1rem minmax(0, 1fr);
  align-items: start;
  min-width: 0;
  scroll-margin-top: var(--rewrite-question-scroll-margin, 81px);
  padding: 13px 0 5px;
  border-bottom: 1px solid var(--rewrite-line);
  color: var(--rewrite-ink);
  background: white;
}
.question-card:focus-visible { outline: 2px solid var(--rewrite-accent); outline-offset: 4px; }
.question-index { margin: 0; font: 700 1.1rem / 1.65 var(--exam-paper-font); font-variant-numeric: tabular-nums; }
.question-content { display: grid; min-width: 0; gap: 5px; }
.question-stem { display: grid; min-width: 0; gap: 4px; }
.question-stem :deep(.code-lined-markdown),
.options :deep(.code-lined-markdown) {
  min-width: 0;
  overflow-x: auto;
  font: 400 1.1rem / 1.65 var(--exam-paper-font);
  overflow-wrap: break-word;
  color: var(--rewrite-ink);
}
.question-stem :deep(.code-lined-markdown > * + *) { margin-block-start: 5px; }
.question-stem :deep(img) { margin-block: .6em; }
.question-stem :deep(mark[data-rewrite-tone]) { color: var(--tone); background: transparent; }
.question-stem .stem-part[data-rewrite-tone], .stem-part[data-rewrite-tone] :deep(*) { color: var(--tone); }
.stem-part :deep(p:first-child:has(> .paper-subquestion-number)) { --subquestion-indent: 1.7em; padding-inline-start: var(--subquestion-indent); }
.stem-part :deep(p:first-child:has(> .paper-subquestion-number--wide)) { --subquestion-indent: 2.55em; }
.stem-part :deep(.paper-subquestion-number) { display: inline-block; width: var(--subquestion-indent); margin-inline-start: calc(-1 * var(--subquestion-indent)); white-space: nowrap; }
.question-stem :deep(table) { border-radius: 0; font: inherit; }
.question-stem :deep(th), .question-stem :deep(td) { padding: .15em .45em; }
.question-stem :deep(th) { background: white; }
.options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 2px 18px; margin: 1px 0 0; padding: 0; list-style: none; }
.options li { display: flex; align-items: baseline; min-width: 0; gap: 6px; }
.option-key { flex: none; font: 700 1rem / 1.65 var(--exam-paper-font); }
.options :deep(.code-lined-markdown) { overflow: visible; }
.question-note, .whole-note { margin: 0; color: var(--rewrite-muted); font-size: .86rem; overflow-wrap: anywhere; white-space: pre-wrap; }
.question-actions, .question-note, .solution { grid-column: 2; min-width: 0; }
.question-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 0 9px; min-height: 44px; margin-top: 1px; color: var(--rewrite-muted); }
.question-actions button { display: inline-flex; align-items: center; gap: 4px; min-height: 44px; padding: 0 6px 0 0; border-radius: 5px; font-size: .81rem; font-weight: 550; cursor: pointer; }
.question-actions button:focus-visible { outline: 2px solid var(--rewrite-accent); outline-offset: 2px; }
.question-actions button:hover, .question-actions button[aria-expanded="true"] { color: var(--rewrite-accent-dark); }
.question-actions svg { width: 14px; height: 14px; flex: none; }
.parts-preview { display: flex; flex-wrap: wrap; gap: 4px 9px; margin-left: auto; }
.parts-preview span, .question-mark { color: var(--tone); font-size: .76rem; }
.question-mark { flex: none; margin-left: auto; }
.parts-preview + .question-mark { margin-left: 0; }
.question-note, .solution { padding: 9px 0 11px; border-top: 1px solid var(--rewrite-line); }
.question-note { display: grid; gap: 8px; list-style: none; }
.question-note li { padding-left: 10px; border-left: 2px solid var(--rewrite-line); }
.question-note header { display: flex; gap: 8px; align-items: baseline; }
.question-note header strong { color: var(--rewrite-ink); }
.question-note header span, .note-empty { font-size: .81rem; }
.question-note p { margin: 2px 0 0; }
.question-note mark { color: var(--tone); background: transparent; }
.pending-mastery { color: var(--rewrite-muted); }
.question-actions .master-choice:hover { color: #a52238; }
.master-choice:disabled { opacity: .5; cursor: default; }
@media (max-width: 600px) {
  .question-card { grid-template-columns: 1.65rem minmax(0, 1fr); scroll-margin-top: var(--rewrite-question-scroll-margin, 70px); padding-top: 11px; }
  .question-index, .question-stem :deep(.code-lined-markdown), .options :deep(.code-lined-markdown) { font-size: 1rem; }
  .options { grid-template-columns: minmax(0, 1fr); }
  .question-actions { gap: 0 5px; }
  .parts-preview { margin-left: 0; }
  .parts-preview + .question-mark { margin-left: auto; }
}
</style>
