import * as SecureStore from "expo-secure-store";
import React, { useState, useEffect } from "react";
import { SafeAreaView, ScrollView, View, Text, TextInput, Pressable, ActivityIndicator, StyleSheet } from "react-native";

const Card = ({ title, children }) => (
  <View style={s.card}>
    <Text style={s.cardTitle}>{title}</Text>
    {children}
  </View>
);

const Field = ({ label, value, onChangeText, placeholder, secureTextEntry = false, keyboardType }) => (
  <View style={{ marginBottom: 12 }}>
    <Text style={s.label}>{label}</Text>
    <TextInput
      style={s.input}
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor="#8290a4"
      secureTextEntry={secureTextEntry}
      autoCapitalize="none"
      autoCorrect={false}
      keyboardType={keyboardType}
    />
  </View>
);

const Btn = ({ title, onPress, disabled = false }) => (
  <Pressable onPress={onPress} disabled={disabled} style={[s.btn, disabled && { opacity: 0.55 }]}>
    <Text style={s.btnText}>{title}</Text>
  </Pressable>
);

const Value = ({ label, value }) => (
  <View style={s.valueRow}>
    <Text style={s.valueLabel}>{label}</Text>
    <Text style={s.value}>{value == null || value === "" ? "—" : String(value)}</Text>
  </View>
);

