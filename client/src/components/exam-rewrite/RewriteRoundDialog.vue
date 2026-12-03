<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Close } from '@element-plus/icons-vue'
import RewriteExcerptInput from './RewriteExcerptInput.vue'
import { mergeExcerpts, noteLimit, parseMistakes, parseUnattempted, type Mistake, type ReviewQuestion, type RoundScope } from './records'

const props = defineProps<{
  year: number
  roundNumber: number
  questions: ReviewQuestion[]
  remaining: number[]
  initialScope: RoundScope
  editing?: { checked: number[]; mistakes: Mistake[] }
  saving: boolean
  saveError: string
}>()
const emit = defineEmits<{
  close: []
  save: [scope: RoundScope, checked: number[], mistakes: Mistake[]]
}>()

const dialog = ref<HTMLDialogElement>()
const scope = ref(props.initialScope)
const errors = ref(new Map(props.editing?.mistakes.map((mistake) => [mistake.number, { ...mistake }]) ?? []))
const batch = ref('')
const batchError = ref('')
const batchStatus = ref('')
const confirmed = ref(false)
const unattempted = ref<number[]>([])
const excerptErrors = ref(new Map<string, string>())
const pasteInstructions = `请按实际年份和刷题轮次，读完对应聊天里的原答、批改、我的追问和后续改答。每年每刷分别整理，批改有更正时用最后确认的结果。每轮输出「网页录入」和「复盘总结」两部分。

网页录入
只把本轮实际作答且答错的题列为错题。主结论和关键步骤正确、仅因说明少扣 1 分的，按正确处理。整题留白、确认没交，或已答小问都正确但还有小问留白时，填「未作答」，暂不计入本轮对错统计。具体留白的小问写进总结。代码或 PV 题按我的实际原答修改，留白的代码小问只记仍需补练。
以全角或半角问号为问句边界，题干按原段落连续显示。小问只有一个作答目标且结论答错时，用「整段」标出，包括小问编号、条件和附带的「说明理由」或「给出过程」。有多个独立作答项时，用「原文」摘录错误问句，从该问专用的条件摘到问号，公用条件保持原色。多个作答项共用一个问号时，只摘实际答错的那部分。只能确认小问编号时，填编号和错因。

录入格式示例，请换成实际题号和内容
选择：8、19
大题：44(2)(3)
原文：44(2)「哪几位是 TLB 组号？」
整段：44(3)
错因：44(2)「原答从页内偏移取组号。追问后确认，卡在组号该从虚页号哪一端取。」
错点：44(2)「TLB 组号」
解析：44(2)「**答案**：虚拟地址第 14～12 位。⏎**讲解**：页内偏移占低 12 位，8 组需要 3 位，所以从第 12 位起取 3 位。⏎![TLB 组号位置](可直接打开的图片网址)」
未作答：41、43
错因写原答或错误步骤、出错原因，以及追问确认的具体卡点。「错点」填简短考点名，常错的同一考点沿用名称，方便在「错点索引」查历次记录。解析只覆盖错的部分，给答案、关键步骤和对应的图或 Markdown 表格。原代码或关键作答用「原答」录入，并附对应解析。有换行用 ⏎。没有小问编号时直接用题号，例如 原文：44「题干原文」。整类或整轮全对可写「无」或「本轮全对」。
在网页先选年份和批改范围，只把纯文本录入行粘贴到「批量粘贴错题」。只有确认该范围内所有题都批改完毕后，才勾选并保存本轮。

复盘总结
从我的追问和改答里提取具体不会的知识点。明确说不会、留白、解释后仍用错规则，或反复卡在同一步，都可以记入。只有普通追问或缺少关键上下文时，写「待确认」。我后来能独立解释或重算正确的，记为「已能独立完成」。
每条写年份、轮次、题号和小问、我原来卡在哪一步、聊天依据、下次怎么自查。同类问题合并成一条，保留各年份和轮次的例子。做错题里的卡点同时写入该题的「错因」和「错点」。答对但仍说不清、没交或留白暴露的卡点也写进总结，统计按原批改。复盘总结单独输出在录入文本之外。`

onMounted(() => dialog.value?.showModal())
onBeforeUnmount(() => dialog.value?.close())

