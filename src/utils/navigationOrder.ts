import { ref } from 'vue'
import {
  APP_PAGES,
  APP_SYSTEMS,
  type AppPageDefinition,
  type AppSystemDefinition,
  type AppSystemId,
} from '@/models/navigation/appNavigation'
import { fetchNavigationOrder, updateNavigationOrder } from '@/api/system'

export interface NavigationGroupConfig {
  id: string
  name: string
  systemId: AppSystemId
  pages: string[]
}

export type NavigationMenuEntry =
  | { type: 'page'; pageKey: string }
  | { type: 'group'; groupId: string }

export interface NavigationOrderConfig {
  systems: AppSystemId[]
  pages: string[]
  /** 不在侧栏/顶部系统中展示的页面 */
  hiddenPages: string[]
  groups: NavigationGroupConfig[]
  /** 各系统侧栏顶层顺序（页面或分组） */
  systemMenus: Partial<Record<AppSystemId, NavigationMenuEntry[]>>
}

/** 页面配置中不可关闭展示，避免无法再进入配置页 */
export const ALWAYS_VISIBLE_PAGES = new Set(['page-config'])

const navigationOrder = ref<NavigationOrderConfig | null>(null)
let loadingPromise: Promise<NavigationOrderConfig> | null = null

const SYSTEM_MODULE_MAP: Record<AppSystemId, string> = {
  portal: '门户',
  business: '钢构技术系统',
  production: '生产计划系统',
  personnel: '人员系统',
  system: '系统设置',
  development: '开发',
}

const PAGE_SYSTEM_MAP = new Map(APP_PAGES.map((page) => [page.pageKey, page.systemId]))

