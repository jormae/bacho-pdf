// src/main.js
import { createApp } from "vue";
import App from "./App.vue";
import router from "./router"; // 1. Import the router

const app = createApp(App);

app.use(router); // 2. This is the crucial step!

app.mount("#app");
