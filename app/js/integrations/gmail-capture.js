/* Gmail capture (prefix px; strings through I7s): inside claude.ai, e-mails with a chosen Gmail label become Inbox tasks through
 * the viewer's Gmail connector, one per thread, optionally removing the label. Loads lazily (lazy, loaded by
 * js/integrations/google-connectors.js Lazy.group("gmail")): by its Settings section or its buttons. ACT: px-email-labels, px-email-label,
 * px-email-remove, px-email-import. Settings written: emailCapture. Tests: test/parity.smoke.js. */
"use strict";
(() => {
const GMAIL = "Gmail";
const pxEmailCfg = () => Object.assign({ labelId: "", labelName: "", removeLabel: false }, S.settings.emailCapture || {});
/** The Gmail capture Settings rows: the label picker (once labels are loaded), remove-the-label switch and Import now. */
function pxEmailHTML() {
  const c = pxEmailCfg(); const labels = PX.labels;
  const sel = labels ? `<select class="ctl" data-act-change="px-email-label" aria-label="${esc(I7s("Gmail label"))}"><option value="">${esc(I7s("Choose a label"))}</option>${labels.map(l => `<option value="${esc(l.labelId)}" ${l.labelId === c.labelId ? "selected" : ""}>${esc(l.name)}</option>`).join("")}</select>`
    : `<span class="mono">${c.labelName ? esc(c.labelName) : I7s("No label chosen")}</span>`;
  return `<p class="muted" style="margin:0;font-size:12px">${esc(I7s("Label emails in Gmail (for example “Trellis”), then import them here as Inbox tasks. Each thread is imported once, with the sender, date, the start of the message and a link back to Gmail."))}</p>
    <div class="fl-inline"><label class="lbl">${esc(I7("gmailLabel", "Label"))} ${sel}</label><button type="button" class="btn sm" data-act="px-email-labels" ${PX.emailBusy ? "disabled" : ""}>${ic("tag")}${labels ? I7s("Reload labels") : I7s("Load my labels")}</button></div>
    <label class="switch"><input type="checkbox" data-act-change="px-email-remove" ${c.removeLabel ? "checked" : ""}><span>${esc(I7s("Remove the label after importing"))}<div class="sub">${esc(I7s("Off by default. When on, Trellis takes the label off each imported thread in Gmail."))}</div></span></label>
    <div><button type="button" class="btn primary" data-act="px-email-import" ${PX.emailBusy || !c.labelId ? "disabled" : ""}>${ic("inbox")}${PX.emailBusy ? "Working…" : I7s("Import labelled emails")}</button></div>${pxMsg(PX.emailMsg, PX.emailKind)}`;
}
ACT["px-email-labels"] = async () => {
  PX.emailBusy = true; PX.emailMsg = ""; pxRefresh();
  try {
    const p = await pxCall(GMAIL, "list_labels", {});
    PX.labels = pxArr(p, "labels").filter(l => String(l.labelType || l.type || "").toUpperCase() === "USER").map(l => ({ labelId: String(l.labelId || l.id), name: String(l.name || l.labelId) })).sort((a, b) => a.name.localeCompare(b.name));
    if (!PX.labels.length) { PX.emailMsg = I7s("No labels of your own yet. Create one in Gmail (for example “Trellis”), then reload."); PX.emailKind = ""; }
  } catch (e) { PX.emailMsg = pxErr(e, GMAIL, "Email capture"); PX.emailKind = "err"; }
  finally { PX.emailBusy = false; pxRefresh(); }
};
ACT["px-email-label"] = el => { const l = (PX.labels || []).find(x => x.labelId === el.value); setSetting("emailCapture", Object.assign(pxEmailCfg(), { labelId: l ? l.labelId : "", labelName: l ? l.name : "" })); pxRefresh(); };
ACT["px-email-remove"] = el => { setSetting("emailCapture", Object.assign(pxEmailCfg(), { removeLabel: !!el.checked })); };
const pxGmailQueryLabel = n => String(n).trim().toLowerCase().replace(/[\s/&()]+/g, "-");
/** Import the threads with the chosen Gmail label as Inbox tasks (threads already imported are skipped; the label is removed when asked). → {made} */
async function pxImportEmails() {
  const c = pxEmailCfg(); if (!c.labelId) return { made: [] };
  const done = new Set(Object.values(S.tasks).filter(t => t.ext && t.ext.system === "gmail" && t.ext.threadId).map(t => String(t.ext.threadId)));
  const p = await pxCall(GMAIL, "search_threads", { query: `label:${pxGmailQueryLabel(c.labelName || c.labelId)}`, pageSize: 25, view: "THREAD_VIEW_SUMMARY" });
  const threads = pxArr(p, "threads", "items");
  const made = []; let unlabelFail = 0;
  for (const th of threads) {
    const tid = String(th.id || th.threadId || ""); if (!tid || done.has(tid)) continue;
    const msgs = pxArr(th, "messages"); const first = msgs[0] || {};
    let body = "", full = null;
    try { full = await pxCall(GMAIL, "get_thread", { threadId: tid, messageFormat: "PLAIN_TEXT" }); } catch (e) { if (e && e.code && e.code !== "tool_error") throw e; }
    const fm = pxArr(full && (full.thread || full), "messages");
    const fmsg = fm[0] || {}; body = String(fmsg.plaintextBody || fmsg.body || fmsg.snippet || first.snippet || "").trim();
    const subject = String(first.subject || fmsg.subject || th.subject || "(no subject)").trim() || "(no subject)";
    const sender = String(first.sender || fmsg.sender || first.from || "").trim(); const date = String(first.date || fmsg.date || "").trim();
    const url = String(th.viewUrl || first.viewUrl || fmsg.viewUrl || `https://mail.google.com/mail/u/0/#all/${tid}`);
    const head = [sender ? `From: ${sender}` : "", date ? `Date: ${date}` : ""].filter(Boolean).join("  \n");
    const notes = [head, body ? body.slice(0, 1500) + (body.length > 1500 ? "…" : "") : "", `[Open in Gmail](${url})`].filter(Boolean).join("\n\n");
    const t = createTask({ title: subject.slice(0, 200), notes, status: "inbox", links: [{ title: "Open in Gmail", url }], ext: { system: "gmail", threadId: tid } }, { by: "email capture" });
    made.push(t); done.add(tid);
    if (c.removeLabel) { try { await pxCall(GMAIL, "unlabel_thread", { threadId: tid, labelIds: [c.labelId] }); } catch (e) { unlabelFail++; } }
  }
  return { made, unlabelFail, found: threads.length };
}
ACT["px-email-import"] = async () => {
  PX.emailBusy = true; PX.emailMsg = ""; pxRefresh();
  try {
    const r = await pxImportEmails();
    PX.emailMsg = pxT("email.imported", { count: r.made.length }) + (r.unlabelFail ? `. Couldn't remove the label from ${r.unlabelFail} thread${r.unlabelFail > 1 ? "s" : ""}.` : "."); PX.emailKind = "ok";
    if (r.made.length) toast(PX.emailMsg, () => r.made.forEach(t => purgeTask(t.id)));
  } catch (e) { PX.emailMsg = pxErr(e, GMAIL, "Email capture"); PX.emailKind = "err"; }
  finally { PX.emailBusy = false; pxRefresh(); scheduleRender(); }
};
Lazy.ctx("gmail").email = pxEmailHTML;
})();
