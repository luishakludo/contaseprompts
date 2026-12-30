import type { SupabaseClient } from "@supabase/supabase-js"
import type { Reference, ReferenceCategory } from "./types"

// Perfis e categorias ficam em tabelas proprias (supabase/referencias.sql), uma linha por item.
// Salvar so escreve as linhas que mudaram, e excluir apenas marca a linha como apagada (nunca faz DELETE):
// assim um dispositivo desatualizado ou com falha de carregamento nao consegue sobrescrever nem perder as outras referencias.
// Se as tabelas ainda nao existirem, tudo continua funcionando nas linhas "ref:" e "refcat:" do app_state.
export const REFERENCE_PREFIX = "ref:"
export const CATEGORY_PREFIX = "refcat:"

const PAGE_SIZE = 500
const WRITE_BATCH = 100

interface Place {
  table: string
  prefix: string
}

interface Target {
  tables: boolean
  references: Place
  categories: Place
}

const LEGACY_TARGET: Target = {
  tables: false,
  references: { table: "app_state", prefix: REFERENCE_PREFIX },
  categories: { table: "app_state", prefix: CATEGORY_PREFIX },
}

const TABLES_TARGET: Target = {
  tables: true,
  references: { table: "reference_profiles", prefix: "" },
  categories: { table: "reference_categories", prefix: "" },
}

type Tombstone = { deleted?: boolean; deletedAt?: string }

interface SyncedEntry<T> {
  json: string
  item: T
}

export interface ReferenceSync {
  target: Target
  references: Map<string, SyncedEntry<Reference>>
  categories: Map<string, SyncedEntry<ReferenceCategory>>
}

export interface LoadedReferenceRows {
  references: Reference[]
  categories: ReferenceCategory[]
  deleted: Set<string>
  sync: ReferenceSync
  needsMigration: boolean
}

export const createReferenceSync = (): ReferenceSync => ({ target: LEGACY_TARGET, references: new Map(), categories: new Map() })

const stripReference = (item: Reference): Reference => (item.avatar ? { ...item, avatar: "" } : item)
const keepCategory = (item: ReferenceCategory): ReferenceCategory => item

async function fetchRows<T extends { id: string }>(client: SupabaseClient, place: Place): Promise<Array<T & Tombstone>> {
  const result: Array<T & Tombstone> = []
  for (let from = 0; ; from += PAGE_SIZE) {
    let query = client.from(place.table).select("id,data")
    if (place.prefix) query = query.like("id", `${place.prefix}%`)
    const { data, error } = await query.order("id").range(from, from + PAGE_SIZE - 1)
    if (error) throw error
    for (const row of data ?? []) {
      const item = row.data as (T & Tombstone) | null
      if (item && typeof item.id === "string") result.push(item)
    }
    if (!data || data.length < PAGE_SIZE) break
  }
  return result
}

// Erro sem codigo e falha de rede: nao decide nada, deixa o carregamento tentar de novo.
// Erro com codigo (tabela inexistente, sem permissao...) faz o site seguir pelo caminho antigo.
async function tablesAvailable(client: SupabaseClient): Promise<boolean> {
  const checks = await Promise.all([TABLES_TARGET.references, TABLES_TARGET.categories].map((place) => client.from(place.table).select("id").limit(1)))
  for (const { error } of checks) {
    if (!error) continue
    if (error.code) return false
    throw error
  }
  return true
}

const byCreatedDesc = (a: { createdAt: string }, b: { createdAt: string }) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0)
const byCreatedAsc = (a: { createdAt: string }, b: { createdAt: string }) => -byCreatedDesc(a, b)

function collect<T extends { id: string }>(rows: Array<T & Tombstone>, synced: Map<string, SyncedEntry<T>>, prepare: (item: T) => T, deleted: Set<string>): T[] {
  const items: T[] = []
  for (const row of rows) {
    if (row.deleted) {
      deleted.add(row.id)
      continue
    }
    const { deleted: _deleted, deletedAt: _deletedAt, ...item } = row
    items.push(item as unknown as T)
    synced.set(item.id as string, { json: JSON.stringify(prepare(item as unknown as T)), item: item as unknown as T })
  }
  return items
}

export async function loadReferenceRows(client: SupabaseClient): Promise<LoadedReferenceRows> {
  const target = (await tablesAvailable(client)) ? TABLES_TARGET : LEGACY_TARGET
  const [referenceRows, categoryRows] = await Promise.all([fetchRows<Reference>(client, target.references), fetchRows<ReferenceCategory>(client, target.categories)])

  const sync: ReferenceSync = { target, references: new Map(), categories: new Map() }
  const deleted = new Set<string>()
  const references = collect(referenceRows, sync.references, stripReference, deleted)
  const categories = collect(categoryRows, sync.categories, keepCategory, deleted)
  let needsMigration = false

  // Com as tabelas novas, o que ainda so existe nas linhas antigas entra na lista e e gravado nas tabelas no proximo salvamento.
  if (target.tables) {
    const known = new Set([...references, ...categories].map((item) => item.id).concat([...deleted]))
    const [legacyReferences, legacyCategories] = await Promise.all([
      fetchRows<Reference>(client, LEGACY_TARGET.references),
      fetchRows<ReferenceCategory>(client, LEGACY_TARGET.categories),
    ])
    for (const [rows, list] of [
      [legacyReferences, references],
      [legacyCategories, categories],
    ] as const) {
      for (const row of rows) {
        if (known.has(row.id)) continue
        if (row.deleted) {
          deleted.add(row.id)
          continue
        }
        const { deleted: _deleted, deletedAt: _deletedAt, ...item } = row
        ;(list as Array<{ id: string }>).push(item as { id: string })
        needsMigration = true
      }
    }
  }

  references.sort(byCreatedDesc)
  categories.sort(byCreatedAsc)
  return { references, categories, deleted, sync, needsMigration }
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

function plan<T extends { id: string }>(place: Place, items: T[], synced: Map<string, SyncedEntry<T>>, prepare: (item: T) => T, stamp: string): Planned {
  const rows: Planned["rows"] = []
  const commits: Planned["commits"] = []
  const present = new Set<string>()

  for (const item of items) {
    present.add(item.id)
    const clean = prepare(item)
    const json = JSON.stringify(clean)
    if (synced.get(item.id)?.json === json) continue
    rows.push({ id: `${place.prefix}${item.id}`, data: clean })
    commits.push(() => synced.set(item.id, { json, item: clean }))
  }
  for (const [id, entry] of synced) {
    if (present.has(id)) continue
    rows.push({ id: `${place.prefix}${id}`, data: { ...entry.item, deleted: true, deletedAt: stamp } })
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
  const { target } = sync
  const planned = [
    { place: target.references, ...plan(target.references, current.references, sync.references, stripReference, stamp) },
    { place: target.categories, ...plan(target.categories, current.categories, sync.categories, keepCategory, stamp) },
  ]

  for (const { place, rows, commits } of planned) {
    for (let start = 0; start < rows.length; start += WRITE_BATCH) {
      const { error } = await client.from(place.table).upsert(rows.slice(start, start + WRITE_BATCH), { onConflict: "id" })
      if (error) throw error
      for (const commit of commits.slice(start, start + WRITE_BATCH)) commit()
    }
  }
}
