import { createRouter, createWebHashHistory, type RouteLocationRaw, type Router } from "vue-router";
import { ref } from "vue";

/**
 * GitHub Pages 是纯静态托管，不支持 SPA history 模式的任意路径 rewrite：
 *   - 用户直接访问 /postgraduate-exam-website/knowledge/os/mutex 会 404
 *   - 切到 createWebHashHistory，路由信息放在 # 之后（/#/knowledge/os/mutex），
 *     服务器只取 # 之前的路径请求 index.html，SPA 自解析 # 后内容，一切正常。
 */

/** 路由跳转中（含懒加载 chunk 下载）的全局状态，给顶部进度条用 */
export const isNavigating = ref(false)
const knowledgeLocationKey = '408-last-knowledge-location'

export function lastKnowledgeLocation(router: Router): RouteLocationRaw {
  try {
    const location = sessionStorage.getItem(knowledgeLocationKey)
    if (location?.startsWith('/knowledge/') && router.resolve(location).name === 'knowledge') return location
  } catch {
    // The textbook remains available when session storage is disabled.
  }
  return { name: 'knowledge' }
}

const router = createRouter({
  history: createWebHashHistory(),
  scrollBehavior: (to, from, savedPosition) => {
    if (savedPosition) return savedPosition
    if (to.name === 'knowledge' && (to.hash || to.query.block)) return undefined
    if (to.path === from.path) return undefined
    return { top: 0 }
  },
  routes: [
    {
      path: "/",
      name: "home",
      component: () => import("@/views/HomePage.vue"),
    },
    {
      path: "/search",
      name: "search",
      component: () => import("@/views/SearchPage.vue"),
    },
    {
      path: "/knowledge/:bookId?/:sectionId?",
      name: "knowledge",
      component: () => import("@/views/KnowledgePage.vue"),
    },
    {
      path: "/exams",
      name: "exams",
      component: () => import("@/views/ExamPage.vue"),
    },
    {
      path: "/exam-rewrite",
      name: "exam-rewrite",
      component: () => import("@/views/ExamRewritePage.vue"),
    },
  ],
});

router.beforeEach((to, from) => {
  isNavigating.value = to.name !== 'knowledge' || from.name !== 'knowledge'
})
router.afterEach((to, _from, failure) => {
  isNavigating.value = false
  if (!failure && to.name === 'knowledge' && to.params.sectionId) {
    try { sessionStorage.setItem(knowledgeLocationKey, to.fullPath) } catch { /* Optional navigation state. */ }
  }
})
router.onError(() => {
  isNavigating.value = false
})

export default router
