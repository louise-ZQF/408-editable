<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { CircleCheck, Delete, Document, View } from '@element-plus/icons-vue'
import { normalizeExamExcerpt, type ExamTextHighlight } from '@/components/exams-page/examTextHighlights'
import ExamMarkdown from '@/components/exams-page/ExamMarkdown.vue'
import { mistakeTone, type QuestionMistakeAttempt, type ReviewMistake, type ReviewQuestion } from './records'
import type { SaveMistakeNote } from './records'
import RewriteNoteEditor from './RewriteNoteEditor.vue'
import RewriteNoteText from './RewriteNoteText.vue'
import RewriteSolutionPanel from './RewriteSolutionPanel.vue'

const props = defineProps<{
  mistake: ReviewMistake & { corrected: boolean }
  question?: ReviewQuestion
  attempts: QuestionMistakeAttempt[]
  progress?: { count: number; roundNumber: number }
  choice?: boolean
  canManage?: boolean
  changing?: boolean
  saveNote?: SaveMistakeNote
  closedBook?: boolean
}>()
const emit = defineEmits<{ master: []; remove: [] }>()

const openPanel = ref<'note' | 'answer'>()
const excerptFilter = ref<{ part: number; text?: string }>()
const notes = ref<HTMLElement>()
watch(() => props.closedBook, (closed) => {
  if (closed) openPanel.value = undefined
})
const partHighlights = computed(() => {
  const byPart = new Map<number, ExamTextHighlight[]>()
  if (props.closedBook) return byPart
  const excerpts = [...props.mistake.markedExcerpts].sort((a, b) => a.times - b.times)
  for (const { part, text, times } of excerpts) {
    const marks = byPart.get(part) ?? []
    marks.push({ text, tone: mistakeTone(times) ?? 'first', interactive: true })
    byPart.set(part, marks)
  }
  return byPart
})
function wholePartTone(part: number) {
  if (!props.closedBook && props.mistake.wholeParts?.includes(part)) return mistakeTone(props.mistake.partTimes[part])
}

const displayedAttempts = computed(() => {
  const filter = excerptFilter.value
  if (!filter) return props.attempts.map((attempt) => ({
    ...attempt, excerpts: attempt.mistake.markedExcerpts, note: attempt.mistake.note, partNotes: attempt.mistake.partNotes,
  }))
  return props.attempts.flatMap((attempt) => {
    const partNote = attempt.mistake.partNotes?.find(({ part }) => part === filter.part)?.text
    if (filter.text === undefined) {
      if (!attempt.mistake.parts.includes(filter.part)) return []
      const notes = attempt.mistake.markedExcerpts.filter(({ part }) => part === filter.part).map(({ note }) => note).filter(Boolean)
      return [{ ...attempt, excerpts: [], note: partNote || notes.join('\n') || attempt.mistake.note, partNotes: undefined }]
    }
    const excerpt = attempt.mistake.markedExcerpts.find(({ part, text }) =>
      part === filter.part && normalizeExamExcerpt(text) === normalizeExamExcerpt(filter.text ?? ''),
    )
    return excerpt ? [{ ...attempt, excerpts: [excerpt], note: excerpt.note ?? partNote ?? attempt.mistake.note, partNotes: undefined }] : []
  })
})

function toggleNotes() {
  const wasShowingAll = openPanel.value === 'note' && !excerptFilter.value
  excerptFilter.value = undefined
  openPanel.value = wasShowingAll ? undefined : 'note'
}

async function openStemNote(event: MouseEvent | KeyboardEvent) {
  if (props.closedBook || ('key' in event && event.key !== 'Enter' && event.key !== ' ')) return
  const target = event.target as Element | null
  if (target?.closest('a,button') || (!('key' in event) && window.getSelection()?.toString())) return
  const mark = target?.closest<HTMLElement>('[data-rewrite-excerpt], [data-rewrite-whole-part]')
  if (!mark) return
  const text = mark.dataset.rewriteExcerpt
  event.preventDefault()
  const part = Number(mark.closest<HTMLElement>('[data-question-part]')?.dataset.questionPart ?? 0)
  excerptFilter.value = { part, text }
  openPanel.value = 'note'
  await nextTick()
  notes.value?.focus({ preventScroll: true })
  notes.value?.scrollIntoView({ block: 'nearest' })
}
</script>

