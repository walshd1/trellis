"use strict";
/**
 * One scheduler pass over many libraries (through src/ns-jobs.js: src/integrations.js e-mail and task sources,
 * src/push-hooks.js push / webhooks / Slack, src/int-ws.js workspace, src/int-nextcloud.js, src/int-omniproject.js). Each namespace's work runs on its own: at most `concurrency`
 * at once, and one namespace holds its slot for at most `budgetMs` (its work then goes on in the background, and later
 * passes skip that namespace until it ends). So a library whose receiver is slow (a tarpit webhook, a tracker that never
 * answers) delays its own deliveries only, never the other libraries' reminders, digests and syncs. Node built-ins only.
 *
 *   const runner = createNsRunner({ concurrency, budgetMs, logger, name });
 *   await runner.run(namespaces, async ns => { … });   resolves when every namespace finished or passed its budget
 *   await runner.idle();                                every namespace's work finished (tests, shutdown)
 */
function createNsRunner({ concurrency = 8, budgetMs = 120000, logger = null, name = "scheduler" } = {}) {
  const busy = new Map(); // ns → the promise of its work in flight
  let active = 0; const waiting = [];
  const acquire = () => (active < concurrency ? (active++, Promise.resolve()) : new Promise(r => waiting.push(r)));
  const release = () => { const next = waiting.shift(); if (next) next(); else active--; };
  async function one(ns, fn, started) {
    await acquire();
    let freed = false, timer = null;
    const free = () => { if (!freed) { freed = true; clearTimeout(timer); release(); } };
    const work = Promise.resolve().then(() => fn(ns))
      .catch(e => { if (logger && logger.warn) logger.warn(name + " pass failed for a library", { err: String((e && e.message) || e).slice(0, 300) }); })
      .finally(() => { free(); busy.delete(ns); });
    started(work);
    const budget = new Promise(r => { timer = setTimeout(r, budgetMs); }); // cleared as soon as the work ends
    await Promise.race([work, budget]);
    if (!freed && logger && logger.warn) logger.warn(name + ": a library's pass is over its time budget; it goes on in the background", { budgetMs });
    free();
  }
  async function run(list, fn) {
    const jobs = [];
    for (const ns of list) {
      if (busy.has(ns)) continue; // still at work from an earlier pass
      let set; busy.set(ns, new Promise(r => { set = r; }));
      jobs.push(one(ns, fn, w => { busy.set(ns, w); set(w); }));
    }
    await Promise.all(jobs);
  }
  const idle = async () => { while (busy.size) await Promise.all([...busy.values()]); };
  return { run, idle, busy: () => busy.size };
}

module.exports = { createNsRunner };
