import React, { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Text, View } from "react-native";
import { randomUUID } from "expo-crypto";

export async function apiRequest(session, path, { body, key, signal } = {}) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener("abort", abort);
  const timer = setTimeout(abort, body === undefined ? 18_000 : 105_000);
  try {
    const response = await fetch(session.base + "/api/exness" + path, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Accept: "application/json",
        "X-App-Token": session.token,
        ...(body !== undefined && { "Content-Type": "application/json" }),
        ...(key && { "X-Request-Id": key }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) throw Error(data?.error || "Server cavabı alınmadı (" + response.status + ").");
    return data;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}

const operationLabels = {
  accepted: "Exness sorğunu qəbul edib",
  pending: "İcra gözlənilir",
  confirmed: "İcra təsdiqləndi",
  rejected: "Exness əmri rədd etdi",
  failed: "İcra xətası",
};
const dealLabels = {
  open: "Açılış", close: "Bağlanış", balance: "Balans əməliyyatı", null_compensation: "Kompensasiya",
  admin_fee: "İnzibati haqq", swap_fee: "Svop", dividend: "Dividend", exness_dollar: "Exness Dollar",
};

export function Trading({ session, Card, Field, Btn, Value, styles }) {
  const [lot, setLot] = useState("0.01");
  const [stopLoss, setStopLoss] = useState("");
  const [takeProfit, setTakeProfit] = useState("");
  const [positions, setPositions] = useState([]);
  const [positionError, setPositionError] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [notice, setNotice] = useState("");
  const [operations, setOperations] = useState([]);
  const [tradeErrors, setTradeErrors] = useState([]);
  const [deals, setDeals] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [botState, setBotState] = useState(null);
  const [botNotice, setBotNotice] = useState("");
  const [botPeriod,setBotPeriod]=useState("1");
  const [botLot,setBotLot]=useState("0.01");
  const [botBuffer,setBotBuffer]=useState("0.20");
  useEffect(()=>{let active=true;const poll=()=>apiRequest(session,"/bot").then(d=>{if(active)setBotState(d);}).catch(()=>{});const timer=setInterval(poll,5000);return()=>{active=false;clearInterval(timer);};},[session]);

  const refreshPositions = useCallback(async signal => {
    try {
      const data = await apiRequest(session, "/positions", { signal });
      if (signal?.aborted) return;
      setPositions(data.positions);
      setPositionError("");
    } catch (error) {
      if (!signal?.aborted) setPositionError(error.message);
    }
  }, [session]);

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function refresh() {
      await refreshPositions(controller.signal);
      if (!controller.signal.aborted) timer = setTimeout(refresh, 12_000);
    }
    refresh();
    apiRequest(session, "/bot", { signal: controller.signal })
      .then(data => setBotState(data))
      .catch(error => { if (!controller.signal.aborted) setBotNotice(error.message); });
    return () => { controller.abort(); clearTimeout(timer); };
  }, [session, refreshPositions]);

  useEffect(() => {
    const pending = operations.filter(item => ["accepted", "pending"].includes(item.status));
    if (!pending.length) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const updates = new Map();
      for (const item of pending.slice(0, 10)) {
        if (controller.signal.aborted) return;
        try {
          const result = await apiRequest(session, "/operations/" + item.operation_id, { signal: controller.signal });
          updates.set(item.operation_id, { ...item, ...result, checks: (item.checks || 0) + 1 });
        } catch {
          updates.set(item.operation_id, { ...item, checks: (item.checks || 0) + 1 });
        }
      }
      if (controller.signal.aborted) return;
      setOperations(current => current.map(item => {
        const updated = updates.get(item.operation_id) || item;
        return (updated.checks >= 4 && ["accepted", "pending"].includes(updated.status))
          ? { ...updated, status: "unknown" } : updated;
      }));
      if ([...updates.values()].some(item => item.status === "confirmed")) refreshPositions();
    }, 2500);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [operations, session, refreshPositions]);

  async function submit(path, body) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setNotice("");
    setTradeErrors([]);
    try {
      const data = await apiRequest(session, path, { body, key: randomUUID() });
      setOperations(current => [...data.operations, ...current]);
      setTradeErrors(data.errors || []);
      await refreshPositions();
    } catch (error) {
      setNotice(error.message + " Yenidən əmr verməzdən əvvəl mövqeləri və tarixçəni yoxlayın.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function open(side) {
    const normalize = value => value.trim().replace(",", ".");
    const body = { side, lot: normalize(lot), stopLoss: normalize(stopLoss), takeProfit: normalize(takeProfit) };
    Alert.alert("Demo əmri", session.symbol + " · " + side.toUpperCase() + " · " + body.lot + " lot\nSL " +
      (body.stopLoss || "—") + " · TP " + (body.takeProfit || "—"), [
      { text: "Ləğv et", style: "cancel" },
      { text: "Təsdiqlə", onPress: () => submit("/positions", body) },
    ]);
  }

  function close(positionIds) {
    const message = positionIds.length === 1 ? "#" + positionIds[0] + " mövqeyi bağlansın?"
      : "Siyahıdakı " + positionIds.length + " Demo mövqeyi bağlansın?";
    Alert.alert("Demo mövqelərini bağla", message, [
      { text: "Ləğv et", style: "cancel" },
      { text: "Bağla", style: "destructive", onPress: () => submit("/positions/close", { positionIds }) },
    ]);
  }

  async function loadHistory(nextCursor) {
    setHistoryBusy(true);
    setHistoryError("");
    try {
      const data = await apiRequest(session, "/history" + (nextCursor ? "?cursor=" + encodeURIComponent(nextCursor) : ""));
      setDeals(current => nextCursor ? [...current, ...data.items] : data.items);
      setCursor(data.next_cursor || null);
      setHistoryLoaded(true);
    } catch (error) {
      setHistoryError(error.message);
    } finally {
      setHistoryBusy(false);
    }
  }

  async function setBot(action) {
    try {
      setBotState(await apiRequest(session, "/bot/" + action, { body: action==="start"?{period:Number(botPeriod),lot:botLot.replace(",","."),buffer:Number(botBuffer.replace(",","."))}:{} }));
      setBotNotice(action==="start"?"Bot başladıldı.":"Bot dayandırılıb.");
    } catch (error) { setBotNotice(error.message); }
  }

  return (
    <>
      <Card title={session.symbol + " · Demo əmri"}>
        <Field label="Lot" value={lot} onChangeText={setLot} keyboardType="decimal-pad" />
        <Field label="Stop Loss qiyməti (istəyə bağlı)" value={stopLoss} onChangeText={setStopLoss} keyboardType="decimal-pad" />
        <Field label="Take Profit qiyməti (istəyə bağlı)" value={takeProfit} onChangeText={setTakeProfit} keyboardType="decimal-pad" />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}><Btn title="BUY · Al" onPress={() => open("buy")} disabled={busy} /></View>
          <View style={{ flex: 1 }}><Btn title="SELL · Sat" onPress={() => open("sell")} disabled={busy} /></View>
        </View>
        {busy && <Text style={styles.notice}>Sorğu göndərilir…</Text>}
        {!!notice && <Text style={styles.notice}>{notice}</Text>}
        {tradeErrors.map(item => <Value key={item.positionId} label={"#" + item.positionId} value={item.error} />)}
        {operations.slice(0, 20).map(item => (
          <Value key={item.operation_id} label={"Əmr #" + item.operation_id}
            value={(operationLabels[item.status] || "Nəticə məlum deyil. Mövqeləri və tarixçəni yoxlayın.") +
              (item.error_code ? " · " + item.error_code : "")} />
        ))}
      </Card>

      <Card title="Aktiv mövqelər">
        {!!positionError && <Text style={styles.notice}>{positionError}</Text>}
        {positions.length === 0 && !positionError && <Text style={styles.small}>Aktiv mövqe görünmür.</Text>}
        {positions.map(position => (
          <View key={position.position_id} style={{ marginBottom: 10 }}>
            <Value label={position.instrument + " · " + position.direction?.toUpperCase()}
              value={"#" + position.position_id + " · " + position.volume + " lot"} />
            <Value label="Açılış qiyməti" value={position.open_price} />
            <Btn title="Mövqeni bağla" onPress={() => close([position.position_id])} disabled={busy || !!positionError} />
          </View>
        ))}
        {positions.length > 0 && (
          <Btn title="Bütün mövqeləri bağla" onPress={() => close(positions.map(position => position.position_id))}
            disabled={busy || !!positionError} />
        )}
      </Card>

      <Card title="Ticarət tarixçəsi">
        <Btn title={historyBusy ? "Yüklənir…" : "Son 30 günə qədər tarixçəni yenilə"}
          onPress={() => loadHistory()} disabled={historyBusy} />
        {!!historyError && <Text style={styles.notice}>{historyError}</Text>}
        {historyLoaded && !deals.length && <Text style={styles.small}>Bu dövrdə əməliyyat yoxdur.</Text>}
        {deals.map(({ deal, event_time }) => (
          <Value key={deal.deal_id} label={[deal.instrument, dealLabels[deal.type] || deal.type, deal.direction?.toUpperCase()].filter(Boolean).join(" · ")}
            value={[new Date(event_time).toLocaleString("az-AZ"), deal.volume && deal.volume + " lot",
              deal.profit?.amount != null && deal.profit.currency ? deal.profit.amount + " " + deal.profit.currency : null].filter(Boolean).join(" · ")} />
        ))}
        {!!cursor && <Btn title="Daha çox göstər" onPress={() => loadHistory(cursor)} disabled={historyBusy} />}
      </Card>

      <Card title="Avtomatik bot">
        <Text style={styles.small}>{botState?.running ? "İşləyir" : "Dayanıb"} · SMA 50 · {botState?.notice}</Text>
        <Field label="Interval (1, 5, 15, 30, 60, 240 dəqiqə)" value={botPeriod} onChangeText={setBotPeriod} keyboardType="numeric"/>
        <Field label="Bot lotu" value={botLot} onChangeText={setBotLot} keyboardType="decimal-pad"/>
        <Field label="MA-dan SL məsafəsi (USD)" value={botBuffer} onChangeText={setBotBuffer} keyboardType="decimal-pad"/>
        <Text style={styles.small}>STOP yeni əmrləri dayandırır; mövcud mövqeni bağlamır. Server yenidən başladıqda bot dayanır.</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}><Btn title="START · Başlat" onPress={() => setBot("start")} disabled={!botState?.strategyConfigured || botState?.running} /></View>
          <View style={{ flex: 1 }}><Btn title="STOP · Dayandır" onPress={() => setBot("stop")} disabled={!botState} /></View>
        </View>
        {!!botNotice && <Text style={styles.notice}>{botNotice}</Text>}
      </Card>
    </>
  );
}
