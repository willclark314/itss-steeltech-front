<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { MenuInstance } from 'element-plus'
import UserMenu from '@/components/UserMenu.vue'
import LayoutTabs from '@/components/LayoutTabs.vue'
import {
  APP_PAGES,
  APP_SYSTEMS,
  DEV_APP_PAGES,
  resolveSystemIdFromPath,
  type AppPageDefinition,
  type AppSystemId,
} from '@/models/navigation/appNavigation'
import { getUser, isAdminUser } from '@/utils/auth'
import {
  buildOrderedAccessiblePages,
  buildSideMenuItems,
  getNavigationOrderRef,
  loadNavigationOrder,
  sortSystemsByNavigationOrder,
  type SideMenuItem,
} from '@/utils/navigationOrder'
import { filterAccessiblePages } from '@/utils/permission'

const route = useRoute()
const router = useRouter()
const navigationOrder = getNavigationOrderRef()

const isCollapsed = ref(false)
const isMobileLayout = ref(false)
const mobileDrawerOpen = ref(false)
const MENU_ICON_WIDTH = 20
const MENU_SIDE_PADDING = 16
const MOBILE_BREAKPOINT = 768
const collapsedAsideWidth = MENU_ICON_WIDTH + MENU_SIDE_PADDING * 2
const asideWidth = computed(() => {
  if (isMobileLayout.value) return '0px'
  return isCollapsed.value ? `${collapsedAsideWidth}px` : '220px'
})
const logoBarWidth = computed(() => {
  if (isMobileLayout.value) return `${collapsedAsideWidth}px`
  return asideWidth.value
})

function syncMobileLayout() {
  const next = window.innerWidth <= MOBILE_BREAKPOINT
  const wasMobile = isMobileLayout.value
  isMobileLayout.value = next
  if (next) {
    isCollapsed.value = true
  } else if (wasMobile) {
    mobileDrawerOpen.value = false
  }
}

const isDev = import.meta.env.DEV
const currentUser = computed(() => getUser())

const accessiblePages = computed<AppPageDefinition[]>(() => {
  const pages = filterAccessiblePages(APP_PAGES, currentUser.value)
  const devPages =
    isDev && isAdminUser(currentUser.value) ? DEV_APP_PAGES : []
  void navigationOrder.value
  return buildOrderedAccessiblePages(pages, devPages)
})

const systems = computed(() => {
  const accessibleSystemIds = new Set(accessiblePages.value.map((page) => page.systemId))
  const list = sortSystemsByNavigationOrder(
    APP_SYSTEMS.filter((system) => accessibleSystemIds.has(system.id)),
  )
  if (isDev && isAdminUser(currentUser.value) && accessibleSystemIds.has('development')) {
    list.push({ id: 'development', name: '开发' })
  }
  return list
})

const activeSystem = ref<AppSystemId>(resolveSystemIdFromPath(route.path))

const activeSystemName = computed(
  () => systems.value.find((system) => system.id === activeSystem.value)?.name ?? '系统',
)

const menuItems = computed<SideMenuItem[]>(() =>
  buildSideMenuItems(activeSystem.value, accessiblePages.value, navigationOrder.value),
)

const activeMenu = computed(() => route.path)

const sideMenuRef = ref<MenuInstance>()
const mobileMenuRef = ref<MenuInstance>()

const openedMenus = computed(() =>
  menuItems.value
    .filter((item): item is Extract<SideMenuItem, { type: 'group' }> => item.type === 'group')
    .filter((group) => group.children.some((child) => child.path === activeMenu.value))
    .map((group) => `group:${group.id}`),
)

async function ensureActiveGroupsOpen() {
  await nextTick()
  for (const index of openedMenus.value) {
    sideMenuRef.value?.open(index)
    mobileMenuRef.value?.open(index)
  }
}

watch(
  () => route.path,
  (path) => {
    activeSystem.value = resolveSystemIdFromPath(path)
    void ensureActiveGroupsOpen()
  },
)

