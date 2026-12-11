<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  APP_PAGES,
  APP_SYSTEMS,
  type AppSystemId,
} from '@/models/navigation/appNavigation'
import {
  ALWAYS_VISIBLE_PAGES,
  applySystemOrder,
  assignPageToGroup,
  createNavigationGroup,
  deleteNavigationGroup,
  getDefaultNavigationOrder,
  getGroupMap,
  loadNavigationOrder,
  moveGroupPage,
  moveSystemMenuEntry,
  renameNavigationGroup,
  saveNavigationOrder,
  type NavigationOrderConfig,
} from '@/utils/navigationOrder'
import { canEditPage } from '@/utils/permission'

interface ConfigPageItem {
  kind: 'page'
  key: string
  label: string
  visible: boolean
  locked: boolean
}

interface ConfigGroupItem {
  kind: 'group'
  key: string
  label: string
  children: ConfigPageItem[]
}

type ConfigMenuItem = ConfigPageItem | ConfigGroupItem

const canEdit = computed(() => canEditPage('page-config'))
const loading = ref(false)
const saving = ref(false)
const activeSystemTab = ref<AppSystemId>('portal')
const dropTargetGroupId = ref<string | null>(null)
const form = reactive<NavigationOrderConfig>(getDefaultNavigationOrder())

const hiddenPageSet = computed(() => new Set(form.hiddenPages))

const systemItems = computed(() =>
  form.systems.flatMap((systemId) => {
    const system = APP_SYSTEMS.find((item) => item.id === systemId)
    if (!system) return []
    return [{ key: system.id, label: system.name }]
  }),
)

const pageSections = computed(() => {
  const groupMap = getGroupMap(form)
  return form.systems
    .map((systemId) => {
      const system = APP_SYSTEMS.find((item) => item.id === systemId)
      if (!system) return null

      const items: ConfigMenuItem[] = []
      for (const entry of form.systemMenus[systemId] ?? []) {
        if (entry.type === 'page') {
          const page = APP_PAGES.find((item) => item.pageKey === entry.pageKey)
          if (!page) continue
          const locked = ALWAYS_VISIBLE_PAGES.has(page.pageKey)
          items.push({
            kind: 'page',
            key: page.pageKey,
            label: page.pageName,
            visible: locked || !hiddenPageSet.value.has(page.pageKey),
            locked,
          })
          continue
        }

        const group = groupMap.get(entry.groupId)
        if (!group) continue
        const children = group.pages.flatMap((pageKey) => {
          const page = APP_PAGES.find((item) => item.pageKey === pageKey)
          if (!page) return []
          const locked = ALWAYS_VISIBLE_PAGES.has(page.pageKey)
          return [
            {
              kind: 'page' as const,
              key: page.pageKey,
              label: page.pageName,
              visible: locked || !hiddenPageSet.value.has(page.pageKey),
              locked,
            },
          ]
        })
        items.push({
          kind: 'group',
          key: group.id,
          label: group.name,
          children,
        })
      }

      return {
        systemId,
        title: system.name,
        items,
        groups: form.groups.filter((group) => group.systemId === systemId),
      }
    })
    .filter((section): section is NonNullable<typeof section> => section !== null)
})

watch(
  () => form.systems,
  (systems) => {
    if (!systems.includes(activeSystemTab.value)) {
      activeSystemTab.value = systems[0] ?? 'portal'
    }
  },
  { immediate: true },
)

function applyConfig(next: NavigationOrderConfig) {
  form.systems = [...next.systems]
  form.pages = [...next.pages]
  form.hiddenPages = [...next.hiddenPages]
  form.groups = next.groups.map((group) => ({
    ...group,
    pages: [...group.pages],
  }))
  form.systemMenus = Object.fromEntries(
    Object.entries(next.systemMenus).map(([systemId, entries]) => [
      systemId,
      entries.map((entry) => ({ ...entry })),
    ]),
  ) as NavigationOrderConfig['systemMenus']
}

function moveItem<T>(items: T[], fromIndex: number, toIndex: number) {
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= items.length) {
    return null
  }
  const nextItems = [...items]
  const [moved] = nextItems.splice(fromIndex, 1)
  nextItems.splice(toIndex, 0, moved)
  return nextItems
}

