import { describe, expect, it } from "vitest";
import { trainingPlanTrainers } from "@/lib/trainingPlan";

describe("trainingPlanTrainers", () => {
  it("keeps only Michael, Sam and Marcio — the three people who actually run Clinical Training sessions", () => {
    const providers = [
      { id: "1", name: "Michael Houbert" },
      { id: "2", name: "Sam Johnston" },
      { id: "3", name: "Marcio dos Santos" },
      { id: "4", name: "Imogen O'Neill" },
      { id: "5", name: "Nick Baxter" },
    ];
    expect(trainingPlanTrainers(providers).map((p) => p.name)).toEqual(["Michael Houbert", "Sam Johnston", "Marcio dos Santos"]);
  });

  it("returns an empty list when none of the three are in the input", () => {
    expect(trainingPlanTrainers([{ id: "4", name: "Imogen O'Neill" }])).toEqual([]);
  });

  it("matches regardless of case or exact surname formatting — the real bug this fixes: Marcio missing from the picker over a casing mismatch against however his name actually landed in the database", () => {
    const providers = [
      { id: "1", name: "michael houbert" },
      { id: "2", name: "SAM JOHNSTON" },
      { id: "3", name: "Marcio Dos Santos" },
    ];
    expect(trainingPlanTrainers(providers).map((p) => p.name)).toEqual(["michael houbert", "SAM JOHNSTON", "Marcio Dos Santos"]);
  });

  it("matches on first name alone, so a surname change or typo elsewhere still keeps the right person listed", () => {
    expect(trainingPlanTrainers([{ id: "3", name: "Marcio" }]).map((p) => p.name)).toEqual(["Marcio"]);
  });
});
