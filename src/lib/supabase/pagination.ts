export const SUPABASE_PAGE_SIZE = 1000;
const DEFAULT_MAX_PAGES = 200; // 200,000 rows safety cap to prevent infinite loops

export interface PagedQueryResult<T> {
  data: T[] | null;
  error: { message: string } | null;
}

/**
 * Fetches every row from an RLS-scoped Supabase query in deterministic chunks
 * using `.range(from, to)` so PostgREST's default 1,000-row cap never silently
 * truncates financial, attendance, or student directory totals.
 *
 * IMPORTANT: Callers MUST include a deterministic `.order("id", { ascending: true })`
 * (or append `.order("id", { ascending: true })` as a tie-breaker) inside `fetchPage`.
 */
export async function fetchAllPaged<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PagedQueryResult<T>>,
  options?: { pageSize?: number; maxPages?: number }
): Promise<{ data: T[]; error: { message: string } | null }> {
  const pageSize = Math.min(
    SUPABASE_PAGE_SIZE,
    Math.max(1, Math.floor(options?.pageSize ?? SUPABASE_PAGE_SIZE))
  );
  const maxPages = Math.max(1, Math.floor(options?.maxPages ?? DEFAULT_MAX_PAGES));

  const all: T[] = [];
  let from = 0;

  for (let page = 0; page < maxPages; page += 1) {
    const to = from + pageSize - 1;
    const { data, error } = await fetchPage(from, to);
    if (error) {
      return { data: [], error };
    }
    const rows = data ?? [];
    all.push(...rows);
    if (rows.length < pageSize) {
      return { data: all, error: null };
    }
    from += pageSize;
  }

  return {
    data: [],
    error: {
      message: `Pagination safety limit exceeded (>${maxPages * pageSize} rows).`,
    },
  };
}
