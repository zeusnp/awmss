// Goliya Yard Ledger API: accounts, roles and data, stored in Netlify Blobs.
import { getStore } from "@netlify/blobs";
import crypto from "node:crypto";

const SECRET = process.env.SESSION_SECRET || "";
const ADMIN = (process.env.ADMIN_USERNAME || "").toLowerCase();
const ROLES = ["Admin", "Operator", "Viewer"];
const STATUS = ["approved", "pending", "rejected", "disabled"];
// who may write / delete in each collection
const COL = {
  entries:  { w: ["Admin", "Operator"], d: ["Admin"] },
  payments: { w: ["Admin", "Operator"], d: ["Admin"] },
  parties:  { w: ["Admin"], d: ["Admin"] },
  settings: { w: ["Admin"], d: ["Admin"] },
};
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const err = (m, s = 400) => json({ error: m }, s);
const mac = (p) => crypto.createHmac("sha256", SECRET).update(p).digest("base64url");
const sign = (u) => { const p = Buffer.from(JSON.stringify({ u, e: Date.now() + 12 * 3600e3 })).toString("base64url"); return p + "." + mac(p); };
const verify = (t) => {
  try {
    const [p, s] = String(t).split(".");
    if (!crypto.timingSafeEqual(Buffer.from(s), Buffer.from(mac(p)))) return null;
    const d = JSON.parse(Buffer.from(p, "base64url").toString());
    return d.e > Date.now() ? d.u : null;
  } catch { return null; }
};
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString("hex");
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const pub = (u) => ({ username: u.username, role: u.role, status: u.status, at: u.at });

export default async (req) => {
  if (req.method !== "POST") return err("POST only", 405);
  if (SECRET.length < 16) return err("Server setup incomplete: set SESSION_SECRET (16+ characters) in Netlify.", 500);
  let b; try { b = await req.json(); } catch { return err("Bad request"); }
  const st = getStore({ name: "goliya", consistency: "strong" });
  const getU = (n) => st.get("users/" + n, { type: "json" });
  const a = b.a;

  if (a === "register") {
    const u = String(b.username || "").toLowerCase(), p = String(b.password || "");
    if (!/^[a-z0-9_.]{3,20}$/.test(u)) return err("Username: 3 to 20 letters, numbers, dot or underscore.");
    if (p.length < 6 || p.length > 100) return err("Password must be 6 to 100 characters.");
    if (await getU(u)) return err("That username is taken.", 409);
    const first = u === ADMIN, salt = crypto.randomBytes(16).toString("hex");
    await st.setJSON("users/" + u, { username: u, salt, hash: hashPw(p, salt), role: first ? "Admin" : "Viewer", status: first ? "approved" : "pending", at: Date.now() });
    return json({ ok: true });
  }
  if (a === "login") {
    const u = String(b.username || "").toLowerCase(), p = String(b.password || "");
    const f = (await st.get("fail/" + u, { type: "json" })) || { n: 0, t: 0 };
    if (f.n >= 5 && Date.now() - f.t < 10 * 60e3) return err("Too many failed attempts. Try again in 10 minutes.", 429);
    const r = await getU(u);
    if (!r || !same(hashPw(p, r.salt), r.hash)) {
      await st.setJSON("fail/" + u, { n: (Date.now() - f.t < 10 * 60e3 ? f.n : 0) + 1, t: Date.now() });
      return err("Wrong username or password.", 401);
    }
    if (f.n) await st.delete("fail/" + u);
    return json({ token: sign(u), user: pub(r) });
  }

  // everything below needs a valid session
  const un = verify((req.headers.get("authorization") || "").slice(7));
  const me = un && (await getU(un));
  if (!me) return err("Please sign in again.", 401);
  if (a === "me") return json({ user: pub(me) });
  if (me.status !== "approved") return err("Your account is not approved.", 403);

  if (["users", "setuser", "removeuser", "resetpw"].includes(a)) {
    if (me.role !== "Admin") return err("Admins only.", 403);
    if (a === "users") {
      const { blobs } = await st.list({ prefix: "users/" });
      const us = await Promise.all(blobs.map((x) => st.get(x.key, { type: "json" })));
      return json({ users: us.filter(Boolean).map(pub).sort((x, y) => x.at - y.at) });
    }
    const t = String(b.username || "").toLowerCase(), r = await getU(t);
    if (!r) return err("No such user.", 404);
    if (t === me.username && a !== "resetpw") return err("You cannot change or remove your own account.");
    if (a === "removeuser") { await st.delete("users/" + t); return json({ ok: true }); }
    if (a === "resetpw") {
      const p = String(b.password || ""); if (p.length < 6 || p.length > 100) return err("Password must be 6 to 100 characters.");
      r.salt = crypto.randomBytes(16).toString("hex"); r.hash = hashPw(p, r.salt);
    } else {
      if (b.role !== undefined) { if (!ROLES.includes(b.role)) return err("Bad role."); r.role = b.role; }
      if (b.status !== undefined) { if (!STATUS.includes(b.status)) return err("Bad status."); r.status = b.status; }
    }
    await st.setJSON("users/" + t, r);
    return json({ ok: true });
  }

  // data
  const [c, id] = String(b.c || b.p || "").split("/");
  if (!COL[c]) return err("Unknown collection.");
  if (a === "list") {
    const ts = (await st.get("ts/" + c)) || "0";
    if (String(b.since) === ts) return json({ same: true, ts });
    const { blobs } = await st.list({ prefix: "d/" + c + "/" });
    const docs = (await Promise.all(blobs.map(async (x) => ({ id: x.key.split("/")[2], d: await st.get(x.key, { type: "json" }) })))).filter((x) => x.d);
    return json({ ts, docs });
  }
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id || "")) return err("Bad document id.");
  if (a === "set") {
    if (!COL[c].w.includes(me.role)) return err("Your role cannot change this data.", 403);
    if (!b.d || typeof b.d !== "object" || JSON.stringify(b.d).length > 20000) return err("Bad data.");
    await st.setJSON("d/" + c + "/" + id, b.d);
  } else if (a === "del") {
    if (!COL[c].d.includes(me.role)) return err("Only admins can delete this.", 403);
    await st.delete("d/" + c + "/" + id);
  } else return err("Unknown action.");
  await st.set("ts/" + c, String(Date.now()));
  return json({ ok: true });
};

export const config = { path: "/api" };
