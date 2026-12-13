// CHILLMAI per-year weather card for the main map (Claude, Dec 2026). Live wind and clouds are the real-time mode (assets/live.js).
// data/heat3d/weather.json: one entry per period (all 2013-2025, then 2016..2025), March-May at 11:00 local time:
//  t air temp °C, rh %, ws wind m/s, wu/wv mean wind vector (m/s, toward east/north), wdir direction it comes from (°),
//  rose share of days by direction it comes from (N, NE, E, SE, S, SW, W, NW), calm share of days < 0.5 m/s,
//  rain mm per season and rdays rainy days (CHIRPS), aod smoke/haze (MODIS MAIAC 550 nm),
//  cloud share of Landsat pixels flagged cloud in the map frame, scenes / used Landsat scenes, saz / sel median sun azimuth / elevation.
// Sources are regional (ERA5-Land ~9 km, CHIRPS ~5 km, MODIS 1 km): one value for the whole map, not street by street.
(()=>{
const sec=document.querySelector('main section')
const DIRS=['เหนือ','ตะวันออกเฉียงเหนือ','ตะวันออก','ตะวันออกเฉียงใต้','ใต้','ตะวันตกเฉียงใต้','ตะวันตก','ตะวันตกเฉียงเหนือ']
const dirName=d=>DIRS[Math.round(((d%360)+360)%360/45)%8]
const aodName=a=>a==null?'':a<.3?'อากาศค่อนข้างใส':a<.6?'ฝุ่นควันปานกลาง':'ฝุ่นควันหนา'
const svgI=n=>lucide.createElement(lucide.icons[n]).outerHTML
let WX=null,j=0,shown={}
const card=document.createElement('div');card.id='wx';card.className='wx'
card.innerHTML='<button class="wx-head" aria-expanded="true" aria-controls="wx-body">'+svgI('CloudSun')+'<span><b>อากาศช่วงถ่ายภาพ</b><small id="wx-when">มี.ค.–พ.ค. · 11:00 น.</small><small id="wx-sum"></small></span>'+svgI('ChevronDown')+'</button>'+
 '<div class="wx-body" id="wx-body"><div class="wx-grid">'+
 '<div><small>อุณหภูมิอากาศ</small><b><span data-k="t" data-d="1">–</span>°C</b></div>'+
 '<div><small>ความชื้นสัมพัทธ์</small><b><span data-k="rh">–</span>%</b></div>'+
 '<div><small>ฝนรวมทั้งฤดู</small><b><span data-k="rain">–</span> มม.</b><em><span data-k="rdays">–</span> วันฝนตก</em></div>'+
 '<div><small>ฝุ่นควัน (AOD)</small><b><span data-k="aod" data-d="2">–</span></b><em id="wx-aod"></em></div></div>'+
 '<div class="wx-sun">'+svgI('Sun')+'<span>ดวงอาทิตย์ตอนถ่ายภาพ: เงย <b><span data-k="sel">–</span>°</b> · ทิศ <b><span data-k="saz">–</span>°</b></span></div>'+
 '<div class="wx-sun">'+svgI('Images')+'<span>ภาพดาวเทียมที่ใช้ได้ <b id="wx-used">–</b> ภาพ (ที่เหลือมีเมฆมาก)</span></div>'+
 '<a class="wx-live" href="#" onclick="document.querySelectorAll(\'.modes button\')[3]?.click();return false">'+svgI('Wind')+'ดูลม เมฆ และความร้อนวันนี้แบบสด</a>'+
 '<small class="wx-note">ค่าระดับเมือง ไม่ใช่รายถนน: อากาศ ERA5-Land ~9 กม. · ฝน CHIRPS ~5 กม. · ฝุ่น MODIS 1 กม.</small></div>'
sec.append(card)
const head=card.querySelector('.wx-head')
const setOpen=o=>{card.classList.toggle('closed',!o);head.setAttribute('aria-expanded',o)}
head.onclick=()=>setOpen(card.classList.contains('closed'))
if(innerWidth<900)setOpen(false)

// numbers count from the old value to the new one
function num(el,to){
 const k=el.dataset.k,d=+(el.dataset.d||0),scale=k==='cloud'?100:1;to=to==null?null:to*scale
 if(to==null){el.textContent='–';shown[k]=null;return}
 const from=shown[k];shown[k]=to
 if(from==null||reduce){el.textContent=to.toFixed(d);return}
 const t0=performance.now(),tick=()=>{const x=Math.min(1,(performance.now()-t0)/FADE),v=from+(to-from)*ease(x);el.textContent=v.toFixed(d);if(x<1&&shown[k]===to)requestAnimationFrame(tick)};tick()
}
function render(){
 if(!WX)return
 const w=WX[j]
 card.querySelectorAll('[data-k]').forEach(el=>num(el,w[el.dataset.k]))
 document.getElementById('wx-when').textContent='มี.ค.–พ.ค. '+(j?2015+j:'2013–2025')+' · 11:00 น.'+(j?'':' (เฉลี่ยต่อปี)')
 document.getElementById('wx-aod').textContent=aodName(w.aod)
 document.getElementById('wx-sum').textContent=(j?2015+j:'ภาพรวม')+' · '+w.t.toFixed(1)+'°C · ชื้น '+Math.round(w.rh)+'%'
 document.getElementById('wx-used').textContent=w.used+' จาก '+w.scenes
 sun()
}
// light the buildings from the real median sun position of the scenes used
function sun(){
 if(!WX||!ready||window.LIVE?.on)return
 const w=WX[j];map.setLight({anchor:'map',position:[1.5,w.saz,Math.max(0,90-w.sel)],color:'#fffaf0',intensity:.42})
}
window.onPeriod=p=>{j=p;render()}
window.onMapReady=sun
if(ready)setTimeout(sun) // the map may have loaded before this script ran
fetch('data/heat3d/weather.json').then(r=>r.json()).then(w=>{WX=w;render()}).catch(()=>card.remove())

})()
