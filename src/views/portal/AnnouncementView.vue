<script setup lang="ts">
import '@/styles/biz-page-card.css'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import {
  ArrowLeft,
  Close,
  CopyDocument,
  EditPen,
  FullScreen,
  Picture,
  Plus,
  ScaleToOriginal,
  Setting,
  Upload,
} from '@element-plus/icons-vue'
import type { UploadFile, UploadRawFile } from 'element-plus'
import MarkdownViewer from '@/components/common/MarkdownViewer.vue'
import BoltBaseTablePanel from '@/components/portal/BoltBaseTablePanel.vue'
import {
  createAnnouncement,
  fetchAnnouncementTabs,
  fetchAnnouncements,
  fetchAnnouncementVisibility,
  readAnnouncementImageAsBase64,
  updateAnnouncement,
  updateAnnouncementTabs,
  updateAnnouncementVisibility,
  uploadAnnouncementImages,
  type AnnouncementItem,
  type AnnouncementTabConfig,
} from '@/api/announcements'
import {
  listStaticAnnouncementDocuments,
  mergeAnnouncementDocuments,
  type AnnouncementMeta,
} from '@/models/portal/announcementContent'
import {
  buildAnnouncementAssetBase,
  buildMarkdownParts,
  parseMarkdownDocument,
} from '@/utils/markdown'
import { copyTextToClipboard } from '@/utils/clipboard'
import { getDisplayName, isAdminUser } from '@/utils/auth'
import { useTheme } from '@/composables/useTheme'

interface TechDocItem {
  id: string
  title: string
  summary: string
  /** 静态 HTML 技术文件（放 public/tech-docs），用 iframe 展示 */
  htmlUrl?: string
}

const TECH_DOCS: TechDocItem[] = [
  {
    id: 'bolt-base',
    title: '螺栓基数表',
    summary: '大六角 / 扭剪 / C 级螺栓基数与 Tekla 对照',
  },
  {
    id: 'imip-qingshan-steel-guide',
    title: 'IMIP 青山园区钢构加工能力与设计协同指引',
    summary: '青山工业园区钢构加工能力、材料规格说明及设计协同指引（2026-02-04）',
    htmlUrl: '/tech-docs/imip-qingshan-steel-guide.html',
  },
]

const DEFAULT_TABS: AnnouncementTabConfig[] = [
  { id: 'tech-docs', label: '技术文件', type: 'tech-docs' },
  { id: 'notice', label: '系统通知', type: 'notices' },
]

const DEFAULT_TAB_ID = 'notice'
const BUILTIN_TAB_IDS = new Set(['tech-docs', 'notice'])
const MOBILE_BREAKPOINT = 768

const route = useRoute()
const router = useRouter()
const { isDark } = useTheme()
const isMobileLayout = ref(false)
const mobileShowDetail = ref(false)
const isFullscreen = ref(false)
const techDocFrameRefs = ref<HTMLIFrameElement[]>([])

function setTechDocFrameRef(el: unknown) {
  if (!el) return
  const frame = el as HTMLIFrameElement
  if (!techDocFrameRefs.value.includes(frame)) {
    techDocFrameRefs.value.push(frame)
  }
}

function syncTechDocFramesTheme() {
  const theme = isDark.value ? 'dark' : 'light'
  const message = { type: 'itss-set-theme', theme }
  // 清理已卸载节点；切换主题只同步样式，不重载 iframe
  techDocFrameRefs.value = techDocFrameRefs.value.filter((frame) => frame.isConnected)
  for (const frame of techDocFrameRefs.value) {
    try {
      frame.contentWindow?.postMessage(message, window.location.origin)
      const docEl = frame.contentDocument?.documentElement
      if (docEl) docEl.classList.toggle('dark', theme === 'dark')
    } catch {
      // ignore cross-origin / not-ready
    }
  }
}

function onTechDocFrameLoad(event: Event) {
  const frame = event.target as HTMLIFrameElement | null
  if (!frame) return
  if (!techDocFrameRefs.value.includes(frame)) {
    techDocFrameRefs.value.push(frame)
  }
  syncTechDocFramesTheme()
}

watch(isDark, () => {
  syncTechDocFramesTheme()
})

function createDraftNoticeId() {
  return `notice-${Date.now().toString(36)}`
}

function buildCreateMdTemplate(noticeId = createDraftNoticeId()) {
  const today = new Date().toISOString().slice(0, 10)
  return `---
id: ${noticeId}
title: 新系统通知
publishedAt: ${today}
summary: 
---

# 标题

在此编写 Markdown 正文。
`
}

function asFrontmatterString(value: unknown): string {
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return ''
}

function normalizeTabs(raw: AnnouncementTabConfig[] | undefined | null): AnnouncementTabConfig[] {
  const list = Array.isArray(raw) ? raw : []
  const normalized: AnnouncementTabConfig[] = []
  const seen = new Set<string>()
  for (const item of list) {
    const id = String(item?.id || '').trim()
    if (!id || seen.has(id)) continue
    const type = item?.type === 'tech-docs' ? 'tech-docs' : 'notices'
    const label = String(item?.label || '').trim() || (id === 'tech-docs' ? '技术文件' : id === 'notice' ? '系统通知' : '新标签')
    seen.add(id)
    normalized.push({ id, label, type: id === 'tech-docs' ? 'tech-docs' : type })
  }
  for (const fallback of DEFAULT_TABS) {
    if (!seen.has(fallback.id)) {
      normalized.push({ ...fallback })
    }
  }
  return normalized.length ? normalized : DEFAULT_TABS.map((item) => ({ ...item }))
}

const tabs = ref<AnnouncementTabConfig[]>(DEFAULT_TABS.map((item) => ({ ...item })))
const defaultTabId = ref(DEFAULT_TAB_ID)
const activeTab = ref(DEFAULT_TAB_ID)
const isAdmin = isAdminUser()
const apiNotices = ref<AnnouncementItem[]>([])
const noticesLoading = ref(false)
const tabsLoading = ref(false)
const selectedTechDocId = ref(TECH_DOCS[0]?.id || '')
const suppressRouteSync = ref(false)
const bootstrapped = ref(false)

