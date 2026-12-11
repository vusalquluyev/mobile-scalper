import React, { useMemo, useRef, useState } from "react";
import { Modal, PanResponder, Pressable, SafeAreaView, StyleSheet, Text, View } from "react-native";

const periods = [[1, "M1"], [5, "M5"], [15, "M15"], [30, "M30"], [60, "H1"], [240, "H4"]];

function Control({ label, onPress, selected, disabled }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
      style={[s.control, selected && s.selected, disabled && s.disabled]}>
      <Text style={s.button}>{label}</Text>
    </Pressable>
  );
}

export default function Chart({ symbol, chart, quote, period, setPeriod, status, positions = [] }) {
  const [fullscreen, setFullscreen] = useState(false);
  const [zoom, setZoom] = useState(30);
  const [edge, setEdge] = useState(null);
  const [size, setSize] = useState({ width: 300, height: 240 });
  const bars = chart?.candles || [];
  const edgeIndex = edge == null ? bars.length : bars.findIndex(bar => bar.time > edge);
  const end = edgeIndex < 0 ? bars.length : Math.min(bars.length, Math.max(zoom, edgeIndex));
  const shown = bars.slice(Math.max(0, end - zoom), end);
  const latest = end === bars.length;
  const drag = useRef({});
  Object.assign(drag.current, { bars, end, zoom, width: size.width });
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, { dx, dy }) => Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy),
    onPanResponderGrant: () => { drag.current.start = drag.current.end; },
    onPanResponderMove: (_, { dx }) => {
      const { bars: list, width, zoom: window, start } = drag.current;
      const next = Math.max(Math.min(window, list.length), Math.min(list.length, start - Math.round(dx * window / width)));
      setEdge(next === list.length ? null : list[next - 1]?.time ?? null);
    },
  }), []);
  const move = direction => {
    const next = Math.max(Math.min(zoom, bars.length), Math.min(bars.length, end + direction * Math.max(1, Math.floor(zoom / 2))));
    setEdge(next === bars.length ? null : bars[next - 1]?.time ?? null);
  };

  const prices = latest && quote ? [Number(quote.bid), Number(quote.ask)].filter(Number.isFinite) : [];
  const levels = latest ? positions.filter(p=>p.instrument===symbol).flatMap(p=>[{price:Number(p.open_price),label:(p.direction||"").toUpperCase()+" "+p.volume+" lot",color:p.direction==="buy"?"#35d399":"#ef6464",key:p.position_id+"-entry"},{price:Number(p.stop_loss_price),label:"SL",color:"#f5a623",key:p.position_id+"-sl"}]).filter(p=>Number.isFinite(p.price)&&p.price>0) : [];
  const averages = shown.map((bar,i)=>{const index=end-shown.length+i; if(index<49)return null;const price=bars.slice(index-49,index+1).reduce((sum,b)=>sum+Number(b.close),0)/50;return Number.isFinite(price)?price:null;});
  const high = Math.max(...shown.map(bar => bar.high), ...prices,...levels.map(p=>p.price),...averages.filter(v=>v!==null));
  const low = Math.min(...shown.map(bar => bar.low), ...prices,...levels.map(p=>p.price));
  const range = Math.max(high - low, 0.001);
  const plot = size.height - 26;
  const y = price => 12 + (high - price) / range * plot;
  const timeLabel = bar => bar && new Date(bar.time).toLocaleString("az-AZ");

  const content = (
    <View style={fullscreen && s.expanded}>
      <View style={s.row}>
        {periods.map(([value, label]) => (
          <Control key={value} label={label} selected={period === value} onPress={() => { setEdge(null); setPeriod(value); }} />
        ))}
        <Control label={fullscreen ? "Tam ekrandan çıx" : "Tam ekran"} onPress={() => setFullscreen(!fullscreen)} />
      </View>
      <View style={s.row}>
        <Control label="+" onPress={() => setZoom(value => value - 10)} disabled={zoom <= 10} />
        <Control label="−" onPress={() => setZoom(value => value + 10)} disabled={zoom >= 100} />
        <Control label="←" onPress={() => move(-1)} disabled={end <= zoom} />
        <Control label="→" onPress={() => move(1)} disabled={latest} />
        <Control label="Ən yeni" onPress={() => setEdge(null)} disabled={latest} />
      </View>
      <Text style={s.meta}>{symbol} · SMA 50 (sarı) · BID · {bars.length} şam · {chart?.historyCount ?? 0} tarixi</Text>
      {!!(status || chart?.historyError) && <Text style={s.meta}>{status || chart.historyError}</Text>}
      {shown.length ? (
        <>
          <View style={[s.chart, fullscreen && s.fullChart]}>
            <View {...pan.panHandlers} style={s.plot}
              onLayout={({ nativeEvent: { layout } }) => setSize({ width: layout.width, height: layout.height })}>
              {[0, 1, 2, 3, 4].map(index => (
                <View key={index} style={[s.line, { top: 12 + index * plot / 4 }]} />
              ))}
              {shown.map(bar => {
                const backgroundColor = bar.close >= bar.open ? "#58b9ff" : "#ef6464";
                return (
                  <View key={bar.time} style={{ width: (100 / zoom) + "%" }}>
                    <View style={[s.wick, { backgroundColor, top: y(bar.high), height: Math.max(1, y(bar.low) - y(bar.high)) }]} />
                    <View style={[s.body, { backgroundColor, top: y(Math.max(bar.open, bar.close)), height: Math.max(2, Math.abs(y(bar.open) - y(bar.close))) }]} />
                  </View>
                );
              })}
              {prices.map((price, index) => <View key={index} style={[s.line, { top: y(price), backgroundColor: index ? "#ef6464" : "#58b9ff" }]} />)}
              {averages.map((price,i)=>{if(i===0||price===null||averages[i-1]===null)return null;const dx=size.width/zoom,dy=y(price)-y(averages[i-1]);return <View pointerEvents="none" key={"ma"+i} style={{position:"absolute",backgroundColor:"#f4d03f",height:2,width:Math.hypot(dx,dy),left:size.width-(shown.length-i+0.5)*dx+(dx-Math.hypot(dx,dy))/2,top:(y(price)+y(averages[i-1]))/2,transform:[{rotate:Math.atan2(dy,dx)+"rad"}]}}/>;})}
              {levels.map(p=><View pointerEvents="none" key={p.key} style={[s.line,{top:y(p.price),height:2,backgroundColor:p.color}]}><Text style={{position:"absolute",right:2,bottom:2,color:p.color,fontSize:10,fontWeight:"bold",backgroundColor:"#0b1423"}}>{p.label} · {p.price.toFixed(3)}</Text></View>)}
            </View>
            <View style={s.axis}>
              {[0, 1, 2, 3, 4].map(index => (
                <Text key={index} style={[s.axisLabel, { top: 5 + index * plot / 4 }]}>{(high - range * index / 4).toFixed(3)}</Text>
              ))}
            </View>
          </View>
          <View style={s.times}>
            <Text style={s.meta}>{timeLabel(shown[0])}</Text>
            <Text style={s.meta}>{timeLabel(shown.at(-1))}</Text>
          </View>
        </>
      ) : <Text style={s.meta}>Şam məlumatı gözlənilir.</Text>}
    </View>
  );

  return fullscreen ? (
    <Modal visible onRequestClose={() => setFullscreen(false)} animationType="fade" supportedOrientations={["portrait", "landscape"]}>
      <SafeAreaView style={s.full}>{content}</SafeAreaView>
    </Modal>
  ) : content;
}

const s = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 8 },
  control: { backgroundColor: "#25334a", padding: 9, borderRadius: 6 },
  selected: { backgroundColor: "#1687bd" },
  disabled: { opacity: 0.45 },
  button: { color: "#fff", fontWeight: "700" },
  meta: { color: "#aab8cc", fontSize: 11, marginBottom: 5 },
  chart: { height: 240, flexDirection: "row", backgroundColor: "#0b1423" },
  fullChart: { flex: 1 },
  full: { flex: 1, backgroundColor: "#0b1220" },
  expanded: { flex: 1, padding: 16 },
  plot: { flex: 1, flexDirection: "row", justifyContent: "flex-end", overflow: "hidden" },
  line: { position: "absolute", left: 0, right: 0, height: 1, backgroundColor: "#25334a" },
  wick: { position: "absolute", left: "48%", width: 1 },
  body: { position: "absolute", left: "20%", width: "60%" },
  axis: { width: 68 },
  axisLabel: { position: "absolute", right: 2, color: "#aab8cc", fontSize: 10 },
  times: { flexDirection: "row", justifyContent: "space-between", marginTop: 4 },
});
