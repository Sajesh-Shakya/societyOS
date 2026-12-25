// Reads a pack pasted from Society OS. A pack is text someone pasted, so nothing in it is trusted:
// it is read as data, checked against this exact shape, and anything else is refused.
(() => {
  const KINDS = new Set(["text", "longtext", "number", "date", "time", "choice", "multi", "confirm"]);
  const short = (v, max) => typeof v === "string" && v.length <= max;

  /** @returns { pack } or { error } */
  globalThis.societyOsReadPack = (pasted) => {
    let raw;
    try {
      raw = JSON.parse(String(pasted).trim());
    } catch {
      return { error: "That is not a Society OS pack. Copy it again with “Copy for the form helper”." };
    }
    if (!raw || typeof raw !== "object" || raw.societyOs !== 1 || !Array.isArray(raw.fields)) return { error: "That is not a Society OS pack. Copy it again with “Copy for the form helper”." };
    if (raw.fields.length === 0) return { error: "This pack has no answers in it yet." };
    if (raw.fields.length > 300) return { error: "This pack is too long to be a single form." };
    const fields = [];
    for (const f of raw.fields) {
      const value = Array.isArray(f?.value) ? f.value : [f?.value];
      // Only a question that takes several options may carry a list.
      if (!f || (Array.isArray(f.value) && f.kind !== "multi") || !short(f.label, 500) || !KINDS.has(f.kind) || value.length > 60 || !value.every((v) => short(v, 20000))) return { error: "This pack is damaged. Copy it again from Society OS." };
      fields.push({ label: f.label, kind: f.kind, value: Array.isArray(f.value) ? value : value[0] });
    }
    return { pack: { societyOs: 1, title: short(raw.title, 300) ? raw.title : "", fields } };
  };
})();
