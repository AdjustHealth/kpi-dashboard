import { describe, expect, it } from "vitest";
import { computeDropOutRateByWeek, DropOutRateRow } from "@/lib/clinicData";

describe("computeDropOutRateByWeek", () => {
  it("is the % of distinct cancelling clients with no future booking that week", () => {
    const rows: DropOutRateRow[] = [
      { week_ending: "2026-11-01", client: "Alice", next_booking: null },
      { week_ending: "2026-11-01", client: "Bob", next_booking: "2026-11-10" },
      { week_ending: "2026-11-01", client: "Carol", next_booking: null },
    ];
    const result = computeDropOutRateByWeek(rows, ["2026-11-01"]);
    expect(result).toEqual([{ week_ending: "2026-11-01", value: 2 / 3, detail: "2 of 3" }]);
  });

  it("a client isn't counted as dropped out if a DIFFERENT cancellation of theirs that same week shows a future booking -- the real bug: used to count a client as dropped out if ANY of their rows had no booking, even when another row for them that same week was genuinely rebooked", () => {
    const rows: DropOutRateRow[] = [
      // Alice cancelled twice this week -- one slot never rebooked, the other was.
      { week_ending: "2026-11-01", client: "Alice", next_booking: null },
      { week_ending: "2026-11-01", client: "Alice", next_booking: "2026-11-15" },
      { week_ending: "2026-11-01", client: "Bob", next_booking: null },
    ];
    const result = computeDropOutRateByWeek(rows, ["2026-11-01"]);
    // Only Bob (no booking at all) is a real drop-out -- 1 of 2 clients, not
    // the old buggy 2 of 2 (which would have wrongly counted Alice too).
    expect(result).toEqual([{ week_ending: "2026-11-01", value: 0.5, detail: "1 of 2" }]);
  });

  it("returns null, not 0%, for a week with no cancellations at all -- there's nothing to divide by, not a perfect week", () => {
    const result = computeDropOutRateByWeek([], ["2026-11-01"]);
    expect(result).toEqual([{ week_ending: "2026-11-01", value: null, detail: null }]);
  });

  it("computes each requested week independently", () => {
    const rows: DropOutRateRow[] = [
      { week_ending: "2026-11-01", client: "Alice", next_booking: null },
      { week_ending: "2026-11-08", client: "Bob", next_booking: "2026-11-20" },
    ];
    const result = computeDropOutRateByWeek(rows, ["2026-11-01", "2026-11-08"]);
    expect(result).toEqual([
      { week_ending: "2026-11-01", value: 1, detail: "1 of 1" },
      { week_ending: "2026-11-08", value: 0, detail: "0 of 1" },
    ]);
  });
});
