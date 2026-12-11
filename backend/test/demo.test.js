const assert = require("node:assert/strict");
const { createHash, generateKeyPairSync, verify, randomUUID } = require("node:crypto");
const { EventEmitter, once } = require("node:events");
const { test } = require("node:test");

test("Exness Demo workflow signs requests, uses broker history and blocks real accounts", async t => {
  const keyPair = generateKeyPairSync("ed25519");
  const token = "local-test-token-only-".repeat(3);
  Object.assign(process.env, {
    APP_ACCESS_TOKEN: token,
    EXN_API_KEY: "fixture-key",
    EXN_PRIVATE_KEY: keyPair.privateKey.export({ type: "pkcs8", format: "pem" }),
    EXN_ACCOUNT_ID: "42",
    EXN_DISCOVERY_BASE_URL: "https://gateway.example",
    EXN_INSTRUMENT: "XAUUSD",
  });

  const sockets = [];
  const wsModule = require.resolve("ws");
  require(wsModule);
  t.mock.method(require.cache[wsModule], "exports", function MockSocket(url) {
    const socket = new EventEmitter();
    socket.send = () => {};
    sockets.push({ url, socket });
    return socket;
  });
  const app = require("../server");
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());

  const nativeFetch = global.fetch;
  const base = "http://127.0.0.1:" + server.address().port;
  const call = (path, { body, auth = token, key = randomUUID() } = {}) => nativeFetch(base + "/api/exness" + path, {
    method: body ? "POST" : "GET",
    headers: { "X-App-Token": auth, "X-Request-Id": key, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const requests = [];
  let demo = false;
  const now = new Date();
  const bucket = new Date(Math.floor(+now / 60_000) * 60_000).toISOString();
  const sampleBar = { time: bucket, open: 100, high: 101, low: 99, close: 100 };
  const signatureErrors = [];
  t.mock.method(global, "fetch", async (url, { method, headers, body }) => {
    const target = new URL(url);
    const path = target.pathname + target.search;
    const encoded = Buffer.from(headers["EXN-DATA"], "base64url");
    const payload = JSON.parse(encoded);
    try {
      assert.equal(payload.method, method);
      assert.equal(payload.path, path);
      assert.equal(payload.body_hash, createHash("sha256").update(body || "").digest("base64url"));
      assert.equal(payload.idempotency_key, headers["EXN-IDEMPOTENCY-KEY"]);
      assert.equal(verify(null, encoded, keyPair.publicKey, Buffer.from(headers["EXN-SIGN"], "base64url")), true);
      if (method === "GET") assert.equal(payload.idempotency_key, "");
      else assert.ok(payload.idempotency_key);
    } catch (error) { signatureErrors.push(error); throw error; }
    requests.push({ path, method, body, key: payload.idempotency_key });
    const reply = (body, status = 200) => Response.json(body, { status });
    if (target.pathname === "/v1/trading/access-point") return reply({ access_point: "https://trader.example", account_id: "42" });
    if (target.pathname.endsWith("/account")) return reply({ is_demo: demo, account_id: "42" });
    if (target.pathname.endsWith("/conditions")) {
      return reply({ exec_mode: "market", volume_min: "0.01", volume_max: "99", volume_step: "0.01", point_digits: 2 });
    }
    if (target.pathname.endsWith("/limits")) {
      return reply({ limits: { rest: { methods: [
        { api_operation_id: "getCandleHistory", limits: { max_candles_per_request: 500 } },
        { api_operation_id: "getDealsHistory", limits: { history_age_days: 60, history_range_days: 30 } },
      ] } } });
    }
    if (target.pathname.endsWith("/candles")) return reply({ candles: [sampleBar] });
    if (target.pathname.endsWith("/snapshot")) {
      return reply({ positions: [{ position_id: "100" }, { position_id: "101" }] });
    }
    if (target.pathname.endsWith("/deals")) return reply({ items: [], next_cursor: "x+y" });
    if (target.pathname.endsWith("/operations/11")) return reply({ operation_id: "11", status: "confirmed" });
    if (method === "POST" && target.pathname.endsWith("/positions")) return reply({ operation_id: "11", status: "accepted" }, 202);
    if (method === "DELETE" && target.pathname.endsWith("/100")) return reply({ operation_id: "12", status: "accepted" }, 202);
    if (method === "DELETE" && target.pathname.endsWith("/101")) return reply({ error_message: "MARKET_SESSION_CLOSED" }, 400);
    return reply({}, 404);
  });

  assert.equal((await call("/account", { auth: "wrong" })).status, 401);
  assert.equal(requests.length, 0);
  assert.equal((await call("/account")).status, 403);
  const buy = { side: "buy", lot: "0.05", stopLoss: "99.90", takeProfit: "120.00" };
  assert.equal((await call("/positions", { body: buy })).status, 403);
  demo = undefined;
  assert.equal((await call("/positions/close", { body: { positionIds: ["100"] } })).status, 403);
  assert.ok(requests.every(item => item.method === "GET"));

  demo = true;
  assert.equal((await (await call("/account")).json()).mode, "demo");
  assert.equal((await call("/positions", { body: { ...buy, lot: "0.055" } })).status, 400);
  const key = randomUUID();
  const opened = await call("/positions", { body: buy, key });
  assert.equal(opened.status, 202);
  assert.equal((await opened.json()).operations[0].status, "accepted");
  const order = requests.find(item => item.method === "POST");
  assert.equal(order.key, key);
  assert.deepEqual(JSON.parse(order.body), {
    instrument: "XAUUSD", side: "buy", volume: "0.05", stop_loss_price: "99.90", take_profit_price: "120.00",
  });
  assert.equal((await (await call("/operations/11")).json()).status, "confirmed");

  const close = await call("/positions/close", { body: { positionIds: ["100", "100", "101", "999"] } });
  assert.equal(close.status, 202);
  const result = await close.json();
  assert.deepEqual(result.operations.map(item => item.positionId), ["100"]);
  assert.deepEqual(result.errors.map(item => item.positionId), ["101", "999"]);
  assert.equal(requests.filter(item => item.method === "DELETE").length, 2);

  const chart = await (await call("/candles?period=1")).json();
  assert.equal(chart.historyCount, 1);
  assert.equal(chart.candles[0].open, 100);
  const candleRequest = requests.find(item => item.path.includes("/candles?"));
  assert.match(candleRequest.path, /timeframe=M1.*count=-500/);

  for (const { url, socket } of sockets) {
    if (url.endsWith("/ticks")) socket.emit("message", JSON.stringify({ instrument: "XAUUSD", bid: 102, ask: 103, timestamp: now.toISOString() }));
    else socket.emit("message", JSON.stringify({ payload: { account_state: { balance: "1000", equity: "1010", used_margin: "0" } } }));
  }
  const live = await (await call("/live")).json();
  assert.equal(live.ticks.data.bid, 102);
  assert.equal(live.account.data.balance, "1000");
  assert.equal((await (await call("/candles?period=1")).json()).candles[0].close, 102);
  assert.equal((await call("/candles?period=2")).status, 400);

  assert.equal((await (await call("/history")).json()).next_cursor, "x+y");
  assert.equal((await call("/history?cursor=x%2By")).status, 200);
  assert.match(requests.at(-1).path, /cursor=x%2By/);
  assert.equal((await call("/bot/start", { body: {} })).status, 409);
  assert.equal((await (await call("/bot/stop", { body: {} })).json()).running, false);

  demo = false;
  assert.equal((await call("/positions", { body: buy })).status, 403);
  assert.equal(requests.filter(item => item.method === "POST").length, 1);
  assert.deepEqual(signatureErrors, []);
});