function handleMoveSystem(index: number, direction: -1 | 1) {
  const nextItems = moveItem(systemItems.value, index, index + direction)
  if (!nextItems) return
  applyConfig(applySystemOrder(form, nextItems.map((item) => item.key as AppSystemId)))
}

function handlePageVisibilityChange(pageKey: string, visible: boolean) {
  if (ALWAYS_VISIBLE_PAGES.has(pageKey)) return
  if (visible) {
    form.hiddenPages = form.hiddenPages.filter((key) => key !== pageKey)
    return
  }
  if (!form.hiddenPages.includes(pageKey)) {
    form.hiddenPages = [...form.hiddenPages, pageKey]
  }
}

function handleMoveRoot(systemId: AppSystemId, index: number, direction: -1 | 1) {
  applyConfig(moveSystemMenuEntry(form, systemId, index, index + direction))
}

function handleMoveGroupChild(
  groupId: string,
  index: number,
  direction: -1 | 1,
) {
  applyConfig(moveGroupPage(form, groupId, index, index + direction))
}

async function handleCreateGroup(systemId: AppSystemId) {
  if (!canEdit.value) return
  try {
    const { value } = await ElMessageBox.prompt('请输入分组名称', '新建分组', {
      confirmButtonText: '创建',
      cancelButtonText: '取消',
      inputPattern: /\S+/,
      inputErrorMessage: '分组名称不能为空',
      inputPlaceholder: '例如：设计、细化',
    })
    applyConfig(createNavigationGroup(form, systemId, String(value || '')))
  } catch {
    // cancelled
  }
}

async function handleRenameGroup(groupId: string, currentName: string) {
  if (!canEdit.value) return
  try {
    const { value } = await ElMessageBox.prompt('请输入新的分组名称', '重命名分组', {
      confirmButtonText: '确定',
      cancelButtonText: '取消',
      inputValue: currentName,
      inputPattern: /\S+/,
      inputErrorMessage: '分组名称不能为空',
    })
    applyConfig(renameNavigationGroup(form, groupId, String(value || '')))
  } catch {
    // cancelled
  }
}

async function handleDeleteGroup(groupId: string, groupName: string) {
  if (!canEdit.value) return
  try {
    await ElMessageBox.confirm(
      `删除分组「${groupName}」后，组内页面会回到该系统顶层菜单，是否继续？`,
      '删除分组',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' },
    )
    applyConfig(deleteNavigationGroup(form, groupId))
  } catch {
    // cancelled
  }
}

function handleAssignPage(
  systemId: AppSystemId,
  pageKey: string,
  groupId: string | null,
  toIndex?: number,
) {
  applyConfig(assignPageToGroup(form, systemId, pageKey, groupId, toIndex))
}

function clearDropTarget() {
  dropTargetGroupId.value = null
}

function resolveRootPageKey(systemId: AppSystemId, rootIndex: number) {
  const entry = form.systemMenus[systemId]?.[rootIndex]
  return entry?.type === 'page' ? entry.pageKey : null
}

function resolveDraggedPageKey(systemId: AppSystemId, raw: string) {
  const rootPrefix = `root:${systemId}:`
  if (raw.startsWith(rootPrefix)) {
    const fromIndex = Number(raw.slice(rootPrefix.length))
    if (Number.isNaN(fromIndex)) return null
    return resolveRootPageKey(systemId, fromIndex)
  }

  if (raw.startsWith('child:')) {
    const [, groupId, indexText] = raw.split(':')
    const fromIndex = Number(indexText)
    if (!groupId || Number.isNaN(fromIndex)) return null
    return form.groups.find((group) => group.id === groupId)?.pages[fromIndex] ?? null
  }

  return null
}

function handleSystemDragStart(event: DragEvent, index: number) {
  event.dataTransfer?.setData('text/plain', `system:${index}`)
  event.dataTransfer!.effectAllowed = 'move'
}

function handleRootDragStart(event: DragEvent, systemId: AppSystemId, index: number) {
  clearDropTarget()
  event.dataTransfer?.setData('text/plain', `root:${systemId}:${index}`)
  const pageKey = resolveRootPageKey(systemId, index)
  if (pageKey) {
    event.dataTransfer?.setData('application/x-nav-page', pageKey)
  } else {
    event.dataTransfer?.setData('application/x-nav-group', '1')
  }
  event.dataTransfer!.effectAllowed = 'move'
}

