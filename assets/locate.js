// The visitor's own position on the main map. MapLibre's GeolocateControl asks the browser for permission after a tap on its button,
// draws the dot and accuracy circle and follows the device; this file adds the Thai messages. The position never leaves the browser.
// Browsers only allow this on https pages and on localhost. A tap on the dot opens the usual heat popup for that spot.
;(()=>{
const msg=$('gps-msg');let hideT=0,told=''
function say(text,key,ms=7000){
 if(key===told)return
 told=key;msg.textContent=text;msg.hidden=false;clearTimeout(hideT);hideT=setTimeout(()=>msg.hidden=true,ms)
}
const reset=()=>{told='';clearTimeout(hideT);msg.hidden=true}
const metres=m=>m<1000?Math.max(1,Math.round(m))+' ม.':(m/1000).toFixed(m<10000?1:0)+' กม.'
const gps=new maplibregl.GeolocateControl({trackUserLocation:true,showAccuracyCircle:true,
 positionOptions:{enableHighAccuracy:true,maximumAge:5000,timeout:20000},fitBoundsOptions:{maxZoom:16.5}})
map.addControl(gps,'top-right')
gps.on('trackuserlocationstart',()=>{if(!told)say('กำลังหาตำแหน่ง…','wait',25000)})
gps.on('trackuserlocationend',()=>{if(gps._watchState==='OFF')reset()})
gps.on('geolocate',({coords})=>{
 const a=coords.accuracy
 a>100?say('ตำแหน่งโดยประมาณ คลาดได้ราว '+metres(a)+' เปิด GPS หรือออกไปที่โล่งเพื่อให้แม่นขึ้น','rough')
  :say('ตำแหน่งของคุณ แม่นยำราว ±'+metres(a)+' แตะจุดสีฟ้าเพื่อดูความร้อนตรงนี้','fine')
})
gps.on('outofmaxbounds',({coords:c})=>{
 const dx=Math.max(B.w-c.longitude,0,c.longitude-B.e)*105400,dy=Math.max(B.s-c.latitude,0,c.latitude-B.n)*110700
 say('คุณอยู่นอกพื้นที่แผนที่ ห่างจากขอบราว '+metres(Math.hypot(dx,dy))+' แผนที่นี้ครอบคลุมเฉพาะตัวเมืองเชียงใหม่','outside')
})
const DENIED='ยังไม่ได้รับอนุญาตให้ใช้ตำแหน่ง เปิดสิทธิ์ตำแหน่งของเว็บนี้ในเบราว์เซอร์ แล้วโหลดหน้าใหม่'
gps.on('error',e=>say(e.code===1?DENIED
 :'หาตำแหน่งไม่พบ ตรวจว่าเปิด GPS หรือบริการตำแหน่งของอุปกรณ์แล้ว','err'+e.code,10000))
// once permission is refused MapLibre disables the button, so a tap falls through to its container (map-layout.css) and explains why
gps._container.addEventListener('click',e=>{if(e.target===gps._container){told='';say(DENIED,'denied',10000)}})
})()
