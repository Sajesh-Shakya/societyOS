/** UK academic years run 1 August to 31 July and are written "2026/27". */
export function academicYearOf(iso: string): string {
  const year = Number(iso.slice(0, 4));
  const start = iso.slice(5) >= "08-01" ? year : year - 1;
  return formatAcademicYear(start);
}

export const formatAcademicYear = (startYear: number): string =>
  `${startYear}/${String((startYear + 1) % 100).padStart(2, "0")}`;

export const ACADEMIC_YEAR = /^\d{4}\/\d{2}$/;

export function nextAcademicYear(year: string): string {
  if (!ACADEMIC_YEAR.test(year)) throw new RangeError(`Invalid academic year: ${year}`);
  return formatAcademicYear(Number(year.slice(0, 4)) + 1);
}
