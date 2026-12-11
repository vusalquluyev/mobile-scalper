require("dotenv").config();
const express = require("express");
const crypto = require("node:crypto");
const { failure, request, demoAccount, cached } = require("./exness");
const { createMarket, periods, symbol } = require("./market");

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "16kb" }));
app.use((req, res, next) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Headers", "Accept, Content-Type, X-App-Token, X-Request-Id");
  res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

const verifyDemo = cached(demoAccount, 30_000);
const market = createMarket(verifyDemo);
const configuration = id => "/v1/configuration/accounts/" + id;
const trading = id => "/v1/trading/accounts/" + id;
const isId = value => typeof value === "string" && /^\d{1,20}$/.test(value);

function auth(req, res, next) {
  const expected = Buffer.from(process.env.APP_ACCESS_TOKEN || "");
  const actual = Buffer.from(req.get("X-App-Token") || "");
  if (expected.length < 32 || expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return res.status(401).json({ error: "Server giriş tokeni yanlışdır." });
  }
  next();
}

function route(handler) {
  return (req, res, next) => Promise.resolve().then(() => handler(req, res)).catch(next);
}

const methodLimits = cached(async () => {
  const { id, host } = await verifyDemo();
  const result = await request(host, configuration(id) + "/limits");
  return result.limits.rest.methods;
}, 5 * 60_000);

async function limitsFor(operation) {
  return (await methodLimits()).find(item => item.api_operation_id === operation)?.limits || {};
}

const historical = new Map([...periods].map(([period, timeframe]) => [period, cached(async () => {
  const { host, id } = await verifyDemo();
  const limits = await limitsFor("getCandleHistory");
  const count = Math.min(500, limits.max_candles_per_request);
  if (!Number.isInteger(count) || count < 1) throw failure(502, "Şam sorğusu limiti Exness-dən alınmadı.");
  const start = new Date(Math.floor(Date.now() / (period * 60_000)) * period * 60_000).toISOString();
  const query = new URLSearchParams({ instrument: symbol, timeframe, from: start, count: String(-count), price_type: "bid" });
  const result = await request(host, "/v1/market-data/accounts/" + id + "/candles?" + query);
  if (!Array.isArray(result.candles)) throw failure(502, "Exness şam siyahısını qaytarmadı.");
  return result.candles.map(bar => ({
    time: Date.parse(bar.time), open: bar.open, high: bar.high, low: bar.low, close: bar.close,
  })).filter(bar => Object.values(bar).every(Number.isFinite)).sort((a, b) => a.time - b.time);
}, Math.min(period * 60_000, 300_000))]));

app.get("/health", (_req, res) => res.json({ ok: true, service: "mobile-scalper-exness-v4" }));
app.use("/api/exness", (_req, res, next) => { res.set("Cache-Control", "no-store"); next(); }, auth);
app.get("/api/exness/account", route(async (_req, res) => {
  const { account } = await demoAccount();
  res.json({ ok: true, mode: "demo", account, symbol });
}));
app.get("/api/exness/live", route(async (_req, res) => {
  market.start(await verifyDemo());
  res.json({ ok: true, mode: "demo", ...market.live() });
}));
app.get("/api/exness/candles", route(async (req, res) => {
  const period = Number(req.query.period);
  if (!periods.has(period)) throw failure(400, "Qrafik intervalı düzgün deyil.");
  market.start(await verifyDemo());
  let history = [];
  let historyError = null;
  try { history = await historical.get(period)(); }
  catch (error) { historyError = error.status ? error.message : "Tarixi şamlar alınmadı."; }
  res.json({
    symbol, period, historyCount: history.length, historyError,
    status: market.live().ticks.status, candles: market.chart(period, history),
  });
}));

async function snapshot({ host, id }) {
  const result = await request(host, trading(id) + "/snapshot");
  if (!Array.isArray(result.positions)) throw failure(502, "Mövqelər siyahısı alınmadı.");
  return result;
}

app.get("/api/exness/positions", route(async (_req, res) => {
  const { positions, account_state } = await snapshot(await verifyDemo());
  res.json({ positions, account_state });
}));

app.get("/api/exness/history", route(async (req, res) => {
  const { id, host } = await verifyDemo();
  const query = new URLSearchParams({ limit: "100" });
  if (req.query.cursor !== undefined) {
    if (typeof req.query.cursor !== "string" || req.query.cursor.length > 4096 || !req.query.cursor) {
      throw failure(400, "Tarixçə səhifəsi düzgün deyil.");
    }
    query.set("cursor", req.query.cursor);
  } else {
    const { history_age_days, history_range_days } = await limitsFor("getDealsHistory");
    const days = Math.min(history_age_days, history_range_days, 30);
    if (!Number.isInteger(days) || days < 1) throw failure(502, "Tarixçə limiti Exness-dən alınmadı.");
    const now = Date.now();
    query.set("from", new Date(now - days * 86_400_000 + 60_000).toISOString());
    query.set("to", new Date(now).toISOString());
  }
  res.json(await request(host, "/v1/history/accounts/" + id + "/deals?" + query));
}));

function requestKey(req) {
  const key = req.get("X-Request-Id");
  if (!/^[a-f0-9-]{36}$/i.test(key || "")) throw failure(400, "Əməliyyat identifikatoru düzgün deyil.");
  return key;
}

function decimal(value, label) {
  if (typeof value !== "string" || !/^\d{1,12}(\.\d{1,10})?$/.test(value) || Number(value) <= 0) {
    throw failure(400, label + " müsbət ədəd olmalıdır.");
  }
  return value;
}

function acknowledgement(result) {
  if (!isId(result.operation_id) || result.status !== "accepted") {
    throw failure(502, "Əmrin nəticəsi məlum deyil. Mövqeləri və tarixçəni yoxlayın.");
  }
  return result;
}

const conditionsFor = cached(async () => {
  const { id, host } = await verifyDemo();
  return request(host, configuration(id) + "/instruments/" + encodeURIComponent(symbol) + "/conditions");
}, 30_000);

let submitting = false;
function trade(handler) {
  return route(async (req, res) => {
    const key = requestKey(req);
    if (submitting) throw failure(409, "Başqa ticarət sorğusu göndərilir.");
    submitting = true;
    try {
      // Always verify the account directly with the broker before a mutation.
      await handler(req, res, await demoAccount(), key);
    } finally {
      submitting = false;
    }
  });
}

app.post("/api/exness/positions", trade(async (req, res, { host, id }, key) => {
  const { side, lot, stopLoss, takeProfit } = req.body || {};
  if (side !== "buy" && side !== "sell") throw failure(400, "BUY və ya SELL seçin.");
  const data = { instrument: symbol, side, volume: decimal(lot, "Lot") };
  const info = await conditionsFor();
  const volume = Number(data.volume);
  const step = Number(info.volume_step);
  const units = volume / step;
  if (!(step > 0 && volume >= Number(info.volume_min) && volume <= Number(info.volume_max) &&
        Math.abs(units - Math.round(units)) < 1e-8)) {
    throw failure(400, "Lot Exness limitlərinə uyğun olmalıdır (" + info.volume_min + "–" + info.volume_max + ", addım " + info.volume_step + ").");
  }
  for (const [field, value, label] of [["stop_loss_price", stopLoss, "Stop Loss"], ["take_profit_price", takeProfit, "Take Profit"]]) {
    if (value == null || value === "") continue;
    data[field] = decimal(value, label);
    if (!Number.isInteger(info.point_digits) || (value.split(".")[1]?.length || 0) > info.point_digits) {
      throw failure(400, label + " qiymətinin onluq dəqiqliyi uyğun gəlmir.");
    }
  }
  if (info.exec_mode === "instant") {
    const tick = market.live().ticks;
    if (tick.status !== "live" || Date.now() - tick.updatedAt > 15_000 || !Number.isInteger(info.point_digits)) {
      throw failure(409, "Təzə qiymət gözlənilir.");
    }
    data.price = Number(tick.data[side === "buy" ? "ask" : "bid"]).toFixed(info.point_digits);
  } else if (info.exec_mode !== "market") {
    throw failure(409, "İnstrumentin icra rejimi təsdiqlənmədi.");
  }
  const ack = await request(host, trading(id) + "/positions", { method: "POST", data, key });
  res.status(202).json({ operations: [acknowledgement(ack)] });
}));

app.post("/api/exness/positions/close", trade(async (req, res, { id, host }, key) => {
  const ids = req.body?.positionIds;
  if (!Array.isArray(ids) || ids.length === 0 || !ids.every(isId)) {
    throw failure(400, "Bağlanacaq mövqeləri seçin.");
  }
  const { positions } = await snapshot({ id, host });
  const active = new Set(positions.map(position => position.position_id));
  const operations = [];
  const errors = [];
  for (const positionId of new Set(ids)) {
    if (!active.has(positionId)) {
      errors.push({ positionId, error: "Mövqe artıq aktiv siyahıda deyil." });
      continue;
    }
    try {
      const ack = await request(host, trading(id) + "/positions/" + positionId, { method: "DELETE", key: key + "-" + positionId });
      operations.push({ ...acknowledgement(ack), positionId });
    } catch (error) {
      errors.push({ positionId, error: error.status ? error.message : "Nəticə məlum deyil. Mövqeləri yoxlayın." });
      if (error.status === 429 || !error.status) break;
    }
  }
  const completed = new Set([...operations, ...errors].map(item => item.positionId));
  for (const positionId of new Set(ids)) {
    if (!completed.has(positionId)) errors.push({ positionId, error: "Sorğu göndərilmədi." });
  }
  res.status(operations.length ? 202 : 200).json({ operations, errors });
}));

app.get("/api/exness/operations/:id", route(async (req, res) => {
  if (!isId(req.params.id)) throw failure(400, "Əməliyyat identifikatoru düzgün deyil.");
  const { host, id } = await verifyDemo();
  res.json(market.operation(req.params.id) || await request(host, trading(id) + "/operations/" + req.params.id));
}));

const bot = {running:false,strategyConfigured:true,period:1,lot:"0.01",buffer:0.20,notice:"Dayanıb"};
let botTimer, botBusy=false, generation=0;
async function botTick(g) {
  if (!bot.running || g!==generation || botBusy || submitting) return;
  botBusy=true; submitting=true;
  try {
    const {id,host}=await demoAccount();
    market.start({id,host});
    const {positions}=await snapshot({id,host});
    if(positions.length){bot.notice="Mövqenin bağlanması gözlənilir";return;}
    const history=await historical.get(bot.period)();
    const bars=market.chart(bot.period,history).filter(b=>b.time+bot.period*60000<=Date.now()).slice(-50);
    if(bars.length!==50)throw Error("50 bağlı şam gözlənilir");
    const ma=bars.reduce((s,b)=>s+Number(b.close),0)/50;
    const tick=market.live().ticks;
    const bid=Number(tick.data?.bid),ask=Number(tick.data?.ask);
    if(tick.status!=="live" || Date.now()-tick.updatedAt>15000 || !(ask>=bid && bid>0 && Number.isFinite(ma)))throw Error("Təzə qiymət gözlənilir");
    const side=bid>ma?"buy":ask<ma?"sell":null;
    if(!side)return;
    const info=await conditionsFor();
    const v=Number(bot.lot),step=Number(info.volume_step),digits=info.point_digits;
    if(!(step>0 && v>=Number(info.volume_min) && v<=Number(info.volume_max) && Math.abs(v/step-Math.round(v/step))<1e-8 && Number.isInteger(digits) && digits>=0 && digits<=10))throw Error("Lot və ya qiymət dəqiqliyi uyğun deyil");
    const sl=(ma+(side==="buy"?-bot.buffer:bot.buffer)).toFixed(digits);
    if(!(Number(sl)>0 && (side==="buy"?Number(sl)<bid:Number(sl)>ask)))throw Error("SL uyğun deyil");
    const data={instrument:symbol,side,volume:bot.lot,stop_loss_price:sl};
    if(info.exec_mode==="instant")data.price=(side==="buy"?ask:bid).toFixed(digits);
    else if(info.exec_mode!=="market")throw Error("İcra rejimi uyğun deyil");
    if(!bot.running||g!==generation)return;
    // Stop on ambiguous execution rather than risk a duplicate order.
    const ack=acknowledgement(await request(host,trading(id)+"/positions",{method:"POST",data,key:crypto.randomUUID()}));
    bot.notice="Əmr qəbul edildi: "+ack.operation_id;
    let confirmed=false;
    for(let i=0;i<12;i++){
      await new Promise(r=>setTimeout(r,2500));
      const op=market.operation(ack.operation_id)||await request(host,trading(id)+"/operations/"+ack.operation_id);
      if(op.status==="confirmed"){confirmed=true;break;}
      if(["failed","rejected"].includes(op.status))throw Error("Əmr rədd edildi");
    }
    if(!confirmed)throw Error("İcra təsdiqlənmədi; mövqeləri yoxlayın");
  }catch(e){bot.running=false;clearInterval(botTimer);bot.notice=e.message||"Bot xətası";}
  finally{botBusy=false;submitting=false;}
}
app.get("/api/exness/bot",route(async(_req,res)=>{await verifyDemo();res.json(bot);}));
app.post("/api/exness/bot/start",route(async(req,res)=>{
  await demoAccount();
  if(botBusy||submitting)throw failure(409,"Əvvəlki əməliyyat tamamlanmayıb");
  if(bot.running)return res.json(bot);
  const period=Number(req.body?.period??1),lot=decimal(req.body?.lot??"0.01","Lot"),buffer=Number(req.body?.buffer??0.2);
  if(!periods.has(period)||!Number.isFinite(buffer)||buffer<=0)throw failure(400,"Parametrlər düzgün deyil");
  Object.assign(bot,{running:true,period,lot,buffer,notice:"MA 50 izlənilir"});
  const g=++generation;
  botTimer=setInterval(()=>botTick(g),5000);
  res.json(bot);
}));
app.post("/api/exness/bot/stop",route(async(_req,res)=>{
  bot.running=false;++generation;clearInterval(botTimer);bot.notice="Dayanıb";res.json(bot);
}));

app.use((error, _req, res, _next) => {
  const status = error.status >= 400 && error.status < 600 ? error.status : 502;
  const message = error.type === "entity.parse.failed" ? "Sorğu məlumatı düzgün deyil."
    : error.status ? error.message : "Exness cavabı alınmadı. Əmr göndərilibsə, mövqeləri və tarixçəni yoxlayın.";
  res.status(status).json({ error: message });
});

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  app.listen(port, () => console.log("Mobile Scalper Demo API listening on", port));
}
module.exports = app;
