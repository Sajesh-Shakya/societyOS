const $ = (id) => document.getElementById(id);

function say(message, bad = false) {
  $("status").textContent = message;
  $("status").className = bad ? "bad" : "";
}

function list(id, rows) {
  const ul = $(id);
  ul.replaceChildren(
    ...rows.map((row) => {
      const li = document.createElement("li");
      li.textContent = row.label;
      if (row.why) {
        const why = document.createElement("span");
        why.textContent = ` — ${row.why}`;
        li.append(why);
      }
      return li;
    }),
  );
}

$("fill").addEventListener("click", async () => {
  $("result").hidden = true;
  const { pack, error } = globalThis.societyOsReadPack($("pack").value);
  if (error) return say(error, true);
  $("fill").disabled = true;
  say("Filling…");
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    // Every frame of this tab only, and only because the button was pressed: the helper has no
    // standing access to any site.
    const frames = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ["fill.js"] });
    const clean = (s) => s.replace(/\s+/g, " ").trim();
    const filled = [];
    const reasons = new Map();
    let waiting = pack.fields;
    // One frame at a time, each offered only what is still unanswered, so a question is typed once.
    for (const { frameId } of frames) {
      if (waiting.length === 0) break;
      const [run] = await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: [frameId] }, func: (p) => globalThis.societyOsFill(p), args: [{ ...pack, fields: waiting }] });
      if (!run?.result) continue;
      filled.push(...run.result.filled);
      for (const l of run.result.left) if (!reasons.has(l.label) || reasons.get(l.label) === "not on this page") reasons.set(l.label, l.why);
      const done = [...run.result.filled];
      waiting = waiting.filter((f) => {
        const at = done.indexOf(clean(f.label));
        if (at >= 0) done.splice(at, 1);
        return at < 0;
      });
    }
    const left = waiting.map((f) => ({ label: f.label, why: reasons.get(clean(f.label)) ?? "not on this page" }));
    $("filled-title").textContent = `Typed in (${filled.length})`;
    $("left-title").textContent = `Left for you (${left.length})`;
    list("filled", filled.map((label) => ({ label })));
    list("left", left);
    $("result").hidden = false;
    say(filled.length === 0 ? "Nothing on this page matched the pack. Is the right form open?" : "Done. Check each answer, then submit the form yourself.", filled.length === 0);
  } catch {
    say("The helper cannot work on this page. Open the union's form in this tab and try again.", true);
  } finally {
    $("fill").disabled = false;
  }
});
