const WebSocket = require("ws");
const { signedHeaders } = require("./exness");

const periods = new Map([[1, "M1"], [5, "M5"], [15, "M15"], [30, "M30"], [60, "H1"], [240, "H4"]]);
const symbol = process.env.EXN_INSTRUMENT || "XAUUSD";

function createMarket(verifyDemo) {
  const streams = { account: { status: "idle" }, ticks: { status: "idle" } };
  const candles = new Map([...periods.keys()].map(period => [period, []]));
  const results = new Map();
  let lastTickTime = 0;

  function recordTick({ bid, ask, timestamp }) {
    const time = Date.parse(timestamp);
    if (![bid, ask].every(value => Number.isFinite(Number(value)) && Number(value) > 0) ||
        !Number.isFinite(time) || time < lastTickTime) return;
    lastTickTime = time;
    const price = Number(bid);
    for (const [period, list] of candles) {
      const size = period * 60_000;
      const bucket = Math.floor(time / size) * size;
      const last = list.at(-1);
      if (last?.time === bucket) {
        last.high = Math.max(last.high, price);
        last.low = Math.min(last.low, price);
        last.close = price;
      } else {
        list.push({ time: bucket, open: price, high: price, low: price, close: price });
        if (list.length > 500) list.shift();
      }
    }
    Object.assign(streams.ticks, { data: { bid, ask }, updatedAt: time, status: "live", retry: 0 });
  }

  function startStream(kind, { host, id }) {
    const stream = streams[kind];
    if (stream.socket || stream.timer) return;
    const ticks = kind === "ticks";
    const path = "/v1/server-events/accounts/" + id + "/ws/" + (ticks ? "ticks" : "events");
    const socket = new WebSocket(host.replace(/^https:/, "wss:") + path, stream.protocol ? [stream.protocol] : [], {
      headers: signedHeaders(path), handshakeTimeout: 12000, maxPayload: 4 * 1024 * 1024,
    });
    Object.assign(stream, { socket, status: "connecting" });
    socket.on("upgrade", response => {
      const protocol = response.headers["sec-websocket-protocol"];
      if (typeof protocol === "string" && /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(protocol)) stream.protocol = protocol;
    });
    socket.on("open", () => {
      stream.status = "subscribed";
      const subscriptions = ticks
        ? [{ event: "ticks", instruments: [symbol], "send-last-ticks-on-subscribe": true }]
        : [{ event: "transactions" }, { event: "account_state" }];
      for (const subscribe of subscriptions) socket.send(JSON.stringify({ id: subscribe.event + "-1", subscribe }));
    });
    socket.on("message", raw => {
      let message;
      try { message = JSON.parse(raw.toString()); } catch { return; }
      if (message?.error_message && message?.id) {
        stream.status = "error";
        return;
      }
      if (ticks) {
        // Older stream responses can wrap the documented tick object.
        const visit = value => {
          if (!value || typeof value !== "object") return;
          if (value.instrument === symbol && value.bid != null && value.ask != null) recordTick(value);
          else Object.values(value).forEach(visit);
        };
        visit(message);
      } else {
        if (message?.event_type === "transaction_event" && message.operation_id) {
          const status = message.status === "success" ? "confirmed" : message.status;
          if (["confirmed", "rejected", "failed"].includes(status)) {
            results.set(message.operation_id, { operation_id: message.operation_id, status, error_code: message.error_code });
            if (results.size > 500) results.delete(results.keys().next().value);
          }
        }
        const data = message?.payload?.account_state;
        if (data?.balance != null && data.equity != null && data.used_margin != null) {
          Object.assign(stream, { data, updatedAt: Date.now(), status: "live", retry: 0 });
        }
      }
    });
    socket.on("error", () => { stream.status = "error"; });
    socket.on("close", () => {
      Object.assign(stream, { socket: null, status: "disconnected", data: null });
      stream.retry = (stream.retry || 0) + 1;
      stream.timer = setTimeout(async () => {
        stream.timer = null;
        try { startStream(kind, await verifyDemo()); } catch { stream.status = "error"; }
      }, Math.min(60_000, 1000 * 2 ** Math.min(stream.retry, 6)));
      stream.timer.unref();
    });
  }

  const view = ({ data, status, updatedAt }) => ({ data: data || null, status, updatedAt: updatedAt || null });
  return {
    start(context) {
      startStream("account", context);
      startStream("ticks", context);
    },
    operation(id) { return results.get(id); },
    live() { return { account: view(streams.account), ticks: view(streams.ticks) }; },
    chart(period, history) {
      const merged = new Map(history.map(bar => [bar.time, bar]));
      // Live ticks may update the last broker candle. Earlier broker bars take precedence.
      for (const bar of candles.get(period)) {
        if (!merged.has(bar.time)) merged.set(bar.time, bar);
        else if (bar.time >= history.at(-1)?.time) {
          const broker = merged.get(bar.time);
          merged.set(bar.time, {
            ...broker, high: Math.max(broker.high, bar.high), low: Math.min(broker.low, bar.low), close: bar.close,
          });
        }
      }
      return [...merged.values()].sort((a, b) => a.time - b.time).slice(-500);
    },
  };
}

module.exports = { createMarket, periods, symbol };
