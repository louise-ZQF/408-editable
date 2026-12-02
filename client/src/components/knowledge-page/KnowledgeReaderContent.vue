<script setup lang="ts">
import { computed } from 'vue'
import InlineTitle from '@/editor/InlineTitle.vue'
import { addInlineArticle, inlineAction, inlineMode } from '@/editor/inline'
import { openEditor } from '@/editor/store'
import { Search } from '@element-plus/icons-vue'
import type { Section } from "@/types";
import ReaderPageNavigation from "@/components/ReaderPageNavigation.vue";
import KnowledgeArticle from "./KnowledgeArticle.vue";
import type { SectionArticleEntry, SectionExamSummary } from "./pageTypes";

const props = defineProps<{
  articleEntries: SectionArticleEntry[];
  error: string;
  loading: boolean;
  page: number;
  section?: Section;
  sectionExam: SectionExamSummary;
  showExamFrequency?: boolean;
  totalPages: number;
}>();

const emit = defineEmits<{ page: [page: number] }>();

const mergedHeading = computed(() => {
  const [entry] = props.articleEntries
  return !inlineMode.value && props.articleEntries.length === 1 && entry?.point.title === props.section?.title
    ? entry.point.id
    : undefined
})
</script>

<template>
  <main
    class="knowledge-main"
    :aria-busy="loading"
  >
    <div class="knowledge-sheet">
      <div
        class="min-h-[min(68vh,620px)] min-w-0 bg-white"
      >
        <div
          v-if="error"
          class="border-l-[3px] border-orange-400 bg-orange-50 px-5 py-4 text-orange-800"
        >
          {{ error }}
        </div>
        <template v-else-if="section">
          <header
            class="knowledge-page-heading"
          >
            <h1
              :id="mergedHeading ? `article-${mergedHeading}` : undefined"
              class="knowledge-title"
              tabindex="-1"
            >
              <InlineTitle :title="section.title" :node-id="section.id" />
            </h1>
            <div class="knowledge-heading-actions">
              <RouterLink
                v-if="sectionExam.examCount"
                :to="{
                  name: 'exams',
                  query: { knowledgeBlockIds: sectionExam.blockIds.join(',') },
                }"
                class="group inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#eef4fd] px-2.5 text-[12px] font-semibold text-[#2e5596] transition-colors hover:bg-[#e4edf9]"
              >
                <span class="font-bold text-[#12327f]">{{ sectionExam.examCount }}</span>
                <span>道关联真题</span>
                <span class="transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true">→</span>
              </RouterLink>
              <RouterLink
                :to="{ name: 'search' }"
                aria-label="全站搜索"
                class="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2.5 text-[13px] font-semibold text-[#31559e] transition-colors hover:bg-[#eef4ff] focus-visible:outline-2 focus-visible:outline-[#2855bf]"
              >
                <Search class="h-4 w-4" aria-hidden="true" />
                <span class="hidden sm:inline">全站搜索</span>
              </RouterLink>
            </div>
          </header>

          <div data-testid="knowledge-article-column" class="min-w-0">
            <section
              v-for="entry in articleEntries"
              :key="entry.point.id"
              class="knowledge-article-section"
            >
              <header
                v-if="mergedHeading !== entry.point.id"
                :id="`article-${entry.point.id}`"
                class="mb-6"
                tabindex="-1"
              >
                <h2
                  class="m-0 text-[clamp(1.4rem,2.65vw,2rem)] font-semibold leading-tight tracking-[-.027em] text-[#101a2d]"
                >
                  <InlineTitle :title="entry.point.title" :node-id="entry.point.id" />
                </h2>
              </header>
              <KnowledgeArticle
                :article="entry.article"
                :editable="inlineMode"
                :exam-links="entry.examLinks"
                :show-exam-frequency="showExamFrequency && entry.examLinksLoaded"
              />
            </section>
            <button v-if="inlineMode" class="inline-add-subpoint" @click="inlineAction(() => addInlineArticle(section!.id))">＋ 添加文章</button>
          </div>
        </template>
        <div v-else-if="!loading" class="personal-empty-reader"><div><p class="mb-5">当前教材还没有页面，你可以从内容管理中添加。</p><button @click="openEditor()">打开内容管理</button></div></div>
        <div v-else-if="loading" role="status" class="py-24 text-center text-sm text-slate-600">
          知识内容正在加载…
        </div>
      </div>
      <ReaderPageNavigation
        v-if="section && !error"
        :page="page"
        :total-pages="totalPages"
        :disabled="loading"
        @page="emit('page', $event)"
      />
    </div>
  </main>
</template>

<style scoped>
.knowledge-main {
  --knowledge-line-height: 1.82;
  --knowledge-text-size: clamp(1rem, 0.96rem + 0.25vw, 1.105rem);
  min-width: 0;
  padding: clamp(24px, 3.5vw, 48px) clamp(16px, 3.2vw, 46px) 6rem;
}
.knowledge-sheet { max-width: 880px; margin-inline: auto; }
.knowledge-page-heading {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
  gap: 8px 14px;
  margin-bottom: clamp(24px, 3vw, 36px);
  padding-bottom: clamp(16px, 2vw, 24px);
  border-bottom: 1px solid #e1e7ef;
}
.knowledge-title {
  margin: 0;
  overflow-wrap: anywhere;
  color: #101a2d;
  font-size: clamp(1.7rem, 1.2rem + 1.6vw, 2.5rem);
  font-weight: 720;
  line-height: 1.25;
  letter-spacing: -.03em;
}
.knowledge-heading-actions { display: flex; align-items: center; justify-content: end; gap: 4px; }
.knowledge-article-section { min-width: 0; padding-block: clamp(28px, 4vw, 48px); }
.knowledge-article-section:first-child { padding-top: 0; }
.knowledge-article-section + .knowledge-article-section { border-top: 1px solid #e1e7ef; }
.knowledge-main :deep(.knowledge-prose) {
  color: #2b394e;
  font-size: var(--knowledge-text-size);
  line-height: var(--knowledge-line-height);
}
.knowledge-main :deep([id]) { scroll-margin-top: var(--reader-anchor-offset, 100px); }
@media (max-width: 479px) {
  .knowledge-heading-actions:has(a:first-child:not(:last-child)) { grid-column: 1 / -1; justify-content: space-between; }
}
</style>
