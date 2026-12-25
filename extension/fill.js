// Types a Society OS pack into the form on this page. Runs in the page the committee member already
// has open and signed in to, only when they press the button in the helper.
//
// What it never does: press a button, follow a link, submit a form, read or type a password,
// attach a file, read what is already on the page beyond the names of its boxes, or send anything
// anywhere. It sets the value of a box only when exactly one box on the page carries the question.
(() => {
  const DONE = "data-society-os-filled";
  const text = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
  // "Start Date* (required):" and "start date" are the same question.
  const key = (s) =>
    text(s).toLowerCase().replace(/\(\s*(required|optional)\s*\)/g, " ").replace(/[^a-z0-9£]+/g, " ").trim();

  const shown = (el) => {
    // :disabled also covers a box locked by the group around it.
    if (el.matches(":disabled") || el.closest("[hidden],[aria-hidden='true']")) return false;
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") return false;
    // Radios and tick boxes are often hidden behind a styled label, so their label is checked instead.
    const box = el.type === "radio" || el.type === "checkbox" ? (el.closest("label") ?? el.parentElement ?? el) : el;
    return box.getClientRects().length > 0;
  };

  const NEVER = new Set(["hidden", "submit", "button", "reset", "image", "file", "password"]);
  const boxes = (root) =>
    [...root.querySelectorAll("input, textarea, select")].filter((el) => !(el.tagName === "INPUT" && NEVER.has(el.type)) && shown(el));

  const byIds = (el, attr) =>
    (el.getAttribute(attr) ?? "").split(/\s+/).filter(Boolean).map((id) => el.ownerDocument.getElementById(id)?.textContent ?? "").join(" ");

  /** Text of a node without the boxes, options and help text inside it. */
  const ownText = (node) => {
    const copy = node.cloneNode(true);
    copy.querySelectorAll("input, textarea, select, button, script, style, option").forEach((n) => n.remove());
    return text(copy.textContent);
  };

  /** The words printed beside one box: its own label. */
  const labelOf = (el) => {
    const named = byIds(el, "aria-labelledby") || el.getAttribute("aria-label");
    if (text(named)) return text(named);
    if (el.labels?.length) return ownText(el.labels[0]);
    return "";
  };

  /** The question a box belongs to, nearest first. A group of options answers its legend. */
  const questionsOf = (el) => {
    const out = [];
    const grouped = el.type === "radio" || el.type === "checkbox";
    if (!grouped) out.push(labelOf(el));
    const group = el.closest("fieldset, [role='group'], [role='radiogroup']");
    if (group) out.push(byIds(group, "aria-labelledby") || group.getAttribute("aria-label") || group.querySelector("legend")?.textContent || "");
    // Older pages lay a form out as a table: the question is the first cell of the row.
    const cell = el.closest("td, th");
    const row = cell?.parentElement;
    if (row && row.cells[0] !== cell) out.push(ownText(row.cells[0]));
    // Or as a list of pairs: <dt>question</dt><dd>box</dd>.
    const dd = el.closest("dd");
    if (dd?.previousElementSibling?.tagName === "DT") out.push(dd.previousElementSibling.textContent);
    if (!grouped && el.placeholder) out.push(el.placeholder);
    // A lone tick box ("I agree to...") is its own question.
    if (grouped && out.every((q) => !text(q))) out.push(labelOf(el));
    return out.map(key).filter(Boolean);
  };

  /** Boxes on the page, with radios and tick boxes that share a question gathered into one. */
  const targets = (root) => {
    const out = [];
    const groups = new Map();
    for (const el of boxes(root)) {
      const qs = questionsOf(el);
      if (qs.length === 0) continue;
      if (el.type === "radio" || el.type === "checkbox") {
        const id = `${el.type}|${el.name}|${qs[0]}`;
        const at = groups.get(id) ?? { questions: qs, els: [], group: true };
        at.els.push(el);
        if (!groups.has(id)) { groups.set(id, at); out.push(at); }
      } else out.push({ questions: qs, els: [el], group: false });
    }
    return out;
  };

  const setValue = (el, value) => {
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : el.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    // Through the page's own setter, so forms built with React or Vue notice the change.
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
  };

  const mark = (el) => {
    const box = el.type === "radio" || el.type === "checkbox" ? (el.closest("label") ?? el) : el;
    box.setAttribute(DONE, "");
    box.style.outline = "2px solid #1f7a4d";
    box.style.outlineOffset = "2px";
  };

  const TAKEN = "the form already has a different answer here";
  const DIVERGED = "left because an earlier choice on the form is different";
  const PICKS = new Set(["choice", "multi", "confirm"]);
  const REFUSED = "the form would not take this answer";
  const YES = new Set(["yes", "agree", "true", "i agree", "confirm", "confirmed"]);
  const ukDate = (iso) => iso.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3/$2/$1");

  /** Types one answer into one target. Returns "" when done, or why it could not. */
  const put = (target, item) => {
    // Line breaks in a long answer are kept as written.
    const values = (Array.isArray(item.value) ? item.value : [item.value]).map((v) => String(v ?? "").trim()).filter(Boolean);
    if (values.length === 0) return "no answer in the pack";
    const [first] = target.els;

    if (target.group) {
      // One tick box on its own: tick it for a yes, leave it for anything else.
      if (target.els.length === 1 && first.type === "checkbox" && key(labelOf(first)) === target.questions[0]) {
        if (!YES.has(key(values[0]))) return "the pack does not say yes";
        if (!first.checked) first.click();
        if (!first.checked) return REFUSED;
        mark(first);
        return "";
      }
      const wanted = values.map(key);
      const picks = wanted.map((w) => target.els.filter((el) => key(labelOf(el)) === w || key(el.value) === w));
      if (picks.some((p) => p.length !== 1)) return "the form does not offer this option";
      if (first.type === "radio" && picks.length > 1) return "the form takes one option only";
      // A choice already made on the form is the member's: it is never changed or added to.
      if (target.els.some((el) => el.checked && !picks.some(([p]) => p === el))) return TAKEN;
      for (const [el] of picks) if (!el.checked) el.click();
      if (picks.some(([el]) => !el.checked)) return REFUSED;
      for (const [el] of picks) mark(el);
      return "";
    }

    if (first.tagName === "SELECT") {
      const wanted = values.map(key);
      if (!first.multiple && wanted.length > 1) return "the form takes one option only";
      const picks = wanted.map((w) => [...first.options].filter((o) => !o.matches(":disabled") && (key(o.textContent) === w || key(o.value) === w)));
      if (picks.some((p) => p.length !== 1)) return "the form does not offer this option";
      // The greyed-out first line of a list ("Choose…") is not an answer; any other selected line is, greyed out or not.
      const prompt = (o) => !first.multiple && o.index === 0 && o.disabled;
      if ([...first.selectedOptions].some((o) => text(o.value) && !prompt(o) && !picks.some(([p]) => p === o))) return TAKEN;
      if (first.multiple) {
        for (const o of first.options) o.selected = picks.some(([p]) => p === o);
        first.dispatchEvent(new Event("change", { bubbles: true }));
      } else setValue(first, picks[0][0].value);
      mark(first);
      return "";
    }

    // A locked box is the form's own picker (a calendar, a list that opens): typing into it does nothing.
    if (first.readOnly) return "the form has its own picker here";
    let value = values.join("; ");
    if (item.kind === "date" && first.type !== "date") value = ukDate(value);
    if (first.type === "number" && !Number.isFinite(Number(value))) return "the form wants a number here";
    if (first.maxLength > 0 && value.length > first.maxLength) return `the form allows ${first.maxLength} characters here`;
    if (text(first.value) && text(first.value) !== text(value)) return TAKEN;
    setValue(first, value);
    mark(first);
    return "";
  };

  /**
   * @param pack { societyOs: 1, title, fields: [{ label, value, kind }] }
   * @returns a promise of { filled: string[], left: [{ label, why }] } — nothing else about the page is returned.
   */
  globalThis.societyOsFill = async (pack, root = document) => {
    const filled = [];
    const left = [];
    let waiting = Array.isArray(pack?.fields) ? pack.fields.slice(0, 300) : [];
    let diverged = false;
    // Again while it helps: an answer can open questions that were not on the page before it.
    for (let pass = 0; pass < 6 && waiting.length > 0; pass += 1) {
      const found = targets(root);
      const used = new Set();
      const absent = [];
      let typed = 0;
      for (const item of waiting) {
        const wanted = key(item.label);
        // The nearest name wins: a box's own label before the heading of the group or row around it.
        let matches = [];
        for (let depth = 0; depth < 4 && matches.length === 0; depth += 1) matches = found.filter((t) => !used.has(t) && t.questions[depth] === wanted);
        const why = diverged ? DIVERGED : !wanted ? "no question in the pack" : matches.length === 0 ? "not on this page" : matches.length > 1 ? `${matches.length} boxes on this page have this name` : put(matches[0], item);
        if (why === "") {
          used.add(matches[0]);
          filled.push(text(item.label));
          typed += 1;
          continue;
        }
        // A different choice on the form can open a different set of questions under the same names,
        // so nothing after it is typed.
        if (why === TAKEN && PICKS.has(item.kind)) diverged = true;
        if (why === "not on this page") absent.push(item);
        else left.push({ label: text(item.label), why });
      }
      waiting = typed > 0 ? absent : [];
      if (typed === 0) left.push(...absent.map((item) => ({ label: text(item.label), why: "not on this page" })));
      // Give the page a moment to show what the answers opened.
      else if (waiting.length > 0) await new Promise((done) => setTimeout(done, 400));
    }
    if (waiting.length > 0) left.push(...waiting.map((item) => ({ label: text(item.label), why: "not on this page" })));
    return { filled, left };
  };
})();