const hiddenIds = ref<string[]>([])
const visibilityLoading = ref(false)
const controlSaving = ref(false)
const controlDialogVisible = ref(false)
const draftTabs = ref<AnnouncementTabConfig[]>([])
const draftDefaultTabId = ref(DEFAULT_TAB_ID)
const selectedNoticeId = ref('')

const editorDialogVisible = ref(false)
const editorSaving = ref(false)
const editorImageUploading = ref(false)
const editorMode = ref<'create' | 'edit'>('create')
const editingNoticeId = ref('')
const editorSource = ref(buildCreateMdTemplate())
const editorFileName = ref('')
const editorPreview = ref(false)
const editorTabId = ref('notice')
const editorVisibleToUsers = ref(true)
const editorTextareaRef = ref<{ textarea?: HTMLTextAreaElement | null } | null>(null)

const editorDialogTitle = computed(() =>
  editorMode.value === 'edit' ? '编辑系统通知' : '新建系统通知',
)

const editorSubmitLabel = computed(() => (editorMode.value === 'edit' ? '保存' : '创建'))

const apiNoticeIdSet = computed(() => new Set(apiNotices.value.map((item) => item.id)))

const selectedTechDoc = computed(
  () => TECH_DOCS.find((item) => item.id === selectedTechDocId.value) ?? null,
)

const activeTabConfig = computed(
  () => tabs.value.find((item) => item.id === activeTab.value) ?? tabs.value[0] ?? null,
)

const isNoticesTabActive = computed(() => activeTabConfig.value?.type === 'notices')

const markdownContext = computed(() => ({
  viewerName: getDisplayName(),
  today: new Date().toISOString().slice(0, 10),
}))

const editorAssetId = computed(() => {
  if (editingNoticeId.value) return editingNoticeId.value
  const { frontmatter } = parseMarkdownDocument(editorSource.value || '')
  return asFrontmatterString(frontmatter.id)
})

const editorAssetBase = computed(() =>
  editorAssetId.value ? buildAnnouncementAssetBase(editorAssetId.value) : '',
)

const allNotices = computed(() =>
  mergeAnnouncementDocuments(apiNotices.value, listStaticAnnouncementDocuments()),
)

function noticesForTab(tabId: string) {
  return allNotices.value.filter((item) => (item.tabId || 'notice') === tabId)
}

function visibleNoticesForTab(tabId: string) {
  const list = noticesForTab(tabId)
  if (isAdmin) return list
  const hidden = new Set(hiddenIds.value)
  return list.filter((item) => !hidden.has(item.id))
}

const visibleNotices = computed(() => {
  if (!isNoticesTabActive.value || !activeTab.value) return []
  return visibleNoticesForTab(activeTab.value)
})

const selectedNotice = computed<AnnouncementMeta | null>(() => {
  return visibleNotices.value.find((item) => item.id === selectedNoticeId.value) ?? null
})

const editorParsedPreview = computed(() => {
  const { frontmatter, body } = parseMarkdownDocument(editorSource.value || '')
  const title =
    (typeof frontmatter.title === 'string' && frontmatter.title.trim()) ||
    (typeof frontmatter.id === 'string' && frontmatter.id.trim()) ||
    (editorMode.value === 'edit' ? '系统通知' : '新系统通知')
  return { title, body: body || editorSource.value }
})

function isHidden(id: string) {
  return hiddenIds.value.includes(id)
}

function isBuiltinTab(id: string) {
  return BUILTIN_TAB_IDS.has(id)
}

function resolveDefaultTabId(raw: string | undefined | null, tabList: AnnouncementTabConfig[]) {
  const candidate = String(raw || '').trim()
  if (candidate && tabList.some((item) => item.id === candidate)) return candidate
  if (tabList.some((item) => item.id === DEFAULT_TAB_ID)) return DEFAULT_TAB_ID
  return tabList[0]?.id || DEFAULT_TAB_ID
}

function resolveQueryNoticeId() {
  const raw = route.query.id ?? route.query.notice
  return typeof raw === 'string' ? raw.trim() : Array.isArray(raw) ? String(raw[0] || '').trim() : ''
}

function findNoticeAcrossTabs(noticeId: string) {
  if (!noticeId) return null
  return allNotices.value.find((item) => item.id === noticeId) ?? null
}

function isNoticeVisibleToCurrentUser(noticeId: string) {
  if (isAdmin) return true
  return !hiddenIds.value.includes(noticeId)
}

function syncSelectedNotice() {
  const list = visibleNotices.value
  if (!list.length) {
    selectedNoticeId.value = ''
    return
  }
  if (!list.some((item) => item.id === selectedNoticeId.value)) {
    selectedNoticeId.value = list[0].id
  }
}

function syncActiveTab() {
  if (!tabs.value.some((item) => item.id === activeTab.value)) {
    activeTab.value = resolveDefaultTabId(defaultTabId.value, tabs.value)
  }
}

function applyDefaultTab() {
  activeTab.value = resolveDefaultTabId(defaultTabId.value, tabs.value)
}

function applyNoticeFromRoute(): boolean {
  const noticeId = resolveQueryNoticeId()
  if (!noticeId) return false
  const item = findNoticeAcrossTabs(noticeId)
  if (!item || !isNoticeVisibleToCurrentUser(noticeId)) return false
  const tabId = item.tabId || DEFAULT_TAB_ID
  if (tabs.value.some((tab) => tab.id === tabId)) {
    activeTab.value = tabId
  } else {
    applyDefaultTab()
  }
  selectedNoticeId.value = noticeId
  return true
}

function syncMobileLayout() {
  isMobileLayout.value = window.innerWidth <= MOBILE_BREAKPOINT
  if (!isMobileLayout.value) {
    mobileShowDetail.value = false
  }
}

function enterMobileDetail() {
  if (isMobileLayout.value) {
    mobileShowDetail.value = true
  }
}

function backToMobileList() {
  mobileShowDetail.value = false
  if (isFullscreen.value) {
    exitFullscreen()
  }
}

function enterFullscreen() {
  isFullscreen.value = true
  document.body.style.overflow = 'hidden'
}

function exitFullscreen() {
  isFullscreen.value = false
  document.body.style.overflow = ''
}

function handleFullscreenKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && isFullscreen.value) {
    exitFullscreen()
  }
}

function selectNotice(noticeId: string) {
  selectedNoticeId.value = noticeId
  enterMobileDetail()
  void syncNoticeRoute(noticeId)
}

function selectTechDoc(docId: string) {
  selectedTechDocId.value = docId
  enterMobileDetail()
}

async function syncNoticeRoute(noticeId: string) {
  if (suppressRouteSync.value) return
  const current = resolveQueryNoticeId()
  if ((noticeId || '') === current) return
  suppressRouteSync.value = true
  try {
    await router.replace({
      name: 'Announcement',
      query: noticeId ? { id: noticeId } : {},
    })
  } finally {
    await nextTick()
    suppressRouteSync.value = false
  }
}

async function copyNoticeLink(noticeId: string) {
  if (!noticeId) return
  const resolved = router.resolve({ name: 'Announcement', query: { id: noticeId } })
  const url = new URL(resolved.href, window.location.href).toString()
  const ok = await copyTextToClipboard(url)
  if (ok) {
    ElMessage.success('已复制通知链接')
  } else {
    ElMessage.error('复制失败，请手动复制地址栏链接')
  }
}

async function copyNoticeBody(source: string) {
  const raw = String(source || '').trim()
  if (!raw) {
    ElMessage.warning('暂无正文可复制')
    return
  }
  const { parts } = buildMarkdownParts(raw, markdownContext.value)
  const container = document.createElement('div')
  for (const part of parts) {
    if (part.type !== 'html' || !part.html) continue
    const block = document.createElement('div')
    block.innerHTML = part.html
    container.appendChild(block)
  }
  const text = (container.innerText || container.textContent || '').trim()
  if (!text) {
    ElMessage.warning('暂无正文可复制')
    return
  }
  const ok = await copyTextToClipboard(text)
  if (ok) {
    ElMessage.success('已复制正文')
  } else {
    ElMessage.error('复制正文失败')
  }
}

async function loadTabs() {
  tabsLoading.value = true
  try {
    const response = await fetchAnnouncementTabs()
    tabs.value = normalizeTabs(response.tabs)
    defaultTabId.value = resolveDefaultTabId(response.defaultTabId, tabs.value)
    if (!resolveQueryNoticeId()) {
      applyDefaultTab()
    } else {
      syncActiveTab()
    }
  } catch (error) {
    tabs.value = DEFAULT_TABS.map((item) => ({ ...item }))
    defaultTabId.value = DEFAULT_TAB_ID
    applyDefaultTab()
    ElMessage.error(error instanceof Error ? error.message : '加载公告标签失败')
  } finally {
    tabsLoading.value = false
  }
}

async function loadNotices() {
  noticesLoading.value = true
  try {
    const response = await fetchAnnouncements()
    apiNotices.value = Array.isArray(response.items) ? response.items : []
  } catch (error) {
    apiNotices.value = []
    ElMessage.error(error instanceof Error ? error.message : '加载系统通知失败')
  } finally {
    noticesLoading.value = false
    syncSelectedNotice()
  }
}

async function loadVisibility() {
  visibilityLoading.value = true
  try {
    const response = await fetchAnnouncementVisibility()
    hiddenIds.value = Array.isArray(response.hiddenIds) ? response.hiddenIds : []
  } catch (error) {
    hiddenIds.value = []
    ElMessage.error(error instanceof Error ? error.message : '加载公告显隐配置失败')
  } finally {
    visibilityLoading.value = false
    syncSelectedNotice()
  }
}

function openControlDialog() {
  draftTabs.value = tabs.value.map((item) => ({ ...item }))
  draftDefaultTabId.value = resolveDefaultTabId(defaultTabId.value, draftTabs.value)
  controlDialogVisible.value = true
}

function openCreateDialog() {
  const tabId =
    activeTabConfig.value?.type === 'notices' ? activeTabConfig.value.id : 'notice'
  const draftId = createDraftNoticeId()
  editorMode.value = 'create'
  editingNoticeId.value = draftId
  editorTabId.value = tabId
  editorSource.value = buildCreateMdTemplate(draftId)
  editorFileName.value = ''
  editorPreview.value = false
  editorVisibleToUsers.value = true
  editorDialogVisible.value = true
}

function openEditDialog(item: AnnouncementMeta, event?: Event) {
  event?.stopPropagation()
  event?.preventDefault()
  selectedNoticeId.value = item.id
  editorMode.value = 'edit'
  editingNoticeId.value = item.id
  editorTabId.value = item.tabId || activeTab.value || 'notice'
  editorSource.value = item.source || ''
  editorFileName.value = ''
  editorPreview.value = false
  editorVisibleToUsers.value = !isHidden(item.id)
  editorDialogVisible.value = true
}

async function persistNoticeVisibility(noticeId: string, visibleToUsers: boolean) {
  const currentlyHidden = isHidden(noticeId)
  const shouldHide = !visibleToUsers
  if (currentlyHidden === shouldHide) return

  const nextHiddenIds = shouldHide
    ? hiddenIds.value.includes(noticeId)
      ? hiddenIds.value
      : [...hiddenIds.value, noticeId]
    : hiddenIds.value.filter((id) => id !== noticeId)

  const visibilityResponse = await updateAnnouncementVisibility({ hiddenIds: nextHiddenIds })
  hiddenIds.value = Array.isArray(visibilityResponse.hiddenIds)
    ? visibilityResponse.hiddenIds
    : nextHiddenIds
  syncSelectedNotice()
}

function moveDraftTab(index: number, delta: number) {
  const next = index + delta
  if (next < 0 || next >= draftTabs.value.length) return
  const copy = [...draftTabs.value]
  const [item] = copy.splice(index, 1)
  copy.splice(next, 0, item)
  draftTabs.value = copy
}

function addDraftTab() {
  const id = `tab-${Date.now().toString(36)}`
  draftTabs.value = [
    ...draftTabs.value,
    { id, label: '新标签', type: 'notices' },
  ]
}

function removeDraftTab(index: number) {
  const target = draftTabs.value[index]
  if (!target || isBuiltinTab(target.id)) return
  draftTabs.value = draftTabs.value.filter((_, i) => i !== index)
  draftDefaultTabId.value = resolveDefaultTabId(draftDefaultTabId.value, draftTabs.value)
}

