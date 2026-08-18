<script setup lang="ts">

import {useAppStore} from '../stores/app'
import Logo from '../components/ui/Logo.vue'
import Header from '../components/ui/header/Header.vue'
import Sidebar from '../components/ui/sidebar/Sidebar.vue'
import SidebarItem from '../components/ui/sidebar/SidebarItem.vue'
import router from '../router/index.ts'
import {computed} from 'vue'


const appStore = useAppStore();
const routes = computed(() => router.getRoutes());
</script>

<template>
    <div class="flex h-full">
        <Sidebar :collapsed="appStore.isSidebarCollapsed">
            <template #header="{collapsed}">
                <Logo :variant="collapsed ? 'compact' : 'default'" />
            </template>
            <template #default="{collapsed}">
                <nav class="flex flex-col gap-1 p-2">
                    <SidebarItem v-for="route in routes" :key="route.path" :to="route.path"
                        :icon="route.meta.icon" :label="route.meta.name ?? ''" :collapsed="collapsed" />
                </nav>
            </template>
        </Sidebar>

        <div class="flex min-w-0 flex-1 flex-col">
            <Header :collapsed="appStore.isSidebarCollapsed" @toggle="appStore.toggleSidebar()" />

            <main class="relative flex-1 overflow-auto">
                <div class="relative p-4">
                    <RouterView />
                </div>
            </main>
        </div>
    </div>
</template>
