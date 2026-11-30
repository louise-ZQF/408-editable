import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import 'katex/dist/katex.min.css'
import './styles/main.css'

import { initializeWorkspace } from '@/editor/store'
import { inlineMode } from '@/editor/inline'

void initializeWorkspace(() => inlineMode.value).finally(() => createApp(App).use(router).mount('#app'))