async function saveControlSettings() {
  const cleanedTabs = draftTabs.value
    .map((item) => ({
      id: String(item.id || '').trim(),
      label: String(item.label || '').trim(),
      type: item.type === 'tech-docs' ? ('tech-docs' as const) : ('notices' as const),
    }))
    .filter((item) => item.id && item.label)

  if (!cleanedTabs.length) {
    ElMessage.warning('请至少保留一个标签页')
    return
  }
  if (cleanedTabs.some((item) => !item.label)) {
    ElMessage.warning('标签名称不能为空')
    return
  }

  const nextDefaultTabId = resolveDefaultTabId(draftDefaultTabId.value, cleanedTabs)

  controlSaving.value = true
  try {
    const tabsResponse = await updateAnnouncementTabs({
      tabs: cleanedTabs,
      defaultTabId: nextDefaultTabId,
    })
    tabs.value = normalizeTabs(tabsResponse.tabs)
    defaultTabId.value = resolveDefaultTabId(tabsResponse.defaultTabId, tabs.value)
    if (!resolveQueryNoticeId()) {
      applyDefaultTab()
    } else {
      syncActiveTab()
    }
    syncSelectedNotice()
    controlDialogVisible.value = false
    ElMessage.success('公告控制设置已保存')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保存失败')
  } finally {
    controlSaving.value = false
  }
}

function readMarkdownFile(file: UploadRawFile | File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('读取文件失败'))
    reader.readAsText(file, 'UTF-8')
  })
}

async function handleMdFileChange(uploadFile: UploadFile) {
  const raw = uploadFile.raw
  if (!raw) return
  const name = raw.name || ''
  if (!/\.md$/i.test(name) && raw.type && !raw.type.includes('markdown') && raw.type !== 'text/plain') {
    ElMessage.warning('请上传 .md 文件')
    return
  }
  try {
    editorSource.value = await readMarkdownFile(raw)
    editorFileName.value = name
    const { frontmatter } = parseMarkdownDocument(editorSource.value)
    const parsedId = asFrontmatterString(frontmatter.id)
    if (parsedId) {
      editingNoticeId.value = parsedId
    }
    ElMessage.success(`已载入 ${name}`)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '读取 Markdown 失败')
  }
}

function insertMarkdownAtCursor(snippet: string) {
  const textarea = editorTextareaRef.value?.textarea
  const source = editorSource.value || ''
  if (!textarea) {
    editorSource.value = `${source.trimEnd()}\n\n${snippet}\n`
    return
  }
  const start = textarea.selectionStart ?? source.length
  const end = textarea.selectionEnd ?? source.length
  const next = `${source.slice(0, start)}${snippet}${source.slice(end)}`
  editorSource.value = next
  requestAnimationFrame(() => {
    const cursor = start + snippet.length
    textarea.focus()
    textarea.setSelectionRange(cursor, cursor)
  })
}

async function handleImageFileChange(uploadFile: UploadFile) {
  const raw = uploadFile.raw
  if (!raw) return
  if (!raw.type.startsWith('image/')) {
    ElMessage.warning('请上传图片文件（PNG / JPG / GIF / WebP / SVG）')
    return
  }
  const noticeId = editorAssetId.value
  if (!noticeId) {
    ElMessage.warning('请先在 frontmatter 中填写通知 id，再上传图片')
    return
  }
  editorImageUploading.value = true
  try {
    const { content, mimeType } = await readAnnouncementImageAsBase64(raw)
    const result = await uploadAnnouncementImages(noticeId, [
      {
        fileName: raw.name || 'image.png',
        content,
        mimeType: mimeType || raw.type || 'image/png',
      },
    ])
    const image = result.images?.[0]
    if (!image?.markdownSrc) {
      throw new Error('上传成功但未返回图片地址')
    }
    const alt = (image.originalName || raw.name || 'image').replace(/\.[^.]+$/, '') || 'image'
    insertMarkdownAtCursor(`![${alt}](${image.markdownSrc})`)
    ElMessage.success('图片已上传并插入 Markdown')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '图片上传失败')
  } finally {
    editorImageUploading.value = false
  }
}

async function handleEditorSubmit() {
  const source = editorSource.value.trim()
  if (!source) {
    ElMessage.warning('请上传或粘贴 Markdown 内容')
    return
  }
  editorSaving.value = true
  try {
    let saved: AnnouncementItem
    const tabId = editorTabId.value || 'notice'
    if (editorMode.value === 'edit' && editingNoticeId.value) {
      if (apiNoticeIdSet.value.has(editingNoticeId.value)) {
        saved = await updateAnnouncement(editingNoticeId.value, { source, tabId })
      } else {
        // 静态示例首次编辑时写入数据库，保留原 id
        saved = await createAnnouncement({ source, id: editingNoticeId.value, tabId })
      }
    } else {
      saved = await createAnnouncement({
        source,
        id: editingNoticeId.value || undefined,
        tabId,
      })
    }
    await loadNotices()
    await persistNoticeVisibility(saved.id, editorVisibleToUsers.value)
    if (saved.tabId && tabs.value.some((item) => item.id === saved.tabId)) {
      activeTab.value = saved.tabId
    }
    selectNotice(saved.id)
    editorDialogVisible.value = false
    ElMessage.success(editorMode.value === 'edit' ? '系统通知已保存' : '系统通知已创建')
  } catch (error) {
    ElMessage.error(
      error instanceof Error
        ? error.message
        : editorMode.value === 'edit'
          ? '保存失败'
          : '创建失败',
    )
  } finally {
    editorSaving.value = false
  }
}

watch(visibleNotices, () => {
  if (!bootstrapped.value) return
  if (resolveQueryNoticeId()) return
  syncSelectedNotice()
})

watch(activeTab, (tabId) => {
  if (!bootstrapped.value) return
  mobileShowDetail.value = false
  if (isFullscreen.value) {
    exitFullscreen()
  }
  const tab = tabs.value.find((item) => item.id === tabId)
  if (tab?.type !== 'notices') {
    void syncNoticeRoute('')
    return
  }
  syncSelectedNotice()
  if (selectedNoticeId.value) {
    void syncNoticeRoute(selectedNoticeId.value)
  }
})

