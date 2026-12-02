<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ArrowDown, ArrowLeft, CircleCheck, Download, Plus, Upload } from '@element-plus/icons-vue'
import { useRoute, useRouter } from 'vue-router'
import { getExamManifest, getExamPaper } from '@/services/examRepository'
import RewriteQuestionCard from '@/components/exam-rewrite/RewriteQuestionCard.vue'
import RewriteRoundDialog from '@/components/exam-rewrite/RewriteRoundDialog.vue'
import {
  buildReview, loadRounds, mergeRounds, mistakeTone, parseBackup, reviewQuestion, sampleRounds,
  sampleYear, serializeRounds, storageKey, updateRounds, type Mistake, type ReviewQuestion,
  type RewriteRound, type RoundScope,
} from '@/components/exam-rewrite/records'

const router = useRouter()
const route = useRoute()
const years = ref<number[]>([])
const questions = ref<ReviewQuestion[]>([])
const rounds = ref<RewriteRound[]>([])
const loading = ref(true)
const loadError = ref('')
const feedback = ref('')
const storageError = ref('')
const saveError = ref('')
const demo = computed(() => route.query.demo === '1')
const saving = ref(false)
const importFile = ref<HTMLInputElement>()
const editor = ref<{
  year: number
  roundNumber: number
  questions: ReviewQuestion[]
  remaining: number[]
  initialScope: RoundScope
  base?: RewriteRound
  editing?: RewriteRound
}>()

const selectedYear = computed(() => {
  const requested = Number(route.query.year)
  const last = rounds.value.filter((round) => years.value.includes(round.year)).at(-1)
  return years.value.includes(requested) ? requested : last?.year ?? years.value[0]
})
const year = computed(() => demo.value && years.value.includes(sampleYear) ? sampleYear : selectedYear.value)
const yearRounds = computed(() => demo.value ? sampleRounds : rounds.value.filter((round) => round.year === year.value))
const review = computed(() => buildReview(yearRounds.value))
const history = computed(() => review.value.history.map((item, index) => ({ ...item, number: index + 1 })).reverse())
const byNumber = computed(() => new Map(questions.value.map((question) => [question.exam.number, question])))
const remainingChoices = computed(() => review.value.pending.filter(({ number }) => byNumber.value.get(number)?.exam.questionType === 'choice'))
const remainingEssays = computed(() => review.value.pending.filter(({ number }) => byNumber.value.get(number)?.exam.questionType !== 'choice'))
const ready = computed(() => !loading.value && !loadError.value && questions.value.length > 0)
const correctCount = computed(() => {
  const checked = new Set(yearRounds.value.flatMap((round) => round.checked))
  const wrong = new Set(review.value.pending.map(({ number }) => number))
  return questions.value.filter(({ exam }) => checked.has(exam.number) && !wrong.has(exam.number)).length
})
const allCorrect = computed(() => ready.value && correctCount.value === questions.value.length && review.value.pending.length === 0)
const dateFormatter = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })

function refreshStorage() {
  try {
    rounds.value = loadRounds()
    storageError.value = ''
  } catch {
    storageError.value = '读取本机刷题记录失败。请检查浏览器存储设置。'
  }
}

function onStorage(event: StorageEvent) {
  if (event.key === storageKey || event.key === null) refreshStorage()
}

async function loadYears() {
  loading.value = true
  loadError.value = ''
  try {
    const manifest = await getExamManifest()
    years.value = manifest.years.map(({ year }) => year).sort((a, b) => b - a)
    if (!years.value.length) throw new Error()
  } catch {
    loadError.value = '历年真题目录暂时没有加载出来。'
    loading.value = false
  }
}