watch(activeSystem, () => {
  void ensureActiveGroupsOpen()
})

watch(systems, (nextSystems) => {
  if (!nextSystems.some((system) => system.id === activeSystem.value)) {
    activeSystem.value = nextSystems[0]?.id ?? 'portal'
  }
})

function selectSystem(systemId: AppSystemId) {
  activeSystem.value = systemId
  if (isMobileLayout.value) {
    mobileDrawerOpen.value = true
  }
}

function toggleSidebar() {
  isCollapsed.value = !isCollapsed.value
}

function handleLogoClick() {
  if (isMobileLayout.value) {
    mobileDrawerOpen.value = !mobileDrawerOpen.value
    return
  }
  void router.push('/home')
}

function goHomeFromDrawer() {
  mobileDrawerOpen.value = false
  void router.push('/home')
}

function navigateFromDrawer(path: string) {
  mobileDrawerOpen.value = false
  void router.push(path)
}

onMounted(() => {
  syncMobileLayout()
  window.addEventListener('resize', syncMobileLayout)
  void loadNavigationOrder()
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', syncMobileLayout)
})
</script>

<template>
  <div class="layout-root" :class="{ 'is-mobile': isMobileLayout }">
    <div class="layout-top">
      <div
        class="logo"
        :class="{
          'is-collapsed': isCollapsed || isMobileLayout,
          'is-mobile': isMobileLayout,
          'is-drawer-open': mobileDrawerOpen,
        }"
        :style="{ width: logoBarWidth }"
      >
        <div
          class="logo-brand"
          :title="isMobileLayout ? '打开侧边栏' : '返回首页'"
          @click="handleLogoClick"
        >
          <img src="/logo-icon.svg" alt="ITSS" class="logo-icon" />
          <span v-if="!isCollapsed && !isMobileLayout" class="logo-text">Steel Tech</span>
        </div>
        <el-button
          v-if="!isMobileLayout"
          class="collapse-btn"
          link
          @click.stop="toggleSidebar"
        >
          <el-icon :size="isCollapsed ? 14 : 16">
            <Expand v-if="isCollapsed" />
            <Fold v-else />
          </el-icon>
        </el-button>
      </div>
      <div class="system-bar">
        <div v-if="!isMobileLayout" class="system-list">
          <button
            v-for="system in systems"
            :key="system.id"
            type="button"
            class="system-item"
            :class="{ 'is-active': activeSystem === system.id }"
            @click="selectSystem(system.id)"
          >
            {{ system.name }}
          </button>
        </div>
        <el-dropdown
          v-else
          class="system-dropdown"
          trigger="click"
          @command="selectSystem"
        >
          <button type="button" class="system-dropdown__trigger">
            <span class="system-dropdown__label">{{ activeSystemName }}</span>
            <el-icon class="system-dropdown__arrow"><ArrowDown /></el-icon>
          </button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item
                v-for="system in systems"
                :key="system.id"
                :command="system.id"
                :class="{ 'is-active-system': activeSystem === system.id }"
              >
                {{ system.name }}
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <UserMenu />
      </div>
    </div>

    <el-container class="layout-container">
      <el-aside
        v-show="!isMobileLayout"
        :width="asideWidth"
        class="layout-aside"
      >
        <el-menu
          :key="activeSystem"
          ref="sideMenuRef"
          class="side-menu"
          :default-active="activeMenu"
          :default-openeds="openedMenus"
          router
          :collapse="isCollapsed"
          :collapse-transition="false"
          background-color="#001529"
          text-color="#ffffffa6"
          active-text-color="#fff"
        >
          <template v-for="item in menuItems" :key="item.type === 'page' ? item.path : item.id">
            <el-menu-item v-if="item.type === 'page'" :index="item.path">
              <el-icon><component :is="item.icon" /></el-icon>
              <template #title>{{ item.title }}</template>
            </el-menu-item>
            <el-sub-menu v-else :index="`group:${item.id}`">
              <template #title>
                <el-icon><Folder /></el-icon>
                <span>{{ item.title }}</span>
              </template>
              <el-menu-item
                v-for="child in item.children"
                :key="child.path"
                :index="child.path"
              >
                <el-icon><component :is="child.icon" /></el-icon>
                <template #title>{{ child.title }}</template>
              </el-menu-item>
            </el-sub-menu>
          </template>
        </el-menu>
      </el-aside>

      <el-container class="layout-body">
        <div v-if="!isMobileLayout" class="layout-tabs-bar">
          <LayoutTabs />
        </div>
        <el-main class="layout-main">
          <router-view v-slot="{ Component, route: currentRoute }">
            <keep-alive :max="20">
              <component :is="Component" v-if="Component" :key="currentRoute.path" />
            </keep-alive>
          </router-view>
        </el-main>
      </el-container>
    </el-container>

    <el-drawer
      v-model="mobileDrawerOpen"
      direction="ltr"
      size="260px"
      :with-header="false"
      class="mobile-side-drawer"
      append-to-body
    >
      <div class="mobile-drawer">
        <div class="mobile-drawer__brand" @click="goHomeFromDrawer">
          <img src="/logo-icon.svg" alt="ITSS" class="mobile-drawer__logo" />
          <div class="mobile-drawer__brand-text">
            <span class="mobile-drawer__title">Steel Tech</span>
            <span class="mobile-drawer__system">{{ activeSystemName }}</span>
          </div>
        </div>
        <el-menu
          :key="`mobile-${activeSystem}`"
          ref="mobileMenuRef"
          class="mobile-drawer__menu"
          :default-active="activeMenu"
          :default-openeds="openedMenus"
          background-color="#001529"
          text-color="#ffffffa6"
          active-text-color="#fff"
          @select="navigateFromDrawer"
        >
          <template v-for="item in menuItems" :key="item.type === 'page' ? item.path : item.id">
            <el-menu-item v-if="item.type === 'page'" :index="item.path">
              <el-icon><component :is="item.icon" /></el-icon>
              <span>{{ item.title }}</span>
            </el-menu-item>
            <el-sub-menu v-else :index="`group:${item.id}`">
              <template #title>
                <el-icon><Folder /></el-icon>
                <span>{{ item.title }}</span>
              </template>
              <el-menu-item
                v-for="child in item.children"
                :key="child.path"
                :index="child.path"
              >
                <el-icon><component :is="child.icon" /></el-icon>
                <span>{{ child.title }}</span>
              </el-menu-item>
            </el-sub-menu>
          </template>
        </el-menu>
      </div>
    </el-drawer>
  </div>