watch(selectedNoticeId, (noticeId) => {
  if (!bootstrapped.value || suppressRouteSync.value) return
  const tab = tabs.value.find((item) => item.id === activeTab.value)
  if (tab?.type !== 'notices') return
  void syncNoticeRoute(noticeId || '')
})

watch(
  () => resolveQueryNoticeId(),
  () => {
    if (!bootstrapped.value || suppressRouteSync.value) return
    if (!applyNoticeFromRoute()) {
      syncSelectedNotice()
    }
  },
)

onMounted(async () => {
  syncMobileLayout()
  window.addEventListener('resize', syncMobileLayout)
  window.addEventListener('keydown', handleFullscreenKeydown)
  await Promise.all([loadTabs(), loadVisibility(), loadNotices()])
  if (!applyNoticeFromRoute()) {
    applyDefaultTab()
    syncSelectedNotice()
    if (isNoticesTabActive.value && selectedNoticeId.value) {
      await syncNoticeRoute(selectedNoticeId.value)
    } else if (resolveQueryNoticeId()) {
      await syncNoticeRoute('')
      ElMessage.warning('未找到对应通知，已打开默认标签')
    }
  } else if (isMobileLayout.value) {
    mobileShowDetail.value = true
  }
  bootstrapped.value = true
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', syncMobileLayout)
  window.removeEventListener('keydown', handleFullscreenKeydown)
  if (isFullscreen.value) {
    document.body.style.overflow = ''
  }
})
</script>