let request = 0
async function loadPaper() {
  if (!year.value) return
  const ticket = ++request
  loading.value = true
  loadError.value = ''
  questions.value = []
  try {
    const paper = await getExamPaper(year.value)
    if (ticket !== request) return
    if (!paper?.questions.length) throw new Error()
    questions.value = [...paper.questions].sort((a, b) => a.number - b.number).map(reviewQuestion)
  } catch {
    if (ticket === request) loadError.value = '这年的试卷暂时没有加载出来。'
  } finally {
    if (ticket === request) loading.value = false
  }
}

watch(year, loadPaper)
onMounted(() => {
  refreshStorage()
  void loadYears()
  window.addEventListener('storage', onStorage)
})
onBeforeUnmount(() => window.removeEventListener('storage', onStorage))

function selectYear(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  feedback.value = ''
  void router.replace({ query: { year: value } })
}

function toggleDemo(show: boolean) {
  feedback.value = ''
  void router.replace({ query: { year: route.query.year, demo: show ? '1' : undefined } })
}

function openEditor(editing?: RewriteRound) {
  if (!ready.value || demo.value || storageError.value || !year.value) return
  const base = yearRounds.value.at(-1)
  const remaining = review.value.pending.map(({ number }) => number).filter((number) => byNumber.value.has(number))
  editor.value = {
    year: year.value,
    roundNumber: yearRounds.value.length + (editing ? 0 : 1),
    questions: questions.value,
    remaining,
    initialScope: editing?.scope ?? (remaining.length ? 'remaining' : 'paper'),
    base,
    editing,
  }
  saveError.value = ''
}

async function saveRound(scope: RoundScope, checked: number[], mistakes: Mistake[]) {
  const session = editor.value
  if (!session || saving.value) return
  saving.value = true
  saveError.value = ''
  try {
    const previousTime = session.base ? Date.parse(session.base.updatedAt) : 0
    const timestamp = new Date(Math.max(Date.now(), previousTime + 1)).toISOString()
    const round: RewriteRound = {
      id: session.editing?.id ?? crypto.randomUUID(),
      year: session.year,
      date: session.editing?.date ?? timestamp,
      updatedAt: timestamp,
      scope,
      checked,
      mistakes,
    }
    rounds.value = await updateRounds((current) => {
      const latest = current.filter((entry) => entry.year === session.year).at(-1)
      if (latest?.id !== session.base?.id || latest?.updatedAt !== session.base?.updatedAt) {
        throw new Error('这一年的记录在另一处有了更新。请关闭录入窗口，重新打开后再保存。')
      }
      return mergeRounds(current, [round])
    })
    editor.value = undefined
    feedback.value = `已保存 ${session.year} 年第 ${session.roundNumber} 刷。`
  } catch (error) {
    saveError.value = error instanceof Error && error.message.startsWith('这一年') ? error.message : '写入失败。请检查浏览器存储空间后重试。'
  } finally {
    saving.value = false
  }
}