function createGroupId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `g_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`
  }
  return `g_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

export function getDefaultNavigationOrder(): NavigationOrderConfig {
  const systems = APP_SYSTEMS.map((system) => system.id)
  const pages = APP_PAGES.map((page) => page.pageKey)
  return {
    systems,
    pages,
    hiddenPages: [],
    groups: [],
    systemMenus: buildDefaultSystemMenus(systems, pages),
  }
}

export function getNavigationOrderRef() {
  return navigationOrder
}

export function getEffectiveNavigationOrder(): NavigationOrderConfig {
  return navigationOrder.value ?? getDefaultNavigationOrder()
}

export function setNavigationOrder(config: NavigationOrderConfig) {
  navigationOrder.value = config
}

function normalizeHiddenPages(hiddenPages: string[] | undefined | null): string[] {
  const knownPages = new Set(APP_PAGES.map((page) => page.pageKey))
  const result: string[] = []
  const seen = new Set<string>()
  for (const raw of hiddenPages ?? []) {
    const pageKey = String(raw || '').trim()
    if (!pageKey || !knownPages.has(pageKey) || ALWAYS_VISIBLE_PAGES.has(pageKey) || seen.has(pageKey)) {
      continue
    }
    seen.add(pageKey)
    result.push(pageKey)
  }
  return result
}

function getSystemPageKeys(systemId: AppSystemId): string[] {
  return APP_PAGES.filter((page) => page.systemId === systemId).map((page) => page.pageKey)
}

export function getPagesForSystem(pageKeys: string[], systemId: AppSystemId): string[] {
  const systemKeySet = new Set(getSystemPageKeys(systemId))
  return pageKeys.filter((key) => systemKeySet.has(key))
}

function buildDefaultSystemMenus(
  systems: AppSystemId[],
  pages: string[],
): Partial<Record<AppSystemId, NavigationMenuEntry[]>> {
  const menus: Partial<Record<AppSystemId, NavigationMenuEntry[]>> = {}
  for (const systemId of systems) {
    menus[systemId] = getPagesForSystem(pages, systemId).map((pageKey) => ({
      type: 'page',
      pageKey,
    }))
  }
  return menus
}

function flattenSystemMenus(
  systems: AppSystemId[],
  systemMenus: Partial<Record<AppSystemId, NavigationMenuEntry[]>>,
  groups: NavigationGroupConfig[],
): string[] {
  const groupMap = new Map(groups.map((group) => [group.id, group]))
  const pages: string[] = []
  const seen = new Set<string>()

  const pushPage = (pageKey: string) => {
    if (!pageKey || seen.has(pageKey) || !PAGE_SYSTEM_MAP.has(pageKey)) return
    seen.add(pageKey)
    pages.push(pageKey)
  }

  for (const systemId of systems) {
    for (const entry of systemMenus[systemId] ?? []) {
      if (entry.type === 'page') {
        pushPage(entry.pageKey)
        continue
      }
      const group = groupMap.get(entry.groupId)
      if (!group) continue
      for (const pageKey of group.pages) {
        pushPage(pageKey)
      }
    }
  }

  for (const page of APP_PAGES) {
    pushPage(page.pageKey)
  }

  return pages
}

function normalizeGroups(
  rawGroups: unknown,
  systems: AppSystemId[],
): NavigationGroupConfig[] {
  if (!Array.isArray(rawGroups)) return []
  const systemSet = new Set(systems)
  const knownPages = new Set(APP_PAGES.map((page) => page.pageKey))
  const result: NavigationGroupConfig[] = []
  const seenIds = new Set<string>()
  const claimedPages = new Set<string>()

  for (const raw of rawGroups) {
    if (!raw || typeof raw !== 'object') continue
    const item = raw as Record<string, unknown>
    const id = String(item.id || '').trim()
    const name = String(item.name || '').trim()
    const systemId = String(item.systemId || '').trim() as AppSystemId
    if (!id || !name || !systemSet.has(systemId) || seenIds.has(id)) continue

    const pages: string[] = []
    const rawPages = Array.isArray(item.pages) ? item.pages : []
    for (const rawPage of rawPages) {
      const pageKey = String(rawPage || '').trim()
      if (!pageKey || !knownPages.has(pageKey) || claimedPages.has(pageKey)) continue
      if (PAGE_SYSTEM_MAP.get(pageKey) !== systemId) continue
      claimedPages.add(pageKey)
      pages.push(pageKey)
    }

    seenIds.add(id)
    result.push({ id, name, systemId, pages })
  }

  return result
}

function normalizeSystemMenus(
  rawMenus: unknown,
  systems: AppSystemId[],
  pages: string[],
  groups: NavigationGroupConfig[],
): Partial<Record<AppSystemId, NavigationMenuEntry[]>> {
  const groupMap = new Map(groups.map((group) => [group.id, group]))
  const claimedPages = new Set<string>()
  const usedGroupIds = new Set<string>()
  const menus: Partial<Record<AppSystemId, NavigationMenuEntry[]>> = {}

  const rawRecord =
    rawMenus && typeof rawMenus === 'object' && !Array.isArray(rawMenus)
      ? (rawMenus as Record<string, unknown>)
      : {}

  for (const systemId of systems) {
    const entries: NavigationMenuEntry[] = []
    const rawEntries = Array.isArray(rawRecord[systemId]) ? rawRecord[systemId] : []

    for (const raw of rawEntries) {
      if (!raw || typeof raw !== 'object') continue
      const item = raw as Record<string, unknown>
      const type = String(item.type || '').trim()

      if (type === 'group') {
        const groupId = String(item.groupId || '').trim()
        const group = groupMap.get(groupId)
        if (!group || group.systemId !== systemId || usedGroupIds.has(groupId)) continue
        usedGroupIds.add(groupId)
        for (const pageKey of group.pages) claimedPages.add(pageKey)
        entries.push({ type: 'group', groupId })
        continue
      }

      if (type === 'page') {
        const pageKey = String(item.pageKey || '').trim()
        if (!pageKey || PAGE_SYSTEM_MAP.get(pageKey) !== systemId || claimedPages.has(pageKey)) {
          continue
        }
        claimedPages.add(pageKey)
        entries.push({ type: 'page', pageKey })
      }
    }

    menus[systemId] = entries
  }

  // 未被挂到菜单的分组补到所属系统末尾
  for (const group of groups) {
    if (usedGroupIds.has(group.id)) continue
    const list = menus[group.systemId] ?? []
    list.push({ type: 'group', groupId: group.id })
    menus[group.systemId] = list
    for (const pageKey of group.pages) claimedPages.add(pageKey)
  }

  // 未被认领的页面按 pages 顺序补到所属系统末尾
  for (const pageKey of pages) {
    if (claimedPages.has(pageKey)) continue
    const systemId = PAGE_SYSTEM_MAP.get(pageKey)
    if (!systemId) continue
    const list = menus[systemId] ?? []
    list.push({ type: 'page', pageKey })
    menus[systemId] = list
    claimedPages.add(pageKey)
  }

  // 新页面兜底
  for (const page of APP_PAGES) {
    if (claimedPages.has(page.pageKey)) continue
    const list = menus[page.systemId] ?? []
    list.push({ type: 'page', pageKey: page.pageKey })
    menus[page.systemId] = list
  }

  return menus
}

function normalizeNavigationOrder(config: {
  systems: AppSystemId[] | string[]
  pages: string[]
  hiddenPages?: string[] | null
  groups?: unknown
  systemMenus?: unknown
}): NavigationOrderConfig {
  const systems = config.systems as AppSystemId[]
  const knownPages = new Set(APP_PAGES.map((page) => page.pageKey))
  const pagesFromPayload: string[] = []
  const seen = new Set<string>()
  for (const raw of config.pages ?? []) {
    const pageKey = String(raw || '').trim()
    if (!pageKey || !knownPages.has(pageKey) || seen.has(pageKey)) continue
    seen.add(pageKey)
    pagesFromPayload.push(pageKey)
  }
  for (const page of APP_PAGES) {
    if (!seen.has(page.pageKey)) pagesFromPayload.push(page.pageKey)
  }

  const groups = normalizeGroups(config.groups, systems)
  const systemMenus = normalizeSystemMenus(
    config.systemMenus,
    systems,
    pagesFromPayload,
    groups,
  )
  const pages = flattenSystemMenus(systems, systemMenus, groups)

  return {
    systems,
    pages,
    hiddenPages: normalizeHiddenPages(config.hiddenPages),
    groups,
    systemMenus,
  }
}

export function setPagesForSystem(
  pageKeys: string[],
  systemId: AppSystemId,
  nextSystemPageKeys: string[],
): string[] {
  const systemKeySet = new Set(getSystemPageKeys(systemId))
  const firstIndex = pageKeys.findIndex((key) => systemKeySet.has(key))
  const before = pageKeys.slice(0, firstIndex).filter((key) => !systemKeySet.has(key))
  const after = pageKeys.slice(firstIndex).filter((key) => !systemKeySet.has(key))
  if (firstIndex === -1) {
    return [...pageKeys, ...nextSystemPageKeys]
  }
  return [...before, ...nextSystemPageKeys, ...after]
}

export function applySystemOrder(
  config: NavigationOrderConfig,
  nextSystems: AppSystemId[],
): NavigationOrderConfig {
  const pagesBySystem = new Map<AppSystemId, string[]>()
  for (const systemId of config.systems) {
    pagesBySystem.set(systemId, getPagesForSystem(config.pages, systemId))
  }

  const pages: string[] = []
  for (const systemId of nextSystems) {
    const systemPages = pagesBySystem.get(systemId) ?? getSystemPageKeys(systemId)
    pages.push(...systemPages)
  }

  return normalizeNavigationOrder({
    systems: nextSystems,
    pages,
    hiddenPages: [...config.hiddenPages],
    groups: config.groups,
    systemMenus: config.systemMenus,
  })
}

export function getSystemMenuEntries(
  systemId: AppSystemId,
  order?: NavigationOrderConfig | null,
): NavigationMenuEntry[] {
  const effectiveOrder = order ?? getEffectiveNavigationOrder()
  return [...(effectiveOrder.systemMenus[systemId] ?? [])]
}

export function getGroupMap(order?: NavigationOrderConfig | null) {
  const effectiveOrder = order ?? getEffectiveNavigationOrder()
  return new Map(effectiveOrder.groups.map((group) => [group.id, group]))
}

export function createNavigationGroup(
  config: NavigationOrderConfig,
  systemId: AppSystemId,
  name: string,
): NavigationOrderConfig {
  const trimmed = name.trim() || '未命名分组'
  const group: NavigationGroupConfig = {
    id: createGroupId(),
    name: trimmed,
    systemId,
    pages: [],
  }
  const systemMenus = { ...config.systemMenus }
  const entries = [...(systemMenus[systemId] ?? [])]
  entries.push({ type: 'group', groupId: group.id })
  systemMenus[systemId] = entries

  return normalizeNavigationOrder({
    systems: config.systems,
    pages: config.pages,
    hiddenPages: config.hiddenPages,
    groups: [...config.groups, group],
    systemMenus,
  })
}

export function renameNavigationGroup(
  config: NavigationOrderConfig,
  groupId: string,
  name: string,
): NavigationOrderConfig {
  const trimmed = name.trim()
  if (!trimmed) return config
  const groups = config.groups.map((group) =>
    group.id === groupId ? { ...group, name: trimmed } : group,
  )
  return normalizeNavigationOrder({
    systems: config.systems,
    pages: config.pages,
    hiddenPages: config.hiddenPages,
    groups,
    systemMenus: config.systemMenus,
  })
}

export function deleteNavigationGroup(
  config: NavigationOrderConfig,
  groupId: string,
): NavigationOrderConfig {
  const group = config.groups.find((item) => item.id === groupId)
  if (!group) return config

  const groups = config.groups.filter((item) => item.id !== groupId)
  const systemMenus = { ...config.systemMenus }
  const entries = [...(systemMenus[group.systemId] ?? [])]
  const index = entries.findIndex(
    (entry) => entry.type === 'group' && entry.groupId === groupId,
  )
  if (index >= 0) {
    const pageEntries: NavigationMenuEntry[] = group.pages.map((pageKey) => ({
      type: 'page',
      pageKey,
    }))
    entries.splice(index, 1, ...pageEntries)
    systemMenus[group.systemId] = entries
  }

  return normalizeNavigationOrder({
    systems: config.systems,
    pages: config.pages,
    hiddenPages: config.hiddenPages,
    groups,
    systemMenus,
  })
}

export function moveSystemMenuEntry(
  config: NavigationOrderConfig,
  systemId: AppSystemId,
  fromIndex: number,
  toIndex: number,
): NavigationOrderConfig {
  const entries = [...(config.systemMenus[systemId] ?? [])]
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= entries.length ||
    toIndex >= entries.length
  ) {
    return config
  }
  const [moved] = entries.splice(fromIndex, 1)
  entries.splice(toIndex, 0, moved)
  const systemMenus = { ...config.systemMenus, [systemId]: entries }
  return normalizeNavigationOrder({
    systems: config.systems,
    pages: config.pages,
    hiddenPages: config.hiddenPages,
    groups: config.groups,
    systemMenus,
  })
}

export function moveGroupPage(
  config: NavigationOrderConfig,
  groupId: string,
  fromIndex: number,
  toIndex: number,
): NavigationOrderConfig {
  const groups = config.groups.map((group) => {
    if (group.id !== groupId) return group
    const pages = [...group.pages]
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= pages.length ||
      toIndex >= pages.length
    ) {
      return group
    }
    const [moved] = pages.splice(fromIndex, 1)
    pages.splice(toIndex, 0, moved)
    return { ...group, pages }
  })

  return normalizeNavigationOrder({
    systems: config.systems,
    pages: config.pages,
    hiddenPages: config.hiddenPages,
    groups,
    systemMenus: config.systemMenus,
  })
}

export function assignPageToGroup(
  config: NavigationOrderConfig,
  systemId: AppSystemId,
  pageKey: string,
  groupId: string | null,
  toIndex?: number,
): NavigationOrderConfig {
  if (PAGE_SYSTEM_MAP.get(pageKey) !== systemId) return config

  let groups = config.groups.map((group) => ({
    ...group,
    pages: group.pages.filter((key) => key !== pageKey),
  }))
  const systemMenus = { ...config.systemMenus }
  const entries = [...(systemMenus[systemId] ?? [])].filter(
    (entry) => !(entry.type === 'page' && entry.pageKey === pageKey),
  )

  if (groupId) {
    const target = groups.find((group) => group.id === groupId && group.systemId === systemId)
    if (!target) return config
    groups = groups.map((group) => {
      if (group.id !== groupId) return group
      const pages = [...group.pages]
      const insertAt =
        typeof toIndex === 'number' && toIndex >= 0
          ? Math.min(toIndex, pages.length)
          : pages.length
      pages.splice(insertAt, 0, pageKey)
      return { ...group, pages }
    })
  } else {
    entries.push({ type: 'page', pageKey })
  }

  systemMenus[systemId] = entries
  return normalizeNavigationOrder({
    systems: config.systems,
    pages: config.pages,
    hiddenPages: config.hiddenPages,
    groups,
    systemMenus,
  })
}

export function isPageVisibleInNavigation(
  pageKey: string,
  order?: NavigationOrderConfig | null,
): boolean {
  if (ALWAYS_VISIBLE_PAGES.has(pageKey)) return true
  const effectiveOrder = order ?? getEffectiveNavigationOrder()
  return !effectiveOrder.hiddenPages.includes(pageKey)
}

export function sortPagesByNavigationOrder(
  pages: AppPageDefinition[],
  order?: NavigationOrderConfig | null,
): AppPageDefinition[] {
  const effectiveOrder = order ?? getEffectiveNavigationOrder()
  const pageIndex = new Map(effectiveOrder.pages.map((pageKey, index) => [pageKey, index]))
  return [...pages].sort((left, right) => {
    const leftIndex = pageIndex.get(left.pageKey) ?? Number.MAX_SAFE_INTEGER
    const rightIndex = pageIndex.get(right.pageKey) ?? Number.MAX_SAFE_INTEGER
    if (leftIndex !== rightIndex) return leftIndex - rightIndex
    return left.pageName.localeCompare(right.pageName, 'zh-CN')
  })
}

export function sortSystemsByNavigationOrder(
  systems: AppSystemDefinition[],
  order?: NavigationOrderConfig | null,
): AppSystemDefinition[] {
  const effectiveOrder = order ?? getEffectiveNavigationOrder()
  const systemIndex = new Map(effectiveOrder.systems.map((systemId, index) => [systemId, index]))
  return [...systems].sort((left, right) => {
    const leftIndex = systemIndex.get(left.id) ?? Number.MAX_SAFE_INTEGER
    const rightIndex = systemIndex.get(right.id) ?? Number.MAX_SAFE_INTEGER
    if (leftIndex !== rightIndex) return leftIndex - rightIndex
    return left.name.localeCompare(right.name, 'zh-CN')
  })
}

export function getPageOrderMap(order?: NavigationOrderConfig | null) {
  const effectiveOrder = order ?? getEffectiveNavigationOrder()
  return new Map(effectiveOrder.pages.map((pageKey, index) => [pageKey, index]))
}

export function getModuleOrder(order?: NavigationOrderConfig | null) {
  const effectiveOrder = order ?? getEffectiveNavigationOrder()
  const modules: string[] = []
  const seen = new Set<string>()
  for (const systemId of effectiveOrder.systems) {
    const moduleName = SYSTEM_MODULE_MAP[systemId]
    if (!moduleName || seen.has(moduleName)) continue
    seen.add(moduleName)
    modules.push(moduleName)
  }
  return modules
}

export function getModuleOrderMap(order?: NavigationOrderConfig | null) {
  return new Map(getModuleOrder(order).map((module, index) => [module, index]))
}

export async function loadNavigationOrder(force = false): Promise<NavigationOrderConfig> {
  if (!force && navigationOrder.value) {
    return navigationOrder.value
  }
  if (!force && loadingPromise) {
    return loadingPromise
  }

  loadingPromise = fetchNavigationOrder()
    .then((response) => {
      const config = normalizeNavigationOrder({
        systems: response.systems as AppSystemId[],
        pages: response.pages,
        hiddenPages: response.hiddenPages,
        groups: response.groups,
        systemMenus: response.systemMenus,
      })
      navigationOrder.value = config
      return config
    })
    .catch(() => {
      const fallback = getDefaultNavigationOrder()
      navigationOrder.value = fallback
      return fallback
    })
    .finally(() => {
      loadingPromise = null
    })

  return loadingPromise
}

export async function saveNavigationOrder(config: NavigationOrderConfig) {
  const response = await updateNavigationOrder({
    systems: config.systems,
    pages: config.pages,
    hiddenPages: config.hiddenPages,
    groups: config.groups,
    systemMenus: config.systemMenus,
  })
  const nextConfig = normalizeNavigationOrder({
    systems: response.systems as AppSystemId[],
    pages: response.pages,
    hiddenPages: response.hiddenPages,
    groups: response.groups,
    systemMenus: response.systemMenus,
  })
  navigationOrder.value = nextConfig
  return nextConfig
}

export function buildOrderedAccessiblePages(
  pages: AppPageDefinition[],
  extraPages: AppPageDefinition[] = [],
): AppPageDefinition[] {
  const ordered = sortPagesByNavigationOrder(pages).filter((page) =>
    isPageVisibleInNavigation(page.pageKey),
  )
  if (!extraPages.length) return ordered
  return [...ordered, ...extraPages]
}

export interface SideMenuPageItem {
  type: 'page'
  path: string
  title: string
  icon: string
  pageKey: string
}

export interface SideMenuGroupItem {
  type: 'group'
  id: string
  title: string
  children: SideMenuPageItem[]
}

export type SideMenuItem = SideMenuPageItem | SideMenuGroupItem

export function buildSideMenuItems(
  systemId: AppSystemId,
  accessiblePages: AppPageDefinition[],
  order?: NavigationOrderConfig | null,
): SideMenuItem[] {
  const effectiveOrder = order ?? getEffectiveNavigationOrder()
  const systemPages = accessiblePages.filter((page) => page.systemId === systemId)
  const pageMap = new Map(systemPages.map((page) => [page.pageKey, page]))
  const groupMap = getGroupMap(effectiveOrder)
  const items: SideMenuItem[] = []
  const menuEntries = getSystemMenuEntries(systemId, effectiveOrder)

  const pushPageItem = (page: AppPageDefinition) => {
    if (!isPageVisibleInNavigation(page.pageKey, effectiveOrder)) return
    items.push({
      type: 'page',
      path: page.path,
      title: page.pageName,
      icon: page.icon,
      pageKey: page.pageKey,
    })
  }

  if (!menuEntries.length) {
    for (const page of systemPages) {
      pushPageItem(page)
    }
    return items
  }

  const usedPageKeys = new Set<string>()

  for (const entry of menuEntries) {
    if (entry.type === 'page') {
      const page = pageMap.get(entry.pageKey)
      if (!page) continue
      usedPageKeys.add(page.pageKey)
      pushPageItem(page)
      continue
    }

    const group = groupMap.get(entry.groupId)
    if (!group) continue
    const children: SideMenuPageItem[] = []
    for (const pageKey of group.pages) {
      const page = pageMap.get(pageKey)
      if (!page || !isPageVisibleInNavigation(page.pageKey, effectiveOrder)) continue
      usedPageKeys.add(page.pageKey)
      children.push({
        type: 'page',
        path: page.path,
        title: page.pageName,
        icon: page.icon,
        pageKey: page.pageKey,
      })
    }
    if (!children.length) continue
    items.push({
      type: 'group',
      id: group.id,
      title: group.name,
      children,
    })
  }

  for (const page of systemPages) {
    if (usedPageKeys.has(page.pageKey)) continue
    pushPageItem(page)
  }

  return items
}
