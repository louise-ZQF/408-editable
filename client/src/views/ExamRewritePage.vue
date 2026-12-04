<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ArrowDown, ArrowLeft, CircleCheck, Document, Download, List, MoreFilled, Plus, Reading, Upload } from '@element-plus/icons-vue'
import { useRoute, useRouter } from 'vue-router'
import { lastKnowledgeLocation } from '@/router'
import { getExamManifest, getExamPaper } from '@/services/examRepository'
import RewritePicker from '@/components/exam-rewrite/RewritePicker.vue'
import RewriteNoteEditor from '@/components/exam-rewrite/RewriteNoteEditor.vue'
import RewriteNoteText from '@/components/exam-rewrite/RewriteNoteText.vue'
import RewriteQuestionCard from '@/components/exam-rewrite/RewriteQuestionCard.vue'
import RewriteRoundDialog from '@/components/exam-rewrite/RewriteRoundDialog.vue'
import RewriteSolutionPanel from '@/components/exam-rewrite/RewriteSolutionPanel.vue'
import { buildMistakeIndex, type MistakeLocation } from '@/components/exam-rewrite/mistakeIndex'
import {
  buildReview, gradingSource, loadRecords, mergeRecords, mistakeNote, mistakeTone, noteLimit, parseBackup, recordTimestamp, reviewQuestion,
  sampleMasteredChoices, sampleRounds, sampleYear, serializeRecords, storageKey, updateMistakeNote, updateRecords,
  type Mistake, type ReviewDisposition, type ReviewQuestion, type RewriteRecords, type RewriteRound, type RoundScope, type SaveMistakeNote,
} from '@/components/exam-rewrite/records'

const router = useRouter()
const route = useRoute()
const knowledgeLocation = lastKnowledgeLocation(router)
const years = ref<number[]>([])
const questions = ref<ReviewQuestion[]>([])
const records = ref<RewriteRecords>({ rounds: [], masteredChoices: [] })
const rounds = computed(() => records.value.rounds)
const changingQuestions = ref(new Set<number>())
const openedSolutions = ref(new Set<string>())
const loading = ref(true)
const loadError = ref('')
const feedback = ref('')
const storageError = ref('')
const saveError = ref('')
const demo = computed(() => route.query.demo === '1')
const saving = ref(false)
const importFile = ref<HTMLInputElement>()
const backupDialog = ref<HTMLDialogElement>()
const backupText = ref('')
const backupError = ref('')
const importingText = ref(false)
const toolsMenu = ref<HTMLDetailsElement>()
const nav = ref<HTMLElement>()
const navHeight = ref(0)
let navObserver: ResizeObserver | undefined
const activeSection = ref<'pending' | 'history' | 'progress' | 'topics'>('pending')
const closedBook = ref(false)
const topicSearch = ref('')
const targetLocation = ref<MistakeLocation>()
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
const byNumber = computed(() => new Map(questions.value.map((question) => [question.exam.number, question])))
const choiceNumbers = computed(() => new Set(questions.value.filter(({ exam }) => exam.questionType === 'choice').map(({ exam }) => exam.number)))
const dispositions = computed(() => demo.value ? sampleMasteredChoices : records.value.masteredChoices.filter((entry) => entry.year === year.value))
const review = computed(() => buildReview(yearRounds.value, choiceNumbers.value, dispositions.value))
const history = computed(() => [...review.value.history].reverse())
const mistakeIndex = computed(() => buildMistakeIndex(rounds.value))
const visibleTopics = computed(() => {
  const key = topicSearch.value.trim().toLocaleLowerCase()
  return mistakeIndex.value.filter(({ name }) => name.toLocaleLowerCase().includes(key))
})
const remainingChoices = computed(() => review.value.pending.filter(({ number }) => byNumber.value.get(number)?.exam.questionType === 'choice'))
const remainingEssays = computed(() => review.value.pending.filter(({ number }) => byNumber.value.get(number)?.exam.questionType !== 'choice'))
const choiceJumpNumbers = computed(() => remainingChoices.value.map(({ number }) => number))
const ready = computed(() => !loading.value && !loadError.value && questions.value.length > 0)
const progressLabels = {
  mastered: '已掌握', removed: '已移出', corrected: '已做对 · 待确认', pending: '待重刷', unrecorded: '无作答记录',
}
const questionProgress = computed(() => {
  const remaining = new Map(review.value.pending.map((mistake) => [mistake.number, mistake]))
  return questions.value.map(({ exam: { number } }) => {
    const attempt = review.value.attempts.get(number)
    const manual = review.value.completed.get(number)
    const pending = remaining.get(number)
    const status: keyof typeof progressLabels = manual ??
      (pending ? (pending.corrected ? 'corrected' : 'pending') : (attempt ? 'mastered' : 'unrecorded'))
    return { number, attempt, manual, status }
  })
})
const masteredCount = computed(() => questionProgress.value.filter(({ status }) => status === 'mastered').length)
const allCorrect = computed(() => ready.value && masteredCount.value === questions.value.length && review.value.pending.length === 0)
const dateFormatter = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })

