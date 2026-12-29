import { describe, expect, it } from "vitest";
import { referralFlag } from "@/lib/referrals";

const BASE = {
  outcome: "pending",
  referral_date: "2026-12-20",
  phone_call_date: null as string | null,
  follow_up_due_date: null as string | null,
  follow_up_call_date: null as string | null,
};

describe("referralFlag", () => {
  it("flags a lead with no phone call logged, once it's not today", () => {
    expect(referralFlag(BASE, "2026-12-21")).toBe("needs_first_call");
  });

  it("does not flag a lead referred today with no phone call yet", () => {
    expect(referralFlag(BASE, "2026-12-20")).toBeNull();
  });

  it("flags an overdue follow-up once the due date has passed with no second call logged", () => {
    const r = { ...BASE, phone_call_date: "2026-12-20", follow_up_due_date: "2026-12-24" };
    expect(referralFlag(r, "2026-12-25")).toBe("follow_up_overdue");
  });

  it("does not flag a follow-up whose due date hasn't arrived yet", () => {
    const r = { ...BASE, phone_call_date: "2026-12-20", follow_up_due_date: "2026-12-24" };
    expect(referralFlag(r, "2026-12-23")).toBeNull();
  });

  it("does not flag once the follow-up call has been logged", () => {
    const r = { ...BASE, phone_call_date: "2026-12-20", follow_up_due_date: "2026-12-24", follow_up_call_date: "2026-12-24" };
    expect(referralFlag(r, "2026-12-26")).toBeNull();
  });

  it("never flags a booked or declined lead, however old", () => {
    expect(referralFlag({ ...BASE, outcome: "booked" }, "2027-01-01")).toBeNull();
    expect(referralFlag({ ...BASE, outcome: "declined" }, "2027-01-01")).toBeNull();
  });
});
