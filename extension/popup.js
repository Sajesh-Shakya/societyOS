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
    await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ["fill.js"] });
    const runs = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: (p) => globalThis.societyOsFill(p), args: [pack] });
    const results = runs.map((r) => r.result).filter(Boolean);
    const filled = [...new Set(results.flatMap((r) => r.filled))];
    // A question is left over only when no frame could take it.
    const left = pack.fields
      .filter((f) => !filled.includes(f.label.replace(/\s+/g, " ").trim()))
      .map((f) => results.flatMap((r) => r.left).filter((l) => l.label === f.label.replace(/\s+/g, " ").trim()).sort((a, b) => (a.why === "not on this page") - (b.why === "not on this page"))[0] ?? { label: f.label, why: "not on this page" });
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
