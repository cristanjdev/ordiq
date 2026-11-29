import { beforeEach, describe, expect, it } from "vitest";
import { generateSmallFixture, loadFixtureIntoStore } from "../fixtures/fixture.generator";
import { getMasterDataState, resetMasterDataState } from "../master-data/master-data.store";
import { clockTime, plainReply, withPlainLabels } from "./plain-language";

describe("plain language in AI answers", () => {
  let offeringCode = "";

  beforeEach(async () => {
    resetMasterDataState();
    await loadFixtureIntoStore(generateSmallFixture(), { actor: "dean" });
    offeringCode = getMasterDataState().offerings.keys().next().value ?? "";
  });

  it("rewrites the codes a non-technical reader cannot follow", () => {
    const off = getMasterDataState().offerings.get(offeringCode);
    const subject = off ? getMasterDataState().subjects.get(off.subjectCode) : undefined;
    const reply = plainReply(
      `- **Offering:** \`${offeringCode}\` (Meeting Index 1)\n- **Reason:** \`NO_COMMON_SLOT\`\n- Breaks \`HC-05\`; added a NO_CLASS_PERIOD rule.`,
    );
    expect(reply).not.toMatch(/OFF-|NO_COMMON_SLOT|NO_CLASS_PERIOD|Meeting Index|`/);
    expect(reply).toContain(`Section ${off?.sectionCode}`);
    if (subject) expect(reply).toContain(subject.name);
    expect(reply).toContain("meeting 2");
    expect(reply).toContain("no free time shared by faculty, room and section");
    expect(reply).toContain("HC-05 (wrong room type)");
    expect(reply).toContain("no-class period");
  });

  it("writes Section and Laboratory formally", () => {
    expect(plainReply("CHEM 111L Chemistry for Engineers (lab) (section G1A1-1, 1st meeting)")).toBe(
      "CHEM 111L Chemistry for Engineers (Laboratory) (Section G1A1-1, 1st meeting)",
    );
    expect(plainReply("Physics lab) and sections G1A1-1 and G1A1-2")).toBe("Physics Laboratory) and Sections G1A1-1 and G1A1-2");
    // Ordinary words are left alone.
    expect(plainReply("Each section has a lab block.")).toBe("Each section has a lab block.");
  });

  it("leaves ordinary text and unknown codes alone", () => {
    const text = "The schedule has 3 conflicts. HC-05 (wrong room type) is the main one. See OFF-UNKNOWN-X.";
    expect(plainReply(text)).toBe(text);
  });

  it("adds readable fields beside the codes in tool results", () => {
    const labelled = withPlainLabels({
      unscheduled: [{ offeringCode, meetingIndex: 0, reasonCode: "NO_ROOM_CAPACITY" }],
      entries: [{ offeringCode, weekday: "MONDAY", startMin: 780, endMin: 870 }],
      violations: [{ constraintId: "HC-01" }],
    }) as {
      unscheduled: Array<Record<string, unknown>>;
      entries: Array<Record<string, unknown>>;
      violations: Array<Record<string, unknown>>;
    };
    expect(labelled.unscheduled[0]).toMatchObject({ meetingNumber: 1, reason: "No room large enough" });
    expect(labelled.unscheduled[0]?.subjectName).toEqual(expect.any(String));
    expect(labelled.entries[0]?.time).toBe("Monday 1:00 PM–2:30 PM");
    expect(labelled.violations[0]?.ruleName).toBe("Faculty teaching two classes at once");
  });

  it("tells the time on a 12-hour clock", () => {
    expect(clockTime(450)).toBe("7:30 AM");
    expect(clockTime(720)).toBe("12:00 PM");
    expect(clockTime(1230)).toBe("8:30 PM");
  });
});
