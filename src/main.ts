import { createApp } from "vue";
import { createRouter, createWebHistory } from "vue-router";
import App from "./App.vue";
import HomeView from "./pages/HomeView.vue";
import WorldlinesView from "./pages/WorldlinesView.vue";
import FutureSelfView from "./pages/FutureSelfView.vue";
import "./styles.css";

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", component: HomeView, meta: { title: "LifeGo — 選ばなかった人生を、AIで体験する。" } },
    { path: "/worldlines", component: WorldlinesView, meta: { title: "3つの世界線 — LifeGo" } },
    { path: "/future/:id", component: FutureSelfView, meta: { title: "未来の自分と話す — LifeGo" } },
  ],
  scrollBehavior: () => ({ top: 0 }),
});

router.afterEach((to) => {
  document.title = String(to.meta.title ?? "LifeGo");
});

createApp(App).use(router).mount("#app");
