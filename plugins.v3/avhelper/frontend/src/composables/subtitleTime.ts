export function formatSubtitleUploadTime(value: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.\d{1,6})?(Z|[+-]\d{2}:\d{2})?$/.exec(value)
  if (!match) return ''

  const [, day, time, offset] = match
  // Preserve the reported clock time if the source doesn't specify a timezone.
  if (!offset) return `${day} ${time}`

  const date = new Date(`${day}T${time}${offset}`)
  if (Number.isNaN(date.getTime())) return ''

  const pad = (part: number) => String(part).padStart(2, '0')
  const localDay = `${String(date.getFullYear()).padStart(4, '0')}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  const localTime = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  return `${localDay} ${localTime}`
}