function handleGroupChildDragStart(
  event: DragEvent,
  groupId: string,
  index: number,
) {
  event.stopPropagation()
  clearDropTarget()
  event.dataTransfer?.setData('text/plain', `child:${groupId}:${index}`)
  const pageKey = form.groups.find((group) => group.id === groupId)?.pages[index]
  if (pageKey) {
    event.dataTransfer?.setData('application/x-nav-page', pageKey)
  }
  event.dataTransfer!.effectAllowed = 'move'
}

function handleSystemDrop(event: DragEvent, toIndex: number) {
  event.preventDefault()
  clearDropTarget()
  const raw = event.dataTransfer?.getData('text/plain') ?? ''
  if (!raw.startsWith('system:')) return
  const fromIndex = Number(raw.slice('system:'.length))
  if (Number.isNaN(fromIndex)) return
  const nextItems = moveItem(systemItems.value, fromIndex, toIndex)
  if (!nextItems) return
  applyConfig(applySystemOrder(form, nextItems.map((item) => item.key as AppSystemId)))
}

function handleRootDrop(event: DragEvent, systemId: AppSystemId, toIndex: number) {
  event.preventDefault()
  clearDropTarget()
  const raw = event.dataTransfer?.getData('text/plain') ?? ''
  const prefix = `root:${systemId}:`
  if (!raw.startsWith(prefix)) return
  const fromIndex = Number(raw.slice(prefix.length))
  if (Number.isNaN(fromIndex)) return
  applyConfig(moveSystemMenuEntry(form, systemId, fromIndex, toIndex))
}

function handleGroupDragOver(event: DragEvent, systemId: AppSystemId, groupId: string) {
  const types = event.dataTransfer?.types
  const draggingPage = types
    ? Array.from(types).includes('application/x-nav-page')
    : false
  if (!draggingPage) return
  event.preventDefault()
  event.stopPropagation()
  dropTargetGroupId.value = groupId
  void systemId
}

function handleDropPageIntoGroup(
  event: DragEvent,
  systemId: AppSystemId,
  groupId: string,
  toIndex?: number,
) {
  event.preventDefault()
  event.stopPropagation()
  clearDropTarget()
  const raw = event.dataTransfer?.getData('text/plain') ?? ''

  // 同组内排序
  const childPrefix = `child:${groupId}:`
  if (raw.startsWith(childPrefix) && typeof toIndex === 'number') {
    const fromIndex = Number(raw.slice(childPrefix.length))
    if (!Number.isNaN(fromIndex)) {
      applyConfig(moveGroupPage(form, groupId, fromIndex, toIndex))
    }
    return
  }

  // 顶层页面 / 其他分组页面 → 拖入当前分组
  const pageKey = resolveDraggedPageKey(systemId, raw)
  if (!pageKey) {
    // 拖的是分组：回退为顶层排序
    const rootPrefix = `root:${systemId}:`
    if (raw.startsWith(rootPrefix)) {
      const section = pageSections.value.find((item) => item.systemId === systemId)
      const groupIndex = section?.items.findIndex(
        (item) => item.kind === 'group' && item.key === groupId,
      )
      if (typeof groupIndex === 'number' && groupIndex >= 0) {
        handleRootDrop(event, systemId, groupIndex)
      }
    }
    return
  }

  handleAssignPage(systemId, pageKey, groupId, toIndex)
}

function allowDrop(event: DragEvent) {
  event.preventDefault()
}

function allowNestedDrop(event: DragEvent, systemId: AppSystemId, groupId: string) {
  handleGroupDragOver(event, systemId, groupId)
}

async function loadConfig() {
  loading.value = true
  try {
    const config = await loadNavigationOrder(true)
    applyConfig(config)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '加载页面配置失败')
  } finally {
    loading.value = false
  }
}