function refreshStorage() {
  try {
    records.value = loadRecords()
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
watch([targetLocation, year, ready], openIndexedMistake, { flush: 'post' })
onMounted(() => {
  refreshStorage()
  void loadYears()
  window.addEventListener('storage', onStorage)
  const header = nav.value
  if (header) {
    const measure = () => { navHeight.value = Math.ceil(header.getBoundingClientRect().height) }
    measure()
    navObserver = new ResizeObserver(measure)
    navObserver.observe(header)
  }
})
onBeforeUnmount(() => {
  window.removeEventListener('storage', onStorage)
  navObserver?.disconnect()
})

function jumpToQuestion(number: number) {
  const target = document.getElementById(`rewrite-question-${number}`)
  if (!target) return
  target.focus({ preventScroll: true })
  target.scrollIntoView({ block: 'start' })
}

function selectIndexedMistake(location: MistakeLocation) {
  targetLocation.value = location
  if (location.year !== year.value) void router.replace({ query: { year: String(location.year) } })
}

async function openIndexedMistake() {
  const location = targetLocation.value
  if (!location || location.year !== year.value || !ready.value) return
  targetLocation.value = undefined
  const pending = review.value.pending.find(({ number }) => number === location.number)
  const visiblePart = pending && (!location.part || pending.parts.includes(location.part))
  activeSection.value = visiblePart ? 'pending' : 'history'
  await nextTick()
  if (visiblePart) {
    const part = location.part && document.getElementById(`rewrite-question-${location.number}`)
      ?.querySelector<HTMLElement>(`[data-question-part="${location.part}"]`)
    if (part) {
      if (!part.hasAttribute('tabindex')) part.tabIndex = -1
      part.focus({ preventScroll: true })
      part.scrollIntoView({ block: 'start' })
    } else jumpToQuestion(location.number)
    return
  }
  const target = document.getElementById(`history-${location.roundId}-${location.number}`)
  const details = target?.closest('details')
  if (details) details.open = true
  target?.focus({ preventScroll: true })
  target?.scrollIntoView({ block: 'start' })
}

function closeTools(restoreFocus = false) {
  if (!toolsMenu.value?.open) return
  toolsMenu.value.open = false
  if (restoreFocus) toolsMenu.value.querySelector('summary')?.focus()
}

function onToolsFocusout(event: FocusEvent) {
  if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) closeTools()
}

function selectYear(value: number) {
  if (value === year.value) return
  activeSection.value = 'pending'
  window.scrollTo({ top: 0 })
  feedback.value = ''
  void router.replace({ query: { year: String(value) } })
}

function toggleDemo(show: boolean) {
  activeSection.value = 'pending'
  window.scrollTo({ top: 0 })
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
    records.value = await updateRecords((current) => {
      const latest = current.rounds.filter((entry) => entry.year === session.year).at(-1)
      if (latest?.id !== session.base?.id || latest?.updatedAt !== session.base?.updatedAt) {
        throw new Error('这一年的记录在另一处有了更新。请关闭录入窗口，重新打开后再保存。')
      }
      const timestamp = recordTimestamp(current, session.year)
      const round: RewriteRound = {
        id: session.editing?.id ?? crypto.randomUUID(),
        year: session.year,
        date: session.editing?.date ?? timestamp,
        updatedAt: timestamp,
        scope,
        checked,
        mistakes,
        sourceUrl: session.editing?.sourceUrl,
      }
      return mergeRecords(current, { rounds: [round], masteredChoices: [] })
    })
    editor.value = undefined
    activeSection.value = 'pending'
    feedback.value = `已保存 ${session.year} 年第 ${session.roundNumber} 刷。`
  } catch (error) {
    saveError.value = error instanceof Error && error.message.startsWith('这一年') ? error.message : '写入失败。请检查浏览器存储空间后重试。'
  } finally {
    saving.value = false
  }
}

const saveMistakeNote: SaveMistakeNote = async (roundId, number, target, previous, draft) => {
  if (demo.value || storageError.value) throw new Error('当前无法写入刷题记录。')
  const text = draft.trim()
  if (text.length > noteLimit) throw new Error(`错因最多 ${noteLimit.toLocaleString('zh-CN')} 字。`)
  records.value = await updateRecords((current) => {
    const round = current.rounds.find(({ id }) => id === roundId)
    const mistake = round?.mistakes.find((entry) => entry.number === number)
    if (!round || !mistake || mistakeNote(mistake, target) !== previous) {
      throw new Error('这条错因有了更新。请先复制本次修改，再重新打开这条记录。')
    }
    const updatedAt = new Date(Math.max(Date.now(), Date.parse(round.updatedAt) + 1)).toISOString()
    return mergeRecords(current, {
      rounds: [{
        ...round,
        updatedAt,
        mistakes: round.mistakes.map((entry) => entry.number === number ? updateMistakeNote(entry, target, text) : entry),
      }],
      masteredChoices: [],
    })
  }).catch((error: unknown) => {
    if (error instanceof Error && error.message.startsWith('这条错因')) throw error
    throw new Error('错因保存失败。请检查浏览器存储空间后重试。')
  })
  feedback.value = `第 ${number} 题错因已保存。`
}