const scopeNumbers = computed(() => props.editing?.checked ?? (
  scope.value === 'remaining' ? props.remaining : props.questions.map(({ exam }) => exam.number)
))
const scopeQuestions = computed(() => props.questions.filter(({ exam }) => scopeNumbers.value.includes(exam.number)))
const checked = computed(() => scopeNumbers.value.filter((number) => !unattempted.value.includes(number)))
const questions = computed(() => scopeQuestions.value.filter(({ exam }) => checked.value.includes(exam.number)))
const choices = computed(() => questions.value.filter(({ exam }) => exam.questionType === 'choice'))
const essays = computed(() => questions.value.filter(({ exam }) => exam.questionType === 'comprehensive'))
const marked = computed(() => [...errors.value.values()]
  .filter(({ number }) => checked.value.includes(number))
  .sort((a, b) => a.number - b.number))

function setScope(next: RoundScope) {
  scope.value = next
  unattempted.value = unattempted.value.filter((number) => scopeNumbers.value.includes(number))
  confirmed.value = false
  batchError.value = ''
  batchStatus.value = ''
}

function toggle(number: number, part?: number) {
  const previous = errors.value.get(number)
  if (part !== undefined) excerptErrors.value.delete(`${number}.${part}`)
  if (part === undefined) {
    if (previous && !previous.parts.length) errors.value.delete(number)
    else errors.value.set(number, { number, parts: [], note: previous?.note ?? '' })
    return
  }
  const parts = previous?.parts ?? []
  const next = parts.includes(part) ? parts.filter((value) => value !== part) : [...parts, part].sort((a, b) => a - b)
  if (next.length) errors.value.set(number, {
    number, parts: next, note: previous?.note ?? '',
    wholeParts: previous?.wholeParts?.filter((part) => next.includes(part)),
    partNotes: previous?.partNotes?.filter(({ part }) => next.includes(part)),
    excerpts: previous?.excerpts?.filter((excerpt) => !excerpt.part || next.includes(excerpt.part)),
    solutions: previous?.solutions?.filter((solution) => next.includes(solution.part)),
    topics: previous?.topics?.filter((topic) => !topic.part || next.includes(topic.part)),
  })
  else errors.value.delete(number)
}

function toggleWholePart(number: number, part: number) {
  const mistake = errors.value.get(number)
  if (!mistake?.parts.includes(part)) return
  const current = mistake.wholeParts ?? []
  mistake.wholeParts = current.includes(part) ? current.filter((item) => item !== part) : [...current, part].sort((a, b) => a - b)
}

function excerptSources(question: ReviewQuestion) {
  const mistake = errors.value.get(question.exam.number)
  if (!mistake) return []
  if (!mistake.parts.length) return question.stem ? [{ number: 0, text: question.stem }] : []
  const sources = question.parts.filter(({ number }) => mistake.parts.includes(number))
  if (mistake.excerpts?.some(({ part }) => part === 0)) {
    sources.unshift({ number: 0, text: question.stem })
  }
  return sources
}

function editExcerpt(number: number, part: number, text: string, remove = false) {
  const mistake = errors.value.get(number)
  if (!mistake) return
  const key = `${number}.${part}`
  excerptErrors.value.delete(key)
  const current = mistake.excerpts ?? []
  try {
    mistake.excerpts = remove
      ? current.filter((excerpt) => excerpt.part !== part || excerpt.text !== text)
      : mergeExcerpts(current, [{ part, text }])
  } catch (error) {
    excerptErrors.value.set(key, error instanceof Error ? error.message : '标记失败。')
  }
}

