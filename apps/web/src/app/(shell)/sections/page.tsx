import type { Metadata } from "next";
import { CurriculumWorkspace } from "@/features/curriculum/curriculum-workspace";
import { ProgramsTermsSection } from "@/features/curriculum/programs-terms-section";

export const metadata: Metadata = { title: "Sections" };

export default function SectionsPage() {
  return (
    <div className="space-y-5">
      <CurriculumWorkspace view="sections" />
      <ProgramsTermsSection />
    </div>
  );
}
