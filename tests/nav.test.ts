import { describe, expect, it } from "vitest";
import { buildNav } from "@/lib/nav";
import { AccessContext } from "@/lib/auth/access";

function access(overrides: Partial<AccessContext> = {}): AccessContext {
  return { isDirector: false, allowedProviderRoles: [], allowedSections: [], ...overrides };
}

function labels(nav: ReturnType<typeof buildNav>) {
  return nav.map((g) => g.label);
}

describe("buildNav", () => {
  it("gives a director every group, including Configuration", () => {
    const nav = buildNav(access({ isDirector: true }));
    expect(labels(nav)).toEqual([
      "Overview",
      "Data Entry",
      "Clinic Reports",
      "Meetings",
      "Team",
      "Clinical Training",
      "Adjust Gym",
      "Assessment Tool",
      "Consultation Templates",
      "Marketing",
      "Configuration",
    ]);
  });

  it("combines Marketing and Referral Tracker into one nav group, each independently grantable", () => {
    const marketingOnly = buildNav(access({ allowedSections: ["marketing"] }));
    expect(marketingOnly.find((g) => g.label === "Marketing")?.items.map((i) => i.label)).toEqual(["Overview", "Data Analysis"]);

    const referralsOnly = buildNav(access({ allowedSections: ["referrals"] }));
    expect(referralsOnly.find((g) => g.label === "Marketing")?.items.map((i) => i.label)).toEqual(["Referral Tracker"]);

    const both = buildNav(access({ allowedSections: ["marketing", "referrals"] }));
    expect(both.find((g) => g.label === "Marketing")?.items.map((i) => i.label)).toEqual([
      "Overview",
      "Referral Tracker",
      "Data Analysis",
    ]);
  });

  it("gives a login with no grants only Overview", () => {
    const nav = buildNav(access());
    expect(labels(nav)).toEqual(["Overview"]);
  });

  it("Overview always has Home and My Dashboard, regardless of grants", () => {
    const nav = buildNav(access());
    const overview = nav.find((g) => g.label === "Overview")!;
    expect(overview.items.map((i) => i.href)).toEqual(["/home", "/me"]);
  });

  it("never shows Configuration to a non-director, no matter what sections are granted", () => {
    const nav = buildNav(access({ allowedSections: ["data_entry", "clinic_reports", "meetings", "team", "adjust_gym", "assessment_tool"] }));
    expect(labels(nav)).not.toContain("Configuration");
  });

  it("shows only the sections a restricted login was actually granted", () => {
    const nav = buildNav(access({ allowedSections: ["adjust_gym"] }));
    expect(labels(nav)).toEqual(["Overview", "Adjust Gym"]);
  });

  it("Marcio-style partial Meetings access shows only Providers, not Senior Physio or Admin", () => {
    const nav = buildNav(access({ allowedProviderRoles: ["physio", "massage", "ep"] }));
    const meetings = nav.find((g) => g.label === "Meetings");
    expect(meetings?.items.map((i) => i.label)).toEqual(["Providers"]);
  });

  it("full 'meetings' section access unlocks Providers, Senior Physio, and Admin together", () => {
    const nav = buildNav(access({ allowedSections: ["meetings"] }));
    const meetings = nav.find((g) => g.label === "Meetings");
    expect(meetings?.items.map((i) => i.label)).toEqual(["Providers", "Senior Physio", "Admin"]);
  });

  it("omits Meetings entirely when there's no role or section access to any of its pages", () => {
    const nav = buildNav(access({ allowedSections: ["team"] }));
    expect(labels(nav)).not.toContain("Meetings");
  });

  it("specialty_services-only access shows a Clinic Reports group with just Specialty Services", () => {
    const nav = buildNav(access({ allowedSections: ["specialty_services"] }));
    const clinicReports = nav.find((g) => g.label === "Clinic Reports");
    expect(clinicReports?.items.map((i) => i.label)).toEqual(["Specialty Services"]);
  });

  it("full 'clinic_reports' section access unlocks every Clinic Reports page, including Specialty Services", () => {
    const nav = buildNav(access({ allowedSections: ["clinic_reports"] }));
    const clinicReports = nav.find((g) => g.label === "Clinic Reports");
    expect(clinicReports?.items.map((i) => i.label)).toContain("Specialty Services");
    expect(clinicReports?.items.length).toBeGreaterThan(1);
  });

  it("Team and Clinical Training are granted independently — a Team-only login doesn't see Clinical Training", () => {
    const nav = buildNav(access({ allowedSections: ["team"] }));
    expect(labels(nav)).toContain("Team");
    expect(labels(nav)).not.toContain("Clinical Training");
  });

  it("a clinical_training-only login (e.g. Marcio, Sam) sees Clinical Training without Team's Performance Reviews", () => {
    const nav = buildNav(access({ allowedSections: ["clinical_training"] }));
    expect(labels(nav)).toContain("Clinical Training");
    expect(labels(nav)).not.toContain("Team");
    const clinicalTraining = nav.find((g) => g.label === "Clinical Training");
    expect(clinicalTraining?.items.map((i) => i.href)).toEqual(["/training"]);
  });

  it("puts the clinic-wide Dashboard under Clinic Reports, not Overview", () => {
    const nav = buildNav(access({ isDirector: true }));
    const overview = nav.find((g) => g.label === "Overview")!;
    const clinicReports = nav.find((g) => g.label === "Clinic Reports")!;
    expect(overview.items.map((i) => i.href)).not.toContain("/dashboard");
    expect(clinicReports.items.map((i) => i.href)).toContain("/dashboard");
  });
});
