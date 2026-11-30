<script setup lang="ts">
import InlineNodeActions from '@/editor/InlineNodeActions.vue';
import { computed, nextTick, ref, watch } from "vue";
import type { Chapter } from "@/types";

const props = defineProps<{
  chapters: Chapter[];
  activeSectionId?: string;
  query?: string;
  open?: boolean;
}>();
const emit = defineEmits<{ selectSection: [id: string] }>();

const SIDEBAR_STATE_KEY = "knowledge-text-index-state:v1";

function loadOpenChapterId() {
  if (typeof window === "undefined") return "";
  try {
    const saved = JSON.parse(
      window.localStorage.getItem(SIDEBAR_STATE_KEY) || "{}",
    );
    if (typeof saved.openChapterId === "string") return saved.openChapterId;
    return Array.isArray(saved.openChapters) &&
      typeof saved.openChapters[0] === "string"
      ? saved.openChapters[0]
      : "";
  } catch {
    return "";
  }
}

const openChapterId = ref(loadOpenChapterId());
const sidebar = ref<HTMLElement>();

const normalizedQuery = computed(() => props.query?.trim().toLowerCase() || "");
const visibleChapters = computed(() => {
  if (!normalizedQuery.value) return props.chapters;
  return props.chapters.flatMap((chapter) => {
    if (chapter.title.toLowerCase().includes(normalizedQuery.value))
      return [chapter];
    const sections = chapter.sections.filter(
      (section) =>
        section.title.toLowerCase().includes(normalizedQuery.value) ||
        section.points.some((point) =>
          point.title.toLowerCase().includes(normalizedQuery.value),
        ),
    );
    return sections.length ? [{ ...chapter, sections }] : [];
  });
});

function openChapter(chapterId: string) {
  if (openChapterId.value === chapterId) return;
  openChapterId.value = chapterId;
  try {
    window.localStorage.setItem(
      SIDEBAR_STATE_KEY,
      JSON.stringify({ openChapterId: chapterId }),
    );
  } catch {
    // Storage may be unavailable in private or embedded browsing contexts.
  }
}

function toggleChapter(chapterId: string) {
  openChapterId.value = openChapterId.value === chapterId ? "" : chapterId;
  try {
    window.localStorage.setItem(
      SIDEBAR_STATE_KEY,
      JSON.stringify({ openChapterId: openChapterId.value }),
    );
  } catch {
    // Storage may be unavailable in private or embedded browsing contexts.
  }
}

async function syncToActiveSection() {
  if (!props.activeSectionId) return;
  const chapter = props.chapters.find((candidate) =>
    candidate.sections.some((section) => section.id === props.activeSectionId),
  );
  if (chapter) openChapterId.value = chapter.id;
  await nextTick();
  if (!props.open || normalizedQuery.value) return;
  const container = sidebar.value;
  const active = container?.querySelector('[aria-current="page"]');
  if (!container || !active) return;
  const viewport = container.getBoundingClientRect();
  const item = active.getBoundingClientRect();
  if (item.top < viewport.top + 8) container.scrollTop += item.top - viewport.top - 8;
  else if (item.bottom > viewport.bottom - 8) container.scrollTop += item.bottom - viewport.bottom + 8;
}

watch(() => props.activeSectionId, syncToActiveSection, { immediate: true, flush: 'post' });

// 呼出侧栏时定位到当前 section 所在的章，而不是沿用上次手动打开的章；
// 目录搜索进行中则不打断搜索的展开状态。
watch(
  () => props.open,
  (open) => {
    if (!open || normalizedQuery.value) return;
    syncToActiveSection();
  },
);
watch(normalizedQuery, () => {
  const first = visibleChapters.value[0];
  if (normalizedQuery.value && first) openChapter(first.id);
});
</script>

<template>
  <nav
    ref="sidebar"
    data-testid="knowledge-sidebar"
    class="reader-directory min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-24 pt-3"
    aria-label="知识目录"
  >
    <ol class="m-0 list-none space-y-1 p-0">
      <li
        v-for="(chapter, chapterIndex) in visibleChapters"
        :key="chapter.id"
        class="overflow-hidden rounded-[6px]"
        :class="
          openChapterId === chapter.id ? 'bg-white ring-1 ring-[#e3e9f1]' : ''
        "
      >
        <button
          type="button"
          class="grid min-h-11 w-full grid-cols-[20px_minmax(0,1fr)_16px] items-center gap-2 px-2.5 py-2 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#12327f]"
          :class="
            openChapterId === chapter.id
              ? 'rounded-t-[6px] bg-[#f4f7fc] text-[#071225]'
              : 'rounded-[6px] text-slate-600 hover:bg-[#eef2f8] hover:text-[#071225]'
          "
          :aria-expanded="openChapterId === chapter.id"
          @click="toggleChapter(chapter.id)"
        >
          <span
            class="font-mono text-[10px] font-semibold tracking-[.14em] transition-colors"
            :class="
              openChapterId === chapter.id
                ? 'text-[#12327f]'
                : 'text-slate-400 group-hover:text-slate-600'
            "
            aria-hidden="true"
            >{{ String(chapterIndex + 1).padStart(2, "0") }}</span
          >
          <span
            class="min-w-0 text-[15px] font-semibold leading-6 tracking-[-.012em]"
            >{{ chapter.title }}</span
          >
          <span
            class="text-center text-sm font-light text-slate-400"
            aria-hidden="true"
            >{{ openChapterId === chapter.id ? "−" : "+" }}</span
          >
        </button>
        <InlineNodeActions :node-id="chapter.id" />

        <div
          class="chapter-sections"
          :class="openChapterId === chapter.id ? 'is-open' : ''"
          :aria-hidden="openChapterId === chapter.id ? undefined : 'true'"
          :inert="openChapterId !== chapter.id"
        >
          <ul class="chapter-sections-inner m-0 list-none px-1.5 pb-2 pt-1">
            <li v-for="section in chapter.sections" :key="section.id">
              <button
                type="button"
                class="block w-full rounded-[4px] py-2 pl-[32px] pr-2.5 text-left text-[14px] leading-5 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#12327f]"
                :class="
                  section.id === activeSectionId
                    ? 'bg-[#edf3ff] font-semibold text-[#12327f]'
                    : 'font-normal text-slate-600 hover:bg-[#f2f5f9] hover:text-[#071225]'
                "
                :aria-current="
                  section.id === activeSectionId ? 'page' : undefined
                "
                @click="emit('selectSection', section.id)"
              >
                {{ section.title }}
              </button>
              <InlineNodeActions :node-id="section.id" />
            </li>
          </ul>
        </div>
      </li>
    </ol>
    <p v-if="!visibleChapters.length" class="px-3 py-8 text-sm text-slate-400">
      没有匹配的章节或知识点。
    </p>
  </nav>
</template>

<style scoped>
/* 章节折叠：用 grid 行高过渡实现平滑展开/收起 */
.chapter-sections {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  visibility: hidden;
  transition:
    grid-template-rows 0.2s ease,
    opacity 0.17s ease,
    visibility 0s linear 0.2s;
}

.chapter-sections.is-open {
  grid-template-rows: 1fr;
  opacity: 1;
  visibility: visible;
  transition-delay: 0s;
}

.chapter-sections-inner {
  min-height: 0;
  overflow: hidden;
}
</style>
