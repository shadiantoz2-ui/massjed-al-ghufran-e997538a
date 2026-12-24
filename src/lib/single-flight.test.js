import { describe, test, expect } from "bun:test";
import { singleFlight } from "./single-flight.ts";

describe("student read deduplication", () => {
  test("simultaneous requests share one read", async () => {
    let calls = 0;
    const read = async () => { calls++; return [1, 2]; };
    const [a, b] = await Promise.all([singleFlight("same", read), singleFlight("same", read)]);
    expect(calls).toBe(1);
    expect(a).toEqual(b);
  });
  test("completed reads are never reused after data changes", async () => {
    let value = 1;
    expect(await singleFlight("fresh", async () => value)).toBe(1);
    value = 2;
    expect(await singleFlight("fresh", async () => value)).toBe(2);
  });
  test("different users and students never share a request", async () => {
    const results = await Promise.all([
      singleFlight("user-a:student-a", async () => 1),
      singleFlight("user-b:student-a", async () => 2),
      singleFlight("user-a:student-b", async () => 3),
    ]);
    expect(results).toEqual([1, 2, 3]);
  });
  test("failed requests do not block retries", async () => {
    await expect(singleFlight("retry", async () => { throw new Error("offline"); })).rejects.toThrow("offline");
    expect(await singleFlight("retry", async () => "restored")).toBe("restored");
  });
});