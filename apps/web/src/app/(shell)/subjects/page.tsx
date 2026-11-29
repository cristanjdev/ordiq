import type { Metadata } from "next";
import { CurriculumWorkspace } from "@/features/curriculum/curriculum-workspace";

export const metadata: Metadata = { title: "Subjects" };

export default function SubjectsPage() {
  return <CurriculumWorkspace view="subjects" />;
}
