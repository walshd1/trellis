"use strict";
/**
 * /.well-known/security.txt (RFC 9116; state-of-the-art suggestion 26). Node built-ins only.
 *
 * The file names where to report a vulnerability in Trellis: the repository's private advisory form (Contact), the
 * disclosure policy in SECURITY.md (Policy) and, when TRELLIS_SYNC_PUBLIC_URL is set, its own address (Canonical).
 * Expires is one year after the day it is served, so a running server never offers an expired file; an operator who
 * wants reports about their own installation sent to them sets TRELLIS_SYNC_SECURITY_CONTACT (an https: or mailto:
 * address, which replaces the project's Contact), and "off" turns the route off (404).
 *
 * API: securityTxt({contact, publicUrl, now}) → text, CONTACT, POLICY, checkContact(value) → normalised value or null.
 * Tests: test/security-txt.test.js.
 */
const CONTACT = "https://github.com/walshd1/trellis/security/advisories/new";
const POLICY = "https://github.com/walshd1/trellis/blob/main/SECURITY.md";

/** An operator's contact: an https: URL or a mailto: address (no line breaks) → the value, or null when unusable. */
function checkContact(v) {
  const s = String(v || "").trim();
  if (!s || s.length > 500 || /[\s\0]/.test(s)) return null;
  if (/^mailto:[^@\s]+@[^@\s]+$/i.test(s)) return s;
  try { const u = new URL(s); return u.protocol === "https:" && !u.username && !u.password ? u.href : null; } catch { return null; }
}

function securityTxt({ contact = null, publicUrl = "", now = new Date() } = {}) {
  const day = new Date(Date.UTC(now.getUTCFullYear() + 1, now.getUTCMonth(), now.getUTCDate()));
  const lines = [
    "# Security contact for Trellis (https://github.com/walshd1/trellis). Please report privately; see the policy.",
    `Contact: ${contact || CONTACT}`,
    `Expires: ${day.toISOString().replace(/\.\d{3}Z$/, "Z")}`,
    `Policy: ${POLICY}`,
    "Preferred-Languages: en",
  ];
  if (publicUrl) lines.push(`Canonical: ${publicUrl}/.well-known/security.txt`);
  return lines.join("\n") + "\n";
}

module.exports = { securityTxt, checkContact, CONTACT, POLICY };
