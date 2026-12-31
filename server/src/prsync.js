"use strict";
/**
 * Pull-request sync for work items (FULL-PLANE 116, 117). Node built-ins only.
 *
 *   POST /v1/integrations/prs  {provider: "github"|"gitlab", repo, base?, token, since?, commits?} → {items: [{provider, id, number,
 *                 title, text, state, url, updatedAt}], pages, truncated, commits?: [{provider, id, title, text, url, at}]}
 *
 * With `commits: true` the answer also carries the newest commits of the default branch (one page, at most 100), so the
 * app can link a commit whose message names an item key. It is one more request to the same host through the same
 * fetcher; when the code host refuses it, `commits` is an empty list and the pull requests are still returned.
 *
 * The device sends the repository and its own token (kept on the device); the server asks GitHub or GitLab through the
 * SSRF-safe fetcher (src/safe-fetch.js: public addresses only, connection pinned, no redirects to private hosts, time and
 * size limits) and pages past the first 100 (at most MAX_PAGES pages, newest updated first; `since` stops at older ones).
 * Nothing is stored: the token is used for this request only and never logged. The app matches PRs to items itself, so
 * an end-to-end encrypted library stays encrypted.
 */
const { HttpError, dropTrailingSlash } = require("./http-util");
const { prsFetch } = require("./fetch-profiles");

const MAX_PAGES = 10, PER_PAGE = 100;
const str = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f]/g, " ").slice(0, n);

function normGithub(list) { return (Array.isArray(list) ? list : []).map(p => ({ provider: "github", id: "gh" + (p.id || p.number), number: p.number, title: str(p.title, 500), text: str([p.title, p.body, p.head && p.head.ref].join(" "), 8000), state: p.merged_at ? "merged" : p.state === "closed" ? "closed" : "open", url: str(p.html_url, 500), updatedAt: str(p.updated_at, 40) })); }
function normGitlab(list) { return (Array.isArray(list) ? list : []).map(p => ({ provider: "gitlab", id: "gl" + (p.id || p.iid), number: p.iid, title: str(p.title, 500), text: str([p.title, p.description, p.source_branch].join(" "), 8000), state: p.state === "merged" ? "merged" : p.state === "closed" ? "closed" : "open", url: str(p.web_url, 500), updatedAt: str(p.updated_at, 40) })); }

/** The first line of a commit message (taken before control characters are replaced). */
const firstLine = m => str(String(m == null ? "" : m).split("\n")[0], 200);
/** GitHub commits as {provider, id (the full hash), title (the message's first line), text, url, at}. */
function commitsGithub(list) { return (Array.isArray(list) ? list : []).map(c => { const m = (c && c.commit) || {}; return { provider: "github", id: str(c && c.sha, 64), title: firstLine(m.message), text: str(m.message, 4000), url: str(c && c.html_url, 500), at: str((m.author || {}).date, 40) }; }); }
/** GitLab commits in the same shape as commitsGithub. */
function commitsGitlab(list) { return (Array.isArray(list) ? list : []).map(c => { c = c || {}; const m = c.message || c.title; return { provider: "gitlab", id: str(c.id, 64), title: firstLine(c.title || m), text: str(m, 4000), url: str(c.web_url, 500), at: str(c.committed_date, 40) }; }); }

function createPrSync({ fetchImpl, lookup, allowHosts } = {}) {
  const fetcher = fetchImpl || prsFetch(allowHosts, lookup).fetch;
  async function list(body) {
    const provider = body.provider === "gitlab" ? "gitlab" : "github";
    const repo = String(body.repo || "").trim(); const token = String(body.token || "");
    if (!/^[A-Za-z0-9_.-]{1,100}(\/[A-Za-z0-9_.-]{1,100}){1,5}$/.test(repo) || repo.split("/").some(x => /^\.+$/.test(x))) throw new HttpError(400, "repo must look like owner/name");
    if (!token || token.length > 400 || /[\s\u0000-\u001f]/.test(token)) throw new HttpError(400, "a token is needed");
    let base = dropTrailingSlash(String(body.base || "").trim());
    if (base && !/^https?:\/\/[^/\s?#@]+(\/[^\s?#]*)?$/.test(base)) throw new HttpError(400, "base must be an http(s) address"); // private hosts only when allow-listed (TRELLIS_SYNC_SOURCE_ALLOW_HOSTS)
    const since = body.since ? Date.parse(body.since) : 0;
    const enc = encodeURIComponent; const out = []; let pages = 0, truncated = false;
    for (let page = 1; page <= MAX_PAGES; page++) {
      let url, headers;
      if (provider === "gitlab") { const b = (base || "https://gitlab.com").replace(/\/api\/v4$/, ""); url = `${b}/api/v4/projects/${enc(repo)}/merge_requests?state=all&per_page=${PER_PAGE}&order_by=updated_at&sort=desc&page=${page}`; headers = { Authorization: "Bearer " + token }; }
      else { const b = base || "https://api.github.com"; url = `${b}/repos/${repo.split("/").map(enc).join("/")}/pulls?state=all&per_page=${PER_PAGE}&sort=updated&direction=desc&page=${page}`; headers = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", Authorization: "Bearer " + token }; }
      let r;
      try { r = await fetcher(url, { headers }); } catch (e) { throw new HttpError(e && e.status === 403 ? 403 : 502, e && e.status === 403 ? "that address is not allowed" : "the code host could not be reached"); }
      if (!r.ok) throw new HttpError(502, `${provider === "gitlab" ? "GitLab" : "GitHub"} answered ${r.status}`);
      const batch = await r.json(); pages++;
      const items = provider === "gitlab" ? normGitlab(batch) : normGithub(batch); out.push(...items);
      if (!Array.isArray(batch) || batch.length < PER_PAGE) break;
      if (since && items.some(x => x.updatedAt && Date.parse(x.updatedAt) < since)) break;
      if (page === MAX_PAGES) truncated = true;
    }
    if (body.commits !== true) return { items: out, pages, truncated };
    const gl = provider === "gitlab", b = gl ? (base || "https://gitlab.com").replace(/\/api\/v4$/, "") : base || "https://api.github.com";
    const url = gl ? `${b}/api/v4/projects/${enc(repo)}/repository/commits?per_page=${PER_PAGE}` : `${b}/repos/${repo.split("/").map(enc).join("/")}/commits?per_page=${PER_PAGE}`;
    const headers = gl ? { Authorization: "Bearer " + token } : { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", Authorization: "Bearer " + token };
    let commits = [];
    try { const r = await fetcher(url, { headers }); if (r.ok) commits = (gl ? commitsGitlab : commitsGithub)(await r.json()); } catch (e) { /* the pull requests are still returned */ }
    return { items: out, pages, truncated, commits };
  }
  async function route(req, res, { M, readJson, send, maxBody }) {
    if (M !== "POST") throw new HttpError(405, "method not allowed");
    return send(res, 200, await list(await readJson(req, maxBody)));
  }
  return { list, route };
}

module.exports = { createPrSync, normGithub, normGitlab, commitsGithub, commitsGitlab, MAX_PAGES };
