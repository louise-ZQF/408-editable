<script setup lang="ts">
import { computed } from 'vue'
import { knowledgeBooks } from '@/content/knowledge-tree'
import { examFrequencyPeriod } from '@/content/examFrequency'

// 首页固定入口依据 2017–2026 年站内题号关联，同一主题按年份去重。
const groups = [
  {
    name: '计算机组成原理',
    book: 'computer-organization',
    topics: [
      { title: 'Cache 映射、替换与命中', section: 'co-section-cache', block: 'kb-co-cache-mapping-1', years: 9 },
      { title: '流水线 CPI、时序与冒险', section: 'co-section-pipeline', block: 'kb-co-pipeline-2-1', years: 7 },
      { title: '中断响应与处理流程', section: 'co-section-io', block: 'kb-co-interrupt-2-1', years: 4 },
    ],
  },
  {
    name: '操作系统',
    book: 'operating-systems',
    topics: [
      { title: 'CPU 调度及指标', section: 'os-section-schedule', block: 'kb-os-schedule-2-1', years: 10 },
      { title: '页表、TLB 与地址转换', section: 'os-section-virtual-memory', block: 'kb-co-vm-tlb-pagefault-reminder', years: 9 },
      { title: 'PV 与经典同步', section: 'os-section-sync', block: 'kb-os-sync-2-1', years: 8 },
    ],
  },
  {
    name: '计算机网络',
    book: 'computer-network',
    topics: [
      { title: 'CIDR、子网划分与聚合', section: 'section-ip', block: 'kb-subnet-cidr-1', years: 8 },
      { title: '介质访问与 CSMA', section: 'section-access-control', block: 'kb-csma-contention-1', years: 8 },
      { title: 'TCP 流量与拥塞控制', section: 'section-tcp', block: 'kb-tcp-fc-alg-1', years: 6 },
    ],
  },
]
const visibleGroups = computed(() => groups.map(group => {
  const sections = new Set(knowledgeBooks.find(book => book.id === group.book)?.chapters.flatMap(chapter => chapter.sections.map(section => section.id)))
  return { ...group, topics: group.topics.filter(topic => sections.has(topic.section)) }
}).filter(group => group.topics.length))
</script>

<template>
  <section v-if="visibleGroups.length" class="mt-7 sm:mt-9" aria-labelledby="frequent-topics-heading">
    <header class="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h2 id="frequent-topics-heading" class="m-0 text-xl font-bold tracking-tight">重点考频榜</h2>
      <span class="text-xs text-slate-600">{{ examFrequencyPeriod }} 站内关联真题 · 各科选列 3 项，按出现年份数排列</span>
    </header>
    <div class="grid gap-x-5 gap-y-4 sm:grid-cols-3">
      <section v-for="group in visibleGroups" :key="group.book" class="min-w-0">
        <h3 class="mb-1 text-sm font-semibold text-[#344765]">{{ group.name }}</h3>
        <ul class="m-0 list-none divide-y divide-[#e9edf3] p-0">
          <li v-for="topic in group.topics" :key="topic.block">
            <RouterLink
              :to="{ name: 'knowledge', params: { bookId: group.book, sectionId: topic.section }, query: { block: topic.block } }"
              class="flex min-h-11 items-center justify-between gap-2 rounded px-1 text-sm text-[#25456f] hover:bg-[#f3f6fb] focus-visible:outline-2 focus-visible:outline-[#2855bf]"
            >
              <span class="min-w-0 break-words">{{ topic.title }}</span>
              <span class="shrink-0 text-xs tabular-nums text-slate-600">{{ topic.years }} 年</span>
            </RouterLink>
          </li>
        </ul>
      </section>
    </div>
  </section>
</template>
