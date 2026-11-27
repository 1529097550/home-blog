/**
 * 认证与会话（零依赖）
 */
const crypto = require("node:crypto");

const SESSION_TTL = 7 * 24 * 3600 * 1000;
const sessions = new Map();

/** scrypt 加盐哈希 */
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

/** 校验密码（防时序攻击） */
function verifyPassword(password, stored) {
  try {
    const [algo, salt, hash] = String(stored).split("$");
    if (algo !== "scrypt" || !salt || !hash) return false;
    const calc = crypto.scryptSync(String(password), salt, 64);
    const target = Buffer.from(hash, "hex");
    return calc.length === target.length && crypto.timingSafeEqual(calc, target);
  } catch {
    return false;
  }
}

function createSession(user) {
  const token = crypto.randomBytes(32).toString("hex");
  sessions.set(token, { user, expires: Date.now() + SESSION_TTL });
  for (const [k, v] of sessions) if (v.expires < Date.now()) sessions.delete(k);
  return token;
}

function getSession(token) {
  if (!token) return null;
  const s = sessions.get(token);
  if (!s) return null;
  if (s.expires < Date.now()) { sessions.delete(token); return null; }
  return s;
}

function destroySession(token) {
  if (token) sessions.delete(token);
}

/** 解析 Cookie 头 */
function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of String(header).split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

/* ---------- 登录限流 ---------- */
const attempts = new Map();

function checkRate(ip) {
  const rec = attempts.get(ip) || { n: 0, until: 0 };
  if (rec.until > Date.now()) {
    return { ok: false, wait: Math.ceil((rec.until - Date.now()) / 1000) };
  }
  return { ok: true };
}

function recordFail(ip) {
  const rec = attempts.get(ip) || { n: 0, until: 0 };
  rec.n += 1;
  if (rec.n >= 5) { rec.until = Date.now() + 10 * 60 * 1000; rec.n = 0; }
  attempts.set(ip, rec);
}

function resetFail(ip) { attempts.delete(ip); }

module.exports = {
  hashPassword, verifyPassword,
  createSession, getSession, destroySession,
  parseCookies,
  checkRate, recordFail, resetFail,
};