</template>

<style scoped>
.layout-root {
  --layout-top-height: 48px;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.layout-top {
  display: flex;
  height: var(--layout-top-height);
  flex-shrink: 0;
}

.system-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex: 1;
  min-width: 0;
  height: var(--layout-top-height);
  padding: 0 12px;
  background: #002140;
  border-bottom: 1px solid #ffffff1a;
}

.system-list {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  flex: 1;
  overflow-x: auto;
}

.system-item {
  height: var(--layout-top-height);
  padding: 0 12px;
  border: none;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: #ffffffa6;
  font-size: 13px;
  cursor: pointer;
  white-space: nowrap;
  transition: color 0.2s, background-color 0.2s, border-color 0.2s;
}

.system-item:hover {
  color: #fff;
  background: rgba(255, 255, 255, 0.06);
}

.system-item.is-active {
  color: #fff;
  background: rgba(255, 255, 255, 0.1);
  border-bottom-color: #1890ff;
}

.layout-container {
  flex: 1;
  min-height: 0;
}

.layout-aside {
  background-color: #001529;
  overflow: hidden;
  transition: width 0.25s ease;
  flex-shrink: 0;
}

.layout-aside :deep(.el-menu) {
  border-right: none;
  --el-menu-item-height: 40px;
  --el-menu-sub-item-height: 40px;
  --el-menu-base-level-padding: 16px;
  --el-menu-icon-width: 20px;
}

