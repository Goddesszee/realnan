/** Documents accepted for identity checks: photos, PDF (including PDFs saved from WPS Office) and Word files. */
export const DOC_ACCEPT = 'image/jpeg,image/png,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.jpg,.jpeg,.png,.pdf,.doc,.docx'

const BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
}
const KNOWN = new Set(Object.values(BY_EXT))

/** The file's real type. Phones and apps like WPS often leave the type empty or generic, so fall back to the file extension. */
export function docType(file: File): string {
  const t = file.type.toLowerCase()
  if (KNOWN.has(t)) return t
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  return BY_EXT[ext] ?? t
}

export const isAllowedDoc = (file: File) => KNOWN.has(docType(file))