async function handleSave() {
  saving.value = true
  try {
    const saved = await saveNavigationOrder({
      systems: [...form.systems],
      pages: [...form.pages],
      hiddenPages: [...form.hiddenPages],
      groups: form.groups.map((group) => ({
        ...group,
        pages: [...group.pages],
      })),
      systemMenus: Object.fromEntries(
        Object.entries(form.systemMenus).map(([systemId, entries]) => [
          systemId,
          entries.map((entry) => ({ ...entry })),
        ]),
      ),
    })
    applyConfig(saved)
    ElMessage.success('页面配置已保存，导航展示将对所有用户生效')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保存页面配置失败')
  } finally {
    saving.value = false
  }
}

function handleReset() {
  applyConfig(getDefaultNavigationOrder())
}

onMounted(() => {
  void loadConfig()
})
</script>

<template>
  <div v-loading="loading" class="page-config-page">
    <el-card shadow="never">
      <template #header>
        <div class="card-header">
          <span>页面配置</span>
          <span class="card-subtitle">
            调整顶部系统与各系统侧栏菜单的显示顺序、分组，以及页面是否展示
          </span>
        </div>
      </template>

      <el-alert
        type="info"
        :closable="false"
        show-icon
        class="page-alert"
        title="此处配置对所有登录用户生效。可为每个系统新建分组，把页面挂到组下；分组本身不是页面，仅在侧栏展开显示子页面。"
      />

      <section class="config-section">
        <div class="section-title">顶部系统顺序</div>
        <p class="section-desc">
          模拟主界面顶部系统切换栏，从左到右排列。可拖拽或使用左右按钮调整顺序。
        </p>
        <div class="system-sort-bar">
          <div
            v-for="(item, index) in systemItems"
            :key="item.key"
            class="system-sort-item"
            :class="{ 'is-drag-disabled': !canEdit }"
            :draggable="canEdit"
            @dragstart="handleSystemDragStart($event, index)"
            @dragover="allowDrop"
            @drop="handleSystemDrop($event, index)"
          >
            <span class="system-sort-item__label">
              <el-icon class="drag-handle"><Rank /></el-icon>
              {{ item.label }}
            </span>
            <span v-if="canEdit" class="system-sort-item__actions">
              <el-button
                link
                :disabled="index === 0"
                @click="handleMoveSystem(index, -1)"
              >
                左移
              </el-button>
              <el-button
                link
                :disabled="index === systemItems.length - 1"
                @click="handleMoveSystem(index, 1)"
              >
                右移
              </el-button>
            </span>
          </div>
        </div>
      </section>

      <section class="config-section">
        <div class="section-title">侧栏页面顺序、分组与展示</div>
        <p class="section-desc">
          切换下方标签页，配置各系统左侧菜单。可创建分组后，把顶层页面拖到分组上（或点「加入分组」）；也可用「展示」开关控制是否出现在导航中。
        </p>
        <el-tabs v-model="activeSystemTab" class="page-sort-tabs">
          <el-tab-pane
            v-for="section in pageSections"
            :key="section.systemId"
            :label="section.title"
            :name="section.systemId"
          >
            <div v-if="canEdit" class="section-toolbar">
              <el-button type="primary" plain @click="handleCreateGroup(section.systemId)">
                新建分组
              </el-button>
            </div>

            <ul class="sort-list" @dragend="clearDropTarget">
              <template v-for="(item, index) in section.items" :key="`${item.kind}:${item.key}`">
                <li
                  v-if="item.kind === 'group'"
                  class="sort-item sort-item--group"
                  :class="{
                    'is-drag-disabled': !canEdit,
                    'is-drop-target': dropTargetGroupId === item.key,
                  }"
                  :draggable="canEdit"
                  @dragstart="handleRootDragStart($event, section.systemId, index)"
                  @dragover="handleGroupDragOver($event, section.systemId, item.key)"
                  @drop="handleDropPageIntoGroup($event, section.systemId, item.key)"
                >
                  <div class="sort-item__main">
                    <span class="sort-item__label">
                      <el-icon class="drag-handle"><Rank /></el-icon>
                      <el-icon><Folder /></el-icon>
                      <span class="group-name">{{ item.label }}</span>
                      <span class="group-meta">分组 · {{ item.children.length }} 个页面</span>
                      <span v-if="dropTargetGroupId === item.key" class="group-drop-hint">
                        松开放入此分组
                      </span>
                    </span>
                    <span class="sort-item__actions">
                      <template v-if="canEdit">
                        <el-button link @click="handleRenameGroup(item.key, item.label)">
                          重命名
                        </el-button>
                        <el-button link type="danger" @click="handleDeleteGroup(item.key, item.label)">
                          删除
                        </el-button>
                        <el-button
                          link
                          :disabled="index === 0"
                          @click="handleMoveRoot(section.systemId, index, -1)"
                        >
                          上移
                        </el-button>
                        <el-button
                          link
                          :disabled="index === section.items.length - 1"
                          @click="handleMoveRoot(section.systemId, index, 1)"
                        >
                          下移
                        </el-button>
                      </template>
                    </span>
                  </div>

                  <ul v-if="item.children.length" class="sort-list sort-list--nested">
                    <li
                      v-for="(child, childIndex) in item.children"
                      :key="child.key"
                      class="sort-item sort-item--child"
                      :class="{
                        'is-drag-disabled': !canEdit,
                        'is-hidden': !child.visible,
                      }"
                      :draggable="canEdit"
                      @dragstart="handleGroupChildDragStart($event, item.key, childIndex)"
                      @dragover="allowNestedDrop($event, section.systemId, item.key)"
                      @drop="handleDropPageIntoGroup($event, section.systemId, item.key, childIndex)"
                    >
                      <span class="sort-item__label">
                        <el-icon class="drag-handle"><Rank /></el-icon>
                        {{ child.label }}
                      </span>
                      <span class="sort-item__actions">
                        <span class="visibility-control" @click.stop @mousedown.stop>
                          <span class="visibility-label">展示</span>
                          <el-switch
                            :model-value="child.visible"
                            :disabled="!canEdit || child.locked"
                            size="small"
                            @change="(value) => handlePageVisibilityChange(child.key, Boolean(value))"
                          />
                        </span>
                        <template v-if="canEdit">
                          <el-button
                            link
                            @click="handleAssignPage(section.systemId, child.key, null)"
                          >
                            移出分组
                          </el-button>
                          <el-button
                            link
                            :disabled="childIndex === 0"
                            @click="handleMoveGroupChild(item.key, childIndex, -1)"
                          >
                            上移
                          </el-button>
                          <el-button
                            link
                            :disabled="childIndex === item.children.length - 1"
                            @click="handleMoveGroupChild(item.key, childIndex, 1)"
                          >
                            下移
                          </el-button>
                        </template>
                      </span>
                    </li>
                  </ul>
                  <div
                    v-else
                    class="group-empty"
                    @dragover="handleGroupDragOver($event, section.systemId, item.key)"
                    @drop="handleDropPageIntoGroup($event, section.systemId, item.key)"
                  >
                    将页面拖到这里，或点页面右侧的「加入分组」
                  </div>
                </li>

                <li
                  v-else
                  class="sort-item"
                  :class="{
                    'is-drag-disabled': !canEdit,
                    'is-hidden': !item.visible,
                  }"
                  :draggable="canEdit"
                  @dragstart="handleRootDragStart($event, section.systemId, index)"
                  @dragover="allowDrop"
                  @drop="handleRootDrop($event, section.systemId, index)"
                >
                  <span class="sort-item__label">
                    <el-icon class="drag-handle"><Rank /></el-icon>
                    {{ item.label }}
                  </span>
                  <span class="sort-item__actions">
                    <span class="visibility-control" @click.stop @mousedown.stop>
                      <span class="visibility-label">展示</span>
                      <el-switch
                        :model-value="item.visible"
                        :disabled="!canEdit || item.locked"
                        size="small"
                        @change="(value) => handlePageVisibilityChange(item.key, Boolean(value))"
                      />
                    </span>
                    <template v-if="canEdit">
                      <el-dropdown
                        v-if="section.groups.length"
                        trigger="click"
                        @command="(groupId: string) => handleAssignPage(section.systemId, item.key, groupId)"
                      >
                        <el-button link>加入分组</el-button>
                        <template #dropdown>
                          <el-dropdown-menu>
                            <el-dropdown-item
                              v-for="group in section.groups"
                              :key="group.id"
                              :command="group.id"
                            >
                              {{ group.name }}
                            </el-dropdown-item>
                          </el-dropdown-menu>
                        </template>
                      </el-dropdown>
                      <el-button
                        link
                        :disabled="index === 0"
                        @click="handleMoveRoot(section.systemId, index, -1)"
                      >
                        上移
                      </el-button>
                      <el-button
                        link
                        :disabled="index === section.items.length - 1"
                        @click="handleMoveRoot(section.systemId, index, 1)"
                      >
                        下移
                      </el-button>
                    </template>
                  </span>
                </li>
              </template>
            </ul>
          </el-tab-pane>
        </el-tabs>
      </section>

      <div v-if="canEdit" class="form-actions">
        <el-button type="primary" :loading="saving" @click="handleSave">
          保存配置
        </el-button>
        <el-button :disabled="loading || saving" @click="handleReset">
          恢复默认
        </el-button>
        <el-button :disabled="loading || saving" @click="loadConfig">
          重新加载
        </el-button>
      </div>
    </el-card>
  </div>
