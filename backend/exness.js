const crypto = require("node:crypto");

function failure(status, message) {
  return Object.assign(new Error(message), { status });
}

function httpsOrigin(value) {
  let url;
  try { url = new URL(String(value || "").trim()); } catch { throw failure(503, "Exness API ünvanının formatı yanlışdır."); }
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw failure(502, "Exness HTTPS ünvanı düzgün deyil.");
  }
  return url.origin;
}

function signingKey(value) {
  const key = String(value || "").trim();
  if (key.includes("BEGIN PRIVATE KEY")) {
    const pem = crypto.createPrivateKey(key.replace(/\\n/g, "\n"));
    if (pem.asymmetricKeyType !== "ed25519") throw Error("Ed25519 açarı tələb olunur.");
    return pem;
  }
  const hex = key.replace(/\s/g, "").replace(/^0x/i, "");
  if (!/^[a-f0-9]{128}$/i.test(hex)) throw Error("EXN_PRIVATE_KEY formatı yanlışdır.");
  return crypto.createPrivateKey({
    key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), Buffer.from(hex.slice(0, 64), "hex")]),
    format: "der",
    type: "pkcs8",
  });
}

function signedHeaders(path, method = "GET", body = "", idempotencyKey = "") {
  const apiKey = process.env.EXN_API_KEY?.trim();
  if (!apiKey) throw failure(503, "Exness API serverdə qurulmayıb.");
  const timestamp = Date.now();
  const payload = Buffer.from(JSON.stringify({
    api_key: apiKey,
    idempotency_key: idempotencyKey,
    timestamp,
    sign_version: 1,
    method,
    path,
    body_hash: crypto.createHash("sha256").update(body).digest("base64url"),
  }));
  return {
    Accept: "application/json",
    "User-Agent": "MobileScalper/4.0",
    "EXN-API-KEY": apiKey,
    "EXN-IDEMPOTENCY-KEY": idempotencyKey,
    "EXN-TIMESTAMP": String(timestamp),
    "EXN-SIGN-VERSION": "1",
    "EXN-DATA": payload.toString("base64url"),
    "EXN-SIGN": crypto.sign(null, payload, signingKey(process.env.EXN_PRIVATE_KEY)).toString("base64url"),
    ...(body && { "Content-Type": "application/json" }),
  };
}

async function request(host, path, { method = "GET", data, key } = {}) {
  const body = data === undefined ? "" : JSON.stringify(data);
  let headers;
  try { headers = signedHeaders(path, method, body, key); } catch (error) { if (error.status) throw error; throw failure(503, "Exness imzalama açarının formatını yoxlayın (EXN_PRIVATE_KEY)."); }
  let response;
  try { response = await fetch(host + path, {
    method, headers, body: body || undefined, redirect: "error", signal: AbortSignal.timeout(12000),
  }); } catch (error) {
    const stage = path.startsWith("/v1/trading/access-point?") ? "Access Point" : "Exness API";
    const code = error.cause?.code;
    const reason = error.name === "TimeoutError" ? "TIMEOUT" : ["ENOTFOUND","EAI_AGAIN","ECONNREFUSED","ECONNRESET","ETIMEDOUT","UND_ERR_CONNECT_TIMEOUT","CERT_HAS_EXPIRED","UNABLE_TO_VERIFY_LEAF_SIGNATURE"].includes(code) ? code : "NETWORK_ERROR";
    console.error("Exness connection:", stage, reason);
    throw failure(502, stage + ": " + reason + (method !== "GET" ? ". Mövqeləri və tarixçəni yoxlayın." : ""));
  }
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const code = [result?.error_message, result?.error_code].find(value => typeof value === "string" && /^[A-Z][A-Z_0-9]{2,90}$/.test(value));
    throw failure(response.status === 401 ? 502 : response.status, "Exness: " + (code || "HTTP " + response.status));
  }
  if (!result || typeof result !== "object") throw failure(502, "Exness cavabı oxunmadı.");
  return result;
}

function accountId() {
  const id = process.env.EXN_ACCOUNT_ID;
  if (!/^\d{1,20}$/.test(id || "")) throw failure(503, "EXN_ACCOUNT_ID serverdə düzgün qurulmayıb.");
  return id;
}

function cached(load, ttl) {
  let value, expires = 0, pending, lastError, retryAt = 0;
  return () => {
    if (Date.now() < expires) return Promise.resolve(value);
    if (Date.now() < retryAt) return Promise.reject(lastError);
    if (!pending) {
      pending = Promise.resolve().then(load).then(result => {
        value = result;
        expires = Date.now() + ttl;
        retryAt = 0;
        return result;
      }).catch(error => {
        lastError = error;
        retryAt = Date.now() + (error.status === 429 ? 60_000 : 5_000);
        throw error;
      }).finally(() => { pending = null; });
    }
    return pending;
  };
}

const discover = cached(async () => {
  const id = accountId();
  const result = await request(httpsOrigin(process.env.EXN_DISCOVERY_BASE_URL), "/v1/trading/access-point?account_id=" + id);
  if (result.account_id != null && result.account_id !== id) throw failure(502, "Exness hesab nömrəsi uyğun gəlmir.");
  return httpsOrigin(result.access_point);
}, 10 * 60_000);

async function demoAccount() {
  const id = accountId();
  const host = await discover();
  const account = await request(host, "/v1/configuration/accounts/" + id + "/account");
  if (account.is_demo !== true || account.account_id !== id) {
    throw failure(403, "Exness bu hesabı Demo hesabı kimi təsdiqləmədi.");
  }
  return { id, host, account };
}

module.exports = { failure, signedHeaders, request, demoAccount, cached };