async function changeQuestionState(number: number, state: ReviewDisposition) {
  const currentYear = year.value
  const lastAttempt = yearRounds.value.filter((round) => round.checked.includes(number)).at(-1)
  const previous = dispositions.value.find((entry) => entry.number === number)
  if (demo.value || storageError.value || !currentYear || !lastAttempt || changingQuestions.value.has(number)) return
  changingQuestions.value.add(number)
  try {
    records.value = await updateRecords((current) => {
      const latest = current.rounds.filter((round) => round.year === currentYear && round.checked.includes(number)).at(-1)
      const currentAction = current.masteredChoices.find((entry) => entry.year === currentYear && entry.number === number)
      if (latest?.id !== lastAttempt.id || latest.updatedAt !== lastAttempt.updatedAt || currentAction?.at !== previous?.at) {
        throw new Error('这题的记录已更新，请确认当前状态后再操作。')
      }
      return mergeRecords(current, {
        rounds: [],
        masteredChoices: [{ year: currentYear, number, at: recordTimestamp(current, currentYear), state }],
      })
    })
    const result = state === 'pending' ? '已撤销手动标记' : state === 'mastered' ? '已掌握' : '已移出待重刷'
    feedback.value = `第 ${number} 题${result}。`
  } catch (error) {
    feedback.value = error instanceof Error && error.message.startsWith('这题') ? error.message : '题目状态保存失败，请重试。'
  } finally {
    changingQuestions.value.delete(number)
  }
}

function exportBackup() {
  const url = URL.createObjectURL(new Blob([serializeRecords(records.value)], { type: 'application/json' }))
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
  try {
    feedback.value = await mergeBackup(await file.text())
  } catch (error) {
    feedback.value = error instanceof Error && error.message.startsWith('备份写入失败')
      ? error.message : '无法导入该文件，请选择从真题重刷导出的 JSON 备份。'
  }
}

async function mergeBackup(source: string) {
  const incoming = parseBackup(source)
  try {
    records.value = await updateRecords((current) => mergeRecords(current, incoming))
    return `已合并备份中的 ${incoming.rounds.length} 轮记录。`
  } catch {
    throw new Error('备份写入失败，请检查浏览器存储空间后重试。')
  }
}

function openBackupText() {
  closeTools(true)
  backupText.value = ''
  backupError.value = ''
  backupDialog.value?.showModal()
}

async function restoreBackupText() {
  if (!backupText.value.trim() || importingText.value) return
  importingText.value = true
  backupError.value = ''
  try {
    feedback.value = await mergeBackup(backupText.value)
    backupDialog.value?.close()
    backupText.value = ''
  } catch (error) {
    backupError.value = error instanceof Error && error.message.startsWith('备份写入失败')
      ? error.message : '请粘贴完整的真题重刷 JSON 备份。'
  } finally {
    importingText.value = false
  }
}

function toggleHistorySolution(event: Event, key: string) {
  if ((event.currentTarget as HTMLDetailsElement).open) openedSolutions.value.add(key)
  else openedSolutions.value.delete(key)
}

function mistakeLabel(mistake: Mistake) {
  return byNumber.value.get(mistake.number)?.exam.questionType === 'comprehensive' ? '有错点' : '答错'
}
</script>

