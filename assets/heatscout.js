// HeatScout ground layer, shown in the real-time mode of the main map (Claude, Dec 2026). The device is not built yet: this file only defines
// how field readings come in and how they are drawn next to the satellite data. Format: data/heatscout/README.md
// A reading: {time, lat, lon, air_c, rh, surface_c, device, id}. Sources:
//  - a file (CSV / JSON / GeoJSON) from the layers panel, or ?ground=<url> in the page address
//  - live polling: ?live=<url>&every=<seconds> (the URL returns new readings as JSON or CSV)
//  - live push: ?ws=<wss://...> (each message is one reading or a list), or HeatScout.add(rows) from any script,
//    e.g. a Supabase Realtime subscription.
// Comparison: field values and satellite values are both shown as the difference from their own median,
// the same idea the satellite map uses, so a hot street reads hot in both.
(()=>{
const KEYS={lat:['lat','latitude','y'],lon:['lon','lng','long','longitude','x'],time:['time','timestamp','ts','datetime','date'],
 air_c:['air_c','air','temp','temperature','air_temp','t'],rh:['rh','humidity','hum'],surface_c:['surface_c','surface','ir','ir_c','obj_c','lst'],
 device:['device','device_id','scout','unit'],id:['id','uid','seq']}
const pick=(o,k)=>{for(const n of KEYS[k])if(o[n]!=null&&o[n]!=='')return o[n]}
const num=x=>{const v=typeof x==='number'?x:parseFloat(String(x).replace(',','.'));return Number.isFinite(v)?v:null}
function parse(text){
 text=String(text).trim();if(!text)return []
 if(text[0]==='{'||text[0]==='['){
  let d=JSON.parse(text);if(d.readings)d=d.readings
  if(d.type==='FeatureCollection')d=d.features
  if(d.type==='Feature')d=[d]
  if(!Array.isArray(d))d=[d]
  return d.map(f=>f&&f.type==='Feature'&&f.geometry?.type==='Point'?{...f.properties,lon:f.geometry.coordinates[0],lat:f.geometry.coordinates[1]}:f)
 }
 const lines=text.split(/\r?\n/).filter(l=>l.trim()&&!l.startsWith('#')),sep=lines[0].includes(';')&&!lines[0].includes(',')?';':','
 const head=lines[0].split(sep).map(h=>h.trim().toLowerCase())
 return lines.slice(1).map(l=>{const c=l.split(sep);return Object.fromEntries(head.map((h,i)=>[h,c[i]?.trim()]))})
}
function clean(o){
 const lat=num(pick(o,'lat')),lon=num(pick(o,'lon'))
 if(lat==null||lon==null||lon<B.w-.1||lon>B.e+.1||lat<B.s-.1||lat>B.n+.1)return null
 let t=pick(o,'time');if(t!=null&&/^\d+(\.\d+)?$/.test(String(t))){t=+t;t=new Date(t<1e12?t*1000:t).toISOString()}
 return{lat,lon,time:t?String(t):null,air_c:num(pick(o,'air_c')),rh:num(pick(o,'rh')),surface_c:num(pick(o,'surface_c')),
  device:String(pick(o,'device')??'heatscout'),id:pick(o,'id')??null,demo:!!o.demo}
}
const pts=[],seen=new Set();let dropped=0,popup=null
const med=a=>{if(!a.length)return null;const s=[...a].sort((x,y)=>x-y);return s[s.length>>1]}
// satellite difference from the city median at a point: nearest 30 m cell of the overall map
function sat(lat,lon){
 if(!grid)return null
 const x=Math.floor((lon-grid.west)/(grid.east-grid.west)*grid.w),y=Math.floor((grid.north-lat)/(grid.north-grid.south)*grid.h)
 if(x<0||y<0||x>=grid.w||y>=grid.h)return null
 const v=grid.anom10[y*grid.w+x];return v==null?null:v/10
}
function stats(){
 const key=pts.some(p=>p.surface_c!=null)?'surface_c':'air_c',vals=pts.map(p=>p[key]).filter(v=>v!=null),m=med(vals)
 for(const p of pts){p.g=p[key]==null||m==null?null:p[key]-m;p.s=sat(p.lat,p.lon)}
 const both=pts.filter(p=>p.g!=null&&p.s!=null);let r=null
 if(both.length>=8){const n=both.length,mx=both.reduce((a,p)=>a+p.g,0)/n,my=both.reduce((a,p)=>a+p.s,0)/n
  let sxy=0,sxx=0,syy=0;for(const p of both){sxy+=(p.g-mx)*(p.s-my);sxx+=(p.g-mx)**2;syy+=(p.s-my)**2};r=sxx&&syy?sxy/Math.sqrt(sxx*syy):null}
 return{key,n:pts.length,r,both:both.length}
}
function render(){
 const st=stats(),now=Date.now()
 const tracks={};for(const p of pts)(tracks[p.device]??=[]).push(p)
 const lastOf=new Set(Object.values(tracks).map(t=>t.reduce((a,b)=>String(b.time)>=String(a.time)?b:a)))
 const fc={type:'FeatureCollection',features:pts.map((p,i)=>({type:'Feature',id:i,properties:{i,g:p.g,v:p[st.key],fresh:p.at&&now-p.at<15000?1:0,last:lastOf.has(p)?1:0},geometry:{type:'Point',coordinates:[p.lon,p.lat]}}))}
 const lines={type:'FeatureCollection',features:Object.values(tracks).filter(t=>t.length>1).map(t=>({type:'Feature',properties:{},geometry:{type:'LineString',coordinates:[...t].sort((a,b)=>String(a.time).localeCompare(String(b.time))).map(p=>[p.lon,p.lat])}}))}
 if(ready&&map.getSource('hs')){map.getSource('hs').setData(fc);map.getSource('hs-line').setData(lines)}
 const el=document.getElementById('hsstat')
 if(el)el.innerHTML=st.n?('<b>'+st.n+' จุด</b> · เทียบด้วย'+(st.key==='surface_c'?'อุณหภูมิพื้นผิว':'อุณหภูมิอากาศ')+(st.r==null?'':' · สอดคล้องกับดาวเทียม r = '+st.r.toFixed(2)+' ('+st.both+' จุด)')+(pts.some(p=>p.demo)?' · <i class="hs-demo">ข้อมูลจำลอง ไม่ใช่ค่าวัดจริง</i>':'')+(dropped?' · ข้ามจุดนอกพื้นที่ '+dropped:'')):'ยังไม่มีข้อมูลภาคสนาม'
 document.getElementById('hsclear')&&(document.getElementById('hsclear').hidden=!st.n)
 // devices: last position and reading of each one; click to fly there
 const dev=document.getElementById('hsdev')
 if(dev){const list=Object.entries(tracks).map(([d,t])=>[d,t.reduce((a,b)=>String(b.time)>=String(a.time)?b:a),t.length])
  dev.innerHTML=list.length?list.map(([d,p,n],i)=>'<button data-i="'+i+'"><i class="hb" style="background:'+(p.at&&now-p.at<15000?'#00a99d':'#8aa0a6')+'"></i><span>'+esc(d)+(p.demo?' (จำลอง)':'')+
   '<small>ล่าสุด '+esc(fmtT(p.time))+' · '+n+' จุด · '+p.lat.toFixed(5)+', '+p.lon.toFixed(5)+'</small></span><b>'+fmtC(p.surface_c??p.air_c)+'</b></button>').join(''):'<small>ยังไม่มีเครื่องเชื่อมต่อ</small>'
  dev.querySelectorAll('button').forEach(b=>b.onclick=()=>{const p=list[+b.dataset.i][1];camera({center:[p.lon,p.lat],zoom:16.5,pitch:is3d?55:0})})}
}
function add(rows,{live=false}={}){
 if(!Array.isArray(rows))rows=[rows]
 let added=0
 for(const o of rows){const p=o&&clean(o);if(!p){dropped++;continue}
  const k=p.id!=null?p.device+'#'+p.id:p.device+'@'+p.time+'@'+p.lat+','+p.lon
  if(seen.has(k))continue;seen.add(k);if(live)p.at=Date.now();pts.push(p);added++}
 if(added){gridReady.then(render);if(live)setTimeout(render,15500)}
 return added
}
function clear(){pts.length=0;seen.clear();dropped=0;popup?.remove();render()}
// times in Chiang Mai local time (UTC+7) when the reading carries a zone, as written otherwise
const fmtT=t=>{if(!t)return '–';const s=String(t);if(!/[zZ]|[+-]\d\d:?\d\d$/.test(s))return s.replace('T',' ').slice(0,16);const d=new Date(s);return isNaN(d)?s:new Date(d.getTime()+7*36e5).toISOString().slice(0,16).replace('T',' ')}
const esc=v=>String(v).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';') // readings can come from any URL in ?ground= / ?live=
const fmtC=v=>v==null?'–':v.toFixed(1)+'°C',fmtD=v=>v==null?'–':(v>0.05?'+':v<-0.05?'−':'')+Math.abs(v).toFixed(1)+'°C'
function setup(){
 map.addSource('hs',{type:'geojson',data:{type:'FeatureCollection',features:[]}})
 map.addSource('hs-line',{type:'geojson',data:{type:'FeatureCollection',features:[]}})
 map.addLayer({id:'hs-line',type:'line',source:'hs-line',paint:{'line-color':'#0d3640','line-width':2,'line-opacity':.55,'line-dasharray':[1.5,1.5]}})
 map.addLayer({id:'hs-pt',type:'circle',source:'hs',paint:{
  'circle-radius':['interpolate',['linear'],['zoom'],12,['case',['==',['get','fresh'],1],6,3.5],16,['case',['==',['get','fresh'],1],11,8]],
  // in real-time mode (absolute °C scale) colour by the reading itself; elsewhere by the difference from the round's median
  'circle-color':typeof ABS!=='undefined'?['case',['==',['typeof',['get','v']],'number'],['interpolate',['linear'],['get','v'],...ABS],'#bcc2c9']:['case',['==',['typeof',['get','g']],'number'],['interpolate',['linear'],['get','g'],...STOPS],'#bcc2c9'],
  'circle-stroke-color':['case',['==',['get','last'],1],'#0d3640','#fff'],'circle-stroke-width':['case',['==',['get','fresh'],1],3,['==',['get','last'],1],2.6,1.6],'circle-pitch-alignment':'viewport','circle-pitch-scale':'viewport'}})
 map.on('click','hs-pt',e=>{
  const p=pts[e.features[0].properties.i];if(!p)return
  popup?.remove()
  popup=new maplibregl.Popup({className:'tap',offset:12,maxWidth:'none',focusAfterOpen:false}).setLngLat([p.lon,p.lat]).setHTML(
   placeHeading(p.lat,p.lon)+'<div class="tp-head"><small>HeatScout · '+esc(p.device)+(p.time?' · '+esc(fmtT(p.time)):'')+'</small>'+
   '<b class="tp-num '+(p.g>0?'hot':'cool')+'">'+fmtD(p.g)+'</b><span>ภาคสนาม เทียบค่ากลางของรอบวัด'+(p.demo?' · ข้อมูลจำลอง':'')+'</span></div>'+
   '<div class="tp-grid"><div><small>อากาศ</small><b>'+fmtC(p.air_c)+'</b></div><div><small>ความชื้น</small><b>'+(p.rh==null?'–':p.rh.toFixed(0)+'%')+'</b></div>'+
   '<div><small>พื้นผิว</small><b>'+fmtC(p.surface_c)+'</b></div><div><small>ดาวเทียม ณ จุดนี้</small><b>'+fmtD(p.s)+'</b></div></div>').addTo(map)
 })
 map.on('mouseenter','hs-pt',()=>map.getCanvas().style.cursor='pointer')
 map.on('mouseleave','hs-pt',()=>map.getCanvas().style.cursor='')
 visible(vis||!!(window.LIVE&&LIVE.on))
 render()
}
const load=url=>fetch(url,{cache:'no-store'}).then(r=>r.text()).then(t=>add(parse(t),{live:true}))
function poll(url,sec=15){load(url).catch(()=>{});return setInterval(()=>load(url).catch(()=>{}),Math.max(3,sec)*1000)}
function socket(url){
 let ws,wait=1000
 const open=()=>{ws=new WebSocket(url)
  ws.onmessage=e=>{try{add(parse(e.data),{live:true})}catch(_){}}
  ws.onopen=()=>wait=1000
  ws.onclose=()=>{setTimeout(open,wait);wait=Math.min(30000,wait*2)}}
 open();return()=>{ws.onclose=null;ws.close()}
}
// demo: a walk through the old city with simulated readings, clearly marked as not real
function demo({stream=true}={}){
 const path=[[18.7905,98.9790],[18.7905,98.9935],[18.7835,98.9935],[18.7835,98.9790],[18.7880,98.9790],[18.7880,98.9880],[18.7868,98.9935]]
 const rows=[],t0=Date.now()-60*30000
 for(let k=0;k<path.length-1;k++)for(let s=0;s<10;s++){const f=s/10,lat=path[k][0]+(path[k+1][0]-path[k][0])*f,lon=path[k][1]+(path[k+1][1]-path[k][1])*f,a=sat(lat,lon)??0,n=rows.length
  rows.push({id:'demo'+n,device:'demo',demo:true,time:new Date(t0+n*30000).toISOString(),lat,lon,surface_c:+(41+a*0.9+Math.sin(n*1.7)*0.9).toFixed(1),air_c:+(34.5+a*0.2+Math.sin(n*.9)*0.3).toFixed(1),rh:+(38-a+Math.cos(n)*2).toFixed(0)})}
 window.showScout&&showScout()
 if(ready)camera({center:[98.9862,18.7870],zoom:15.3,pitch:is3d?55:0})
 if(!stream)return add(rows)
 // simulate a device walking and sending a reading every 0.4 s, stamped with the current time
 let i=0;const t=setInterval(()=>{if(i>=rows.length)return clearInterval(t);const r={...rows[i++],time:new Date().toISOString()};add([r],{live:true});render()},400)
}
document.addEventListener('keydown',e=>{if(e.key==='Escape')popup?.remove()})
let vis=!!(window.LIVE&&LIVE.on)
function visible(on){vis=on;for(const id of ['hs-line','hs-pt'])if(map.getLayer(id))map.setLayoutProperty(id,'visibility',on?'visible':'none');if(!on)popup?.remove()}
window.HeatScout={add,parse,clear,poll,socket,demo,visible,points:pts}
const ui=()=>{
 const f=document.getElementById('hsfile');if(!f)return
 f.onchange=async()=>{for(const file of f.files){try{const n=add(parse(await file.text()));if(!n)alertless('ไม่พบจุดที่ใช้ได้ในไฟล์ '+file.name)}catch(e){alertless('อ่านไฟล์ไม่ได้: '+file.name)}}f.value=''}
 document.getElementById('hsdemo').onclick=()=>demo()
 document.getElementById('hsclear').onclick=clear
}
const alertless=m=>{const el=document.getElementById('hsstat');if(el)el.textContent=m}
ui()
const q=new URLSearchParams(location.search)
const go=()=>{setup()
 if(q.get('ground'))load(q.get('ground')).catch(()=>alertless('โหลดข้อมูลภาคสนามไม่ได้'))
 if(q.get('live'))poll(q.get('live'),+q.get('every')||15)
 if(q.get('ws'))socket(q.get('ws'))}
ready?go():map.once('idle',go)
})()