function applyBatch() {
  batchError.value = ''
  batchStatus.value = ''
  try {
    const parsed = parseMistakes(batch.value, scopeQuestions.value)
    const skipped = parseUnattempted(batch.value, scopeQuestions.value)
    const skippedNumbers = new Set([...unattempted.value, ...skipped])
    if (parsed.some(({ number }) => skippedNumbers.has(number))) {
      throw new Error('同一题不能同时标为错题和未作答。')
    }
    if (!parsed.length && !skipped.length) {
      batch.value = ''
      batchStatus.value = '这段内容没有标记错题。全对时可以确认批改范围后保存。'
      return
    }
    const next = new Map(errors.value)
    for (const number of skipped) next.delete(number)
    for (const mistake of parsed) {
      const previous = next.get(mistake.number)
      const parts = [...new Set([...(previous?.parts ?? []), ...mistake.parts])].sort((a, b) => a - b)
      const excerpts = mergeExcerpts(previous?.excerpts ?? [], mistake.excerpts ?? [])
      const wholeParts = [...new Set([...(previous?.wholeParts ?? []), ...(mistake.wholeParts ?? [])])].sort((a, b) => a - b)
      const partNotes = new Map([...(previous?.partNotes ?? []), ...(mistake.partNotes ?? [])].map((entry) => [entry.part, entry]))
      const solutions = new Map((previous?.solutions ?? []).map((solution) => [solution.part, solution]))
      for (const solution of mistake.solutions ?? []) {
        solutions.set(solution.part, { ...solutions.get(solution.part), ...solution })
      }
      const topics = new Map([...(previous?.topics ?? []), ...(mistake.topics ?? [])].map((topic) => [`${topic.part}:${topic.name}`, topic]))
      next.set(mistake.number, {
        ...mistake, parts, excerpts, wholeParts, note: mistake.note || previous?.note || '',
        partNotes: [...partNotes.values()].sort((a, b) => a.part - b.part),
        solutions: [...solutions.values()].filter((solution) => parts.length ? parts.includes(solution.part) : solution.part === 0),
        topics: [...topics.values()].filter((topic) => !topic.part || parts.includes(topic.part)),
      })
    }
    errors.value = next
    if (skipped.some((number) => !unattempted.value.includes(number))) confirmed.value = false
    unattempted.value = [...skippedNumbers].sort((a, b) => a - b)
    batch.value = ''
    batchStatus.value = `已标记 ${parsed.length} 道错题，${unattempted.value.length} 道未作答。`
  } catch (error) {
    batchError.value = error instanceof Error ? error.message : '无法读取这段题号。'
  }
}

async function copyInstructions() {
  try {
    await navigator.clipboard.writeText(pasteInstructions)
    batchStatus.value = '已复制录入说明。'
  } catch {
    batchStatus.value = '请选中下方说明后复制。'
  }
}

function save() {
  if (batch.value.trim()) {
    applyBatch()
    if (batchError.value) return
  }
  if (!confirmed.value || props.saving || !checked.value.length) return
  emit('save', scope.value, checked.value, marked.value.map((mistake) => ({ ...mistake, note: mistake.note.trim() })))
}
</script>

