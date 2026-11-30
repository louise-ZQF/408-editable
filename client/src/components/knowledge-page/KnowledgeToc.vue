<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import type { KnowledgeArticleData } from "@/content/knowledge-articles/types";
import { getKnowledgeAnchorOffset } from "./useKnowledgeLocation";

export type KnowledgeTocEntry = {
  id: string;
  title: string;
  article: KnowledgeArticleData;
};

const props = defineProps<{
  entries: KnowledgeTocEntry[];
  open: boolean;
}>();

const emit = defineEmits<{ navigate: [] }>();

const activeId = ref("");
const pendingNavigationId = ref("");
const tocElement = ref<HTMLElement | null>(null);
const browsingToc = ref(false);
let observedSections: HTMLElement[] = [];
let sectionPositions: number[] = [];
let positionsDirty = true;
let resizeObserver: ResizeObserver | undefined;
let navigationUnlockTimer: number | undefined;
let updateFrame: number | undefined;
let anchorOffset = 96;

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const observedIds = computed(() =>
  props.entries.flatMap((entry) => [
    `article-${entry.id}`,
    ...entry.article.subpoints.map((subpoint) => subpoint.id),
  ]),
);

async function scrollToSection(id: string, event: MouseEvent) {
  const target = document.getElementById(id);
  if (!target) return;

  activeId.value = id;
  pendingNavigationId.value = id;
  const targetTop = window.scrollY + target.getBoundingClientRect().top - getKnowledgeAnchorOffset(target);
  const maxTop = document.documentElement.scrollHeight - window.innerHeight;
  const top = Math.max(0, Math.min(targetTop, maxTop));
  const instant = reducedMotion() || Math.abs(top - window.scrollY) < 2;
  window.clearTimeout(navigationUnlockTimer);
  emit("navigate");
  await nextTick();
  if (pendingNavigationId.value !== id) return;
  window.scrollTo({ top, behavior: instant ? "instant" : "smooth" });
  if (!event.detail) target.focus({ preventScroll: true });
  if (instant) releaseNavigationLock();
  else navigationUnlockTimer = window.setTimeout(releaseNavigationLock, 750);
}

function releaseNavigationLock() {
  if (!pendingNavigationId.value) return;
  pendingNavigationId.value = "";
  window.clearTimeout(navigationUnlockTimer);
  scheduleActiveUpdate();
}

function entryIsActive(entry: KnowledgeTocEntry) {
  return (
    activeId.value === `article-${entry.id}` ||
    entry.article.subpoints.some((subpoint) => subpoint.id === activeId.value)
  );
}

function observeSections() {
  resizeObserver?.disconnect();

  observedSections = observedIds.value
    .map((id) => document.getElementById(id))
    .filter((section): section is HTMLElement => Boolean(section));

  activeId.value = observedSections[0]?.id ?? "";
  releaseNavigationLock();
  resizeObserver = new ResizeObserver(invalidatePositions);
  const column = document.querySelector('[data-testid="knowledge-article-column"]');
  if (column) resizeObserver.observe(column);
  invalidatePositions();
}

function updateActiveSection() {
  updateFrame = undefined;
  if (!props.open || pendingNavigationId.value || !observedSections.length) return;

  const pageBottom = window.scrollY + window.innerHeight;
  const scrollHeight = document.documentElement.scrollHeight;
  if (window.scrollY > 0 && pageBottom >= scrollHeight - 2) {
    activeId.value = observedSections[observedSections.length - 1].id;
    return;
  }

  const scrollY = window.scrollY;
  if (positionsDirty) {
    sectionPositions = observedSections.map((section) => scrollY + section.getBoundingClientRect().top);
    anchorOffset = getKnowledgeAnchorOffset(observedSections[0]);
    positionsDirty = false;
  }
  const readingPosition = scrollY + anchorOffset + 2;
  let low = 0;
  let high = sectionPositions.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (sectionPositions[middle] <= readingPosition) low = middle + 1;
    else high = middle;
  }
  activeId.value = observedSections[Math.max(0, low - 1)].id;
}

