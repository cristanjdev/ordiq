import { redirect } from "next/navigation";

/** Courses & Sections became two pages; old links open Subjects. */
export default function CoursesSectionsPage() {
  redirect("/subjects");
}
