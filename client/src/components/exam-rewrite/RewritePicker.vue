<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, useId } from 'vue'
import { ArrowDown, Calendar, Check, List } from '@element-plus/icons-vue'

const props = defineProps<{
  kind: 'year' | 'jump'
  groups: { label?: string; values: number[] }[]
  selected?: number
  disabled?: boolean
}>()
const emit = defineEmits<{ select: [value: number] }>()

const panelId = useId()
const root = ref<HTMLElement>()
const trigger = ref<HTMLButtonElement>()
const panel = ref<HTMLElement>()
const open = ref(false)
const title = props.kind === 'year' ? '试卷年份' : '跳到错题'

function close(restoreFocus = false) {
  if (!open.value) return
  open.value = false
  if (restoreFocus) trigger.value?.focus({ preventScroll: true })
}

async function show() {
  if (open.value || props.disabled) return
  open.value = true
  await nextTick()
  const option = panel.value?.querySelector<HTMLButtonElement>('[aria-current="true"]')
    ?? panel.value?.querySelector('button')
  option?.focus()
}

function select(value: number) {
  close(true)
  emit('select', value)
}

function onOutsidePointer(event: PointerEvent) {
  if (!event.composedPath().includes(root.value!)) close()
}

function onFocusout(event: FocusEvent) {
  if (!root.value?.contains(event.relatedTarget as Node | null)) close()
}

function onGridKeydown(event: KeyboardEvent) {
  const options = [...(panel.value?.querySelectorAll('button') ?? [])]
  const index = options.indexOf(event.target as HTMLButtonElement)
  if (index < 0) return
  const current = options[index]!
  let next: HTMLButtonElement | undefined

  switch (event.key) {
    case 'Home': next = options[0]; break
    case 'End': next = options.at(-1); break
    case 'ArrowLeft': next = options[index - 1]; break
    case 'ArrowRight': next = options[index + 1]; break
    case 'ArrowUp':
    case 'ArrowDown': {
      const rows = [...new Set(options.map((option) => option.offsetTop))]
      const row = rows.indexOf(current.offsetTop)
      const targetRow = rows[row + (event.key === 'ArrowUp' ? -1 : 1)]
      next = options.filter((option) => option.offsetTop === targetRow).reduce<HTMLButtonElement | undefined>((nearest, option) =>
        !nearest || Math.abs(option.offsetLeft - current.offsetLeft) < Math.abs(nearest.offsetLeft - current.offsetLeft)
          ? option : nearest, undefined)
      break
    }
    default: return
  }
  event.preventDefault()
  next?.focus()
}

onMounted(() => document.addEventListener('pointerdown', onOutsidePointer))
onUnmounted(() => document.removeEventListener('pointerdown', onOutsidePointer))
</script>

<template>
  <div ref="root" class="rewrite-picker" :class="kind" @focusout="onFocusout" @keydown.esc.stop="close(true)">
    <button
      ref="trigger" type="button" class="picker-trigger"
      :aria-label="kind === 'year' && selected ? `${title}，${selected} 年` : title"
      :aria-expanded="open" :aria-controls="panelId" :disabled="disabled"
      @click="open ? close(true) : show()" @keydown.down.prevent="show"
    >
      <Calendar v-if="kind === 'year'" class="picker-icon" aria-hidden="true" />
      <List v-else class="picker-icon" aria-hidden="true" />
      <span v-if="kind === 'year'">{{ selected ? `${selected} 年` : '选择年份' }}</span>
      <span v-else>跳题</span>
      <ArrowDown class="picker-chevron" aria-hidden="true" />
    </button>
    <div
      v-show="open" :id="panelId" ref="panel" class="picker-panel" role="group"
      :aria-labelledby="`${panelId}-title`" @keydown="onGridKeydown"
    >
      <div :id="`${panelId}-title`" class="picker-title">{{ title }}</div>
      <div v-for="group in groups" :key="group.label ?? kind" class="picker-group">
        <div v-if="group.label" class="picker-label">{{ group.label }}</div>
        <div class="picker-options" :role="group.label ? 'group' : undefined" :aria-label="group.label">
          <button
            v-for="value in group.values" :key="value" type="button"
            :aria-label="kind === 'year' ? `${value} 年` : `第 ${value} 题`"
            :aria-current="selected === value ? 'true' : undefined" @click="select(value)"
          >
            {{ value }}<Check v-if="selected === value" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.rewrite-picker { position: relative; }
.picker-trigger {
  display: inline-flex; align-items: center; justify-content: center; gap: 7px;
  min-height: 44px; padding: 0 10px; border: 1px solid var(--rewrite-line);
  border-radius: 8px; color: var(--rewrite-ink); font-size: .86rem; font-weight: 650;
  white-space: nowrap; font-variant-numeric: tabular-nums;
}
.picker-trigger:not(:disabled) { cursor: pointer; }
.picker-trigger:hover:enabled, .picker-trigger[aria-expanded="true"] {
  border-color: var(--rewrite-line-strong); color: var(--rewrite-accent-dark); background: var(--rewrite-surface);
}
.picker-trigger .picker-icon { width: 16px; height: 16px; color: var(--rewrite-accent); }
.picker-trigger .picker-chevron { width: 12px; height: 12px; color: var(--rewrite-muted); }
.picker-trigger[aria-expanded="true"] .picker-chevron { transform: rotate(180deg); }
.picker-panel {
  position: absolute; z-index: 3; top: calc(100% + 8px); left: 0;
  width: min(16rem, calc(100vw - 24px)); max-height: calc(100dvh - 4.5rem);
  overflow: auto; overscroll-behavior: contain; padding: 10px;
  border: 1px solid var(--rewrite-line); border-radius: 12px; background: #fff;
  box-shadow: 0 12px 32px #20322624, 0 2px 6px #2032260d;
}
.jump .picker-panel { right: 0; left: auto; }
.picker-title { padding: 3px 5px 9px; color: var(--rewrite-ink); font-size: .85rem; font-weight: 680; }
.picker-group + .picker-group { margin-top: 9px; padding-top: 9px; border-top: 1px solid var(--rewrite-line); }
.picker-label { padding: 0 5px 5px; color: var(--rewrite-muted); font-size: .78rem; }
.picker-options { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px; }
.jump .picker-options { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.picker-options button {
  display: flex; align-items: center; justify-content: center; gap: 4px; min-height: 44px;
  padding: 0 4px; border: 1px solid transparent; border-radius: 7px;
  color: var(--rewrite-ink); background: var(--rewrite-surface); cursor: pointer;
  font-size: .89rem; font-weight: 560; font-variant-numeric: tabular-nums;
}
.picker-options button:hover { border-color: var(--rewrite-line-strong); background: var(--rewrite-tint); }
.picker-options button[aria-current="true"] { color: #fff; background: var(--rewrite-accent-dark); font-weight: 670; }
.picker-options button svg { width: 13px; height: 13px; }
.picker-trigger:focus-visible, .picker-options button:focus-visible {
  outline: 2px solid var(--rewrite-accent); outline-offset: 1px;
}
@media (max-width: 600px) {
  .picker-trigger { gap: 4px; padding-inline: 6px; }
  .picker-trigger .picker-icon { display: none; }
  .picker-panel { position: fixed; top: 59px; left: 7px; }
  .jump .picker-panel { right: 7px; }
}
</style>
