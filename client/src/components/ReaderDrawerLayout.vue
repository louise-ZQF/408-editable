<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Fold, List } from '@element-plus/icons-vue'
import BrandLogo from './BrandLogo.vue'

type Side = 'left' | 'right'

const props = defineProps<{
  leftWidth: number
  rightWidth: number
  leftLabel: string
  rightLabel: string
  contextLabel?: string
  readingColumns?: boolean
  loading?: boolean
}>()

const desktopQuery = '(min-width: 1200px)'
const wideQuery = '(min-width: 1440px)'
const desktop = ref(false)
const wide = ref(false)
const desktopPins = ref<Partial<Record<Side, boolean>>>({})
const compactPanel = ref<Side>()
const preview = ref<Side>()
const leftButton = ref<HTMLButtonElement>()
const rightButton = ref<HTMLButtonElement>()
const closeDelay: Partial<Record<Side, number>> = {}
let desktopMedia: MediaQueryList | undefined
let wideMedia: MediaQueryList | undefined

const pinned = computed(() => ({
  left: desktop.value ? desktopPins.value.left ?? Boolean(props.readingColumns) : compactPanel.value === 'left',
  right: desktop.value ? desktopPins.value.right ?? Boolean(props.readingColumns && wide.value) : compactPanel.value === 'right',
}))
const open = (side: Side) => pinned.value[side] || preview.value === side
const layoutStyle = computed(() => ({
  '--reader-left-width': `${props.leftWidth}px`,
  '--reader-right-width': `${props.rightWidth}px`,
  '--reader-left-space': desktop.value && pinned.value.left ? `${props.leftWidth}px` : '0px',
  '--reader-right-space': desktop.value && pinned.value.right && (!props.readingColumns || wide.value) ? `${props.rightWidth}px` : '0px',
}))

function hover(side: Side, value: boolean) {
  if (!desktop.value) return
  window.clearTimeout(closeDelay[side])
  if (value) {
    preview.value = side
  } else {
    // Give the pointer time to cross the toolbar border into the drawer.
    closeDelay[side] = window.setTimeout(() => {
      if (preview.value === side) preview.value = undefined
    }, 120)
  }
}

function pin(side: Side, value: boolean, restoreFocus = false) {
  if (desktop.value) desktopPins.value[side] = value
  else compactPanel.value = value ? side : undefined
  preview.value = undefined
  if (restoreFocus) (side === 'left' ? leftButton : rightButton).value?.focus({ preventScroll: true })
}

function closeOnSelect(side: Side) {
  if (!desktop.value && pinned.value[side]) pin(side, false, true)
  if (props.readingColumns && side === 'right' && desktop.value && !wide.value) {
    delete desktopPins.value.right
    preview.value = undefined
  }
}

function pressEscape(event: KeyboardEvent) {
  if (event.defaultPrevented || event.key !== 'Escape') return
  if (compactPanel.value) {
    pin(compactPanel.value, false, true)
    return
  }
  if (preview.value && !pinned.value[preview.value]) {
    const button = preview.value === 'left' ? leftButton : rightButton
    preview.value = undefined
    button.value?.focus({ preventScroll: true })
    return
  }
  const target = event.target
  if (!(target instanceof HTMLElement)) return
  const side = target.closest<HTMLElement>('[data-reader-drawer]')?.dataset.readerDrawer
  if (side === 'left' || side === 'right') pin(side, false, true)
  else if (target === leftButton.value && pinned.value.left) pin('left', false, true)
  else if (target === rightButton.value && pinned.value.right) pin('right', false, true)
}

function updateViewport() {
  const wasDesktop = desktop.value
  desktop.value = Boolean(desktopMedia?.matches)
  wide.value = Boolean(wideMedia?.matches)
  preview.value = undefined
  if (!props.readingColumns && wasDesktop !== desktop.value) {
    if (desktop.value) {
      desktopPins.value = { left: compactPanel.value === 'left', right: compactPanel.value === 'right' }
    } else {
      compactPanel.value = desktopPins.value.left ? 'left' : desktopPins.value.right ? 'right' : undefined
    }
  }
  if (desktop.value) compactPanel.value = undefined
}

onMounted(() => {
  desktopMedia = window.matchMedia(desktopQuery)
  wideMedia = window.matchMedia(wideQuery)
  updateViewport()
  desktopMedia.addEventListener('change', updateViewport)
  wideMedia.addEventListener('change', updateViewport)
  window.addEventListener('keydown', pressEscape)
})
onBeforeUnmount(() => {
  desktopMedia?.removeEventListener('change', updateViewport)
  wideMedia?.removeEventListener('change', updateViewport)
  window.removeEventListener('keydown', pressEscape)
  for (const timer of Object.values(closeDelay)) window.clearTimeout(timer)
})
</script>

