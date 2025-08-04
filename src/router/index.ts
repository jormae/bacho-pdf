import {
  // @ts-ignore
  createRouter,
  createWebHistory,
  type RouteRecordRaw,
} from "vue-router";

const routes: RouteRecordRaw[] = [
  {
    path: "/",
    redirect: "/sign/:documentId",
  },
  // {
  //   path: "/documents",
  //   name: "DocumentList",
  //   component: () => import("../views/DocumentList.vue"),
  // },
  {
    path: "/sign/:id",
    name: "PdfSignerOnline",
    component: () => import("../components/PdfSignerOnline.vue"),
  },
  {
    path: "/upload",
    name: "PdfSigner",
    component: () => import("../components/PdfUpload.vue"),
  },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
});

export default router;