function invalidatePositions() {
  positionsDirty = true;
  scheduleActiveUpdate();
}

function scheduleActiveUpdate() {
  if (!props.open || updateFrame !== undefined) return;
  updateFrame = window.requestAnimationFrame(updateActiveSection);
}

function keepActiveItemVisible() {
  if (!props.open || browsingToc.value) return;
  const container = tocElement.value;
  const activeLink = container?.querySelector<HTMLElement>(
    `[data-toc-id="${CSS.escape(activeId.value)}"]`,
  );
  if (!container || !activeLink) return;

  const containerRect = container.getBoundingClientRect();
  const activeRect = activeLink.getBoundingClientRect();
  const visibleTop = containerRect.top + 8;
  const visibleBottom = containerRect.bottom - 16;

  if (activeRect.top < visibleTop) {
    container.scrollTop += activeRect.top - visibleTop;
  } else if (activeRect.bottom > visibleBottom) {
    container.scrollTop += activeRect.bottom - visibleBottom;
  }
}

watch(observedIds, observeSections, { flush: "post" });
watch(activeId, keepActiveItemVisible, { flush: "post" });
watch(() => props.open, (open) => {
  if (open) {
    scheduleActiveUpdate();
    keepActiveItemVisible();
  }
}, { flush: "post" });
onMounted(() => {
  void observeSections();
  window.addEventListener("scroll", scheduleActiveUpdate, { passive: true });
  window.addEventListener("resize", invalidatePositions);
  window.addEventListener("wheel", releaseNavigationLock, { passive: true });
  window.addEventListener("touchstart", releaseNavigationLock, { passive: true });
  window.addEventListener("scrollend", releaseNavigationLock);
});
onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  window.removeEventListener("scroll", scheduleActiveUpdate);
  window.removeEventListener("resize", invalidatePositions);
  window.removeEventListener("wheel", releaseNavigationLock);
  window.removeEventListener("touchstart", releaseNavigationLock);
  window.removeEventListener("scrollend", releaseNavigationLock);
  window.clearTimeout(navigationUnlockTimer);
  if (updateFrame !== undefined) window.cancelAnimationFrame(updateFrame);
});
</script>

<template>
  <nav
    ref="tocElement"
    aria-label="本节内容"
    data-testid="knowledge-toc"
    class="reader-directory min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-24 pt-3"
    @pointerenter="browsingToc = $event.pointerType === 'mouse'"
    @pointerleave="browsingToc = false"
  >
    <ol class="m-0 list-none space-y-5 p-0">
      <li v-for="entry in entries" :key="entry.id">
        <a
          :href="`#article-${entry.id}`"
          :data-toc-id="`article-${entry.id}`"
          :aria-current="
            activeId === `article-${entry.id}` ? 'location' : undefined
          "
          class="block rounded-md py-2 pr-2 pl-2.5 text-[14px] font-semibold leading-5 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-[#315bb3]"
          :class="
            entryIsActive(entry)
              ? 'text-[#12327f]'
              : 'text-slate-700 hover:text-[#071225]'
          "
          @click.prevent="scrollToSection(`article-${entry.id}`, $event)"
        >
          {{ entry.title }}
        </a>

        <ol
          class="mb-0 mt-1.5 ml-2.5 list-none space-y-0.5 border-l border-[#dce3ec] p-0"
        >
          <li v-for="subpoint in entry.article.subpoints" :key="subpoint.id">
            <a
              :href="`#${subpoint.id}`"
              :data-toc-id="subpoint.id"
              :aria-current="activeId === subpoint.id ? 'location' : undefined"
              class="-ml-px block rounded-r-lg border-l-2 py-2 pl-3 pr-2 text-[13px] leading-5 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-[#315bb3]"
              :class="
                activeId === subpoint.id
                  ? 'border-[#3f67c0] bg-[#eff5ff] font-semibold text-[#214ca4]'
                  : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-[#071225]'
              "
              @click.prevent="scrollToSection(subpoint.id, $event)"
            >
              {{ subpoint.title }}
            </a>
          </li>
        </ol>
      </li>
    </ol>
  </nav>
</template>
