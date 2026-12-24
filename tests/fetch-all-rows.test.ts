import { expect, test } from "vitest";
import { fetchAllRows } from "../lib/fetch-all-rows";

const table = Array.from({ length: 1201 }, (_, id) => ({ id }));

test("reads every row past the first batch", async () => {
  const calls: number[] = [];
  const { data } = await fetchAllRows(async (from, to) => {
    calls.push(from);
    return { data: table.slice(from, to + 1), error: null };
  });
  expect(data).toEqual(table);
  expect(calls).toEqual([0, 500, 1000]);
});

test("stops after an exact multiple and handles no rows", async () => {
  const read = (rows: { id: number }[]) =>
    fetchAllRows(async (from, to) => ({ data: rows.slice(from, to + 1), error: null }), 10);
  expect((await read(table.slice(0, 20))).data).toHaveLength(20);
  expect((await read([])).data).toEqual([]);
});

test("a failed batch is an error, not a short list", async () => {
  const result = await fetchAllRows(async (from, to) =>
    from === 0
      ? { data: table.slice(from, to + 1), error: null }
      : { data: null, error: { message: "timeout" } }
  );
  expect(result).toEqual({ data: null, error: { message: "timeout" } });
});
