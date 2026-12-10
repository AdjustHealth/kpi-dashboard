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
});
