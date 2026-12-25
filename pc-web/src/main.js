import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import './assets/styles/main.css'
import './assets/styles/components.css'
import './assets/darkroom-palette.css'
import './assets/darkroom-theme.css'
import './assets/darkroom-bridge.css'

const app = createApp(App)
app.use(createPinia())
app.use(router)
app.mount('#app')
