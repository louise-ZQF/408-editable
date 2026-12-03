<script setup lang="ts">
import { ref } from 'vue'
import ExamMarkdown from '@/components/exams-page/ExamMarkdown.vue'
import { normalizeExamExcerpt } from '@/components/exams-page/examTextHighlights'
import { excerptLimit, verifyExcerpt } from './records'

const props = defineProps<{
  questionNumber: number
  part: { number: number; text: string }
  excerpts: string[]
  error?: string
}>()
const emit = defineEmits<{ add: [text: string]; remove: [text: string] }>()

const source = ref<HTMLElement>()
const input = ref('')
const issue = ref('')

function addExcerpt() {
  issue.value = ''
  const selection = window.getSelection()
  const selected = selection && source.value?.contains(selection.anchorNode) &&
    source.value.contains(selection.focusNode) ? selection.toString() : ''
  try {
    const text = verifyExcerpt(props.part.text, input.value || selected)
    if (props.excerpts.some((excerpt) => normalizeExamExcerpt(excerpt) === normalizeExamExcerpt(text))) {
      issue.value = '这段原文已经标记。'
      return
    }
    emit('add', text)
    input.value = ''
  } catch (error) {
    issue.value = error instanceof Error ? error.message : '标记失败。'
  }
}
</script>

<template>
  <details class="excerpt-input">
    <summary>第 {{ questionNumber }} 题<template v-if="part.number">第 {{ part.number }} 问</template> · 标记题干原文<template v-if="excerpts.length">（{{ excerpts.length }} 段）</template></summary>
    <div ref="source" class="excerpt-source">
      <ExamMarkdown :source="part.text" :highlights="excerpts.map((text) => ({ text, tone: 'first' }))" question-lines />
    </div>
    <label :for="`excerpt-${questionNumber}-${part.number}`">选中上方原文，或把原文粘贴到这里。</label>
    <div class="excerpt-controls">
      <input
        :id="`excerpt-${questionNumber}-${part.number}`" v-model="input" type="text"
        :maxlength="excerptLimit" placeholder="例如：哪几位是 TLB 组号？"
        @input="issue = ''" @keydown.enter.prevent="addExcerpt"
      />
      <button type="button" @mousedown.prevent @click="addExcerpt">标记这段</button>
    </div>
    <p v-if="issue || error" class="excerpt-error" role="alert">{{ issue || error }}</p>
    <div v-if="excerpts.length" class="excerpt-tags">
      <button
        v-for="text in excerpts" :key="text" type="button"
        :aria-label="`移除标记：${text}`" @click="issue = ''; emit('remove', text)"
      >{{ text }} <span aria-hidden="true">×</span></button>
    </div>
  </details>
</template>

<style scoped>
.excerpt-input { min-width: 0; padding: 0 10px; border-radius: 8px; background: var(--rewrite-surface); }
summary { min-height: 44px; padding-block: 10px; color: var(--rewrite-accent-dark); font-size: .85rem; font-weight: 650; cursor: pointer; }
.excerpt-source { min-width: 0; padding: 8px 10px; border: 1px solid var(--rewrite-line); border-radius: 7px; background: white; }
.excerpt-source :deep(.code-lined-markdown) { overflow-x: auto; font-size: 1rem; line-height: 1.75; }
.excerpt-source :deep(mark[data-rewrite-tone]) { color: var(--tone, #a52238); background: transparent; }
label { display: block; margin: 8px 0 4px; color: var(--rewrite-muted); font-size: .83rem; }
.excerpt-controls { display: flex; flex-wrap: wrap; gap: 6px; padding-bottom: 8px; }
input, button { min-height: 44px; padding: 5px 9px; border: 1px solid var(--rewrite-line-strong); border-radius: 7px; background: white; }
input { flex: 1 1 180px; min-width: 0; color: var(--rewrite-ink); }
button { color: var(--rewrite-accent-dark); font-size: .83rem; font-weight: 650; cursor: pointer; }
button:hover { background: var(--rewrite-tint); }
input:focus-visible, button:focus-visible, summary:focus-visible { outline: 2px solid var(--rewrite-accent); outline-offset: 2px; }
.excerpt-error { margin: 0 0 8px; color: #a11d33; font-size: .85rem; }
.excerpt-tags { display: flex; flex-wrap: wrap; gap: 6px; padding-bottom: 8px; }
.excerpt-tags button { max-width: 100%; border-color: #e9a5af; color: #a52238; overflow-wrap: anywhere; text-align: left; }
</style>
