<script setup lang="ts">
import { computed } from 'vue'
import ExamMarkdown from '@/components/exams-page/ExamMarkdown.vue'
import type { ReviewMistake, ReviewQuestion } from './records'
import { wrongSolutions } from './solutions'

const props = defineProps<{ question?: ReviewQuestion; mistake: ReviewMistake; part?: number }>()
const solutions = computed(() => {
  if (!props.question) return []
  const entries = wrongSolutions(props.question, props.mistake)
  return props.part === undefined ? entries : entries.filter(({ part }) => part === props.part)
})
</script>

<template>
  <div class="rewrite-solution-panel">
    <p v-if="!solutions.length" class="empty-solution">{{ question?.parts.length ? '录入时标出错的小问，这里会显示对应讲解。' : '这题暂时没有讲解。' }}</p>
    <section v-for="entry in solutions" :key="entry.part" class="solution-part">
      <h5 v-if="entry.part">第 {{ entry.part }} 问</h5>
      <div v-if="entry.codeBasis" class="code-basis">
        <strong>你的原答依据</strong>
        <pre>{{ entry.codeBasis }}</pre>
      </div>
      <ExamMarkdown v-if="entry.markdown" :source="entry.markdown" paper />
      <p v-else-if="entry.needsOriginal" class="empty-solution">有原答后可以补上针对这份作答的代码讲解。</p>
      <p v-else class="empty-solution">这小问暂时没有单独的讲解。</p>
      <figure v-if="entry.figure" class="solution-figure" aria-label="解题图">
        <ExamMarkdown :source="entry.figure" paper />
      </figure>
    </section>
  </div>
</template>

<style scoped>
.rewrite-solution-panel { min-width: 0; display: grid; gap: 10px; }
.solution-part { min-width: 0; display: grid; gap: 6px; }
.solution-part + .solution-part { padding-top: 9px; border-top: 1px solid var(--rewrite-line); }
.solution-part h5 { margin: 0; color: var(--rewrite-accent-dark); font-size: .88rem; font-weight: 650; }
.code-basis { min-width: 0; padding: 7px 10px; border-left: 2px solid var(--rewrite-line-strong); color: var(--rewrite-muted); font-size: .85rem; }
.code-basis pre { margin: 4px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.rewrite-solution-panel :deep(.code-lined-markdown) { min-width: 0; overflow-x: auto; color: var(--rewrite-ink); font-size: 1rem; line-height: 1.7; }
.rewrite-solution-panel :deep(.code-lined-markdown > * + *) { margin-top: 5px; }
.rewrite-solution-panel :deep(img) { margin-block: 8px; }
.solution-figure { min-width: 0; margin: 0; }
.solution-figure :deep(table) { font-size: .87rem; }
.solution-figure :deep(th), .solution-figure :deep(td) { padding: 6px 8px; }
.empty-solution { margin: 0; color: var(--rewrite-muted); font-size: .86rem; }
</style>
