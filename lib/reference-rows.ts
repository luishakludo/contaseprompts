import type { SupabaseClient } from "@supabase/supabase-js"
import type { Reference, ReferenceCategory } from "./types"

// Cada perfil ("ref:<id>") e cada categoria ("refcat:<id>") fica na sua propria linha.
// Salvar so escreve as linhas que mudaram, e excluir apenas marca a linha como apagada (nunca faz DELETE):
// assim um dispositivo desatualizado ou com falha de carregamento nao consegue sobrescrever nem perder as outras referencias.
export const REFERENCE_PREFIX = "ref:"
export const CATEGORY_PREFIX = "refcat:"

const TABLE = "app_state"
const PAGE_SIZE = 500
const WRITE_BATCH = 100

type Tombstone = { deleted?: boolean; deletedAt?: string }

interface SyncedEntry<T> {
  json: string
  item: T
}

export interface ReferenceSync {
  references: Map<string, SyncedEntry<Reference>>
  categories: Map<string, SyncedEntry<ReferenceCategory>>
}

export interface LoadedReferenceRows {
  references: Reference[]
  categories: ReferenceCategory[]
  deleted: Set<string>
  sync: ReferenceSync
}

export const createReferenceSync = (): ReferenceSync => ({ references: new Map(), categories: new Map() })

const stripReference = (item: Reference): Reference => (item.avatar ? { ...item, avatar: "" } : item)
const keepCategory = (item: ReferenceCategory): ReferenceCategory => item

async function fetchRows<T extends { id: string }>(client: SupabaseClient, prefix: string): Promise<Array<T & Tombstone>> {
  const result: Array<T & Tombstone> = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await client
      .from(TABLE)
      .select("id,data")
      .like("id", `${prefix}%`)
      .order("id")
      .range(from, from + PAGE_SIZE - 1)
    if (error) throw error
    for (const row of data ?? []) {
      const item = row.data as (T & Tombstone) | null
      if (item && typeof item.id === "string") result.push(item)
    }
    if (!data || data.length < PAGE_SIZE) break
  }
  return result
}

const byCreatedDesc = (a: { createdAt: string }, b: { createdAt: string }) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0)
const byCreatedAsc = (a: { createdAt: string }, b: { createdAt: string }) => -byCreatedDesc(a, b)

export async function loadReferenceRows(client: SupabaseClient): Promise<LoadedReferenceRows> {
  const [referenceRows, categoryRows] = await Promise.all([fetchRows<Reference>(client, REFERENCE_PREFIX), fetchRows<ReferenceCategory>(client, CATEGORY_PREFIX)])

  const sync = createReferenceSync()
  const deleted = new Set<string>()
  const references: Reference[] = []
  const categories: ReferenceCategory[] = []

  for (const row of referenceRows) {
    if (row.deleted) {
      deleted.add(row.id)
      continue
    }
    const { deleted: _deleted, deletedAt: _deletedAt, ...item } = row
    references.push(item)
    sync.references.set(item.id, { json: JSON.stringify(stripReference(item)), item })
  }
  for (const row of categoryRows) {
    if (row.deleted) {
      deleted.add(row.id)
      continue
    }
    const { deleted: _deleted, deletedAt: _deletedAt, ...item } = row
    categories.push(item)
    sync.categories.set(item.id, { json: JSON.stringify(item), item })
  }

  references.sort(byCreatedDesc)
  categories.sort(byCreatedAsc)
  return { references, categories, deleted, sync }
}

// Itens que ainda estao so na linha antiga "main" (sem linha propria e nao apagados) entram na lista para serem migrados.
export function withLegacyItems<T extends { id: string }>(fromRows: T[], legacy: T[], deleted: Set<string>): T[] {
  const known = new Set(fromRows.map((item) => item.id))
  return [...fromRows, ...legacy.filter((item) => !known.has(item.id) && !deleted.has(item.id))]
}

interface Planned {
  rows: Array<{ id: string; data: object }>
  commits: Array<() => void>
}

function plan<T extends { id: string }>(prefix: string, items: T[], synced: Map<string, SyncedEntry<T>>, prepare: (item: T) => T, stamp: string): Planned {
  const rows: Planned["rows"] = []
  const commits: Planned["commits"] = []
  const present = new Set<string>()

  for (const item of items) {
    present.add(item.id)
    const clean = prepare(item)
    const json = JSON.stringify(clean)
    if (synced.get(item.id)?.json === json) continue
    rows.push({ id: `${prefix}${item.id}`, data: clean })
    commits.push(() => synced.set(item.id, { json, item: clean }))
  }
  for (const [id, entry] of synced) {
    if (present.has(id)) continue
    rows.push({ id: `${prefix}${id}`, data: { ...entry.item, deleted: true, deletedAt: stamp } })
    commits.push(() => synced.delete(id))
  }
  return { rows, commits }
}

export async function saveReferenceRows(
  client: SupabaseClient,
  current: { references: Reference[]; categories: ReferenceCategory[] },
  sync: ReferenceSync,
): Promise<void> {
  const stamp = new Date().toISOString()
  const planned = [
    plan(REFERENCE_PREFIX, current.references, sync.references, stripReference, stamp),
    plan(CATEGORY_PREFIX, current.categories, sync.categories, keepCategory, stamp),
  ]
  const rows = planned.flatMap((entry) => entry.rows)
  const commits = planned.flatMap((entry) => entry.commits)

  for (let start = 0; start < rows.length; start += WRITE_BATCH) {
    const { error } = await client.from(TABLE).upsert(rows.slice(start, start + WRITE_BATCH), { onConflict: "id" })
    if (error) throw error
    for (const commit of commits.slice(start, start + WRITE_BATCH)) commit()
  }
}
