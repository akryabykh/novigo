const PAGE_SIZE = 250;

/** PostgREST caps rows per response, so long activity histories need several pages. */
export async function readPages<Row>(load: (from: number, to: number) => PromiseLike<{
  data: Row[] | null;
  error: unknown;
}>): Promise<Row[]> {
  const rows: Row[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await load(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    if (!data?.length) return rows;
    rows.push(...data);
    if (data.length < PAGE_SIZE) return rows;
  }
}
