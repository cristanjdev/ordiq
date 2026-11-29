/**
 * Generic faculty labels such as TBA, PE FACULTY, NSTP FACULTY or CA FACULTY
 * stand for whoever another department assigns, not one person, so the
 * schedule never treats them as one teacher (no overlap or load limits).
 */
const GENERIC_FACULTY = /^(tba|tbd|to be announced|to be assigned|[a-z0-9 &/.-]*\bfaculty)$/i;

export function isGenericFacultyLabel(name: string): boolean {
  return GENERIC_FACULTY.test(name.trim());
}
