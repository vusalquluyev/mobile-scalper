import React, { useMemo, useState } from "react";
import { SafeAreaView, ScrollView, View, Text, TextInput, Pressable, Switch, StyleSheet } from "react-native";

const Card = ({title, children}) => <View style={s.card}><Text style={s.cardTitle}>{title}</Text>{children}</View>;
const Field = ({label, value, onChangeText, placeholder, secureTextEntry=false}) => (
  <View style={{marginBottom:12}}>
    <Text style={s.label}>{label}</Text>
    <TextInput style={s.input} value={value} onChangeText={onChangeText} placeholder={placeholder}
      placeholderTextColor="#8290a4" secureTextEntry={secureTextEntry} autoCapitalize="none" />
  </View>
);
const Btn = ({title, onPress, secondary=false}) => <Pressable onPress={onPress} style={[s.btn, secondary && s.btnSecondary]}><Text style={[s.btnText, secondary && s.btnSecondaryText]}>{title}</Text></Pressable>;

export default function App() {
  const [broker,setBroker] = useState("Exness");
  const [account,setAccount] = useState("");
  const [server,setServer] = useState("");
  const [demoPassword,setDemoPassword] = useState("");
  const [lot,setLot] = useState("0.01");
  const [takeProfit,setTakeProfit] = useState("1.00");
  const [groupStop,setGroupStop] = useState("5.00");
  const [auto,setAuto] = useState(false);
  const [connected,setConnected] = useState(false);
  const [positions,setPositions] = useState([]);
  const [notice,setNotice] = useState("Demo simulyasiya rejimi. Brokerə real əmr göndərilmir.");
  const total = useMemo(()=>positions.reduce((a,p)=>a+p.pnl,0),[positions]);

  const connectDemo = () => {
    if (!account.trim() || !server.trim()) {
      setNotice("Demo hesab nömrəsini və dəqiq server adını daxil edin.");
      return;
    }
    setConnected(true);
    setNotice("Demo profil məlumatları yadda saxlanmadı. Bu prototip brokerə qoşulmur; yalnız interfeys sınağıdır.");
    setDemoPassword("");
  };
  const addPosition = (side) => {
    const id = Date.now();
    setPositions(p=>[{id,side,lot:Number(lot)||0.01,pnl:0,price: side==="BUY" ? 4200 : 4200},...p]);
    setNotice(side+" nümunə mövqeyi yaradıldı (simulyasiya).");
  };
  const closeAll = () => { setPositions([]); setNotice("Simulyasiya mövqeləri bağlandı."); };

  return <SafeAreaView style={s.safe}>
    <ScrollView contentContainerStyle={s.page}>
      <View style={s.header}>
        <View><Text style={s.brand}>MOBILE SCALPER</Text><Text style={s.sub}>Android · Demo prototip</Text></View>
        <View style={s.pill}><Text style={s.pillText}>TEST MODE</Text></View>
      </View>
      <Card title="Broker hesabı">
        <View style={s.row}>
          {["Exness","XM"].map(x=><Pressable key={x} onPress={()=>{setBroker(x);setConnected(false);}} style={[s.choice,broker===x&&s.choiceActive]}><Text style={[s.choiceText,broker===x&&s.choiceTextActive]}>{x}</Text></Pressable>)}
        </View>
        <Text style={s.label}>Hesab növü</Text><Text style={s.readonly}>Demo hesab</Text>
        <Field label="Broker Account ID" value={account} onChangeText={setAccount} placeholder="Demo hesab nömrəsi"/>
        <Field label="Broker Server Name" value={server} onChangeText={setServer} placeholder="Exness-MT5Trial..."/>
        <Text style={s.small}>Bu ilkin prototip heç bir parol istəmir və brokerə qoşulmur. Real parol daxil etməyin.</Text>
        <Btn title={connected ? "Demo profili daxil edildi" : "Demo profilini yoxla"} onPress={connectDemo}/>
      </Card>
      <Card title="Ticarət parametrləri">
        <Field label="Lot həcmi" value={lot} onChangeText={setLot} placeholder="0.01"/>
        <Field label="Hər mövqe üçün Take Profit ($)" value={takeProfit} onChangeText={setTakeProfit} placeholder="1.00"/>
        <Field label="Qrup üzrə Stop Loss ($)" value={groupStop} onChangeText={setGroupStop} placeholder="5.00"/>
        <View style={s.switchRow}><Text style={s.label}>Avtomatik rejim</Text><Switch value={auto} onValueChange={v=>{setAuto(v);setNotice(v?"Avtomatik rejim yalnız vizual prototipdə aktivdir; əmrlər göndərilmir.":"Avtomatik rejim söndürüldü.");}}/></View>
        <Text style={s.small}>TP/SL sahələri hazırda parametrlərin görünüşünü yoxlamaq üçündür; brokerdə qoruyucu əmrlər yaratmır.</Text>
      </Card>
      <Card title="Əl ilə sınaq əməliyyatları">
        <View style={s.row}><View style={{flex:1}}><Btn title="BUY nümunəsi" onPress={()=>addPosition("BUY")}/></View><View style={{flex:1}}><Btn title="SELL nümunəsi" onPress={()=>addPosition("SELL")} secondary/></View></View>
        <View style={s.row}><Text style={s.metricLabel}>Açıq nümunə mövqeləri</Text><Text style={s.metric}>{positions.length}</Text></View>
        <View style={s.row}><Text style={s.metricLabel}>Simulyasiya P/L</Text><Text style={s.metric}>${total.toFixed(2)}</Text></View>
        <Btn title="Bütün nümunələri bağla" onPress={closeAll} secondary/>
        {positions.map(p=><View key={p.id} style={s.position}><Text style={p.side==="BUY"?s.buy:s.sell}>{p.side}</Text><Text style={s.posText}>{p.lot.toFixed(2)} lot · nümunə qiymət 4200.00</Text><Text style={s.posPnl}>$0.00</Text></View>)}
      </Card>
      <Card title="Sistem bildirişi"><Text style={s.notice}>{notice}</Text></Card>
      <Text style={s.footer}>Təhlükəsizlik: Bu, yalnız ekran və iş axını prototipidir. Canlı ticarət, broker API bağlantısı və real qiymət axını daxil deyil. Real hesaba qoşulmazdan əvvəl rəsmi API, autentifikasiya və risk nəzarəti ayrıca hazırlanıb sınaqdan keçirilməlidir.</Text>
    </ScrollView>
  </SafeAreaView>;
}

