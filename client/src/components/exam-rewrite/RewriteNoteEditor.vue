<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import RewriteNoteText from './RewriteNoteText.vue'
import { noteFromClipboard } from './notePaste'
import { mistakeNote, noteLimit, type Mistake, type MistakeNoteTarget, type SaveMistakeNote } from './records'

const props = defineProps<{
  mistake: Mistake
  roundId: string
  roundNumber: number
  initialTarget?: MistakeNoteTarget
  saveNote: SaveMistakeNote
}>()
const editing = ref(false)
const saving = ref(false)
const selectedTarget = ref<MistakeNoteTarget>({ part: 0 })
const original = ref('')
const draft = ref('')
const error = ref('')
const input = ref<HTMLTextAreaElement>()
const trigger = ref<HTMLButtonElement>()
const targets = computed<Array<{ label: string; target: MistakeNoteTarget }>>(() => [
  { label: '整题错因', target: { part: 0 } },
  ...props.mistake.parts.map((part) => ({ label: `第 ${part} 问`, target: { part } })),
  ...(props.mistake.excerpts ?? []).map(({ part, text }) => ({
    label: `${part ? '第 ' + part + ' 问' : '题干'}「${text}」`, target: { part, text },
  })),
])
const selected = computed(() => targets.value.findIndex(({ target }) =>
  target.part === selectedTarget.value.part && target.text === selectedTarget.value.text))

function select(index: number) {
  selectedTarget.value = targets.value[index].target
  original.value = draft.value = mistakeNote(props.mistake, selectedTarget.value) ?? ''
  error.value = ''
}

async function open() {
  const initial = props.initialTarget
  const index = initial ? targets.value.findIndex(({ target }) => target.part === initial.part && target.text === initial.text) : 0
  select(Math.max(0, index))
  editing.value = true
  await nextTick()
  input.value?.focus()
}

async function close() {
  editing.value = false
  await nextTick()
  trigger.value?.focus()
}

async function paste(event: ClipboardEvent) {
  const field = input.value
  const clipboard = event.clipboardData
  if (!field || !clipboard) return
  const plain = clipboard.getData('text/plain')
  const text = noteFromClipboard(clipboard.getData('text/html'), plain)
  const { selectionStart, selectionEnd } = field
  if (draft.value.length - (selectionEnd - selectionStart) + text.length > noteLimit) {
    event.preventDefault()
    error.value = `粘贴后会超过 ${noteLimit.toLocaleString('zh-CN')} 字。请选取需要的内容再粘贴。`
  } else if (text !== plain) {
    event.preventDefault()
    draft.value = draft.value.slice(0, selectionStart) + text + draft.value.slice(selectionEnd)
    await nextTick()
    field.setSelectionRange(selectionStart + text.length, selectionStart + text.length)
  }
}

async function save() {
  if (saving.value) return
  error.value = ''
  saving.value = true
  try {
    await props.saveNote(props.roundId, props.mistake.number, selectedTarget.value, original.value, draft.value)
    await close()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '错因保存失败，请重试。'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <button v-if="!editing" ref="trigger" type="button" class="note-button"
    :aria-label="`编辑第 ${roundNumber} 刷第 ${mistake.number} 题错因`" @click="open">编辑错因</button>
  <form v-else class="note-editor" aria-label="编辑错因" @submit.prevent="save">
    <div class="note-editor-heading">
      <label v-if="targets.length > 1">
        <span>错因位置</span>
        <select :value="selected" :disabled="saving || draft !== original" @change="select(Number(($event.target as HTMLSelectElement).value))">
          <option v-for="(item, index) in targets" :key="index" :value="index">{{ item.label }}</option>
        </select>
      </label>
      <span v-else>整题错因</span>
      <small>{{ draft.length.toLocaleString('zh-CN') }} / {{ noteLimit.toLocaleString('zh-CN') }}</small>
    </div>
    <div class="note-panes">
      <label class="note-pane">
        <span>编辑原文</span>
        <textarea ref="input" v-model="draft" :maxlength="noteLimit" :readonly="saving" rows="7"
          spellcheck="false" placeholder="直接粘贴 GPT 的回答，或写下自己的错因。" @input="error = ''" @paste="paste" />
      </label>
      <div class="note-pane" role="region" aria-label="错因预览">
        <span>预览</span>
        <RewriteNoteText v-if="draft.trim()" :source="draft" />
        <p v-else class="empty-preview">支持 Markdown、公式和表格。</p>
      </div>
    </div>
    <p v-if="error" role="alert" class="note-error">{{ error }}</p>
    <footer class="note-footer">
      <button type="button" class="note-button" :disabled="saving" @click="close">取消</button>
      <button type="submit" class="save-note" :disabled="saving || draft === original">{{ saving ? '保存中…' : '保存错因' }}</button>
    </footer>
  </form>
</template>

<style scoped>
.note-button, .save-note {
  min-height: 44px; border-radius: 5px; padding-inline: 8px; color: var(--rewrite-accent-dark);
  font-size: .84rem; font-weight: 650;
}
.note-button:hover:enabled { text-decoration: underline; text-underline-offset: .2em; }
.note-editor {
  min-width: 0; margin: 8px 0; padding: 12px; border: 1px solid var(--rewrite-line);
  border-radius: 7px; background: #fff; color: var(--rewrite-ink); font-size: .88rem; white-space: normal;
}
.note-editor-heading, .note-footer { display: flex; align-items: center; gap: 8px; }
.note-editor-heading { justify-content: space-between; margin-bottom: 8px; }
.note-editor-heading label { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-width: 0; }
.note-editor-heading small { flex: none; color: var(--rewrite-muted); font-variant-numeric: tabular-nums; }
.note-editor select, .note-editor textarea { border: 1px solid var(--rewrite-line-strong); border-radius: 4px; padding: 7px; }
.note-editor select { max-width: min(100%, 22rem); min-height: 44px; }
.note-panes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.note-pane { min-width: 0; }
.note-pane > span { display: block; margin-bottom: 4px; color: var(--rewrite-muted); }
.note-pane textarea { display: block; width: 100%; resize: vertical; line-height: 1.55; }
.note-pane textarea::placeholder, .empty-preview { color: var(--rewrite-muted); }
.note-pane [class~="rewrite-note-text"] { max-height: 22rem; padding: 6px 7px; }
.note-footer { justify-content: flex-end; margin-top: 6px; }
.save-note { padding-inline: 12px; color: white; background: var(--rewrite-accent-dark); }
.save-note:disabled { color: var(--rewrite-muted); background: var(--rewrite-line); }
.note-error { margin: 8px 0 0; color: #a52238; }
@media (max-width: 600px) {
  .note-panes { grid-template-columns: minmax(0, 1fr); }
  .note-editor-heading { flex-wrap: wrap; }
}
</style>
