<script setup lang="ts">
import { computed } from 'vue'
import ExamMarkdown from '@/components/exams-page/ExamMarkdown.vue'
import type { ReviewMistake, ReviewQuestion } from './records'
import { wrongSolutions } from './solutions'

const props = defineProps<{ question?: ReviewQuestion; mistake: ReviewMistake }>()
const solutions = computed(() => props.question ? wrongSolutions(props.question, props.mistake) : [])
</script>

<template>
  <div class="rewrite-solution-panel">
    <p v-if="!solutions.length" class="empty-solution">{{ question?.parts.length ? '录入时标出错的小问，这里会显示对应讲解。' : '这题暂时没有讲解。' }}</p>
    <section v-for="entry in solutions" :key="entry.part" class="solution-part">
      <h5 v-if="entry.part">第 {{ entry.part }} 问</h5>
      <ExamMarkdown v-if="entry.markdown" :source="entry.markdown" paper />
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
.rewrite-solution-panel :deep(.code-lined-markdown) { min-width: 0; overflow-x: auto; color: var(--rewrite-ink); font-size: 1rem; line-height: 1.7; }
.rewrite-solution-panel :deep(.code-lined-markdown > * + *) { margin-top: 5px; }
.rewrite-solution-panel :deep(img) { margin-block: 8px; }
.solution-figure { min-width: 0; margin: 0; }
.solution-figure :deep(table) { font-size: .87rem; }
.solution-figure :deep(th), .solution-figure :deep(td) { padding: 6px 8px; }
.empty-solution { margin: 0; color: var(--rewrite-muted); font-size: .86rem; }
</style>
