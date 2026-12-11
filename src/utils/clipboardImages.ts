import type { UploadRawFile, UploadUserFile } from 'element-plus'

let pasteFileUid = Date.now()

/** 规范化剪切板图片文件（补全 MIME / 文件名） */
export function normalizeClipboardImage(file: File): File | null {
  if (!file.size) return null
  let type = file.type
  if (!type || type === 'application/octet-stream') {
    type = 'image/png'
  }
  if (!type.startsWith('image/')) return null
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const ext = type.split('/')[1]?.replace('jpeg', 'jpg') || 'png'
  const name =
    file.name && file.name !== 'image.png' && file.name.includes('.')
      ? file.name
      : `clipboard-${stamp}.${ext}`
  if (file.type === type && file.name === name) return file
  return new File([file], name, { type, lastModified: Date.now() })
}

/** 从 ClipboardEvent 取出图片文件 */
export function extractClipboardImageFiles(event: ClipboardEvent): File[] {
  const items = event.clipboardData?.items
  if (!items?.length) return []
  const imageFiles: File[] = []
  for (const item of items) {
    if (!item.type.startsWith('image/')) continue
    const file = item.getAsFile()
    if (file) imageFiles.push(file)
  }
  return imageFiles
}

/** 将剪切板图片转为 el-upload 可用的 UploadUserFile */
export function createUploadFilesFromClipboard(files: File[]): UploadUserFile[] {
  const created: UploadUserFile[] = []
  for (const file of files) {
    const normalized = normalizeClipboardImage(file)
    if (!normalized) continue
    pasteFileUid += 1
    const raw = Object.assign(normalized, { uid: pasteFileUid }) as UploadRawFile
    created.push({
      name: normalized.name,
      percentage: 0,
      status: 'ready' as const,
      size: normalized.size,
      raw,
      uid: pasteFileUid,
      url: URL.createObjectURL(normalized),
    })
  }
  return created
}

export function revokeUploadObjectUrls(files: UploadUserFile[]) {
  for (const file of files) {
    if (file.url?.startsWith('blob:')) {
      URL.revokeObjectURL(file.url)
    }
  }
}