<template>
  <article :id="`rewrite-question-${mistake.number}`" class="question-card" :aria-labelledby="`rewrite-title-${mistake.number}`" tabindex="-1">
    <h4 :id="`rewrite-title-${mistake.number}`" class="question-index" :aria-label="`第 ${mistake.number} 题`">{{ mistake.number }}.</h4>
    <div class="question-content">
      <template v-if="question">
        <div class="question-stem" @click="openStemNote" @keydown="openStemNote">
          <ExamMarkdown
            v-if="question.stem" :source="question.stem" :highlights="partHighlights.get(0)"
            :paper="{ score: question.exam.questionType === 'comprehensive' ? question.exam.score : undefined }"
          />
          <ExamMarkdown
            v-for="part in question.parts" :key="part.number" :source="part.text"
            :data-question-part="part.number" class="stem-part" :paper="{ numbered: true }"
            :data-rewrite-tone="wholePartTone(part.number)"
            :data-rewrite-whole-part="wholePartTone(part.number) ? '' : undefined"
            :role="wholePartTone(part.number) ? 'button' : undefined"
            :tabindex="wholePartTone(part.number) ? 0 : undefined"
            :aria-label="wholePartTone(part.number) ? `查看第 ${part.number} 问错因` : undefined"
            :highlights="wholePartTone(part.number) ? undefined : partHighlights.get(part.number)"
          />
        </div>
        <ol v-if="question.exam.options.length" class="options">
          <li v-for="option in question.exam.options" :key="option.key">
            <span class="option-key">{{ option.key }}.</span> <ExamMarkdown :source="option.text" inline paper />
          </li>
        </ol>
      </template>
      <p v-else>题库目前没有这道题的题干，原有错题记录仍可查看。</p>
    </div>
    <div v-if="progress || canManage || !closedBook" class="question-actions">
      <template v-if="!closedBook">
        <button
          v-if="attempts.length" type="button" :aria-expanded="openPanel === 'note'"
          :aria-controls="`rewrite-note-${mistake.number}`" @click="toggleNotes"
        ><Document aria-hidden="true" />错因</button>
        <button
          v-if="question" type="button" :aria-expanded="openPanel === 'answer'"
          :aria-controls="`rewrite-answer-${mistake.number}`"
          @click="openPanel = openPanel === 'answer' ? undefined : 'answer'"
        ><View aria-hidden="true" />错题讲解</button>
      </template>
      <button
        v-if="canManage && !choice" type="button" class="master-question" :disabled="changing"
        :aria-label="`掌握第 ${mistake.number} 题`" @click="emit('master')"
      ><CircleCheck aria-hidden="true" />掌握</button>
      <button
        v-if="canManage" type="button" class="remove-question" :disabled="changing"
        :aria-label="`删除第 ${mistake.number} 题`"
        :title="choice ? '标记为学会，移出待重刷' : '移出待重刷，保留刷题记录'" @click="emit('remove')"
      ><Delete aria-hidden="true" />删除</button>
      <span v-if="progress" class="question-progress-label">已做 {{ progress.count }} 次 · 最近第 {{ progress.roundNumber }} 刷</span>
      <template v-if="!closedBook">
        <div v-if="mistake.parts.length" class="parts-preview">
          <span v-for="part in mistake.parts" :key="part" :data-rewrite-tone="mistakeTone(mistake.partTimes[part])">
            第 {{ part }} 问 · 错 {{ mistake.partTimes[part] }} 次
          </span>
        </div>
        <span v-if="mistake.corrected" class="question-mark pending-mastery">已做对 · 待确认</span>
        <span v-else class="question-mark" :data-rewrite-tone="mistakeTone(mistake.times)">错 {{ mistake.times }} 次</span>
      </template>
    </div>
    <ol v-if="!closedBook && openPanel === 'note'" :id="`rewrite-note-${mistake.number}`" ref="notes" class="question-note" aria-label="错因记录" tabindex="-1">
      <li v-for="attempt in displayedAttempts" :key="attempt.roundId">
        <header>
          <strong>第 {{ attempt.roundNumber }} 刷</strong>
          <span v-if="excerptFilter?.part">第 {{ excerptFilter.part }} 问</span>
          <span v-else-if="attempt.mistake.parts.length">{{ attempt.mistake.parts.map((part) => `第 ${part} 问`).join('、') }}</span>
          <a v-if="attempt.sourceUrl" :href="attempt.sourceUrl" target="_blank" rel="noopener noreferrer" class="grading-source">原批改</a>
        </header>
        <div v-for="excerpt in attempt.excerpts" :key="`${excerpt.part}:${excerpt.text}`">
          <p><mark :data-rewrite-tone="mistakeTone(excerpt.times)">「{{ excerpt.text }}」</mark></p>
          <RewriteNoteText v-if="excerpt.note && !excerptFilter?.text" :source="excerpt.note" />
        </div>
        <RewriteNoteText v-if="attempt.note" :source="attempt.note" />
        <div v-for="entry in attempt.partNotes" :key="entry.part"><b>第 {{ entry.part }} 问</b> <RewriteNoteText :source="entry.text" /></div>
        <p v-if="!attempt.note && !attempt.excerpts.length && !attempt.partNotes?.length" class="note-empty">这次未写错因</p>
        <RewriteNoteEditor
          v-if="saveNote" :key="excerptFilter ? `${excerptFilter.part}:${excerptFilter.text ?? ''}` : 'question'"
          :mistake="attempt.mistake" :round-id="attempt.roundId" :round-number="attempt.roundNumber"
          :initial-target="excerptFilter && { part: excerptFilter.part, text: attempt.excerpts[0]?.text }"
          :save-note="saveNote"
        />
        <details v-if="excerptFilter && question" class="excerpt-solution">
          <summary>这处的讲解</summary>
          <RewriteSolutionPanel v-if="question" :question="question" :mistake="attempt.mistake" :part="excerptFilter.part" />
        </details>
      </li>
    </ol>
    <RewriteSolutionPanel
      v-if="!closedBook && question && openPanel === 'answer'" :id="`rewrite-answer-${mistake.number}`"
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
.question-stem :deep(mark[data-rewrite-excerpt]) { cursor: pointer; text-decoration: underline dotted; text-underline-offset: .2em; }
.question-stem :deep(mark[data-rewrite-excerpt]:focus-visible) { outline: 2px solid var(--rewrite-accent); outline-offset: 2px; }
.stem-part { scroll-margin-top: var(--rewrite-question-scroll-margin, 81px); }
.question-stem .stem-part[data-rewrite-whole-part] { color: var(--tone); cursor: pointer; }
.stem-part[data-rewrite-whole-part] :deep(code), .stem-part[data-rewrite-whole-part] :deep(strong) { color: inherit; }
.stem-part[data-rewrite-whole-part]:focus-visible { outline: 2px solid var(--rewrite-accent); outline-offset: 2px; }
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
.question-note { margin: 0; color: var(--rewrite-muted); font-size: .86rem; overflow-wrap: anywhere; white-space: pre-wrap; }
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
.grading-source { margin-inline-start: auto; padding-block: 7px; color: var(--rewrite-accent-dark); font-size: .8rem; text-decoration: underline; text-underline-offset: .16em; }
.question-note p { margin: 2px 0 0; }
.question-note mark { color: var(--tone); background: transparent; }
.excerpt-solution { margin-top: 4px; }
.excerpt-solution summary { width: fit-content; padding-block: 9px; color: var(--rewrite-accent-dark); cursor: pointer; }
.pending-mastery { color: var(--rewrite-muted); }
.master-question { color: var(--rewrite-accent-dark); }
.question-actions .remove-question:hover { color: #a52238; }
.question-progress-label { font-size: .78rem; line-height: 1.5; }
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