<template>
  <dialog
    ref="dialog"
    class="round-dialog"
    aria-labelledby="rewrite-round-title"
    @cancel.prevent="!saving && emit('close')"
  >
    <form class="round-form" @submit.prevent="save">
      <header class="dialog-header">
        <div>
          <p class="eyebrow">{{ year }} 年 408 真题</p>
          <h2 id="rewrite-round-title">{{ editing ? '编辑' : '记录' }}第 {{ roundNumber }} 刷</h2>
        </div>
        <button type="button" class="icon-button" aria-label="关闭录入" :disabled="saving" @click="emit('close')">
          <Close aria-hidden="true" />
        </button>
      </header>

      <div class="dialog-body">
        <fieldset v-if="remaining.length && !editing" class="scope-options">
          <legend>本轮刷题范围</legend>
          <label><input type="radio" name="rewrite-scope" :checked="scope === 'remaining'" @change="setScope('remaining')" />只刷剩余错题 · {{ remaining.length }} 道</label>
          <label><input type="radio" name="rewrite-scope" :checked="scope === 'paper'" @change="setScope('paper')" />重做整张卷 · {{ props.questions.length }} 道</label>
        </fieldset>
        <p v-else class="hint">
          {{ scope === 'paper' ? '整卷批改' : '本轮剩余错题' }} · {{ checked.length }} 道。只需要标出做错的题。
        </p>

        <details class="batch">
          <summary>批量粘贴错题</summary>
          <label for="rewrite-batch">单一问题用「整段」，并列问题用「原文」标实际答错的句子。</label>
          <textarea
            id="rewrite-batch" v-model="batch" rows="3"
            placeholder="选择：8、19&#10;大题：44(2)(3)&#10;原文：44(2)「哪几位是 TLB 组号？」&#10;整段：44(3)"
            @input="batchError = ''; batchStatus = ''"
          />
          <div class="batch-actions">
            <button type="button" class="secondary" @click="applyBatch">标记这些题</button>
            <details class="write-guide">
              <summary>给网页助手的录入说明</summary>
              <div class="guide">
                <pre>{{ pasteInstructions }}</pre>
                <button type="button" class="secondary" @click="copyInstructions">复制说明</button>
              </div>
            </details>
          </div>
          <p v-if="batchError" class="error" role="alert">{{ batchError }}</p>
          <p v-if="batchStatus" class="hint" role="status">{{ batchStatus }}</p>
          <p v-if="unattempted.length" class="hint">
            未作答（不计）{{ unattempted.join('、') }}
            <button type="button" class="secondary" @click="unattempted = []; confirmed = false">清除标记</button>
          </p>
        </details>

        <fieldset v-if="choices.length" class="choices">
          <legend>选择题 <span>点题号标错</span></legend>
          <div class="choice-grid">
            <button
              v-for="{ exam } in choices" :key="exam.id" type="button"
              :aria-label="`选择题第 ${exam.number} 题`" :aria-pressed="errors.has(exam.number)"
              @click="toggle(exam.number)"
            >{{ exam.number }}</button>
          </div>
        </fieldset>

        <fieldset v-if="essays.length" class="essays">
          <legend>大题 <span>点错的小问</span></legend>
          <div v-for="question in essays" :key="question.exam.id" class="essay">
            <div class="essay-label"><strong>第 {{ question.exam.number }} 题</strong><span v-if="question.exam.chapterName">{{ question.exam.chapterName }}</span></div>
            <div class="essay-buttons">
              <button
                v-for="part in question.parts" :key="part.number" type="button"
                :aria-label="`第 ${question.exam.number} 题第 ${part.number} 问`"
                :aria-pressed="errors.get(question.exam.number)?.parts.includes(part.number) ?? false"
                @click="toggle(question.exam.number, part.number)"
              >({{ part.number }})</button>
              <button
                type="button" class="whole"
                :aria-label="`第 ${question.exam.number} 题整题未全对`"
                :aria-pressed="errors.has(question.exam.number) && !errors.get(question.exam.number)?.parts.length"
                @click="toggle(question.exam.number)"
              >{{ question.parts.length ? '整题未细分' : '整题未全对' }}</button>
            </div>
            <div v-if="errors.has(question.exam.number)" class="excerpt-editors">
              <div v-for="part in excerptSources(question)" :key="part.number">
                <label v-if="part.number" class="whole-part-option">
                  <input type="checkbox" :checked="errors.get(question.exam.number)?.wholeParts?.includes(part.number) ?? false"
                    @change="toggleWholePart(question.exam.number, part.number)" />第 {{ part.number }} 问整段标记
                </label>
                <RewriteExcerptInput
                  v-if="!errors.get(question.exam.number)?.wholeParts?.includes(part.number)"
                  :question-number="question.exam.number" :part="part"
                  :excerpts="errors.get(question.exam.number)?.excerpts?.filter((excerpt) => excerpt.part === part.number).map(({ text }) => text) ?? []"
                  :error="excerptErrors.get(`${question.exam.number}.${part.number}`)"
                  @add="editExcerpt(question.exam.number, part.number, $event)"
                  @remove="editExcerpt(question.exam.number, part.number, $event, true)"
                />
              </div>
            </div>
          </div>
        </fieldset>

        <details v-if="marked.length" class="batch note-list">
          <summary>写错因（选填）</summary>
          <label v-for="mistake in marked" :key="mistake.number">
            第 {{ mistake.number }} 题错因
            <textarea v-model="mistake.note" rows="2" :maxlength="noteLimit" placeholder="下次做这题时，想提醒自己什么？" />
          </label>
        </details>
      </div>

      <footer class="dialog-footer">
        <p v-if="saveError" class="error" role="alert">{{ saveError }}</p>
        <label class="confirmed"><input v-model="confirmed" type="checkbox" />我已批改本轮 {{ checked.length }} 道题，未标错的题均已做对。</label>
        <div class="footer-actions">
          <span>{{ marked.length ? `已标记 ${marked.length} 道错题` : '当前标记 0 道错题' }}</span>
          <button type="submit" class="primary" :disabled="!confirmed || !checked.length || saving">{{ saving ? '保存中…' : '保存本轮' }}</button>
        </div>
      </footer>
    </form>
  </dialog>
</template>