<template>
  <div class="reader-layout min-h-screen bg-white text-[#101a2d]" :class="{ 'reader-layout--knowledge': readingColumns }" :style="layoutStyle">
    <nav class="reader-toolbar" aria-label="阅读导航">
      <div class="reader-toolbar-inner" :class="{ 'has-toolbar-links': $slots['toolbar-links'] }">
        <div class="reader-toolbar-start">
          <button
            ref="leftButton" type="button" class="reader-toolbar-button"
            :aria-label="readingColumns ? undefined : `悬停展开${leftLabel}`" :aria-expanded="open('left')" aria-controls="reader-drawer-left"
            @pointerenter="$event.pointerType === 'mouse' && hover('left', true)"
            @pointerleave="$event.pointerType === 'mouse' && hover('left', false)"
            @click="pin('left', !pinned.left)"
          >
            <Fold class="size-[17px]" aria-hidden="true" />
            {{ leftLabel }}
          </button>
          <slot name="toolbar-links" />
        </div>
        <div class="reader-brand flex min-w-0 items-center justify-center gap-3.5">
          <BrandLogo class="min-h-11 min-w-0" />
          <span v-if="contextLabel" class="hidden truncate border-l border-slate-200 pl-3.5 text-[13px] text-slate-600 md:block">{{ contextLabel }}</span>
        </div>
        <button
          ref="rightButton" type="button" class="reader-toolbar-button justify-self-end"
          :aria-label="readingColumns ? undefined : `悬停展开${rightLabel}`" :aria-expanded="open('right')" aria-controls="reader-drawer-right"
          @pointerenter="$event.pointerType === 'mouse' && hover('right', true)"
          @pointerleave="$event.pointerType === 'mouse' && hover('right', false)"
          @click="pin('right', !pinned.right)"
        >
          <List class="size-[17px]" aria-hidden="true" />
          {{ rightLabel }}
        </button>
      </div>
      <span v-if="loading" class="reader-loading" aria-hidden="true" />
    </nav>

    <Transition>
      <div
        v-if="compactPanel" class="reader-scrim" aria-hidden="true"
        @click="pin(compactPanel, false, true)"
      />
    </Transition>

    <slot
      name="left" :open="open('left')" :pinned="pinned.left && desktop" :compact="!desktop"
      :hover="(value: boolean) => hover('left', value)"
      :pin="(value: boolean) => pin('left', value, !value && !desktop)"
      :close-on-select="() => closeOnSelect('left')"
    />

    <div class="reader-content" :inert="Boolean(compactPanel)">
      <slot />
    </div>

    <slot
      name="right" :open="open('right')" :pinned="pinned.right && desktop" :compact="!desktop"
      :hover="(value: boolean) => hover('right', value)"
      :pin="(value: boolean) => pin('right', value, !value && !desktop)"
      :close-on-select="() => closeOnSelect('right')"
    />
  </div>
</template>

<style scoped>
.reader-layout { --reader-toolbar-height: 60px; }
.reader-layout--knowledge {
  --reader-anchor-offset: calc(var(--reader-toolbar-height) + 24px);
}
.reader-layout--knowledge :deep(.reader-directory) {
  scrollbar-width: thin;
  scrollbar-gutter: stable;
  scrollbar-color: #c5cfdd transparent;
}
.reader-layout--knowledge :deep(.reader-drawer > header) {
  min-height: 56px;
}
.reader-toolbar {
  position: sticky;
  top: 0;
  z-index: 50;
  background: #fff;
  border-bottom: 1px solid #e5eaf1;
}
.reader-loading {
  position: absolute;
  inset: auto 0 -1px;
  height: 2px;
  transform-origin: left;
  background: #476cb8;
  animation: reader-load 200ms ease-out 140ms both;
}
@keyframes reader-load {
  from { opacity: 0; transform: scaleX(0); }
  to { opacity: 1; transform: scaleX(.75); }
}
.reader-toolbar-inner {
  display: grid;
  grid-template-columns: 1fr minmax(0, auto) 1fr;
  align-items: center;
  gap: 8px;
  min-height: calc(var(--reader-toolbar-height) - 1px);
  padding-inline: clamp(10px, 2.2vw, 34px);
}
.reader-toolbar-start { display: flex; align-items: center; gap: 8px; justify-self: start; }
.reader-toolbar-button, :slotted(.reader-toolbar-link) {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding-inline: 10px;
  border-radius: 9px;
  color: #45556c;
  font-size: 13px;
  font-weight: 650;
  white-space: nowrap;
  transition: background-color 160ms ease, color 160ms ease;
}
:slotted(.reader-toolbar-link) { color: #204ca7; background: #f3f6fd; }
:slotted(.reader-toolbar-link:hover) { background: #e7efff; }
.reader-toolbar-button:hover,
.reader-toolbar-button[aria-expanded='true'] { background: #edf3ff; color: #204ca7; }
.reader-toolbar-button:focus-visible, :slotted(.reader-toolbar-link:focus-visible) { outline: 2px solid #315bb3; outline-offset: 2px; }
.reader-content {
  min-width: 0;
  padding-inline: var(--reader-left-space) var(--reader-right-space);
}
@media (min-width: 1200px) and (max-width: 1439px) {
  .reader-layout--knowledge :deep(.reader-drawer--right.is-pinned) {
    box-shadow: 0 14px 40px #18264c19;
  }
}
.reader-scrim {
  position: fixed;
  inset: var(--reader-toolbar-height) 0 0;
  z-index: 40;
  background: #17284238;
}
.v-enter-active, .v-leave-active { transition: opacity 180ms ease; }
.v-enter-from, .v-leave-to { opacity: 0; }
@media (max-width: 550px) {
  .has-toolbar-links { grid-template-columns: max-content minmax(0, 1fr) max-content; gap: 4px; padding-inline: 6px; }
  .has-toolbar-links .reader-toolbar-start { gap: 4px; }
  .has-toolbar-links .reader-toolbar-button, :slotted(.reader-toolbar-link) { gap: 4px; padding-inline: 5px; font-size: 12px; }
  .has-toolbar-links :deep(.reader-brand a) { min-width: 0; letter-spacing: 0; }
  .has-toolbar-links :deep(.reader-brand a > span) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
}
@media (max-width: 374px) {
  .reader-toolbar-inner { gap: 3px; padding-inline: 6px; }
  .reader-toolbar-button { gap: 4px; padding-inline: 6px; font-size: 12px; }
  .reader-toolbar-inner :deep(a[aria-label='返回首页']) { gap: 4px; letter-spacing: 0; }
}
</style>
