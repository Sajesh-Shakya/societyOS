/**
 * Builds attendance URLs scoped inside a societyOS society profile.
 * Maps society-copilot's `/admin/*` paths to `/app/s/<societyId>/attendance/*`
 * and `/sessions*` to `/app/s/<societyId>/attendance/sessions*`.
 */
export function clubPath(societyId: string, subPath: string): string {
  const normalized = subPath.startsWith("/") ? subPath : `/${subPath}`;
  const stripped = normalized.startsWith("/admin/") ? normalized.slice("/admin".length) : normalized;
  return `/app/s/${encodeURIComponent(societyId)}/attendance${stripped}`;
}