export default function App() {
  const [apiUrl, setApiUrl] = useState("https://mobile-scalper-api.onrender.com");
  const [appToken, setAppToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [restoring,setRestoring]=useState(true);
  const [account, setAccount] = useState(null);
  const [notice, setNotice] = useState("Exness Demo server bağlantısı hələ qurulmayıb.");

  const [session,setSession]=useState(null);
  const [period,setPeriod]=useState(1);
  const [zoom,setZoom]=useState(30);
  const [bars,setBars]=useState([]);
  const [chartStatus,setChartStatus]=useState("");
  useEffect(()=>{
    setBars([]);setChartStatus("");if(!session)return;
    let active=true,timer,controller;
    async function pollChart(){
      controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),15000);
      try{const r=await fetch(session.base+"/api/exness/candles?period="+period,{headers:{"X-App-Token":session.token},signal:controller.signal});const d=await r.json();if(!r.ok)throw Error(d.error||"Chart error");if(active){setBars(Array.isArray(d.candles)?d.candles.slice(-200):[]);setChartStatus(d.status);}}
      catch(e){if(active)setChartStatus(e.message);}
      finally{clearTimeout(timeout);if(active)timer=setTimeout(pollChart,3000);}
    }pollChart();return()=>{active=false;clearTimeout(timer);controller?.abort();};
  },[session,period]);
  const [live,setLive]=useState(null);
  const [liveError,setLiveError]=useState("");
  useEffect(()=>{
    if(!session)return;
    let active=true,timer,controller;
    async function poll(){
      controller=new AbortController();
      const timeout=setTimeout(()=>controller.abort(),20000);
      try{
        const r=await fetch(session.base+"/api/exness/live",{headers:{"X-App-Token":session.token},signal:controller.signal});
        const d=await r.json();
        if(!r.ok)throw Error(d.error||"HTTP "+r.status);
        if(active){setLive(d);setLiveError("");}
      }catch(e){if(active){setLive(null);setLiveError(e.message);}}
      finally{clearTimeout(timeout);if(active)timer=setTimeout(poll,2000);}
    }
    poll();return()=>{active=false;clearTimeout(timer);controller?.abort();};
  },[session]);
  const connect = async (url=apiUrl,token=appToken) => {
    setSession(null);setLive(null);setLiveError("");
    const base = url.trim().replace(/\/+$/, "");
    if (base !== "https://mobile-scalper-api.onrender.com") {
      setNotice("Yalnız təsdiqlənmiş Mobile Scalper serverinə qoşulmaq olar.");
      return;
    }
    if (!token.trim()) {
      setNotice("Server giriş tokenini daxil edin.");
      return;
    }

    setLoading(true);
    setAccount(null);
    setNotice("Exness Demo hesabı yoxlanılır...");
    try {
      const response = await fetch(base + "/api/exness/account", {
        method: "GET",
        headers: { "X-App-Token": token.trim(), "Accept": "application/json" }
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || "Server sorğunu qəbul etmədi (" + response.status + ").");
      }
      if (!data.account) throw new Error("Server hesab məlumatı qaytarmadı.");
      setAccount(data.account);
      setSession({base,token:token.trim()});
      try { await SecureStore.setItemAsync("scalper.session",JSON.stringify({base,token:token.trim()})); } catch { setNotice("Qoşuldu, lakin token yadda saxlanmadı."); return; }
      setNotice("Exness Demo hesabından məlumat uğurla oxundu. Yalnız oxuma rejimi aktivdir.");
    } catch (error) {
      setNotice(error.message || "Bağlantı alınmadı. Server ünvanını və server vəziyyətini yoxlayın.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(()=>{
    (async()=>{
      try {
        const raw=await SecureStore.getItemAsync("scalper.session");
        if(raw){const saved=JSON.parse(raw);if(saved.base==="https://mobile-scalper-api.onrender.com"&&typeof saved.token==="string"){setApiUrl(saved.base);setAppToken(saved.token);await connect(saved.base,saved.token);}}
      } catch {setNotice("Saxlanmış giriş oxunmadı.");}
      finally{setRestoring(false);}
    })();
  },[]);
  const forget=async()=>{
    try{await SecureStore.deleteItemAsync("scalper.session");setSession(null);setLive(null);setAccount(null);setAppToken("");setNotice("Saxlanmış giriş silindi.");}
    catch{setNotice("Giriş məlumatı silinə bilmədi.");}
  };
  const settings = account?.settings || {};
  const a=live?.account?.data;
  const q=live?.ticks?.data;
  const diff=(x,y)=>x!=null&&y!=null&&Number.isFinite(Number(x)-Number(y))?(Number(x)-Number(y)).toFixed(2):null;
  const stamp=t=>t?new Date(t).toLocaleTimeString():null;

  return (
    <SafeAreaView style={s.safe}>
      <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
        <View style={s.header}>
          <View>
            <Text style={s.brand}>MOBILE SCALPER 3.1</Text>
            <Text style={s.sub}>Exness · Demo bağlantısı</Text>
          </View>
          <View style={s.pill}><Text style={s.pillText}>READ ONLY</Text></View>
        </View>

        <Card title="Exness Demo bağlantısı">
          <Text style={s.small}>
            API Key və Private Key yalnız təhlükəsiz serverdə saxlanılır. Bu tətbiq brokerə birbaşa gizli açar göndərmir.
          </Text>
          <Field
            label="Təhlükəsiz server ünvanı"
            value={apiUrl}
            onChangeText={setApiUrl}
            placeholder="https://sizin-serveriniz.example"
            keyboardType="url"
          />
          <Field
            label="Tətbiq giriş tokeni"
            value={appToken}
            onChangeText={setAppToken}
            placeholder="Server administratorunun verdiyi token"
            secureTextEntry
          />
          <Btn title={loading ? "Yoxlanılır..." : "Exness Demo hesabına qoşul"} onPress={()=>connect()} disabled={loading||restoring} />
          <View style={{marginTop:10}}><Btn title="Yadda saxlanmış girişi sil" onPress={forget} disabled={loading||restoring}/></View>
          {loading||restoring ? <ActivityIndicator style={{ marginTop: 12 }} color="#58b9ff" /> : null}
        </Card>

        <Card title="Bağlantı statusu">
          <Text style={s.notice}>{notice}</Text>
          {account ? (
            <View style={{ marginTop: 12 }}>
              <Value label="Hesab nömrəsi" value={account.account_id} />
              <Value label="Hesab növü" value={account.account_name} />
              <Value label="Valyuta" value={settings.currency} />
              <Value label="Leverage" value={settings.leverage} />
              <Value label="Ticarət statusu" value={settings.trade_mode} />
              <Value label="Hesab icazəsi" value={settings.account_status} />
              <Value label="İcra rejimi" value={settings.execution_mode} />
              <Value label="Yaradılma tarixi" value={account.create_date} />
            </View>
          ) : null}
        </Card>

        {session ? <>
        <Card title="XAUUSD · Canlı şam qrafiki">
          <View style={{flexDirection:"row",flexWrap:"wrap",gap:6,marginBottom:12}}>
            {[1,5,15,30,60,240].map(p=><Pressable key={p} onPress={()=>setPeriod(p)} style={{padding:8,borderRadius:6,backgroundColor:p===period?"#1687bd":"#25334a"}}><Text style={{color:"#fff"}}>{p<60?"M"+p:"H"+p/60}</Text></Pressable>)}
          </View>
          <Text style={s.small}>BID · {chartStatus || "Gözlənilir"} · Yalnız bağlantıdan sonra toplanan şamlar</Text>
          <View style={{flexDirection:"row",gap:8,marginBottom:8}}>
            <Pressable onPress={()=>setZoom(z=>Math.max(10,z-10))} style={{padding:10,backgroundColor:"#25334a"}}><Text style={{color:"#fff"}}>＋</Text></Pressable>
            <Pressable onPress={()=>setZoom(z=>Math.min(60,z+10))} style={{padding:10,backgroundColor:"#25334a"}}><Text style={{color:"#fff"}}>−</Text></Pressable>
            <Text style={s.small}>{bars.length} şam · {zoom} şam/ekran</Text>
          </View>
          {bars.length>0?(()=>{
            const shown=bars.slice(-zoom),bid=Number(q?.bid),ask=Number(q?.ask),valid=Number.isFinite(bid)&&Number.isFinite(ask)&&live?.ticks?.status==="live";
            const hi=Math.max(...shown.map(b=>b.high),...(valid?[bid,ask]:[])),lo=Math.min(...shown.map(b=>b.low),...(valid?[bid,ask]:[])),range=Math.max(hi-lo,0.001);
            const y=v=>12+(hi-v)/range*210;
            return <><View style={{height:240,flexDirection:"row",backgroundColor:"#0b1423"}}>
              <View style={{flex:1,position:"relative",flexDirection:"row",justifyContent:"flex-end"}}>
              {[0,1,2,3,4].map(i=><View key={i} style={{position:"absolute",left:0,right:0,top:12+i*52.5,height:1,backgroundColor:"#25334a"}}/>)}
              {shown.map(b=>{const color=b.close>=b.open?"#58b9ff":"#ef6464";return <View key={b.time} style={{width:(100/zoom)+"%",position:"relative"}}><View style={{position:"absolute",left:"48%",width:1,top:y(b.high),height:Math.max(1,y(b.low)-y(b.high)),backgroundColor:color}}/><View style={{position:"absolute",left:"20%",width:"60%",top:y(Math.max(b.open,b.close)),height:Math.max(2,Math.abs(y(b.open)-y(b.close))),backgroundColor:color}}/></View>})}
              {valid?[{v:bid,c:"#58b9ff"},{v:ask,c:"#ef6464"}].map((p,i)=><View key={i} style={{position:"absolute",left:0,right:0,top:y(p.v),height:1,backgroundColor:p.c}}/>):null}
              </View><View style={{width:68,position:"relative"}}>{[0,1,2,3,4].map(i=><Text key={i} style={{position:"absolute",top:5+i*52.5,right:2,color:"#aab8cc",fontSize:10}}>{(hi-range*i/4).toFixed(3)}</Text>)}</View>
            </View><View style={{flexDirection:"row",justifyContent:"space-between"}}><Text style={s.small}>{new Date(shown[0].time).toLocaleTimeString()}</Text><Text style={s.small}>{new Date(shown[shown.length-1].time).toLocaleTimeString()}</Text></View><Text style={s.small}>BID: {q?.bid??"—"} · ASK: {q?.ask??"—"}</Text></>;
          })():<Text style={s.notice}>İlk qiymət məlumatı gözlənilir.</Text>}
        </Card>
        <Card title="Canlı hesab məlumatları">
          <Value label="Axın statusu" value={live?.account?.status || "Gözlənilir"} />
          <Value label="Balans" value={a?.balance} />
          <Value label="Equity" value={a?.equity} />
          <Value label="Marja" value={a?.used_margin} />
          <Value label="Sərbəst marja" value={diff(a?.equity,a?.used_margin)} />
          <Value label="Equity − balans" value={diff(a?.equity,a?.balance)} />
          <Value label="Son yenilənmə" value={stamp(live?.account?.updatedAt)} />
        </Card>
        <Card title="XAUUSD · GOLD">
          <Value label="Axın statusu" value={live?.ticks?.status || "Gözlənilir"} />
          <Value label="BID · SELL" value={q?.bid} />
          <Value label="ASK · BUY" value={q?.ask} />
          <Value label="Spread (qiymət fərqi)" value={diff(q?.ask,q?.bid)} />
          <Value label="Son yenilənmə" value={stamp(live?.ticks?.updatedAt)} />
          {liveError ? <Text style={s.notice}>{liveError}</Text>:null}
          <Btn title="Canlı məlumatı dayandır" onPress={()=>{setSession(null);setLive(null);}} />
        </Card>
        </>:null}
        <Card title="Təhlükəsizlik və rejim">
          <View style={s.readOnlyNotice}>
            <Text style={s.readOnlyTitle}>YALNIZ OXUMA REJİMİ</Text>
            <Text style={s.small}>
              Bu versiya yalnız hesab və bazar məlumatlarını oxuyur. BUY, SELL, sifariş açma, dəyişmə və bağlama endpoint-ləri tətbiqə əlavə edilməyib.
            </Text>
          </View>
          <Text style={s.small}>
            Qeyd: hesab məlumatlarının görünməsi API açarının, server ünvanının və imzanın düzgün qurulmasından asılıdır. Server konfiqurasiya edilmədən bu ekran brokerə qoşulmayacaq.
          </Text>
        </Card>
        <Text style={s.footer}>Mobile Scalper · Exness Demo · Read-only preview</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#0b1220" },
  page: { padding: 16, paddingBottom: 36 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 18, marginTop: 8 },
  brand: { color: "#f2f6ff", fontSize: 22, fontWeight: "900", letterSpacing: 1.2 },
  sub: { color: "#91a0b7", marginTop: 4 },
  pill: { backgroundColor: "#193b32", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20 },
  pillText: { color: "#75e0b3", fontSize: 10, fontWeight: "800" },
  card: { backgroundColor: "#131e30", borderColor: "#25334a", borderWidth: 1, borderRadius: 16, padding: 15, marginBottom: 14 },
  cardTitle: { color: "#f2f6ff", fontSize: 16, fontWeight: "800", marginBottom: 14 },
  label: { color: "#aab8cc", fontSize: 12, fontWeight: "700", marginBottom: 6 },
  input: { backgroundColor: "#0b1423", borderColor: "#2a3a52", borderWidth: 1, borderRadius: 10, padding: 12, color: "#fff", fontSize: 14 },
  small: { color: "#8798b1", fontSize: 11, lineHeight: 17, marginBottom: 12 },
  btn: { backgroundColor: "#1687bd", padding: 13, borderRadius: 10, alignItems: "center", justifyContent: "center", minHeight: 46 },
  btnText: { color: "#fff", fontWeight: "800" },
  notice: { color: "#d9e5f6", lineHeight: 20 },
  valueRow: { flexDirection: "row", justifyContent: "space-between", gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: "#26354c" },
  valueLabel: { color: "#9eacc0", fontSize: 12, flex: 1 },
  value: { color: "#f2f6ff", fontSize: 12, fontWeight: "700", flex: 1, textAlign: "right" },
  readOnlyNotice: { borderWidth: 1, borderColor: "#387a63", backgroundColor: "#102b28", padding: 12, borderRadius: 10, marginBottom: 12 },
  readOnlyTitle: { color: "#75e0b3", fontWeight: "900", marginBottom: 8, fontSize: 12 },
  footer: { color: "#75869f", fontSize: 11, textAlign: "center", marginTop: 4 }
});