.layout-aside :deep(.el-menu--collapse) {
  width: 100% !important;
}

/* 间距加在顶层条目容器上，避免子菜单项 margin 干扰展开/折叠高度动画 */
.layout-aside :deep(.el-menu > .el-menu-item),
.layout-aside :deep(.el-menu > .el-sub-menu) {
  margin: 4px 8px;
}

.layout-aside :deep(.el-menu-item),
.layout-aside :deep(.el-sub-menu__title) {
  position: relative;
  font-size: 13px;
  margin: 0;
  border-radius: 4px;
  transition: color 0.2s, background-color 0.2s;
}

.layout-aside :deep(.el-menu-item .el-icon),
.layout-aside :deep(.el-sub-menu__title .el-icon) {
  font-size: 16px;
}

.layout-aside :deep(.el-menu-item:hover),
.layout-aside :deep(.el-sub-menu__title:hover) {
  color: #fff !important;
  background-color: rgba(255, 255, 255, 0.08) !important;
}

.layout-aside :deep(.el-menu-item.is-active) {
  color: #fff !important;
  background-color: #1890ff !important;
}

.layout-aside :deep(.el-menu-item.is-active::before) {
  content: '';
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  width: 3px;
  height: 20px;
  border-radius: 0 2px 2px 0;
  background-color: #fff;
}

.layout-aside :deep(.el-sub-menu .el-menu.el-menu--inline) {
  padding: 0;
  background: transparent !important;
  /* 避免折叠动画末尾因子项 margin/padding 造成高度回弹 */
  overflow: hidden;
}

.layout-aside :deep(.el-sub-menu .el-menu .el-menu-item) {
  min-width: auto;
  margin: 0;
  padding-left: 44px !important;
  border-radius: 4px;
}

.layout-aside :deep(.el-menu--collapse > .el-menu-item),
.layout-aside :deep(.el-menu--collapse > .el-sub-menu) {
  margin: 4px 0;
}

.layout-aside :deep(.el-menu--collapse .el-menu-item),
.layout-aside :deep(.el-menu--collapse .el-sub-menu__title) {
  margin: 0;
  padding: 0 !important;
  justify-content: center;
}

.layout-aside :deep(.el-menu--collapse .el-menu-item .el-menu-tooltip__trigger),
.layout-aside :deep(.el-menu--collapse .el-sub-menu__title) {
  width: 100%;
  padding: 0 var(--el-menu-base-level-padding) !important;
  justify-content: center;
  box-sizing: border-box;
}

.layout-aside :deep(.el-menu--collapse .el-menu-item .el-icon),
.layout-aside :deep(.el-menu--collapse .el-sub-menu__title .el-icon) {
  margin: 0;
}

.layout-aside :deep(.el-menu--collapse .el-menu-item.is-active::before) {
  display: none;
}

.logo {
  height: var(--layout-top-height);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  padding: 0 6px 0 10px;
  background-color: #001529;
  color: #fff;
  border-bottom: 1px solid #ffffff1a;
  overflow: hidden;
  flex-shrink: 0;
  transition: width 0.25s ease;
  box-sizing: border-box;
}

.logo-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1;
  overflow: hidden;
  cursor: pointer;
}

.logo-brand:hover {
  opacity: 0.9;
}

.logo.is-collapsed {
  justify-content: center;
  gap: 2px;
  padding: 0 4px;
}

.logo.is-collapsed .logo-brand {
  flex: 0;
}

.logo-icon {
  display: block;
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  object-fit: contain;
  transition: width 0.25s ease, height 0.25s ease;
}

.logo.is-collapsed .logo-icon {
  width: 20px;
  height: 20px;
}

.logo-text {
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
}

.layout-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.layout-tabs-bar {
  flex-shrink: 0;
  background: var(--app-tabs-bar-bg);
  border-bottom: 1px solid var(--app-tabs-bar-border);
  box-shadow: var(--app-tabs-bar-shadow);
}