</template>

<style scoped>
.page-config-page {
  max-width: 920px;
}

.card-header {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.card-subtitle {
  font-size: 12px;
  font-weight: 400;
  color: var(--el-text-color-secondary);
}

.page-alert {
  margin-bottom: 20px;
}

.config-section + .config-section {
  margin-top: 28px;
}

.section-title {
  margin-bottom: 6px;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.section-desc {
  margin: 0 0 12px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
}

.section-toolbar {
  margin-bottom: 12px;
}

.system-sort-bar {
  display: flex;
  align-items: stretch;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  background: var(--el-fill-color-blank);
  overflow-x: auto;
}

.system-sort-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-width: 108px;
  min-height: 72px;
  padding: 10px 12px;
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
  background: var(--el-bg-color);
  cursor: grab;
  user-select: none;
  transition: border-color 0.2s, box-shadow 0.2s;
}

.system-sort-item:hover {
  border-color: var(--el-color-primary-light-5);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
}

.system-sort-item.is-drag-disabled {
  cursor: default;
}

.system-sort-item__label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 500;
  color: var(--el-text-color-primary);
  white-space: nowrap;
}

.system-sort-item__actions {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.page-sort-tabs :deep(.el-tabs__header) {
  margin-bottom: 12px;
}

.sort-list {
  list-style: none;
  margin: 0;
  padding: 0;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  overflow: hidden;
}

.sort-list--nested {
  margin: 0 12px 12px;
  border-radius: 6px;
  border-color: var(--el-border-color-lighter);
}

.sort-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 44px;
  padding: 0 12px;
  background: var(--el-bg-color);
  border-bottom: 1px solid var(--el-border-color-lighter);
  cursor: grab;
  user-select: none;
}

