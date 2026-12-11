<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Moon, Sunny, User } from '@element-plus/icons-vue'
import { getDisplayName, removeToken } from '@/utils/auth'
import { useTheme } from '@/composables/useTheme'
import UserDetail from '@/components/UserDetail.vue'

const MOBILE_BREAKPOINT = 768

const router = useRouter()
const userDetailRef = ref()
const isMobileLayout = ref(false)
const { isDark, toggle: toggleTheme } = useTheme()

const displayName = computed(() => getDisplayName())
const dropdownTrigger = computed(() => (isMobileLayout.value ? 'click' : 'hover'))

function syncMobileLayout() {
  isMobileLayout.value = window.innerWidth <= MOBILE_BREAKPOINT
}

function handleCommand(command: string) {
  if (command === 'profile') {
    userDetailRef.value?.open()
  } else if (command === 'logout') {
    removeToken()
    router.push('/login')
  }
}

onMounted(() => {
  syncMobileLayout()
  window.addEventListener('resize', syncMobileLayout)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', syncMobileLayout)
})
</script>

<template>
  <div class="user-menu-wrap" :class="{ 'is-mobile': isMobileLayout }">
    <el-dropdown
      class="user-dropdown"
      :trigger="dropdownTrigger"
      @command="handleCommand"
    >
      <button type="button" class="user-trigger" :aria-label="displayName || '用户菜单'">
        <span class="user-trigger__avatar">
          <el-icon><User /></el-icon>
        </span>
        <span v-if="!isMobileLayout" class="user-trigger__name">{{ displayName }}</span>
        <el-icon v-if="!isMobileLayout" class="user-trigger__arrow"><ArrowDown /></el-icon>
      </button>
      <template #dropdown>
        <el-dropdown-menu>
          <el-dropdown-item v-if="isMobileLayout" disabled class="user-menu-name-item">
            {{ displayName || '未命名用户' }}
          </el-dropdown-item>
          <el-dropdown-item command="profile">用户信息</el-dropdown-item>
          <el-dropdown-item command="logout" divided>退出登录</el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>

    <el-button class="theme-btn" link :aria-label="isDark ? '切换浅色模式' : '切换深色模式'" @click="toggleTheme">
      <el-icon :size="isMobileLayout ? 18 : 16">
        <Moon v-if="!isDark" />
        <Sunny v-else />
      </el-icon>
    </el-button>

    <UserDetail ref="userDetailRef" />
  </div>
</template>

<style scoped>
.user-menu-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  margin-left: 16px;
}

.theme-btn {
  width: 28px;
  height: 28px;
  padding: 0;
  color: #ffffffa6;
}

.theme-btn:hover {
  color: #fff;
}

.user-dropdown {
  flex-shrink: 0;
}

.user-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0;
  border: none;
  background: transparent;
  color: #ffffffa6;
  font-size: 13px;
  cursor: pointer;
  outline: none;
}

.user-trigger:hover {
  color: #fff;
}

.user-trigger__avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.08);
  color: inherit;
}

.user-trigger__name {
  max-width: 96px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-trigger__arrow {
  font-size: 12px;
}

.user-menu-wrap.is-mobile {
  gap: 4px;
  margin-left: 4px;
}

.user-menu-wrap.is-mobile .theme-btn {
  width: 36px;
  height: 36px;
}

.user-menu-wrap.is-mobile .user-trigger__avatar {
  width: 36px;
  height: 36px;
  background: rgba(255, 255, 255, 0.12);
  font-size: 16px;
}
</style>

<style>
.el-dropdown-menu__item.user-menu-name-item {
  color: var(--el-text-color-primary) !important;
  font-weight: 600;
  cursor: default;
}

.el-dropdown-menu__item.user-menu-name-item.is-disabled {
  opacity: 1;
}
</style>