.layout-main {
  flex: 1;
  min-height: 0;
  background: var(--app-content-bg);
  --el-main-padding: 0;
  padding: 20px 20px 10px;
}

.collapse-btn {
  flex-shrink: 0;
  width: 24px;
  height: 24px;
  padding: 0;
  color: #ffffffa6;
}

.logo.is-collapsed .collapse-btn {
  width: 20px;
  height: 20px;
}

.collapse-btn:hover {
  color: #fff;
}

.system-dropdown {
  min-width: 0;
  flex: 1;
}

.system-dropdown__trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  height: 32px;
  padding: 0 10px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.06);
  color: #fff;
  font-size: 13px;
  cursor: pointer;
}

.system-dropdown__label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.system-dropdown__arrow {
  flex-shrink: 0;
  font-size: 12px;
  color: #ffffffa6;
}

.mobile-drawer {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: #001529;
}

.mobile-drawer__brand {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
  padding: 16px 16px 14px;
  border-bottom: 1px solid #ffffff1a;
  cursor: pointer;
}

.mobile-drawer__logo {
  width: 28px;
  height: 28px;
  flex-shrink: 0;
}

.mobile-drawer__brand-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.mobile-drawer__title {
  font-size: 14px;
  font-weight: 600;
  color: #fff;
  line-height: 1.3;
}

.mobile-drawer__system {
  font-size: 12px;
  color: #ffffffa6;
  line-height: 1.3;
}

.mobile-drawer__menu {
  flex: 1;
  border-right: none;
  overflow-y: auto;
}

.mobile-drawer__menu :deep(.el-menu > .el-menu-item),
.mobile-drawer__menu :deep(.el-menu > .el-sub-menu) {
  margin: 4px 8px;
}

.mobile-drawer__menu :deep(.el-menu-item),
.mobile-drawer__menu :deep(.el-sub-menu__title) {
  height: 44px;
  margin: 0;
  border-radius: 4px;
  font-size: 13px;
}

.mobile-drawer__menu :deep(.el-menu-item.is-active) {
  background-color: #1890ff !important;
  color: #fff !important;
}

.mobile-drawer__menu :deep(.el-sub-menu .el-menu.el-menu--inline) {
  padding: 0;
  background: transparent !important;
  overflow: hidden;
}

.mobile-drawer__menu :deep(.el-sub-menu .el-menu-item) {
  min-width: auto;
  margin: 0;
  padding-left: 44px !important;
}

@media (max-width: 768px) {
  /* 移动端：标志并入顶栏，避免单独黑块，并保证图标可见 */
  .layout-root.is-mobile .layout-top {
    background: #002140;
  }

  .layout-root.is-mobile .logo {
    width: 48px !important;
    min-width: 48px;
    justify-content: center;
    padding: 0;
    background-color: #002140;
    border-bottom-color: #ffffff1a;
  }

  .layout-root.is-mobile .logo-brand {
    flex: 0 0 auto;
    width: 36px;
    height: 36px;
    justify-content: center;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.12);
  }

  .layout-root.is-mobile .logo.is-drawer-open .logo-brand {
    background: rgba(24, 144, 255, 0.35);
  }

  .layout-root.is-mobile .logo-icon {
    width: 26px !important;
    height: 26px !important;
  }

  .layout-root.is-mobile .system-bar {
    gap: 8px;
    padding: 0 10px 0 4px;
  }

  .layout-root.is-mobile .layout-main {
    padding: 12px 12px 8px;
  }
}
</style>

<style>
.mobile-side-drawer.el-drawer {
  background: #001529;
}

.mobile-side-drawer .el-drawer__body {
  padding: 0;
  height: 100%;
  overflow: hidden;
}

.el-dropdown-menu__item.is-active-system {
  color: #1890ff;
  font-weight: 600;
  background: var(--el-color-primary-light-9);
}
</style>