const s = StyleSheet.create({
 safe:{flex:1,backgroundColor:"#0b1220"}, page:{padding:16,paddingBottom:36},
 header:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginBottom:18,marginTop:8},
 brand:{color:"#f2f6ff",fontSize:22,fontWeight:"900",letterSpacing:1.2},sub:{color:"#91a0b7",marginTop:4},
 pill:{backgroundColor:"#193b32",paddingHorizontal:10,paddingVertical:6,borderRadius:20},pillText:{color:"#75e0b3",fontSize:10,fontWeight:"800"},
 card:{backgroundColor:"#131e30",borderColor:"#25334a",borderWidth:1,borderRadius:16,padding:15,marginBottom:14},
 cardTitle:{color:"#f2f6ff",fontSize:16,fontWeight:"800",marginBottom:14},
 label:{color:"#aab8cc",fontSize:12,fontWeight:"700",marginBottom:6},input:{backgroundColor:"#0b1423",borderColor:"#2a3a52",borderWidth:1,borderRadius:10,padding:12,color:"#fff",fontSize:14},
 readonly:{backgroundColor:"#0b1423",borderRadius:9,padding:11,color:"#f2f6ff",marginBottom:12},
 small:{color:"#8798b1",fontSize:11,lineHeight:16,marginBottom:12},
 row:{flexDirection:"row",alignItems:"center",gap:10,marginBottom:12},
 choice:{flex:1,padding:11,borderRadius:10,borderWidth:1,borderColor:"#33435d",alignItems:"center"},choiceActive:{backgroundColor:"#1d4260",borderColor:"#4aa8d8"},choiceText:{color:"#aab8cc",fontWeight:"700"},choiceTextActive:{color:"#fff"},
 btn:{backgroundColor:"#1687bd",padding:13,borderRadius:10,alignItems:"center",justifyContent:"center",minHeight:44},btnText:{color:"#fff",fontWeight:"800"},btnSecondary:{backgroundColor:"#24344b"},btnSecondaryText:{color:"#d9e4f4"},
 switchRow:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginVertical:4},
 metricLabel:{color:"#9eacc0",fontSize:13},metric:{color:"#fff",fontSize:18,fontWeight:"800",marginLeft:"auto"},
 position:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",borderTopWidth:1,borderTopColor:"#26354c",paddingTop:10,marginTop:8},
 buy:{color:"#58b9ff",fontWeight:"900"},sell:{color:"#ff7777",fontWeight:"900"},posText:{color:"#aab8cc",fontSize:11,flex:1,marginHorizontal:8},posPnl:{color:"#fff",fontWeight:"700"},
 notice:{color:"#d9e5f6",lineHeight:20},footer:{color:"#75869f",fontSize:11,lineHeight:17,marginTop:4}
});