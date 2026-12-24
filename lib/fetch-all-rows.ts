// Read every matching row in batches. Use it when rows are filtered or merged in
// code after the query, so a page of results can't be asked for in the database.

export const FETCH_BATCH_SIZE = 500;

type Page<T> = { data: T[] | null; error: { message: string } | null };

/**
 * `fetchPage` must return a stable order (end with a unique column such as id).
 * An error on any batch is returned with no rows, never as a short list.
 */
export async function fetchAllRows<T>(
  fetchPage: (from: number, to: number) => PromiseLike<Page<T>>,
  batchSize = FETCH_BATCH_SIZE
): Promise<Page<T>> {
  const rows: T[] = [];
  for (let from = 0; ; from += batchSize) {
    const { data, error } = await fetchPage(from, from + batchSize - 1);
    if (error) return { data: null, error };
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < batchSize) return { data: rows, error: null };
  }
}