<template>
  <main class="rewrite-page" :style="navHeight ? { '--rewrite-question-scroll-margin': `${navHeight + 12}px` } : undefined">
    <header ref="nav" class="rewrite-nav" aria-label="真题重刷工具栏">
      <div class="nav-inner">
        <RouterLink :to="knowledgeLocation" class="knowledge-link" aria-label="返回知识点">
          <Reading aria-hidden="true" />知识点
        </RouterLink>
        <RewritePicker kind="year" :values="years" :selected="year" :disabled="!years.length" @select="selectYear" />
        <div class="nav-actions">
          <RewritePicker
            v-if="ready && activeSection === 'pending' && choiceJumpNumbers.length"
            kind="jump" :values="choiceJumpNumbers" @select="jumpToQuestion"
          />
          <button v-if="!demo" type="button" class="record-button" :disabled="!ready || !!storageError" @click="openEditor()">
            <Plus aria-hidden="true" />{{ yearRounds.length ? `记录第 ${yearRounds.length + 1} 刷` : '记录第一刷' }}
          </button>
          <button v-else type="button" class="record-button" @click="toggleDemo(false)">返回我的记录</button>
          <details ref="toolsMenu" class="rewrite-tools" @focusout="onToolsFocusout" @keydown.esc.stop.prevent="closeTools(true)">
            <summary class="nav-icon" aria-label="重刷工具" title="重刷工具"><MoreFilled aria-hidden="true" /></summary>
            <div class="tools-panel">
              <button v-if="!demo" type="button" :disabled="!rounds.length || !!storageError" @click="exportBackup(); closeTools(true)"><Download aria-hidden="true" />导出备份</button>
              <button v-if="!demo" type="button" :disabled="!!storageError" @click="importFile?.click(); closeTools(true)"><Upload aria-hidden="true" />导入备份</button>
              <button v-if="!demo" type="button" :disabled="!!storageError" @click="openBackupText"><Document aria-hidden="true" />粘贴备份</button>
              <button v-if="!demo && years.includes(sampleYear)" type="button" @click="toggleDemo(true); closeTools(true)"><List aria-hidden="true" />查看三刷示例</button>
              <RouterLink :to="{ name: 'exams', query: year ? { year } : {} }"><Document aria-hidden="true" />历年真题</RouterLink>
              <RouterLink to="/"><ArrowLeft aria-hidden="true" />返回 408 教材首页</RouterLink>
            </div>
          </details>
          <input ref="importFile" type="file" accept=".json,application/json" hidden @change="restoreBackup" />
        </div>
        <nav v-if="ready && activeSection === 'pending' && remainingEssays.length" class="essay-jumps" aria-label="跳到待重刷大题">
          <button
            v-for="{ number } in remainingEssays" :key="number" type="button"
            :aria-label="`跳到第 ${number} 题`" @click="jumpToQuestion(number)"
          >{{ number }}</button>
        </nav>
      </div>
      <progress v-if="ready" :value="masteredCount" :max="questions.length" aria-label="整卷已掌握题数" />
    </header>

    <div class="rewrite-shell">
      <header class="paper-heading">
        <h1>{{ year ? `${year} 年 408 真题重刷` : '408 真题重刷' }}</h1>
        <span v-if="ready && yearRounds.length" class="paper-progress">
          {{ allCorrect ? '整卷已掌握' : '已掌握' }} <strong>{{ masteredCount }} / {{ questions.length }}</strong> 题
        </span>
      </header>
      <div class="paper-switch" role="group" aria-label="重刷视图">
        <button type="button" :aria-pressed="activeSection === 'pending'" aria-controls="rewrite-pending" @click="activeSection = 'pending'">
          待重刷<span v-if="yearRounds.length && ready">{{ review.pending.length }}</span>
        </button>
        <button type="button" :aria-pressed="activeSection === 'history'" aria-controls="rewrite-history" @click="activeSection = 'history'">
          刷题记录<span v-if="history.length">{{ history.length }}</span>
        </button>
        <button v-if="ready" type="button" :aria-pressed="activeSection === 'progress'" aria-controls="rewrite-progress" @click="activeSection = 'progress'">
          做题进度
        </button>
        <button v-if="!demo" type="button" :aria-pressed="activeSection === 'topics'" aria-controls="rewrite-topics" @click="activeSection = 'topics'">错点索引</button>
        <button
          v-if="ready && activeSection === 'pending' && review.pending.length" type="button" class="closed-book-toggle"
          :aria-pressed="closedBook" @click="closedBook = !closedBook"
        >闭卷</button>
      </div>

      <p v-if="demo" class="notice">三刷示例 · 模拟记录</p>
      <p v-if="storageError" role="alert" class="notice error">{{ storageError }}</p>
      <p v-if="feedback" role="status" class="notice">{{ feedback }}</p>

      <section v-show="activeSection === 'pending'" id="rewrite-pending" aria-labelledby="pending-heading">
        <h2 id="pending-heading" class="sr-only">待重刷</h2>
        <div v-if="loading" class="quiet-state" role="status">正在加载真题…</div>
        <div v-else-if="loadError" class="quiet-state empty">
          <p role="alert">{{ loadError }}</p>
          <button class="text-button" type="button" @click="years.length ? loadPaper() : loadYears()">重试</button>
        </div>
        <p v-else-if="!yearRounds.length" class="quiet-state">这张卷还没有刷题记录。</p>
        <div v-else-if="!review.pending.length" class="quiet-state empty success">
          <CircleCheck v-if="allCorrect" aria-hidden="true" />
          <h3>{{ allCorrect ? '这张卷已经全部掌握' : '当前已记录的错题都已处理' }}</h3>
        </div>
        <template v-else>
          <div v-if="!closedBook" class="legend">
            <span class="legend-label">累计错次</span>
            <span v-for="(label, index) in ['错 1 次', '错 2 次', '错 3 次', '错 4 次及以上']" :key="label" class="mark" :data-rewrite-tone="mistakeTone(index + 1)">{{ label }}</span>
          </div>
          <div v-if="remainingChoices.length" class="question-group">
            <h3>选择题 <span>{{ remainingChoices.length }} 道</span></h3>
            <RewriteQuestionCard
              v-for="mistake in remainingChoices" :key="mistake.number" :mistake="mistake" :question="byNumber.get(mistake.number)"
              :attempts="review.byQuestion.get(mistake.number) ?? []" :progress="review.attempts.get(mistake.number)"
              choice :can-manage="!demo && !storageError" :changing="changingQuestions.has(mistake.number)"
              :save-note="!demo && !storageError ? saveMistakeNote : undefined"
              :closed-book="closedBook" @remove="changeQuestionState(mistake.number, 'mastered')"
            />
          </div>
          <div v-if="remainingEssays.length" class="question-group">
            <h3>大题 <span>{{ remainingEssays.length }} 道</span></h3>
            <RewriteQuestionCard
              v-for="mistake in remainingEssays" :key="mistake.number" :mistake="mistake" :question="byNumber.get(mistake.number)"
              :attempts="review.byQuestion.get(mistake.number) ?? []" :progress="review.attempts.get(mistake.number)"
              :can-manage="!demo && !storageError" :changing="changingQuestions.has(mistake.number)" :closed-book="closedBook"
              :save-note="!demo && !storageError ? saveMistakeNote : undefined"
              @master="changeQuestionState(mistake.number, 'mastered')" @remove="changeQuestionState(mistake.number, 'removed')"
            />
          </div>
        </template>
      </section>

      <section v-show="activeSection === 'history'" id="rewrite-history" aria-labelledby="history-heading">
        <h2 id="history-heading" class="sr-only">刷题记录</h2>
        <p v-if="!history.length" class="quiet-state">暂无刷题记录</p>
        <div v-else class="history-list">
          <details v-for="item in history" :key="item.round.id" class="history-round">
            <summary>
              <div class="history-title"><strong>第 {{ item.number }} 刷</strong><span>{{ item.round.scope === 'paper' ? '整卷' : '重刷错题' }} · {{ dateFormatter.format(new Date(item.round.date)) }}</span></div>
              <div class="history-tally"><b>{{ item.mistakes.length ? `错 ${item.mistakes.length} 道` : '本轮全对' }}</b><span v-if="item.fixed">改对 {{ item.fixed }} 道</span></div>
              <ArrowDown class="history-arrow" aria-hidden="true" />
            </summary>
            <div class="history-body">
              <ul v-if="item.mistakes.length" class="history-errors">
                <li v-for="mistake in item.mistakes" :id="`history-${item.round.id}-${mistake.number}`" :key="mistake.number" tabindex="-1">
                  <div class="history-mistake">
                    <strong>第 {{ mistake.number }} 题</strong>
                    <template v-if="mistake.parts.length">
                      <span v-for="part in mistake.parts" :key="part" class="mark" :data-rewrite-tone="mistakeTone(mistake.partTimes[part])">第 {{ part }} 问 · 错 {{ mistake.partTimes[part] }} 次</span>
                    </template>
                    <span v-else class="mark" :data-rewrite-tone="mistakeTone(mistake.times)">{{ mistakeLabel(mistake) }} · 错 {{ mistake.times }} 次</span>
                  </div>
                  <div v-for="excerpt in mistake.markedExcerpts" :key="`${excerpt.part}:${excerpt.text}`">
                    <p class="history-excerpt">
                      {{ excerpt.part ? `第 ${excerpt.part} 问原文` : '题干原文' }}
                      <mark :data-rewrite-tone="mistakeTone(excerpt.times)">「{{ excerpt.text }}」</mark>
                      · 错 {{ excerpt.times }} 次
                    </p>
                    <RewriteNoteText v-if="excerpt.note" :source="excerpt.note" />
                  </div>
                  <RewriteNoteText v-if="mistake.note" :source="mistake.note" />
                  <div v-for="entry in mistake.partNotes" :key="entry.part"><b>第 {{ entry.part }} 问</b> <RewriteNoteText :source="entry.text" /></div>
                  <RewriteNoteEditor
                    v-if="!demo && !storageError" :mistake="mistake" :round-id="item.round.id" :round-number="item.number" :save-note="saveMistakeNote"
                  />
                  <details
                    v-if="byNumber.has(mistake.number)" class="history-solution"
                    @toggle="toggleHistorySolution($event, `${item.round.id}:${mistake.number}`)"
                  >
                    <summary>错题讲解</summary>
                    <RewriteSolutionPanel
                      v-if="openedSolutions.has(`${item.round.id}:${mistake.number}`)"
                      :question="byNumber.get(mistake.number)" :mistake="mistake"
                    />
                  </details>
                </li>
              </ul>
              <p v-else>本轮批改的 {{ item.round.checked.length }} 道题全部做对。</p>
              <a v-if="gradingSource(item.round.sourceUrl)" :href="gradingSource(item.round.sourceUrl)" target="_blank" rel="noopener noreferrer" class="text-button grading-link">查看原批改</a>
              <button v-if="!demo && item.number === history.length" type="button" class="text-button" :disabled="!ready" @click="openEditor(item.round)">编辑本轮</button>
            </div>
          </details>
        </div>
      </section>

      <section v-if="ready" v-show="activeSection === 'progress'" id="rewrite-progress" aria-labelledby="progress-heading">
        <h2 id="progress-heading" class="sr-only">做题进度</h2>
        <table class="question-progress">
          <thead><tr><th scope="col">题号</th><th scope="col">作答记录</th><th scope="col">状态</th><th scope="col"><span class="sr-only">操作</span></th></tr></thead>
          <tbody>
            <tr v-for="entry in questionProgress" :key="entry.number">
              <th scope="row">第 {{ entry.number }} 题</th>
              <td v-if="entry.attempt">已做 {{ entry.attempt.count }} 次 <small>最近第 {{ entry.attempt.roundNumber }} 刷</small></td>
              <td v-else>—</td>
              <td :data-state="entry.status">{{ progressLabels[entry.status] }}</td>
              <td>
                <button v-if="entry.manual && !demo && !storageError" type="button" class="text-button"
                  :aria-label="`撤销第 ${entry.number} 题的手动标记`" :disabled="changingQuestions.has(entry.number)"
                  @click="changeQuestionState(entry.number, 'pending')">撤销</button>
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <section v-if="!demo" v-show="activeSection === 'topics'" id="rewrite-topics" aria-labelledby="topics-heading">
        <h2 id="topics-heading" class="sr-only">错点索引</h2>
        <p v-if="!mistakeIndex.length" class="quiet-state">还没有错点标签。录入时加一行「错点」即可归档。</p>
        <template v-else>
          <input v-model="topicSearch" type="search" class="topic-search" aria-label="搜索错点" placeholder="搜索错点">
          <p v-if="!visibleTopics.length" class="quiet-state">没有符合的错点。</p>
          <details v-for="group in visibleTopics" :key="group.name" class="topic-row">
            <summary>{{ group.name }} <span>{{ group.locations.length }} 处</span><ArrowDown aria-hidden="true" /></summary>
            <div class="topic-locations">
              <button
                v-for="location in group.locations" :key="`${location.year}:${location.number}:${location.part}`"
                type="button" @click="selectIndexedMistake(location)"
              >
                {{ location.year }} 年 · 第 {{ location.number }} 题<span v-if="location.part">（{{ location.part }}）</span>
                <span v-if="location.count > 1" class="topic-count">错 {{ location.count }} 次</span>
              </button>
            </div>
          </details>
        </template>
      </section>
    </div>

    <RewriteRoundDialog
      v-if="editor"
      :year="editor.year" :round-number="editor.roundNumber" :questions="editor.questions"
      :remaining="editor.remaining" :initial-scope="editor.initialScope" :editing="editor.editing"
      :saving="saving" :save-error="saveError" @save="saveRound" @close="editor = undefined"
    />
    <dialog ref="backupDialog" class="backup-dialog" aria-labelledby="backup-dialog-title" @close="backupText = ''">
      <form @submit.prevent="restoreBackupText">
        <h2 id="backup-dialog-title">粘贴备份</h2>
        <textarea v-model="backupText" rows="6" aria-label="备份 JSON" placeholder="粘贴从真题重刷导出的 JSON" @input="backupError = ''" />
        <p v-if="backupError" class="notice error" role="alert">{{ backupError }}</p>
        <div class="backup-actions">
          <button type="button" class="text-button" :disabled="importingText" @click="backupDialog?.close()">取消</button>
          <button type="submit" class="record-button" :disabled="importingText || !backupText.trim()">合并备份</button>
        </div>
      </form>
    </dialog>
  </main>
