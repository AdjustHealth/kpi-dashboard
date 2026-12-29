import { describe, expect, it } from "vitest";
import { normalizePhone } from "@/lib/highlevel/phone";

describe("normalizePhone", () => {
  it("strips the leading + and keeps the country code digits", () => {
    expect(normalizePhone("+61408630393")).toBe("61408630393");
  });

  it("strips spaces and parens from a human-formatted number", () => {
    expect(normalizePhone("+61 (408) 630 393")).toBe("61408630393");
  });

  it("returns null for null/undefined/empty input", () => {
    expect(normalizePhone(null)).toBeNull();
    expect(normalizePhone(undefined)).toBeNull();
    expect(normalizePhone("")).toBeNull();
  });

  it("returns null for a string with no digits at all", () => {
    expect(normalizePhone("n/a")).toBeNull();
  });
});
