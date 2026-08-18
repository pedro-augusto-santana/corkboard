import { FolderKanban, Home, Library, Presentation } from '@lucide/vue'
import type { Component } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'

declare module 'vue-router' {
  interface RouteMeta {
    name?: string
    icon?: Component
  }
}

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      name: 'home',
      meta: {
        name: "Home",
        icon: Home
      },
      component: () => import('../features/home/pages/HomePage.vue'),
    },
    {
        path: '/collections',
        name: 'collections',
        component: () => import('../features/collections/pages/CollectionsPage.vue'),
        meta: {
            name: 'Collections',
            icon: FolderKanban
        }
    },
    {
      path: '/boards',
      name: 'board',
      meta: {
        name: "Boards",
        icon: Presentation
      },
      component: () => import('../features/boards/pages/BoardsPage.vue'),
    },
    {
      path: '/library',
      name: 'library',
      meta: {
        name: 'Library',
        icon: Library
      },

      component: () => import('../features/library/pages/LibraryPage.vue')
    }
  ],
})

export default router
