<script setup lang="ts">
import { computed } from 'vue'
import ExamMarkdown from '@/components/exams-page/ExamMarkdown.vue'
import { noteMarkdown } from './notePaste'

const props = defineProps<{ source: string }>()
const markdown = computed(() => noteMarkdown(props.source))
</script>

<template>
  <ExamMarkdown :source="markdown" class="rewrite-note-text" paper />
</template>

<style scoped>
.rewrite-note-text { overflow: auto; overflow-wrap: anywhere; white-space: normal; line-height: 1.65; }
.rewrite-note-text :deep(> * + *) { margin-top: .55em; }
.rewrite-note-text :deep(h1), .rewrite-note-text :deep(h2), .rewrite-note-text :deep(h3) { font-size: 1.09em; }
.rewrite-note-text :deep(img) { margin-block: 8px; }
</style>