.sort-item--group {
  display: block;
  padding: 0;
  cursor: grab;
  background: var(--el-fill-color-blank);
}

.sort-item__main {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 44px;
  padding: 0 12px;
}

.sort-item--child {
  background: var(--el-bg-color);
}

.sort-item.is-drag-disabled,
.sort-item--group.is-drag-disabled {
  cursor: default;
}

.sort-item.is-hidden {
  background: var(--el-fill-color-light);
}

.sort-item.is-hidden .sort-item__label {
  color: var(--el-text-color-secondary);
}

.sort-list > .sort-item:last-child,
.sort-list--nested > .sort-item:last-child {
  border-bottom: none;
}

.sort-item__label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--el-text-color-primary);
}

.group-name {
  font-weight: 600;
}

.group-meta {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.group-drop-hint {
  font-size: 12px;
  color: var(--el-color-primary);
}

.group-empty {
  margin: 0 12px 12px;
  padding: 10px 12px;
  border: 1px dashed var(--el-border-color);
  border-radius: 6px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  background: var(--el-fill-color-blank);
}

.sort-item--group.is-drop-target {
  border-color: var(--el-color-primary-light-5);
  box-shadow: inset 0 0 0 1px var(--el-color-primary-light-5);
  background: var(--el-color-primary-light-9);
}

.sort-item--group.is-drop-target .group-empty {
  border-color: var(--el-color-primary);
  color: var(--el-color-primary);
}

.drag-handle {
  color: var(--el-text-color-secondary);
}

.sort-item__actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.visibility-control {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-right: 4px;
}

.visibility-label {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  white-space: nowrap;
}

.form-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 28px;
}
</style>