</template>

<style scoped>
.rewrite-page {
  --rewrite-ink: #212923;
  --rewrite-muted: #535e55;
  --rewrite-line: #dfe4dc;
  --rewrite-line-strong: #c8d2c7;
  --rewrite-surface: #f2f5ef;
  --rewrite-accent: #386452;
  --rewrite-accent-dark: #285140;
  --rewrite-tint: #e5eee5;
  min-height: 100vh;
  color: var(--rewrite-ink);
  background: #fff;
}
.rewrite-nav { position: sticky; top: 0; z-index: 30; background: white; box-shadow: 0 1px 0 var(--rewrite-line); }
.nav-inner { display: flex; align-items: center; gap: 6px; width: min(1190px, calc(100% - 32px)); min-height: 60px; margin: auto; }
.nav-actions { display: flex; align-items: center; gap: 6px; margin-left: auto; }
.essay-jumps { display: flex; align-items: center; gap: 3px; margin-inline-start: 3px; }
.essay-jumps button {
  min-width: 44px; min-height: 44px; padding-inline: 6px; border: 1px solid var(--rewrite-line);
  border-radius: 7px; color: var(--rewrite-accent-dark); background: var(--rewrite-surface);
  cursor: pointer; font-size: .86rem; font-weight: 650; font-variant-numeric: tabular-nums;
}
.essay-jumps button:hover { border-color: var(--rewrite-line-strong); background: var(--rewrite-tint); }
.essay-jumps button:focus-visible { outline: 2px solid var(--rewrite-accent); outline-offset: 1px; }
.nav-icon, .record-button {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 44px;
  border-radius: 7px; color: var(--rewrite-muted); white-space: nowrap;
}
.nav-icon { width: 44px; }
.knowledge-link {
  display: inline-flex; align-items: center; gap: 6px; flex: none; min-height: 44px; padding-inline: 10px;
  border-radius: 7px; color: var(--rewrite-accent-dark); background: var(--rewrite-surface); font-size: .86rem; font-weight: 670; white-space: nowrap;
}
.knowledge-link:hover { background: var(--rewrite-tint); }
.nav-icon:hover, .rewrite-tools[open] > summary { color: var(--rewrite-accent-dark); background: var(--rewrite-surface); }
.nav-inner svg, .tools-panel svg { width: 17px; height: 17px; flex: none; }
.record-button { border: 1px solid var(--rewrite-line-strong); padding: 0 11px; color: var(--rewrite-accent-dark); font-size: .86rem; font-weight: 670; }
.record-button:hover:enabled { border-color: var(--rewrite-accent); background: var(--rewrite-tint); }
.rewrite-tools { position: relative; }
.rewrite-tools summary, .history-round > summary { list-style: none; cursor: pointer; }
.rewrite-tools summary::-webkit-details-marker, .history-round > summary::-webkit-details-marker { display: none; }
.tools-panel {
  position: absolute; z-index: 2; top: calc(100% + 5px); right: 0; display: grid; width: 215px; gap: 2px; padding: 7px;
  border: 1px solid var(--rewrite-line); border-radius: 9px; background: white; box-shadow: 0 8px 25px #20322620;
}
.tools-panel button, .tools-panel a { display: flex; align-items: center; gap: 9px; min-height: 44px; padding: 0 9px; border-radius: 6px; color: var(--rewrite-ink); text-align: left; font-size: .87rem; }
.tools-panel button:hover:enabled, .tools-panel a:hover { background: var(--rewrite-surface); }
button { cursor: pointer; }
button:disabled { opacity: .45; cursor: default; }
button:focus-visible, a:focus-visible, summary:focus-visible { outline: 2px solid var(--rewrite-accent); outline-offset: 2px; }
progress { display: block; width: 100%; height: 3px; appearance: none; border: 0; color: var(--rewrite-accent-dark); background: var(--rewrite-line); }
progress::-webkit-progress-bar { background: var(--rewrite-line); }
progress::-webkit-progress-value { background: var(--rewrite-accent-dark); }
progress::-moz-progress-bar { background: var(--rewrite-accent-dark); }
.rewrite-shell { width: min(780px, calc(100% - 56px)); margin-inline: auto; padding: 24px 0 62px; }
.paper-heading { display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: 2px 16px; margin-bottom: 6px; }
.paper-heading h1 { margin: 0; font-size: clamp(1.22rem, 2.15vw, 1.52rem); line-height: 1.4; font-weight: 690; letter-spacing: -.025em; }
.paper-progress { color: var(--rewrite-muted); font-size: .82rem; white-space: nowrap; }
.paper-progress strong { color: var(--rewrite-accent-dark); font-variant-numeric: tabular-nums; font-weight: 650; }
.paper-switch { display: flex; gap: 19px; margin-bottom: 16px; border-bottom: 1px solid var(--rewrite-line); }
.paper-switch button { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; border-bottom: 2px solid transparent; color: var(--rewrite-muted); font-size: .9rem; }
.paper-switch button:hover, .paper-switch button[aria-pressed="true"] { color: var(--rewrite-accent-dark); }
.paper-switch button[aria-pressed="true"] { border-color: var(--rewrite-accent); font-weight: 680; }
.paper-switch span { font-size: .76rem; font-variant-numeric: tabular-nums; }
.paper-switch .closed-book-toggle { margin-inline-start: auto; padding-inline: 4px; }
.paper-switch .closed-book-toggle[aria-pressed="true"] { color: var(--rewrite-accent-dark); }
.notice { margin: 0 0 12px; color: var(--rewrite-muted); font-size: .84rem; }
.notice.error { color: #9e2336; }
.quiet-state { margin: 0; padding: 15px 0; color: var(--rewrite-muted); font-size: .91rem; }
.empty { display: flex; align-items: center; flex-wrap: wrap; gap: 9px; }
.empty p, .empty h3 { margin: 0; }
.success svg { width: 20px; height: 20px; color: var(--rewrite-accent); }
.success h3 { color: var(--rewrite-ink); font-size: .98rem; font-weight: 650; }
.legend { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 9px; margin-bottom: 15px; }
.legend-label { color: var(--rewrite-muted); font-size: .78rem; }
.rewrite-page :deep([data-rewrite-tone="first"]) { --tone: #a52238; --tone-bg: #fff0f2; --tone-outline: #e9a5af; }
.rewrite-page :deep([data-rewrite-tone="second"]) { --tone: #613298; --tone-bg: #f6efff; --tone-outline: #ceb7e9; }
.rewrite-page :deep([data-rewrite-tone="third"]) { --tone: #8a3d08; --tone-bg: #fff3e6; --tone-outline: #e6b77d; }
.rewrite-page :deep([data-rewrite-tone="repeated"]) { --tone: #841347; --tone-bg: #fcecf5; --tone-outline: #e4a5c4; }
.mark { display: inline; width: fit-content; color: var(--tone); font-size: .78rem; }
.question-group { display: grid; gap: 0; margin-bottom: 24px; }
.question-group h3 { display: flex; align-items: baseline; justify-content: space-between; margin: 0; padding-bottom: 6px; border-bottom: 1px solid var(--rewrite-line); color: var(--rewrite-muted); font-size: .88rem; font-weight: 650; }
.question-group h3 span { font-size: .77rem; font-weight: 400; }
.history-list { border-top: 1px solid var(--rewrite-line); }
.history-round { border-bottom: 1px solid var(--rewrite-line); }
.history-round > summary { display: grid; grid-template-columns: minmax(0, 1fr) auto 16px; align-items: center; gap: 13px; min-height: 62px; padding: 8px 0; }
.history-title, .history-tally { display: grid; gap: 2px; min-width: 0; }
.history-title strong { font-size: .93rem; font-weight: 650; }
.history-title span, .history-tally span { color: var(--rewrite-muted); font-size: .79rem; }
.history-tally { text-align: right; }
.history-tally b { color: var(--rewrite-accent-dark); font-size: .85rem; font-weight: 650; }
.history-arrow { width: 15px; height: 15px; color: var(--rewrite-muted); }
.history-round[open] .history-arrow { transform: rotate(180deg); }
.history-body { padding: 0 0 10px 15px; color: var(--rewrite-muted); font-size: .89rem; }
.history-body > p { margin: 2px 0 8px; }
.history-errors { display: grid; gap: 7px; margin: 0 0 8px; padding: 0; list-style: none; }
.history-errors li { padding-left: 11px; border-left: 2px solid var(--rewrite-line); }
.history-errors li { scroll-margin-top: var(--rewrite-question-scroll-margin, 81px); }
.history-mistake { display: flex; flex-wrap: wrap; align-items: baseline; gap: 3px 9px; color: var(--rewrite-ink); }
.history-solution summary { display: list-item; width: fit-content; min-height: 44px; padding: 10px 2px; color: var(--rewrite-accent-dark); cursor: pointer; }
.history-solution[open] { padding-bottom: 6px; }
.history-excerpt mark { color: var(--tone); background: transparent; }
.history-errors p { margin: 3px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.text-button { display: inline-flex; align-items: center; min-height: 44px; color: var(--rewrite-accent-dark); font-size: .85rem; font-weight: 650; }
.text-button:hover:enabled { text-decoration: underline; text-underline-offset: 3px; }
.question-progress { width: 100%; border-collapse: collapse; text-align: left; font-size: .9rem; }
.question-progress th, .question-progress td { height: 48px; padding: 4px 8px; border-bottom: 1px solid var(--rewrite-line); }
.question-progress th { font-weight: 600; }
.question-progress thead, .question-progress small, .question-progress [data-state="removed"], .question-progress [data-state="unrecorded"] { color: var(--rewrite-muted); }
.question-progress small { display: block; font-size: .76rem; }
.question-progress [data-state="mastered"] { color: var(--rewrite-accent-dark); }
.question-progress td:last-child { width: 1%; white-space: nowrap; }
.grading-link { margin-inline-end: 16px; text-decoration: underline; text-underline-offset: 3px; }
.topic-search { width: min(100%, 20rem); min-height: 44px; margin-bottom: 12px; padding-inline: 10px; border: 1px solid var(--rewrite-line-strong); border-radius: 7px; }
.topic-row { border-bottom: 1px solid var(--rewrite-line); }
.topic-row > summary { display: flex; align-items: center; gap: 10px; min-height: 49px; list-style: none; cursor: pointer; font-weight: 650; }
.topic-row > summary::-webkit-details-marker { display: none; }
.topic-row > summary span { margin-inline-start: auto; color: var(--rewrite-muted); font-size: .8rem; font-weight: 400; }
.topic-row > summary svg { width: 15px; height: 15px; color: var(--rewrite-muted); }
.topic-row[open] > summary svg { transform: rotate(180deg); }
.topic-locations { display: flex; flex-wrap: wrap; gap: 5px; padding-bottom: 10px; }
.topic-locations button { min-height: 44px; padding: 0 9px; border: 1px solid var(--rewrite-line); border-radius: 7px; color: var(--rewrite-accent-dark); font-size: .84rem; cursor: pointer; }
.topic-locations button:hover { background: var(--rewrite-surface); }
.topic-count { padding-inline-start: 5px; color: var(--rewrite-muted); font-size: .76rem; }
.backup-dialog { width: min(28rem, calc(100% - 24px)); margin: auto; padding: 18px; border: 1px solid var(--rewrite-line); border-radius: 10px; color: var(--rewrite-ink); background: white; }
.backup-dialog::backdrop { background: #20322655; }
.backup-dialog h2 { margin: 0 0 12px; font-size: 1rem; font-weight: 650; }
.backup-dialog textarea { display: block; width: 100%; margin-bottom: 8px; padding: 8px; border: 1px solid var(--rewrite-line-strong); border-radius: 5px; resize: vertical; }
.backup-actions { display: flex; justify-content: flex-end; gap: 14px; }
@media (max-width: 800px) {
  .nav-inner { flex-wrap: wrap; }
  .essay-jumps { flex: 0 0 100%; margin: 0 0 5px; }
  .essay-jumps button { flex: 0 1 44px; min-width: 0; }
}
@media (max-width: 600px) {
  .nav-inner { width: calc(100% - 14px); min-height: 54px; gap: 2px; }
  .nav-actions { gap: 3px; }
  .knowledge-link { gap: 4px; padding-inline: 5px; font-size: .8rem; }
  .essay-jumps { gap: 2px; }
  .record-button { gap: 4px; padding-inline: 5px; font-size: .8rem; }
  .record-button svg { width: 15px; height: 15px; }
  .rewrite-shell { width: calc(100% - 24px); padding-top: 16px; }
  .paper-switch { gap: clamp(6px, 2.5vw, 19px); margin-bottom: 12px; }
}
</style>