function exportBackup() {
  const url = URL.createObjectURL(new Blob([serializeRounds(rounds.value)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = '408-真题重刷备份.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  feedback.value = '已导出各年份的刷题记录。'
}

async function restoreBackup(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  feedback.value = ''
  let incoming: RewriteRound[]
  try {
    incoming = parseBackup(await file.text())
  } catch {
    feedback.value = '无法导入该文件，请选择从真题重刷导出的 JSON 备份。'
    return
  }
  try {
    rounds.value = await updateRounds((current) => mergeRounds(current, incoming))
    feedback.value = `已合并备份中的 ${incoming.length} 轮记录。`
  } catch {
    feedback.value = '备份写入失败，请检查浏览器存储空间后重试。'
  }
}

function mistakeLabel(mistake: Mistake) {
  return mistake.parts.length ? mistake.parts.map((part) => `第 ${part} 问`).join('、') : byNumber.value.get(mistake.number)?.exam.questionType === 'comprehensive' ? '整题未全对' : '答错'
}
</script>

<template>
  <main class="rewrite-page">
    <header class="rewrite-nav">
      <div class="nav-inner">
        <RouterLink to="/"><ArrowLeft aria-hidden="true" /> 408 教材首页</RouterLink>
        <RouterLink :to="{ name: 'exams', query: year ? { year } : {} }">历年真题</RouterLink>
      </div>
    </header>

    <div class="rewrite-shell">
      <section class="rewrite-hero" aria-labelledby="rewrite-heading">
        <div class="hero-intro">
          <h1 id="rewrite-heading">真题重刷</h1>
          <p>每轮只记错题，重做直到全对。</p>
        </div>
        <div class="hero-controls">
          <label for="rewrite-year">试卷年份</label>
          <select id="rewrite-year" :value="year" :disabled="!years.length" @change="selectYear">
            <option v-if="!years.length" :value="undefined">选择年份</option>
            <option v-for="available in years" :key="available" :value="available">{{ available }} 年</option>
          </select>
          <button v-if="!demo" type="button" class="primary" :disabled="!ready || !!storageError" @click="openEditor()">
            <Plus aria-hidden="true" />{{ yearRounds.length ? `记录第 ${yearRounds.length + 1} 刷` : '记录第一刷' }}
          </button>
          <button v-else type="button" class="secondary" @click="toggleDemo(false)">返回我的记录</button>
        </div>
        <div v-if="ready" class="hero-progress">
          <div class="progress-head">
            <strong>{{ allCorrect ? '整卷已全对' : '整卷正确进度' }}</strong>
            <span v-if="yearRounds.length"><b>{{ correctCount }}</b> / {{ questions.length }} 题</span>
            <span v-else>尚未录入</span>
          </div>
          <progress :value="correctCount" :max="questions.length" aria-label="整卷正确题数" />
        </div>
      </section>

      <p v-if="demo" class="notice">2024 年演示 · 以下是模拟的三轮记录，第 42 题原文展示不同小问的标色。</p>
      <p v-if="storageError" role="alert" class="notice error">{{ storageError }}</p>
      <p v-if="feedback" role="status" class="notice">{{ feedback }}</p>

      <div class="rewrite-columns">
        <section aria-labelledby="pending-heading" class="pending">
          <div class="section-head">
            <h2 id="pending-heading">待重刷</h2>
            <span v-if="yearRounds.length && ready" class="section-count">{{ review.pending.length }} 道</span>
          </div>
          <div v-if="loading" class="panel empty" role="status">正在加载真题…</div>
          <div v-else-if="loadError" class="panel empty">
            <p role="alert">{{ loadError }}</p>
            <button class="secondary" type="button" @click="years.length ? loadPaper() : loadYears()">重试</button>
          </div>
          <div v-else-if="!yearRounds.length" class="panel empty">
            <h3>这张卷还没有刷题记录</h3>
            <p>第一刷批改后，点选错题题号或一次粘贴。保存后，这里会留下下一轮要重做的题。</p>
            <button type="button" class="secondary" :disabled="!years.includes(sampleYear)" @click="toggleDemo(true)">查看三刷示例</button>
          </div>
          <div v-else-if="!review.pending.length" class="panel empty success">
            <CircleCheck v-if="allCorrect" aria-hidden="true" />
            <h3>{{ allCorrect ? '这张卷已经全部做对' : '当前已记录的错题都已做对' }}</h3>
            <p>之前的错题和错因可以在刷题记录里回看。</p>
          </div>
          <template v-else>
            <div class="legend">
              <span class="legend-label">累计错次</span>
              <span v-for="(label, index) in ['错 1 次', '错 2 次', '错 3 次', '错 4 次及以上']" :key="label" class="mark" :data-rewrite-tone="mistakeTone(index + 1)">{{ label }}</span>
            </div>
            <div v-if="remainingChoices.length" class="question-group">
              <h3>选择题 <span>{{ remainingChoices.length }} 道</span></h3>
              <RewriteQuestionCard v-for="mistake in remainingChoices" :key="mistake.number" :mistake="mistake" :question="byNumber.get(mistake.number)" />
            </div>
            <div v-if="remainingEssays.length" class="question-group">
              <h3>大题 <span>{{ remainingEssays.length }} 道</span></h3>
              <RewriteQuestionCard v-for="mistake in remainingEssays" :key="mistake.number" :mistake="mistake" :question="byNumber.get(mistake.number)" expanded />
            </div>
          </template>
        </section>

        <section aria-labelledby="history-heading" class="history">
          <div class="section-head">
            <h2 id="history-heading">刷题记录</h2>
            <span v-if="history.length" class="section-count">{{ history.length }} 轮</span>
          </div>
          <div v-if="!history.length" class="panel history-empty">每保存一轮，这里就多一条记录。</div>
          <div v-else class="history-list">
            <details v-for="item in history" :key="item.round.id" class="panel history-round">
              <summary>
                <div class="history-title"><strong>第 {{ item.number }} 刷</strong><span>{{ item.round.scope === 'paper' ? '整卷' : '重刷错题' }} · {{ dateFormatter.format(new Date(item.round.date)) }}</span></div>
                <div class="history-tally"><b>{{ item.mistakes.length ? `错 ${item.mistakes.length} 道` : '本轮全对' }}</b><span v-if="item.fixed">改对 {{ item.fixed }} 道</span></div>
                <ArrowDown class="history-arrow" aria-hidden="true" />
              </summary>
              <div class="history-body">
                <ul v-if="item.mistakes.length" class="history-errors">
                  <li v-for="mistake in item.mistakes" :key="mistake.number">
                    <div class="history-mistake">
                      <strong>第 {{ mistake.number }} 题</strong>
                      <template v-if="mistake.parts.length">
                        <span v-for="part in mistake.parts" :key="part" class="mark" :data-rewrite-tone="mistakeTone(mistake.partTimes[part])">第 {{ part }} 问 · 错 {{ mistake.partTimes[part] }} 次</span>
                      </template>
                      <span v-else class="mark" :data-rewrite-tone="mistakeTone(mistake.times)">{{ mistakeLabel(mistake) }} · 错 {{ mistake.times }} 次</span>
                    </div>
                    <p v-for="excerpt in mistake.markedExcerpts" :key="`${excerpt.part}:${excerpt.text}`" class="history-excerpt">
                      {{ excerpt.part ? `第 ${excerpt.part} 问原文` : '题干原文' }}
                      <mark :data-rewrite-tone="mistakeTone(excerpt.times)">「{{ excerpt.text }}」</mark>
                      · 错 {{ excerpt.times }} 次
                    </p>
                    <p v-if="mistake.note">{{ mistake.note }}</p>
                  </li>
                </ul>
                <p v-else>本轮批改的 {{ item.round.checked.length }} 道题全部做对。</p>
                <button v-if="!demo && item.number === history.length" type="button" class="text-button" :disabled="!ready" @click="openEditor(item.round)">编辑本轮</button>
              </div>
            </details>
          </div>

          <div v-if="!demo" class="backup">
            <p>记录保存在当前浏览器。换设备时，可以导出再导入。</p>
            <div>
              <button type="button" class="text-button" :disabled="!rounds.length || !!storageError" @click="exportBackup"><Download aria-hidden="true" />导出备份</button>
              <button type="button" class="text-button" :disabled="!!storageError" @click="importFile?.click()"><Upload aria-hidden="true" />导入备份</button>
              <button v-if="yearRounds.length && years.includes(sampleYear)" type="button" class="text-button" @click="toggleDemo(true)">查看三刷示例</button>
            </div>
            <input ref="importFile" type="file" accept=".json,application/json" hidden @change="restoreBackup" />
          </div>
        </section>
      </div>
    </div>

    <RewriteRoundDialog
      v-if="editor"
      :year="editor.year" :round-number="editor.roundNumber" :questions="editor.questions"
      :remaining="editor.remaining" :initial-scope="editor.initialScope" :editing="editor.editing"
      :saving="saving" :save-error="saveError" @save="saveRound" @close="editor = undefined"
    />
  </main>
</template>

<style scoped>
.rewrite-page { min-height: 100vh; color: #172c4d; background: #fff; }
.rewrite-nav { border-bottom: 1px solid #e4ebf5; }
.nav-inner, .rewrite-shell { width: min(1100px, calc(100% - 40px)); margin-inline: auto; }
.nav-inner { display: flex; align-items: center; justify-content: space-between; min-height: 58px; }
.nav-inner a, .text-button { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; color: #315583; font-size: .9rem; font-weight: 650; }
.nav-inner a:hover, .text-button:hover:enabled { color: #173e8c; text-decoration: underline; text-underline-offset: 4px; }
.nav-inner svg, .text-button svg, .primary svg { width: 16px; height: 16px; flex: none; }
.rewrite-shell { padding-block: 30px 64px; }
.rewrite-hero { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: end; gap: 25px; padding: 27px 30px 23px; border: 1px solid #dfe8f5; border-radius: 19px; background: radial-gradient(ellipse at 100% 0%, #eaf1ff 0%, #f6f9fe 52%, #fbfcff 100%); }
.hero-intro h1 { margin: 0; font-size: clamp(2.1rem, 4vw, 3.3rem); line-height: 1.27; letter-spacing: -.045em; font-weight: 780; }
.hero-intro p { margin: 7px 0 0; color: #435a7e; }
.hero-controls { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.hero-controls label { color: #435a7e; font-size: .88rem; font-weight: 650; }
.hero-controls select { min-height: 44px; padding: 0 9px; border: 1px solid #cbd9ed; border-radius: 9px; color: #23446e; background: white; font-weight: 650; cursor: pointer; }
.primary, .secondary { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 44px; padding: 0 14px; border: 1px solid transparent; border-radius: 9px; font-size: .9rem; font-weight: 700; }
.primary { color: white; background: #254d97; }
.primary:hover:enabled { background: #1b3b78; }
.secondary { border-color: #d2def0; color: #234a8d; background: #fff; }
.secondary:hover:enabled { border-color: #9db7db; background: #f6f9ff; }
button, summary { cursor: pointer; }
button:disabled, select:disabled { opacity: .55; cursor: default; }
button:focus-visible, a:focus-visible, summary:focus-visible, select:focus-visible { outline: 2px solid #315ca5; outline-offset: 3px; border-radius: 7px; }
.hero-progress { grid-column: 1 / -1; }
.progress-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 6px; color: #435a7e; font-size: .9rem; }
.progress-head b { color: #254d97; font-size: 1.04rem; font-variant-numeric: tabular-nums; }
progress { display: block; width: 100%; height: 7px; appearance: none; border: 0; border-radius: 100px; overflow: hidden; color: #3866af; background: #dfe8f5; }
progress::-webkit-progress-bar { background: #dfe8f5; }
progress::-webkit-progress-value { background: #3866af; border-radius: 100px; }
progress::-moz-progress-bar { background: #3866af; border-radius: 100px; }
.notice { margin: 12px 0 0; padding: 9px 13px; border-radius: 8px; background: #eff5fd; color: #3f5576; font-size: .9rem; }
.notice.error { color: #9e2336; background: #fff1f3; }
.rewrite-columns { display: grid; grid-template-columns: minmax(0, 1.9fr) minmax(280px, 1fr); gap: 24px; margin-top: 25px; }
.section-head { display: flex; align-items: baseline; gap: 10px; margin-bottom: 11px; }
.section-head h2 { margin: 0; font-size: 1.25rem; font-weight: 750; }
.section-count, .question-group h3 span { color: #516482; font-weight: 500; font-size: .84rem; }
.panel { border: 1px solid #dfe7f2; border-radius: 13px; background: #fff; }
.empty { display: grid; justify-items: start; gap: 10px; padding: 21px; color: #485f81; }
.empty h3, .empty p { margin: 0; }
.empty h3 { color: #172c4d; font-size: 1rem; font-weight: 720; }
.empty p { font-size: .94rem; line-height: 1.7; }
.success svg { width: 28px; color: #27664b; }
.legend { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-bottom: 13px; }
.legend-label { margin-right: 2px; color: #516482; font-size: .8rem; }
.rewrite-page :deep([data-rewrite-tone="first"]) { --tone: #a52238; --tone-bg: #fff0f2; --tone-outline: #e9a5af; }
.rewrite-page :deep([data-rewrite-tone="second"]) { --tone: #613298; --tone-bg: #f6efff; --tone-outline: #ceb7e9; }
.rewrite-page :deep([data-rewrite-tone="third"]) { --tone: #8a3d08; --tone-bg: #fff3e6; --tone-outline: #e6b77d; }
.rewrite-page :deep([data-rewrite-tone="repeated"]) { --tone: #841347; --tone-bg: #fcecf5; --tone-outline: #e4a5c4; }
.mark { display: inline-flex; width: fit-content; padding: 2px 6px; border: 1px solid var(--tone-outline); border-radius: 6px; color: var(--tone); background: var(--tone-bg); font-size: .75rem; font-weight: 680; }
.question-group { display: grid; gap: 8px; margin-bottom: 15px; }
.question-group h3 { display: flex; align-items: baseline; gap: 8px; margin: 0 0 1px; font-size: 1rem; font-weight: 740; }
.history-empty { padding: 16px; color: #516482; font-size: .9rem; }
.history-list { display: grid; gap: 8px; }
.history-round > summary { display: flex; min-height: 62px; align-items: center; gap: 8px; padding: 9px 12px; list-style: none; }
.history-round > summary::-webkit-details-marker { display: none; }
.history-round > summary:hover { border-radius: 13px; background: #f8faff; }
.history-title, .history-tally { display: grid; min-width: 0; gap: 1px; }
.history-title { flex: 1; }
.history-title span, .history-tally span { color: #516482; font-size: .77rem; }
.history-tally { text-align: right; }
.history-tally b { color: #365b89; font-size: .83rem; }
.history-arrow { width: 14px; height: 14px; flex: none; color: #536a8a; }
.history-round[open] .history-arrow { transform: rotate(180deg); }
.history-body { padding: 5px 12px 8px; border-top: 1px solid #e7edf6; color: #435a7e; font-size: .86rem; overflow-wrap: anywhere; }
.history-body > p { margin: 8px 0; }
.history-errors { display: grid; gap: 8px; margin: 6px 0 0; padding: 0; list-style: none; }
.history-errors li + li { padding-top: 8px; border-top: 1px solid #edf1f7; }
.history-mistake { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 6px; }
.history-excerpt mark { color: var(--tone); background: transparent; }
.history-errors p { margin: 3px 0 0; white-space: pre-wrap; }
.backup { margin-top: 15px; color: #516482; font-size: .82rem; }
.backup p { margin: 0; }
.backup div { display: flex; flex-wrap: wrap; gap: 0 13px; }
.text-button { font-size: .83rem; }
@media (max-width: 750px) {
  .rewrite-columns { grid-template-columns: minmax(0, 1fr); }
  .rewrite-hero { grid-template-columns: minmax(0, 1fr); gap: 13px; }
}
@media (max-width: 480px) {
  .nav-inner, .rewrite-shell { width: calc(100% - 26px); }
  .rewrite-shell { padding-top: 15px; padding-bottom: 42px; }
  .rewrite-hero { padding: 16px 13px; }
  .hero-controls { gap: 6px; }
  .hero-controls label { font-size: .8rem; }
}
</style>
