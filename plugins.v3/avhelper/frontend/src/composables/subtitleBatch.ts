import { subtitleState, type SubtitleVersion } from './libraryFilter'

export interface BatchMovie {
  number?: string
  lib?: { id?: string; versions?: SubtitleVersion[] } | null
}

export interface BatchTarget {
  number: string
  id: string
  itemId: string
  sourceId: string
}

export function batchTargets(movies: BatchMovie[]): BatchTarget[] {
  const seen = new Set<string>()
  const targets: BatchTarget[] = []
  for (const { number, lib } of movies) {
    if (!number || !lib?.id) continue
    for (const source of lib.versions ?? []) {
      const { itemId, sourceId } = source
      if (!itemId || !sourceId || !source.canFetch || subtitleState(source) !== 'missing') continue
      const key = JSON.stringify([itemId, sourceId])
      if (seen.has(key)) continue
      seen.add(key)
      targets.push({ number, id: lib.id, itemId, sourceId })
    }
  }
  return targets
}
