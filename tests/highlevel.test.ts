import { describe, expect, it } from "vitest";
import { normalizePhone } from "@/lib/highlevel/phone";
import { surveyNameToService } from "@/lib/highlevel/survey";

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

describe("surveyNameToService", () => {
  it("strips the Google Ad 1-Step Funnel prefix", () => {
    expect(surveyNameToService("Google Ad 1-Step Funnel | Youth Development")).toBe("Youth Development");
  });

  it("strips an online-booking-split suffix", () => {
    expect(surveyNameToService("Google Ad 1-Step Funnel | Physio General - Online Booking Split")).toBe("Physio General");
  });

  it("strips a pipe-separated online-booking suffix", () => {
    expect(surveyNameToService("Google Ad 1-Step Funnel | Womens Health Physio | Online Booking")).toBe("Womens Health Physio");
  });

  it("strips the 2-Step Funnel prefix", () => {
    expect(surveyNameToService("2-Step Funnel | Application")).toBe("Application");
  });

  it("leaves an unrecognised survey name untouched", () => {
    expect(surveyNameToService("RSVP Form")).toBe("RSVP Form");
  });
});
