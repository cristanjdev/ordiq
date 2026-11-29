import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isGenericFacultyLabel } from "@/lib/generic-faculty";
import { setAuditSinkForTests } from "../../platform/audit";
import { executeAiTool } from "../ai/tools";
import { generateSmallFixture, loadFixtureIntoStore } from "../fixtures/fixture.generator";
import { buildProblemSnapshot } from "../generation/generation.service";
import { roomInputSchema, subjectInputSchema } from "../master-data/master-data.schema";
import { getMasterDataState, resetMasterDataState } from "../master-data/master-data.store";

/** Client revisions, November 2026: facility types and college-wide rules. */
describe("college-wide rules and facility types", () => {
  let termCode = "";

  beforeEach(async () => {
    resetMasterDataState();
    setAuditSinkForTests({
      write: async (input) => ({ ...input, id: crypto.randomUUID(), createdAt: new Date() }),
    });
    const fixture = generateSmallFixture();
    await loadFixtureIntoStore(fixture, { actor: "dean" });
    termCode = fixture.term.code;
  });

  afterEach(() => {
    setAuditSinkForTests(null);
  });

  it("lets the AI add a college-wide rule that takes effect at once", async () => {
    const result = await executeAiTool(
      "add_directive",
      { termCode, type: "NO_CLASS_PERIOD", hardness: "HARD", startMin: 720, endMin: 780 },
      "dean",
    );
    expect(result.rawResult).toMatchObject({ added: true, type: "NO_CLASS_PERIOD" });
    const saved = [...getMasterDataState().directives.values()].find((d) => d.type === "NO_CLASS_PERIOD");
    expect(saved).toMatchObject({ approved: true, hardness: "HARD", startMin: 720, endMin: 780 });
  });

  it("does not add a rule that is missing a detail, and says what is missing", async () => {
    const before = getMasterDataState().directives.size;
    const result = await executeAiTool(
      "add_directive",
      { termCode, type: "YEAR_LEVEL_TIME_WINDOW", hardness: "HARD", startMin: 450, endMin: 1050 },
      "dean",
    );
    expect(result.rawResult).toMatchObject({ added: false });
    expect(String((result.rawResult as { message: string }).message)).toMatch(/year level/i);
    expect(getMasterDataState().directives.size).toBe(before);
  });

  it("sends the year level, facility types and generic faculty to the engine", async () => {
    await executeAiTool(
      "add_directive",
      { termCode, type: "YEAR_LEVEL_TIME_WINDOW", hardness: "HARD", yearLevel: 1, startMin: 450, endMin: 1050 },
      "dean",
    );
    const state = getMasterDataState();
    const lab = [...state.offerings.values()].find((o) => o.termCode === termCode && o.component === "LAB");
    if (lab) {
      const subject = state.subjects.get(lab.subjectCode);
      if (subject) subject.requiredFacilityType = "PHYSICS_LAB";
    }
    const tba = state.faculty.values().next().value;
    if (tba) tba.name = "PE FACULTY";

    const problem = buildProblemSnapshot(termCode);
    expect((problem.directives ?? []).find((d) => d.type === "YEAR_LEVEL_TIME_WINDOW")).toMatchObject({
      year_level: 1,
      start_min: 450,
      end_min: 1050,
    });
    if (lab) {
      expect((problem.offerings ?? []).find((o) => o.code === lab.code)?.required_facility_type).toBe("PHYSICS_LAB");
    }
    if (tba) expect((problem.faculty ?? []).find((f) => f.code === tba.code)?.generic).toBe(true);
  });

  it("recognizes generic faculty labels and nothing else", () => {
    for (const label of ["TBA", "tba", "PE FACULTY", "NSTP FACULTY", "CA Faculty", "To be announced"]) {
      expect(isGenericFacultyLabel(label), label).toBe(true);
    }
    for (const name of ["Engr. Maria Clara Santos", "Faculty Member", "Faculty of Arts Dean"]) {
      expect(isGenericFacultyLabel(name), name).toBe(false);
    }
  });

  it("reads a room's facility type from its label and derives lecture or laboratory", () => {
    const base = { code: "PHY-101", name: "Physics Laboratory", capacity: 30 };
    expect(roomInputSchema.parse({ ...base, facilityType: "Physics Lab" })).toMatchObject({
      facilityType: "PHYSICS_LAB",
      type: "LAB",
    });
    expect(roomInputSchema.parse({ ...base, facilityType: "LECTURE_ROOM" })).toMatchObject({
      facilityType: "LECTURE_ROOM",
      type: "LECTURE",
    });
    // Older workbooks with only a room type still import.
    expect(roomInputSchema.parse({ ...base, type: "LAB" })).toMatchObject({ facilityType: null, type: "LAB" });
    expect(roomInputSchema.safeParse({ ...base, facilityType: "Swimming Pool" }).success).toBe(false);
  });

  it("only takes a laboratory facility type for a subject", () => {
    const subject = {
      code: "PHYS101L",
      name: "Physics Lab",
      yearLevel: 1,
      category: "SCIENCE",
      units: 1,
      contactHours: 3,
      lectureHours: 0,
      labHours: 3,
    };
    expect(subjectInputSchema.parse({ ...subject, requiredFacilityType: "Physics Lab" }).requiredFacilityType).toBe(
      "PHYSICS_LAB",
    );
    expect(subjectInputSchema.safeParse({ ...subject, requiredFacilityType: "Lecture Room" }).success).toBe(false);
  });
});
