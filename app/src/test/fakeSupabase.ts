// In-memory stand-in for the supabase client (tests only): protocol_sessions and protocol_completions with the
// filters the Today card uses (eq, gte, lt, not is null, limit), insert, upsert, delete. Every other table answers empty.
// Two clients over one store = two devices on one account.
type Row = Record<string, unknown>
export type Store = { protocol_sessions: Row[]; protocol_completions: Row[]; log: string[] }
export const newStore = (): Store => ({ protocol_sessions: [], protocol_completions: [], log: [] })

export function fakeSupabase(store: Store) {
  let seq = 0
  function from(table: string) {
    const filters: Array<(r: Row) => boolean> = []
    let op: 'select' | 'insert' | 'upsert' | 'delete' = 'select'
    let payload: Row[] = []
    let countMode = false
    let lim: number | null = null
    let single = false
    const rows = (): Row[] => ((store as unknown as Record<string, Row[]>)[table] ?? [])
    const b: Record<string, unknown> = {}
    const chain = (fn: (...a: unknown[]) => void) => (...a: unknown[]) => { fn(...a); return b }
    Object.assign(b, {
      select: chain((_c: unknown, o?: unknown) => { if ((o as { count?: string })?.count) countMode = true }),
      eq: chain((k: unknown, v: unknown) => filters.push(r => r[k as string] === v)),
      gte: chain((k: unknown, v: unknown) => filters.push(r => String(r[k as string]) >= String(v))),
      lt: chain((k: unknown, v: unknown) => filters.push(r => String(r[k as string]) < String(v))),
      not: chain((k: unknown) => filters.push(r => r[k as string] != null)),
      or: chain(() => {}), in: chain(() => {}), neq: chain(() => {}), is: chain(() => {}), lte: chain(() => {}), gt: chain(() => {}), contains: chain(() => {}),
      order: chain(() => {}), limit: chain((n: unknown) => { lim = n as number }),
      maybeSingle: chain(() => { single = true }), single: chain(() => { single = true }),
      insert: chain((p: unknown) => { op = 'insert'; payload = Array.isArray(p) ? p as Row[] : [p as Row] }),
      upsert: chain((p: unknown) => { op = 'upsert'; payload = Array.isArray(p) ? p as Row[] : [p as Row] }),
      delete: chain(() => { op = 'delete' }),
      then(res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) {
        try { return Promise.resolve(run()).then(res, rej) } catch (e) { return Promise.reject(e).then(res, rej) }
      },
    })
    function run() {
      const known = table === 'protocol_sessions' || table === 'protocol_completions'
      if (op === 'insert' || op === 'upsert') {
        if (!known) return { data: null, error: null }
        const t = rows()
        for (const p of payload) {
          if (table === 'protocol_sessions') {
            const hit = t.find(r => r.user_id === p.user_id && r.session_date === p.session_date)
            if (hit) { if (op === 'insert') return { data: null, error: { code: '23505', message: 'dup' } }; Object.assign(hit, p); continue }
          }
          t.push({ id: `row-${++seq}`, ...p })
        }
        store.log.push(`${op} ${table} ${payload.length}`)
        return { data: null, error: null }
      }
      if (!known) return { data: single ? null : [], error: null, count: 0 }
      const match = rows().filter(r => filters.every(f => f(r)))
      if (op === 'delete') {
        const t = rows(); for (const m of match) t.splice(t.indexOf(m), 1)
        store.log.push(`delete ${table} ${match.length}`)
        return { data: null, error: null }
      }
      const data = lim != null ? match.slice(0, lim) : match
      return { data: single ? (data[0] ?? null) : data, error: null, count: countMode ? match.length : null }
    }
    return b
  }
  return {
    from,
    rpc: async () => ({ data: null, error: null }),
    auth: { getUser: async () => ({ data: { user: null }, error: null }), getSession: async () => ({ data: { session: null }, error: null }) },
  }
}