<style scoped>
.round-dialog { width: min(670px, calc(100% - 28px)); max-width: none; max-height: min(90dvh, 800px); margin: auto; padding: 0; border: 1px solid var(--rewrite-line); border-radius: 12px; color: var(--rewrite-ink); background: white; box-shadow: 0 20px 90px #20322626; overflow: hidden; }
.round-dialog::backdrop { background: #17241e66; }
.round-form { display: flex; flex-direction: column; max-height: min(90dvh, 800px); }
.dialog-header, .dialog-body, .dialog-footer { padding: 16px 24px; }
.dialog-header, .footer-actions, .essay { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.dialog-header, .dialog-footer { flex: none; }
.dialog-header { border-bottom: 1px solid var(--rewrite-line); }
.dialog-footer { border-top: 1px solid var(--rewrite-line); }
.dialog-body { overflow-y: auto; }
.eyebrow, .hint, legend span, .essay-label span, .footer-actions span { color: var(--rewrite-muted); font-size: .875rem; }
.eyebrow { margin: 0 0 3px; }
h2 { margin: 0; font-size: 1.45rem; }
button, summary, input { cursor: pointer; }
button:disabled { cursor: default; opacity: .55; }
button:focus-visible, input:focus-visible, summary:focus-visible, textarea:focus-visible { outline: 2px solid var(--rewrite-accent); outline-offset: 3px; }
.icon-button { display: grid; width: 44px; height: 44px; place-items: center; border: 1px solid var(--rewrite-line); border-radius: 12px; }
.icon-button svg { width: 18px; }
.primary, .secondary { min-height: 44px; padding: 0 15px; border-radius: 9px; font-size: .9rem; font-weight: 700; }
.primary { color: white; background: var(--rewrite-accent-dark); }
.primary:hover:enabled { background: var(--rewrite-accent); }
.secondary { border: 1px solid var(--rewrite-line); color: var(--rewrite-accent-dark); background: white; }
.secondary:hover, .icon-button:hover { background: var(--rewrite-surface); }
fieldset { margin: 0 0 16px; padding: 0; border: 0; min-width: 0; }
legend { margin-bottom: 9px; font-size: .98rem; font-weight: 700; }
legend span { margin-left: 6px; font-weight: 400; }
.scope-options label, .confirmed { display: flex; align-items: center; gap: 8px; min-height: 38px; cursor: pointer; font-size: .9rem; }
.scope-options input, .confirmed input { width: 16px; height: 16px; flex: none; accent-color: var(--rewrite-accent-dark); }
.batch { margin: 0 0 17px; padding: 0 12px; border: 1px solid var(--rewrite-line); border-radius: 10px; background: var(--rewrite-surface); }
.batch summary, .write-guide summary { min-height: 44px; padding-block: 10px; color: var(--rewrite-accent-dark); font-weight: 650; }
.batch label { display: block; margin: 0 0 8px; color: var(--rewrite-muted); font-size: .9rem; }
.batch-actions { display: flex; flex-wrap: wrap; gap: 4px 14px; align-items: start; margin-bottom: 10px; }
.write-guide { min-width: 0; }
.write-guide summary { font-size: .875rem; }
.guide pre { margin: 0 0 8px; white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; font-size: .875rem; }
textarea { display: block; width: 100%; margin: 5px 0 8px; padding: 8px 10px; border: 1px solid var(--rewrite-line-strong); border-radius: 7px; background: white; color: var(--rewrite-ink); resize: vertical; }
.choice-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(44px, 1fr)); gap: 6px; }
.choice-grid button, .essay-buttons button { min-width: 44px; min-height: 44px; padding-inline: 6px; border: 1px solid var(--rewrite-line); border-radius: 8px; background: white; color: var(--rewrite-ink); font-variant-numeric: tabular-nums; }
.choice-grid button:hover, .essay-buttons button:hover { border-color: var(--rewrite-accent); background: var(--rewrite-surface); }
.choice-grid button[aria-pressed="true"], .essay-buttons button[aria-pressed="true"] { border-color: #c95d69; color: #a11d33; background: #fff0f2; font-weight: 700; }
.essay { display: grid; grid-template-columns: 116px minmax(0, 1fr); align-items: start; margin-bottom: 7px; padding-top: 7px; border-top: 1px solid var(--rewrite-line); }
.essay-label { display: grid; width: 116px; flex: none; }
.essay-buttons { display: flex; flex-wrap: wrap; gap: 6px; }
.excerpt-editors { display: grid; grid-column: 2; gap: 5px; min-width: 0; }
.whole-part-option { display: flex; align-items: center; gap: 7px; min-height: 34px; font-size: .85rem; cursor: pointer; }
.whole-part-option input { accent-color: var(--rewrite-accent-dark); }
.essay-buttons .whole { padding-inline: 10px; font-size: .8rem; }
.note-list { margin-bottom: 0; }
.error { margin: 6px 0; color: #a11d33; font-size: .9rem; }
.footer-actions { margin-top: 6px; }
@media (max-width: 520px) {
  .round-dialog { width: calc(100% - 16px); border-radius: 10px; }
  .dialog-header, .dialog-body, .dialog-footer { padding: 12px 13px; }
  .essay { grid-template-columns: minmax(0, 1fr); gap: 6px; }
  .excerpt-editors { grid-column: 1; }
  .essay-label { display: flex; align-items: baseline; gap: 8px; width: auto; margin-bottom: 6px; }
}
</style>
