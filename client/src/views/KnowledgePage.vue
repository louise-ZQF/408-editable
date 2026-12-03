<script setup lang="ts">
import { Document } from '@element-plus/icons-vue'
import KnowledgeLibraryDrawer from '@/components/knowledge-page/KnowledgeLibraryDrawer.vue'
import KnowledgeReaderContent from '@/components/knowledge-page/KnowledgeReaderContent.vue'
import KnowledgeTocDrawer from '@/components/knowledge-page/KnowledgeTocDrawer.vue'
import ReaderDrawerLayout from '@/components/ReaderDrawerLayout.vue'
import { useKnowledgeReader } from '@/components/knowledge-page/useKnowledgeReader'

const reader = useKnowledgeReader()
</script>

<template>
  <ReaderDrawerLayout
    left-label="书籍目录"
    right-label="本节目录"
    :context-label="reader.book.value?.title"
    :left-width="252"
    :right-width="230"
    :loading="reader.loading.value"
    reading-columns
  >
    <template #toolbar-links>
      <RouterLink :to="{ name: 'exam-rewrite' }" class="reader-toolbar-link">
        <Document class="size-4 shrink-0" aria-hidden="true" />真题重刷
      </RouterLink>
    </template>
    <template #left="{ open, pinned, compact, hover, pin, closeOnSelect }">
      <KnowledgeLibraryDrawer
        :active-section-id="reader.activeSectionId.value"
        :book="reader.book.value"
        :book-id="reader.bookId.value"
        :books="reader.books"
        :open="open"
        :pinned="pinned"
        :compact="compact"
        @hover="hover"
        @pin="pin"
        @select-book="reader.selectBook($event); closeOnSelect()"
        @select-section="reader.selectSection($event); closeOnSelect()"
      />
    </template>

    <KnowledgeReaderContent
      :article-entries="reader.articleEntries.value"
      :error="reader.error.value"
      :loading="reader.loading.value"
      :page="reader.page.value"
      :section="reader.section.value"
      :section-exam="reader.sectionExam.value"
      :show-exam-frequency="reader.bookId.value !== 'data-structures'"
      :total-pages="reader.totalPages.value"
      @page="reader.changePage"
    />

    <template #right="{ open, pinned, compact, hover, pin, closeOnSelect }">
      <KnowledgeTocDrawer
        :entries="reader.tocEntries.value"
        :open="open"
        :pinned="pinned"
        :compact="compact"
        :visible="Boolean(reader.section.value)"
        @hover="hover"
        @pin="pin"
        @navigate="closeOnSelect"
      />
    </template>
  </ReaderDrawerLayout>
</template>
