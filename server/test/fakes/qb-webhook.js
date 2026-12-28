"use strict";
/* A local fake of the Microsoft Teams (incoming webhook / Workflows) and Google Chat incoming-webhook receivers: records
   every POST (path and parsed JSON body) and answers g.status (200 by default). Loopback only. */
const { serve } = require("./qb-common");

async function createFakeWebhook() {
  const g = { posts: [], status: 200 };
  const f = await serve((req, res, { u, body, json }) => {
    let parsed = null; try { parsed = JSON.parse(body); } catch { parsed = null; }
    g.posts.push({ method: req.method, path: u.pathname + u.search, type: req.headers["content-type"], body: parsed });
    json(g.status, g.status < 300 ? {} : { error: "nope" });
  });
  return Object.assign(g, { base: f.base, close: f.close });
}

module.exports = { createFakeWebhook };