<template>
  <el-card
    shadow="never"
    class="biz-page-card announcement-page-card"
    :class="{
      'is-mobile': isMobileLayout,
      'is-mobile-detail': isMobileLayout && mobileShowDetail,
    }"
  >
    <template #header>
      <div class="card-header">
        <div class="card-header__title">
          <span class="card-title">公告</span>
          <span v-if="!isMobileLayout" class="page-tip">技术资料与系统公告</span>
        </div>
        <div v-if="isAdmin" class="card-header__actions">
          <el-button
            v-if="isNoticesTabActive"
            type="primary"
            :icon="Plus"
            :size="isMobileLayout ? 'small' : 'default'"
            @click="openCreateDialog"
          >
            <span v-if="!isMobileLayout">新建通知</span>
          </el-button>
          <el-button
            :icon="Setting"
            :size="isMobileLayout ? 'small' : 'default'"
            @click="openControlDialog"
          >
            <span v-if="!isMobileLayout">公告控制</span>
          </el-button>
        </div>
      </div>
    </template>

    <el-tabs v-model="activeTab" v-loading="tabsLoading" class="announcement-tabs">
      <el-tab-pane
        v-for="tab in tabs"
        :key="tab.id"
        :label="tab.label"
        :name="tab.id"
        lazy
      >
        <div
          v-if="tab.type === 'tech-docs'"
          class="announcement-pane split-layout"
          :class="{ 'is-showing-detail': mobileShowDetail }"
        >
          <aside class="side-list">
            <div class="side-list__header">文件列表</div>
            <button
              v-for="item in TECH_DOCS"
              :key="item.id"
              type="button"
              class="side-item"
              :class="{ 'is-active': item.id === selectedTechDocId }"
              @click="selectTechDoc(item.id)"
            >
              <div class="side-item__title-row">
                <span class="side-item__title">{{ item.title }}</span>
              </div>
              <div v-if="item.summary" class="side-item__summary">{{ item.summary }}</div>
            </button>
          </aside>

          <section class="side-detail">
            <div v-if="isMobileLayout" class="mobile-detail-bar">
              <el-button link type="primary" :icon="ArrowLeft" @click="backToMobileList">
                返回列表
              </el-button>
              <el-button
                v-if="selectedTechDoc"
                link
                type="primary"
                :icon="FullScreen"
                @click="enterFullscreen"
              >
                全屏
              </el-button>
            </div>
            <el-empty
              v-if="!selectedTechDoc"
              description="请选择一份技术文件"
              :image-size="72"
            />
            <template v-else-if="selectedTechDoc.id === 'bolt-base'">
              <div class="side-detail__header">
                <div class="side-detail__title-row">
                  <h2 class="side-detail__title">{{ selectedTechDoc.title }}</h2>
                  <el-button
                    v-if="!isMobileLayout"
                    size="small"
                    :icon="FullScreen"
                    @click="enterFullscreen"
                  >
                    全屏
                  </el-button>
                </div>
                <div class="side-detail__meta">{{ selectedTechDoc.summary }}</div>
              </div>
              <BoltBaseTablePanel />
            </template>
            <template v-else-if="selectedTechDoc.htmlUrl">
              <div class="side-detail__header">
                <div class="side-detail__title-row">
                  <h2 class="side-detail__title">{{ selectedTechDoc.title }}</h2>
                  <el-button
                    v-if="!isMobileLayout"
                    size="small"
                    :icon="FullScreen"
                    @click="enterFullscreen"
                  >
                    全屏
                  </el-button>
                </div>
                <div class="side-detail__meta">{{ selectedTechDoc.summary }}</div>
              </div>
              <div class="tech-doc-html-frame-wrap">
                <iframe
                  :ref="setTechDocFrameRef"
                  class="tech-doc-html-frame"
                  :src="selectedTechDoc.htmlUrl"
                  :title="selectedTechDoc.title"
                  loading="lazy"
                  @load="onTechDocFrameLoad"
                />
              </div>
            </template>
          </section>
        </div>

        <div
          v-else
          v-loading="visibilityLoading || noticesLoading"
          class="announcement-pane split-layout"
          :class="{ 'is-showing-detail': mobileShowDetail }"
        >
          <aside class="side-list">
            <div class="side-list__header">通知列表</div>
            <el-empty
              v-if="!visibleNoticesForTab(tab.id).length"
              description="暂无系统通知"
              :image-size="64"
            />
            <div
              v-for="item in visibleNoticesForTab(tab.id)"
              :key="item.id"
              class="side-item"
              :class="{ 'is-active': item.id === selectedNoticeId }"
              role="button"
              tabindex="0"
              @click="selectNotice(item.id)"
              @keydown.enter.prevent="selectNotice(item.id)"
            >
              <div class="side-item__title-row">
                <span
                  class="side-item__title"
                  :class="{ 'is-hidden-notice': isAdmin && isHidden(item.id) }"
                >
                  {{ item.title }}
                </span>
                <div class="side-item__actions">
                  <el-button
                    v-if="isAdmin"
                    class="side-item__edit"
                    text
                    type="primary"
                    size="small"
                    :icon="EditPen"
                    title="编辑"
                    @click="openEditDialog(item, $event)"
                  />
                </div>
              </div>
              <div v-if="item.publishedAt" class="side-item__meta">{{ item.publishedAt }}</div>
              <div v-if="item.summary" class="side-item__summary">{{ item.summary }}</div>
            </div>
          </aside>

          <section class="side-detail">
            <div v-if="isMobileLayout" class="mobile-detail-bar">
              <el-button link type="primary" :icon="ArrowLeft" @click="backToMobileList">
                返回列表
              </el-button>
              <div v-if="activeTab === tab.id && selectedNotice" class="mobile-detail-bar__actions">
                <el-button link type="primary" :icon="FullScreen" @click="enterFullscreen">
                  全屏
                </el-button>
              </div>
            </div>
            <el-empty
              v-if="activeTab !== tab.id || !selectedNotice"
              description="请选择一条通知"
              :image-size="72"
            />
            <template v-else>
              <div class="side-detail__header">
                <div class="side-detail__title-row">
                  <h2
                    class="side-detail__title"
                    :class="{ 'is-hidden-notice': isAdmin && isHidden(selectedNotice.id) }"
                  >
                    {{ selectedNotice.title }}
                  </h2>
                  <el-button-group class="side-detail__actions">
                    <el-button
                      size="small"
                      :icon="CopyDocument"
                      @click="copyNoticeBody(selectedNotice.source)"
                    >
                      <span v-if="!isMobileLayout">复制正文</span>
                    </el-button>
                    <el-button
                      size="small"
                      :icon="CopyDocument"
                      @click="copyNoticeLink(selectedNotice.id)"
                    >
                      <span v-if="!isMobileLayout">复制链接</span>
                    </el-button>
                    <el-button
                      v-if="!isMobileLayout"
                      size="small"
                      :icon="FullScreen"
                      @click="enterFullscreen"
                    >
                      全屏
                    </el-button>
                  </el-button-group>
                </div>
                <div class="side-detail__meta">
                  <span v-if="selectedNotice.publishedAt">发布于 {{ selectedNotice.publishedAt }}</span>
                  <span
                    v-if="isAdmin && isHidden(selectedNotice.id)"
                    class="side-detail__hidden-hint"
                  >
                    普通用户不可见
                  </span>
                </div>
              </div>
              <MarkdownViewer :source="selectedNotice.source" :context="markdownContext" />
            </template>
          </section>
        </div>
      </el-tab-pane>
    </el-tabs>
  </el-card>

  <Teleport to="body">
    <div v-if="isFullscreen" class="announcement-fullscreen" role="dialog" aria-modal="true">
      <header class="announcement-fullscreen__header">
        <div class="announcement-fullscreen__title-wrap">
          <h2 class="announcement-fullscreen__title">
            <template v-if="isNoticesTabActive && selectedNotice">
              {{ selectedNotice.title }}
            </template>
            <template v-else-if="selectedTechDoc">
              {{ selectedTechDoc.title }}
            </template>
            <template v-else>全屏阅读</template>
          </h2>
          <span
            v-if="isNoticesTabActive && selectedNotice?.publishedAt"
            class="announcement-fullscreen__meta"
          >
            发布于 {{ selectedNotice.publishedAt }}
          </span>
          <span
            v-else-if="!isNoticesTabActive && selectedTechDoc?.summary"
            class="announcement-fullscreen__meta"
          >
            {{ selectedTechDoc.summary }}
          </span>
        </div>
        <div class="announcement-fullscreen__actions">
          <el-button
            v-if="isNoticesTabActive && selectedNotice"
            size="small"
            :icon="CopyDocument"
            @click="copyNoticeBody(selectedNotice.source)"
          >
            复制正文
          </el-button>
          <el-button size="small" :icon="ScaleToOriginal" @click="exitFullscreen">
            退出全屏
          </el-button>
          <el-button
            class="announcement-fullscreen__close"
            circle
            :icon="Close"
            @click="exitFullscreen"
          />
        </div>
      </header>
      <div class="announcement-fullscreen__body">
        <template v-if="isNoticesTabActive && selectedNotice">
          <MarkdownViewer :source="selectedNotice.source" :context="markdownContext" />
        </template>
        <template v-else-if="selectedTechDoc?.id === 'bolt-base'">
          <BoltBaseTablePanel />
        </template>
        <template v-else-if="selectedTechDoc?.htmlUrl">
          <div class="tech-doc-html-frame-wrap is-fullscreen">
            <iframe
              :ref="setTechDocFrameRef"
              class="tech-doc-html-frame"
              :src="selectedTechDoc.htmlUrl"
              :title="selectedTechDoc.title"
              @load="onTechDocFrameLoad"
            />
          </div>
        </template>
        <el-empty v-else description="暂无内容" :image-size="72" />
      </div>
    </div>
  </Teleport>

  <el-dialog
    v-model="editorDialogVisible"
    :title="editorDialogTitle"
    :width="isMobileLayout ? '100%' : '720px'"
    :fullscreen="isMobileLayout"
    destroy-on-close
    class="create-notice-dialog"
  >
    <div class="create-toolbar">
      <el-upload
        :auto-upload="false"
        :show-file-list="false"
        accept=".md,text/markdown,text/plain"
        :on-change="handleMdFileChange"
      >
        <el-button :icon="Upload">上传 Markdown 文件</el-button>
      </el-upload>
      <el-upload
        :auto-upload="false"
        :show-file-list="false"
        accept="image/png,image/jpeg,image/gif,image/webp,image/svg+xml,.png,.jpg,.jpeg,.gif,.webp,.svg"
        :disabled="editorImageUploading || !editorAssetId"
        :on-change="handleImageFileChange"
      >
        <el-button :icon="Picture" :loading="editorImageUploading" :disabled="!editorAssetId">
          上传图片
        </el-button>
      </el-upload>
      <span v-if="editorFileName" class="create-filename">{{ editorFileName }}</span>
      <el-switch v-model="editorPreview" inline-prompt active-text="预览" inactive-text="编辑" />
    </div>
    <div class="create-visibility">
      <span class="create-visibility__label">对普通用户展示</span>
      <el-switch
        v-model="editorVisibleToUsers"
        inline-prompt
        active-text="展示"
        inactive-text="隐藏"
      />
      <span class="create-visibility__tip">关闭后仅管理员可见</span>
    </div>
    <p class="create-tip">
      可上传 <code>.md</code> 文件，或直接粘贴 Markdown 文本。建议包含 frontmatter（id / title / publishedAt / summary）。
      图片通过「上传图片」写入服务器，插入相对路径；上传前请确认 frontmatter 中的
      <code>id</code>（当前：<code>{{ editorAssetId || '未填写' }}</code>）不要再改。
      <template v-if="editorMode === 'edit'">编辑时通知 id 保持为 <code>{{ editingNoticeId }}</code>。</template>
    </p>
    <el-input
      v-if="!editorPreview"
      ref="editorTextareaRef"
      v-model="editorSource"
      type="textarea"
      :rows="18"
      placeholder="在此粘贴或编辑 Markdown…"
      class="create-editor"
    />
    <div v-else class="create-preview">
      <div class="create-preview__title">{{ editorParsedPreview.title }}</div>
      <MarkdownViewer
        :source="editorSource"
        :context="markdownContext"
        :asset-base="editorAssetBase"
      />
    </div>
    <template #footer>
      <el-button @click="editorDialogVisible = false">取消</el-button>
      <el-button type="primary" :loading="editorSaving" @click="handleEditorSubmit">
        {{ editorSubmitLabel }}
      </el-button>
    </template>
  </el-dialog>

  <el-dialog
    v-model="controlDialogVisible"
    title="公告控制"
    :width="isMobileLayout ? '100%' : '720px'"
    :fullscreen="isMobileLayout"
    destroy-on-close
  >
    <section class="control-section">
      <div class="control-section__title">默认打开</div>
      <p class="control-tip">进入公告页且地址栏未指定通知时，默认打开的标签。未设置时为系统通知。</p>
      <el-select
        v-model="draftDefaultTabId"
        placeholder="选择默认标签"
        style="width: 240px"
      >
        <el-option
          v-for="tab in draftTabs"
          :key="tab.id"
          :label="tab.label"
          :value="tab.id"
        />
      </el-select>
    </section>

    <section class="control-section">
      <div class="control-section__title">标签页</div>
      <p class="control-tip">与页面顶部标签一致，从左到右排列。可改名称、左右移动，或新建通知类标签页。</p>
      <div class="tab-control-bar">
        <div
          v-for="(tab, index) in draftTabs"
          :key="tab.id"
          class="tab-control-item"
        >
          <el-input
            v-model="tab.label"
            maxlength="32"
            placeholder="标签名称"
            class="tab-control-item__name"
          />
          <div class="tab-control-item__actions">
            <el-button
              link
              :disabled="index === 0"
              @click="moveDraftTab(index, -1)"
            >
              左移
            </el-button>
            <el-button
              link
              :disabled="index === draftTabs.length - 1"
              @click="moveDraftTab(index, 1)"
            >
              右移
            </el-button>
            <el-button
              v-if="!isBuiltinTab(tab.id)"
              link
              type="danger"
              @click="removeDraftTab(index)"
            >
              删除
            </el-button>
          </div>
        </div>
        <button type="button" class="tab-control-add" @click="addDraftTab">
          <el-icon><Plus /></el-icon>
          <span>新建</span>
        </button>
      </div>
    </section>

    <template #footer>
      <el-button @click="controlDialogVisible = false">取消</el-button>
      <el-button type="primary" :loading="controlSaving" @click="saveControlSettings">
        保存
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.announcement-page-card {
  --layout-top-height: 48px;
  --layout-tabs-height: 40px;
  --layout-main-padding: 30px;
  --el-card-padding: 20px;
  height: calc(
    100vh - var(--layout-top-height) - var(--layout-tabs-height) - var(--layout-main-padding)
  );
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.announcement-page-card :deep(.el-card__header) {
  flex-shrink: 0;
}

.announcement-page-card :deep(.el-card__body) {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 8px var(--el-card-padding) 12px;
}

.page-tip {
  font-size: 12px;
  font-weight: 400;
  line-height: 1.2;
  color: var(--el-text-color-secondary);
}

.card-header__actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.announcement-tabs {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.announcement-tabs :deep(.el-tabs__header) {
  flex-shrink: 0;
  margin-bottom: 8px;
}

.announcement-tabs :deep(.el-tabs__nav-wrap::after) {
  height: 1px;
}

.announcement-tabs :deep(.el-tabs__content) {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.announcement-tabs :deep(.el-tab-pane) {
  height: 100%;
  overflow: hidden;
}

.announcement-pane {
  height: 100%;
  overflow: auto;
  padding-right: 2px;
}

.split-layout {
  display: grid;
  grid-template-columns: minmax(220px, 280px) minmax(0, 1fr);
  gap: 12px;
  overflow: hidden;
}

.side-list,
.side-detail {
  min-height: 0;
  overflow: auto;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  background: var(--el-bg-color);
}

.side-list {
  padding: 10px;
}

.side-list__header {
  margin-bottom: 8px;
  padding: 0 4px;
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.side-item {
  display: block;
  width: 100%;
  margin: 0 0 8px;
  padding: 10px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: var(--el-fill-color-blank);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.side-item:hover {
  background: var(--el-fill-color-light);
}

.side-item.is-active {
  border-color: var(--el-color-primary-light-5);
  background: var(--el-color-primary-light-9);
}

.side-item__title-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.side-item__title {
  flex: 1;
  min-width: 0;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--el-text-color-primary);
}

.side-item__title.is-hidden-notice,
.side-detail__title.is-hidden-notice {
  color: var(--el-color-warning);
}

.side-item__actions {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: 4px;
}

.side-item__edit {
  --el-button-size: 22px;
  padding: 2px;
  height: 22px;
  width: 22px;
  min-height: 22px;
  opacity: 0.72;
}

.side-item__edit:hover {
  opacity: 1;
}

.side-item__meta {
  margin-top: 4px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.side-item__summary {
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-text-color-regular);
}

.side-detail {
  display: flex;
  flex-direction: column;
  padding: 16px 18px;
}

.tech-doc-html-frame-wrap {
  flex: 1;
  min-height: 520px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  overflow: hidden;
  background: var(--el-bg-color);
}

.tech-doc-html-frame-wrap.is-fullscreen {
  min-height: 0;
  height: 100%;
  border: none;
  border-radius: 0;
}

.tech-doc-html-frame {
  display: block;
  width: 100%;
  height: 100%;
  min-height: 520px;
  border: 0;
}

.tech-doc-html-frame-wrap.is-fullscreen .tech-doc-html-frame {
  min-height: 0;
}

.side-detail__header {
  margin-bottom: 14px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}

.side-detail__title-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.side-detail__actions {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: 2px;
}

.side-detail__title {
  margin: 0;
  flex: 1;
  min-width: 0;
  font-size: 20px;
  font-weight: 600;
  line-height: 1.35;
  color: var(--el-text-color-primary);
}

.side-detail__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.side-detail__hidden-hint {
  color: var(--el-color-warning);
}

.create-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 10px;
}

.create-filename {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.create-visibility {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 10px;
}

.create-visibility__label {
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.create-visibility__tip {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.create-tip {
  margin: 0 0 10px;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

.create-tip code {
  padding: 0 4px;
  border-radius: 3px;
  background: var(--el-fill-color-light);
  font-size: 12px;
}

.create-editor :deep(textarea) {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13px;
  line-height: 1.55;
}

.create-preview {
  max-height: 420px;
  overflow: auto;
  padding: 12px 14px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  background: var(--el-bg-color);
}

.create-preview__title {
  margin-bottom: 12px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  font-size: 18px;
  font-weight: 600;
}

.control-section + .control-section {
  margin-top: 20px;
}

.control-section__title {
  margin-bottom: 6px;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.control-tip {
  margin: 0 0 12px;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

.tab-control-bar {
  display: flex;
  align-items: stretch;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  background: var(--el-fill-color-blank);
  overflow-x: auto;
}

.tab-control-item {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  justify-content: space-between;
  gap: 8px;
  flex: 0 0 auto;
  min-width: 132px;
  max-width: 180px;
  padding: 10px 12px;
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
  background: var(--el-bg-color);
}

.tab-control-item__name :deep(.el-input__wrapper) {
  padding-left: 8px;
  padding-right: 8px;
}

.tab-control-item__name :deep(.el-input__inner) {
  text-align: center;
  font-weight: 600;
}

.tab-control-item__actions {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 0 2px;
}

.tab-control-add {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  flex: 0 0 auto;
  min-width: 88px;
  min-height: 84px;
  margin: 0;
  padding: 10px 12px;
  border: 1px dashed var(--el-border-color);
  border-radius: 6px;
  background: transparent;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease, background-color 0.15s ease;
}

.tab-control-add:hover {
  border-color: var(--el-color-primary-light-5);
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}

.mobile-detail-bar {
  display: none;
}

@media (max-width: 900px) and (min-width: 769px) {
  .split-layout {
    grid-template-columns: 1fr;
    grid-template-rows: minmax(160px, 36%) minmax(0, 1fr);
  }
}

@media (max-width: 768px) {
  .announcement-page-card {
    --layout-tabs-height: 0px;
    --layout-main-padding: 20px;
    --el-card-padding: 12px;
  }

  .announcement-page-card :deep(.el-card__body) {
    padding: 4px var(--el-card-padding) 8px;
  }

  .card-header__actions {
    gap: 4px;
  }

  .announcement-tabs :deep(.el-tabs__header) {
    margin-bottom: 6px;
  }

  .announcement-tabs :deep(.el-tabs__item) {
    padding: 0 12px;
    font-size: 13px;
  }

  .split-layout {
    grid-template-columns: 1fr;
    grid-template-rows: 1fr;
  }

  .split-layout .side-list,
  .split-layout .side-detail {
    display: none;
  }

  .split-layout:not(.is-showing-detail) .side-list,
  .split-layout.is-showing-detail .side-detail {
    display: block;
    height: 100%;
  }

  .mobile-detail-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin: -4px 0 10px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--el-border-color-lighter);
  }

  .mobile-detail-bar__actions {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .side-detail {
    padding: 12px;
  }

  .side-detail__title-row {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }

  .side-detail__actions {
    width: 100%;
    justify-content: flex-end;
  }

  .side-detail__title {
    font-size: 18px;
  }

  .side-item {
    padding: 12px;
  }

  .side-item__title {
    font-size: 15px;
  }
}
</style>

<style>
.announcement-fullscreen {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  flex-direction: column;
  background: var(--el-bg-color);
}

.announcement-fullscreen__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-shrink: 0;
  padding: 14px 18px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  background: var(--el-bg-color);
}

.announcement-fullscreen__title-wrap {
  min-width: 0;
  flex: 1;
}

.announcement-fullscreen__title {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  line-height: 1.35;
  color: var(--el-text-color-primary);
}

.announcement-fullscreen__meta {
  display: block;
  margin-top: 6px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.announcement-fullscreen__actions {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: 8px;
}

.announcement-fullscreen__body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 18px 20px 28px;
}

.announcement-fullscreen__body:has(.tech-doc-html-frame-wrap) {
  display: flex;
  padding: 0;
  overflow: hidden;
}

@media (max-width: 768px) {
  .announcement-fullscreen__header {
    padding: 12px 14px;
  }

  .announcement-fullscreen__title {
    font-size: 17px;
  }

  .announcement-fullscreen__actions {
    gap: 4px;
  }

  .announcement-fullscreen__actions .el-button span {
    display: none;
  }

  .announcement-fullscreen__body {
    padding: 14px 14px 24px;
  }
}
</style>
