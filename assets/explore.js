// CHILLMAI main map: 3D, weather-adjusted heat (MapLibre GL). Rewritten from Leaflet by Claude, Dec 2026.
// Ground: assets/maps/adj10-<period>.png (30 m anomaly, smooth-resampled to 10 m). Buildings: data/heat3d/tiles (Google Open Buildings v3,
// see city.js). Terrain: data/heat3d/terrain (Copernicus GLO-30, terrain-RGB). Per-year weather card: assets/weather.js.
// Live wind, clouds, today's heat and HeatScout field data are the real-time mode, first mode button (assets/live.js, assets/heatscout.js).
const $=id=>document.getElementById(id)
const B={w:98.9365,s:18.749603448275863,e:99.02470168067227,n:18.8155}
const CORNERS=[[B.w,B.n],[B.e,B.n],[B.e,B.s],[B.w,B.s]]
const STOPS=[-5,'#006776',-2.5,'#00a99d',0,'#f6f1e2',2.5,'#e8762f',5,'#a61e2d']
const abs=u=>new URL(u,location.href).href
// [west,south],[east,north] for: whole area, old city, CMU, Chang Khlan
const areas=[[[B.w,B.s],[B.e,B.n]],[[98.979,18.78],[98.995,18.797]],[[98.94,18.79],[98.966,18.813]],[[98.994,18.754],[99.006,18.789]]]
const bearings=[-10,-18,-28,14]
// area 0 lists every place, including the few attractions just outside the heat data (value null, shown with a grey badge)
const inArea=(i,p)=>{if(!i)return true;const a=areas[i];return p[3]>=a[0][0]&&p[3]<=a[1][0]&&p[2]>=a[0][1]&&p[2]<=a[1][1]}
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches
let is3d=true,exaggerate=1,ready=false

if(!window.maplibregl||(maplibregl.supported&&!maplibregl.supported({failIfMajorPerformanceCaveat:false}))){
 $('map').innerHTML='<p style="padding:24px">เบราว์เซอร์นี้แสดงแผนที่ 3 มิติไม่ได้ (ต้องเปิด WebGL) ลองเปิดด้วย Chrome, Safari หรือ Edge รุ่นใหม่</p>'
}
const map=new maplibregl.Map({container:'map',
 style:{version:8,sources:{},transition:{duration:reduce?0:600,delay:0},layers:[{id:'bg',type:'background',paint:{'background-color':'#dfe6e2'}}]},
 bounds:areas[0],fitBoundsOptions:{padding:20},pitch:50,bearing:bearings[0],maxPitch:70,
 maxBounds:[[B.w-.03,B.s-.025],[B.e+.03,B.n+.025]],dragRotate:true,
 locale:{'GeolocateControl.FindMyLocation':'แสดงตำแหน่งของฉัน (GPS)','GeolocateControl.LocationNotAvailable':'ใช้ตำแหน่งไม่ได้บนอุปกรณ์หรือเบราว์เซอร์นี้'},
 pixelRatio:Math.min(devicePixelRatio||1,1.5),fadeDuration:150, // retina screens draw 1.5x instead of 2x: about 45% fewer pixels per frame
 attributionControl:{compact:true,customAttribution:'Landsat 8/9 (USGS) · Google Open Buildings 2.5D · Overture Maps · Meta/WRI CHM · Contains modified Copernicus Sentinel data 2025–2026 · Copernicus DEM GLO-30 · ERA5-Land · CHIRPS · MODIS · Open-Meteo · NASA GIBS (Himawari-9, NOAA-20 VIIRS) · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>'}})
map.addControl(new maplibregl.NavigationControl({visualizePitch:true}),'top-right')
map.addControl(new maplibregl.ScaleControl({unit:'metric'}),'bottom-right')
const FADE=900,ease=x=>x<.5?2*x*x:1-(-2*x+2)**2/2
const groundUrl=(m,j)=>m?'assets/maps/index'+m+'-'+j+'.png':'assets/maps/adj10-'+j+'.png'
// preload every year's ground image so the fade starts without waiting for the network
const preloaded=new Set()
function preload(m,years){for(const j of years){const u=groundUrl(m,j);if(!preloaded.has(u)){preloaded.add(u);Object.assign(new Image(),{src:u})}}}
const ALL=[0,1,2,3,4,5,6,7,8,9,10]
preload(0,ALL)
let base=.82,shownYear=0,shownMode=0,ground=null
// Each image layer comes as a pair: the next image loads into the hidden one, then fades in on top.
// Used for every change of ground data (year, heat / NDVI / NDBI).
function fader(a,b,before,target){
 let front=a,tok=0
 return{get front(){return front},
  set(v){map.setPaintProperty(front,'raster-opacity',v)},
  now(url){++tok;map.getSource(front).updateImage({url:abs(url),coordinates:CORNERS})},
  go(url,then){
   const back=front===a?b:a,t=++tok;let done=false
   const show=()=>{if(done||t!==tok)return;done=true
    then&&then();map.moveLayer(back,before);map.setPaintProperty(back,'raster-opacity',target())
    const old=front;front=back;setTimeout(()=>{if(front!==old)map.setPaintProperty(old,'raster-opacity',0)},reduce?0:FADE)}
   const onData=e=>{if(e.sourceId===back&&e.isSourceLoaded){map.off('sourcedata',onData);show()}}
   map.on('sourcedata',onData);map.setPaintProperty(back,'raster-opacity',0)
   map.getSource(back).updateImage({url:abs(url),coordinates:CORNERS})
   setTimeout(()=>{map.off('sourcedata',onData);show()},2500)}} // fallback if the load event is missed
}
// ---- roads and water: vector tiles from OpenStreetMap (data/heat3d/roads, built by scripts/roads.py) ----
// layer r = roads, c = class 0 motorway/trunk 1 primary 2 secondary 3 tertiary 4 residential/unclassified 5 service 6 path 7 rail,
// n = name (Thai first), b = 1 on bridges; layer l = waterways (c 0 river 1 canal 2 stream/drain); layer w = water areas
const isDarkUI=()=>document.documentElement.classList.contains('dark')
const byClass=(v,dflt)=>['match',['get','c'],0,v[0],1,v[1],2,v[2],3,v[3],4,v[4],5,v[5],6,v[6],dflt]
const zw=(lo,hi)=>['interpolate',['exponential',1.5],['zoom'],12,byClass(lo,lo[4]),17,byClass(hi,hi[4])]
const ROADW=zw([2.4,2,1.6,1.2,.55,.3,.3],[16,14,12,10,6.5,3.6,1.6])
const CASEW=zw([3.6,3,2.4,1.9,.9,.5,.5],[19,17,14.5,12.5,8,4.6,2.2])
function roadTheme(d){
 if(!map.getLayer('road'))return
 const P=(id,k,v)=>map.setPaintProperty(id,k,v)
 for(const id of ['road','path'])P(id,'line-color',d?byClass(['#efe2c4','#dfe7e8','#dfe7e8','#cbd8db','#a7babf','#8fa4aa','#8fa4aa'],'#a7babf'):byClass(['#fff3d6','#ffffff','#ffffff','#ffffff','#ffffff','#f4f7f7','#ffffff'],'#ffffff'))
 P('path','line-opacity',d?.45:.7)
 P('road','line-opacity',d?byClass([.85,.8,.75,.7,.5,.4,.45],.5):byClass([.97,.95,.92,.9,.78,.62,.7],.78))
 P('road-case','line-color',d?'rgba(0,0,0,.55)':'rgba(6,40,48,.32)')
 P('rail','line-color',d?'#9fb3b8':'#4a5d63')
 for(const id of ['water','water-line'])P(id,id==='water'?'fill-color':'line-color',d?'#1f6c84':'#3589a4')
 P('water','fill-opacity',d?.6:.5)
}
// dark mode: map background, hillshade, satellite base, outline and focus ring (data colours stay the same)
function themeMap(){
 if(!ready)return
 const d=isDarkUI(),P=(id,k,v)=>map.setPaintProperty(id,k,v)
 P('bg','background-color',d?'#0e1d22':'#dfe6e2')
 P('shade','hillshade-shadow-color',d?'#02080a':'#56707a');P('shade','hillshade-highlight-color',d?'#3d5960':'#fbfdf9');P('shade','hillshade-accent-color',d?'#152a30':'#7f989c')
 P('base','raster-brightness-max',d?.62:1);P('base','raster-saturation',d?-.25:0)
 P('outline','line-color',d?'#8fe3d8':'#074e57')
 P('focus-fill','fill-color',d?'#e3eff0':'#153747');P('focus-line','line-color',d?'#e3eff0':'#153747')
 roadTheme(d)
 City.dark=d;if(mode&&!isLive())City.plain(plainColor(),400)
}
document.addEventListener('cm:theme',themeMap)
const empty={type:'FeatureCollection',features:[]}
map.on('load',()=>{
 map.addSource('base',{type:'image',url:abs('data/wide-cache/landsat-2025-truecolor.jpg'),coordinates:CORNERS})
 for(const id of ['g1','g2'])map.addSource(id,{type:'image',url:abs(groundUrl(0,0)),coordinates:CORNERS})
 const dem={type:'raster-dem',tiles:[abs('data/heat3d/terrain/')+'{z}/{x}/{y}.png'],tileSize:256,minzoom:10,maxzoom:13,encoding:'mapbox',bounds:[B.w-.03,B.s-.025,B.e+.03,B.n+.025]}
 map.addSource('dem',dem);map.addSource('shade',dem)
 map.addSource('roads',{type:'vector',tiles:[abs('data/heat3d/roads/')+'{z}/{x}/{y}.pbf'],minzoom:11,maxzoom:15,bounds:[98.9245,18.7396,99.0397,18.8255]})
 map.addSource('focus',{type:'geojson',data:empty})
 map.addSource('ushade',{type:'raster',tiles:[abs('data/heat3d/shade/')+'{z}/{x}/{y}.webp'],tileSize:512,minzoom:14,maxzoom:16,bounds:[B.w,B.s,B.e,B.n]})
 map.addLayer({id:'shade',type:'hillshade',source:'shade',paint:{'hillshade-exaggeration':.5,'hillshade-shadow-color':'#56707a','hillshade-highlight-color':'#fbfdf9','hillshade-accent-color':'#7f989c','hillshade-illumination-direction':315}})
 map.addLayer({id:'base',type:'raster',source:'base',paint:{'raster-fade-duration':0}})
 const fade={duration:reduce?0:FADE,delay:0}
 for(const [id,o] of [['g1',base],['g2',0]])map.addLayer({id,type:'raster',source:id,paint:{'raster-opacity':o,'raster-opacity-transition':fade,'raster-fade-duration':0,'raster-resampling':'linear'}})
 map.addLayer({id:'outline',type:'line',source:{type:'geojson',data:{type:'Feature',geometry:{type:'LineString',coordinates:[...CORNERS,CORNERS[0]]}}},paint:{'line-color':'#074e57','line-width':2,'line-dasharray':[3,2.5]}})
 map.addLayer({id:'water',type:'fill',source:'roads','source-layer':'w',paint:{'fill-color':'#3589a4','fill-opacity':.5}})
 map.addLayer({id:'water-line',type:'line',source:'roads','source-layer':'l',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#3589a4','line-opacity':.85,
  'line-width':['interpolate',['exponential',1.5],['zoom'],12,['match',['get','c'],0,2.2,1,1.2,.6],17,['match',['get','c'],0,14,1,6,2.5]]}})
 // minor streets appear from zoom 13, service lanes from 14, footpaths from 15; major roads get a thin dark casing so they read over the heat colours
 const minor=['step',['zoom'],['<=',['get','c'],3],13,['<=',['get','c'],4],14,['<=',['get','c'],5]]
 map.addLayer({id:'road-case',type:'line',source:'roads','source-layer':'r',filter:['<=',['get','c'],3],layout:{'line-cap':'round','line-join':'round','line-sort-key':['-',9,['get','c']]},paint:{'line-color':'rgba(6,40,48,.32)','line-width':CASEW}})
 map.addLayer({id:'road',type:'line',source:'roads','source-layer':'r',filter:minor,layout:{'line-cap':'round','line-join':'round','line-sort-key':['-',9,['get','c']]},paint:{'line-width':ROADW}})
 map.addLayer({id:'path',type:'line',source:'roads','source-layer':'r',minzoom:15,filter:['==',['get','c'],6],paint:{'line-width':ROADW,'line-dasharray':[1.5,1.2]}})
 map.addLayer({id:'rail',type:'line',source:'roads','source-layer':'r',filter:['==',['get','c'],7],paint:{'line-color':'#4a5d63','line-width':['interpolate',['linear'],['zoom'],12,1,17,3],'line-dasharray':[2,2]}})
 roadTheme(isDarkUI())
 // shade of buildings and trees at the usual satellite time (10:50, sun from the east-south-east), baked by scripts/city3d/shade.py
 map.addLayer({id:'ushade',type:'raster',source:'ushade',minzoom:14,paint:{'raster-opacity':['interpolate',['linear'],['zoom'],14,0,14.9,1],'raster-fade-duration':200}})
 map.addLayer({id:'focus-fill',type:'fill',source:'focus',paint:{'fill-color':'#153747','fill-opacity':.08}})
 map.addLayer({id:'focus-line',type:'line',source:'focus',paint:{'line-color':'#153747','line-width':2}})
 map.addLayer(City.layer);City.init(map)
 ground=fader('g1','g2','outline',()=>isReal()?base*REAL.heat:base)
 ready=true;themeMap();change(period);set3d(is3d,false);plot();window.onMapReady&&onMapReady();document.dispatchEvent(new Event('cm:ready'))
 document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show') // the (i) button opens the credits; open they cover the footer
})
// Adaptive quality: a slow frame only counts against the graphics card when the screen itself is faster. Battery saving, 30 Hz screens and
// background panes also give long frames, so the refresh rate is measured while the map is idle. Then, while the map moves, a block of 60 frames
// with a median above 24 ms and 1.5x the refresh time steps quality down: fewer trees and no baked shade, then 1x resolution and no glass blur.
;(()=>{let dts=[],last=0,step=0,rate=0
 const refresh=()=>{last=0;const d=[];let l=0
  const f=t=>{if(map.isMoving())return;if(l)d.push(t-l);l=t;d.length<12?requestAnimationFrame(f):rate=d.sort((a,b)=>a-b)[6]};requestAnimationFrame(f)}
 const tick=()=>{if(isReal()){last=0;dts=[];return} // the realistic mode adapts itself (assets/real.js)
  if(!rate||rate>100||!map.isMoving()){last=0;return}
  const t=performance.now();if(last&&t-last<400)dts.push(t-last);last=t
  if(dts.length<60)return
  const med=dts.sort((a,b)=>a-b)[30];dts=[];if(med<=Math.max(24,1.5*Math.min(rate,34)))return
  if(++step===1){City.lite=true;greenery()}else{map.setPixelRatio(1);document.body.classList.add('lite');map.off('render',tick);map.off('idle',refresh)}
  console.info('CHILLMAI: lighter drawing step '+step+' (median frame '+med.toFixed(0)+' ms, screen '+rate.toFixed(0)+' ms)')}
 map.on('render',tick);map.on('idle',refresh)})()
map.on('error',e=>{const m=e&&e.error&&e.error.message||'';if(!/abort/i.test(m))console.warn('map',m)})

// labels for well-known areas
for(const [lat,lng,text] of [[18.802,98.95,'มหาวิทยาลัยเชียงใหม่'],[18.789,98.986,'เมืองเก่า'],[18.797,98.967,'นิมมานเหมินท์'],[18.805,98.982,'ช้างเผือก'],[18.773,99.002,'ช้างคลาน'],[18.785,99.001,'ไนท์บาซาร์']]){
 const el=Object.assign(document.createElement('div'),{className:'label',textContent:text})
 new maplibregl.Marker({element:el}).setLngLat([lng,lat]).addTo(map)
}

let period=0,category=-1,selected=null,timer,visible=[],pair=[0,1],mode=0
const escapeName=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const name=p=>escapeName(p[0]),value=p=>p[7+period],fmt=x=>x==null?'ไม่มีข้อมูล':(x>0.05?'+':x<-0.05?'−':'')+Math.abs(x).toFixed(1)+'°C'
const ll=p=>[p[3],p[2]]
// pin colours: jewel tones that stay readable on both the teal (cool) and orange (hot) ends of the heat scale
const types={
 School:['โรงเรียน','#1f5fbf'],Landmark:['วัด','#a8650a'],
 Store:['ตลาด / ช้อปปิ้ง','#be185d'],Trees:['ธรรมชาติ / สวน','#2f7d32'],Images:['พิพิธภัณฑ์ / ศิลปะ','#6d3fd1'],MapPin:['จุดอื่น ๆ','#334155']
}
// heat value -> colour on the same scale as the map (for the small badge on each pin)
const heatColor=v=>{if(v==null)return '#bcc2c9';const st=[[-5,[0,103,118]],[-2.5,[0,169,157]],[0,[246,241,226]],[2.5,[232,118,47]],[5,[166,30,45]]]
 v=Math.max(-5,Math.min(5,v));let i=0;while(i<3&&v>st[i+1][0])i++
 const [a,c1]=st[i],[b,c2]=st[i+1],t=(v-a)/(b-a);return 'rgb('+c1.map((x,k)=>Math.round(x+(c2[k]-x)*t)).join(',')+')'}
const symbols=Object.fromEntries(Object.keys(types).map(k=>[k,lucide.createElement(lucide.icons[k]).outerHTML]))
function icon(p){
 if(!p[1])return 'School'
 if(/พิพิธภัณฑ์|หอนิทรรศการ|หอศิลป์|gallery|museum|photography/i.test(p[0]))return 'Images'
 if(/^วัด/.test(p[0]))return 'Landmark'
 if(/ตลาด|ถนนคนเดิน|^กาด|มาร์เก็ต|market|bazaar|^เซ็นทรัล|^เมญ่า|^วันนิมมาน|^Think Park/i.test(p[0]))return 'Store'
 if(/^(สวน|อุทยาน|น้ำตก|อ่างแก้ว|คลองแม่ข่า|ศูนย์ศึกษาธรรมชาติ)|ไนท์ซาฟารี/.test(p[0]))return 'Trees'
 return 'MapPin'
}
const nav=[...document.querySelectorAll('nav button')],cats=[...$('cats').children]
let pins=[],focusPins=[]
const clearFocus=()=>{focusPins.forEach(m=>m.remove());focusPins=[];map.getSource('focus')?.setData(empty)}
const isLive=()=>!!(window.LIVE&&LIVE.on)
const isReal=()=>!!(window.REAL&&REAL.on)
function setExplorer(open){
 $('explorer').hidden=!open
 $('explore-toggle').setAttribute('aria-expanded',open)
 map.resize()
}
$('explore-toggle').onclick=()=>{
 const open=$('explorer').hidden
 if(open)show('browse')
 setExplorer(open)
 if(open)(isLive()?$('explore-close'):$('q')).focus()
}
$('explore-close').onclick=()=>{
 setExplorer(false)
 $('explore-toggle').focus()
}
function show(id){
 if(isLive()&&(id==='browse'||id==='detail'))id='live'
 for(const el of document.querySelectorAll('article'))el.hidden=el.id!==id
 nav.forEach((b,i)=>b.classList.toggle('on',i===({browse:0,detail:0,compare:1,method:2})[id]))
 document.querySelector('aside').scrollTop=0
 clearFocus();popup?.remove()
 if(id==='compare')compare()
 if(id==='browse')selected=null
}
nav.forEach((b,i)=>b.onclick=()=>show(['browse','compare','method'][i]))
const outside=p=>p[7]==null&&!p[6],OUTSIDE='อยู่นอกกรอบข้อมูลดาวเทียม จึงยังไม่มีค่าความร้อน'
function pinHTML(p,active){const k=icon(p);return '<div class="pin'+(active?' on':'')+'" style="--c:'+types[k][1]+'">'+symbols[k]+'<i class="hb" style="background:'+badge(p)+'"></i></div>'}
const badge=p=>isLive()?LIVE.color(p):heatColor(value(p))
function pinTitle(el,p){el.title=types[icon(p)][0]+' · '+p[0]+' · '+(isLive()?LIVE.label(p):fmt(value(p)));el.setAttribute('aria-label',el.title)}
function marker(p,active=false){
 const z=map.getZoom(),size=active?40:z>=15?30:23
 const el=document.createElement('button')
 el.className='pin3d';el.style.width=el.style.height=size+'px'
 pinTitle(el,p);el.innerHTML=pinHTML(p,active)
 el.onclick=e=>{e.stopPropagation();isLive()?LIVE.place(p):detail(p)}
 const m=new maplibregl.Marker({element:el}).setLngLat(ll(p)).addTo(map)
 if(active){
  el.style.zIndex=5
  el.append(Object.assign(document.createElement('span'),{className:'pin-name',textContent:p[0]}))
 }
 return m
}
// Pins are kept between redraws: which pins show depends only on the view (fixed priority order),
// never on the selected year, so playing through the years only recolours the badges.
const order=new Map(places.map((p,i)=>[p,i]))
let pinMap=new Map()
function plot(){
 if(!$('pins').checked){pinMap.forEach(m=>m.remove());pinMap=new Map();pins=[];$('key').textContent='ซ่อนหมุดสถานที่';return}
 const used=[],keep=new Map(),z=map.getZoom(),c=map.getCanvas(),W=c.clientWidth,H=c.clientHeight,size=(z>=15?30:23)+'px'
 for(const p of [...visible].sort((a,b)=>order.get(a)-order.get(b))){
  const pt=map.project(ll(p))
  if(pt.x<-20||pt.y<-20||pt.x>W+20||pt.y>H+20)continue
  if(z<16&&used.some(q=>Math.hypot(pt.x-q.x,pt.y-q.y)<(z<14?38:z<15?33:35)))continue
  used.push(pt)
  let m=pinMap.get(p)
  if(m){const el=m.getElement();el.style.width=el.style.height=size;pinTitle(el,p);el.querySelector('.hb').style.background=badge(p)}
  else m=marker(p)
  keep.set(p,m)
 }
 pinMap.forEach((m,p)=>{if(!keep.has(p))m.remove()})
 pinMap=keep;pins=[...keep.values()]
 $('key').innerHTML=Object.keys(types).filter(k=>visible.some(p=>icon(p)===k)).map(k=>'<span style="--c:'+types[k][1]+'">'+symbols[k]+types[k][0]+'</span>').join('')
}
map.on('moveend',plot)
function draw(){
 const query=$('q').value.trim().toLowerCase(),sort=$('sort').selectedIndex
 visible=places.filter(p=>(category<0||p[1]===category)&&(p[0].toLowerCase().includes(query)||(query==='ช้างคลาน'&&inArea(3,p))||(p[0]==='Chiang Mai Night Bazaar'&&'ไนท์บาซาร์'.includes(query)))&&inArea($('area').selectedIndex,p))
 visible.sort((a,b)=>sort===1?b[5]-a[5]:value(a)==null?1:value(b)==null?-1:(sort===2?-1:1)*(value(b)-value(a)))
 $('count').textContent=visible.length+' สถานที่'
 $('summary').textContent=$('area').selectedOptions[0].text+' · รัศมี 150 ม.'
 $('metrics').innerHTML=summary(visible)
 $('list').innerHTML=visible.map(p=>'<button><i class="type-symbol" style="--c:'+types[icon(p)][1]+'">'+symbols[icon(p)]+'</i><span>'+name(p)+'<small>'+(outside(p)?'นอกกรอบข้อมูลความร้อน':'ร้อนกว่าเมือง ≥2°C · '+p[5]+' จาก '+p[6]+' ปี')+'</small></span><b style="color:'+(value(p)>=2?'#b63527':value(p)<0?'#00796f':'#195965')+'">'+fmt(value(p))+'</b></button>').join('')||'ไม่พบสถานที่ในกรอบที่เลือก'
 Array.from($('list').children).forEach((b,i)=>b.onclick=()=>detail(visible[i]))
 lucide.createIcons();plot()
}
function circle([lng,lat],r=150){
 const c=[];for(let i=0;i<=64;i++){const a=i/64*2*Math.PI;c.push([lng+r*Math.cos(a)/(111320*Math.cos(lat*Math.PI/180)),lat+r*Math.sin(a)/110574])}
 return {type:'Feature',geometry:{type:'Polygon',coordinates:[c]}}
}
const camera=o=>reduce?map.jumpTo(o):map.easeTo({...o,duration:900})
function fit(animate=true){
 const i=$('area').selectedIndex
 const cam=map.cameraForBounds(areas[i],{padding:innerWidth<900?12:40,bearing:is3d?bearings[i]:0})
 if(!cam)return
 const o={...cam,zoom:cam.zoom+(i&&is3d?.35:0),bearing:is3d?bearings[i]:0,pitch:is3d?(i?58:50):0}
 animate?camera(o):map.jumpTo(o)
}
function detail(p,move=true){
 selected=p;show('detail')
 if(move)setExplorer(true)
 if(move)camera({center:ll(p),zoom:outside(p)?14:16,pitch:is3d?58:0})
 map.getSource('focus')?.setData(circle(ll(p)))
 focusPins.push(marker(p,true))
 const osm='<a target="_blank" href="https://www.openstreetmap.org/'+({n:'node',r:'relation'}[p[4][0]]||'way')+'/'+p[4].slice(1)+'">ดูตำแหน่งต้นทาง ↗</a>'
 if(outside(p)){
  $('detail').innerHTML='<button id="back">← รายชื่อสถานที่</button><h2>'+name(p)+'</h2><p class="why">'+OUTSIDE+'</p><p>'+p[2]+', '+p[3]+'</p>'+osm
  $('back').onclick=()=>{show('browse');fit()}
  return
 }
 $('detail').innerHTML='<button id="back">← รายชื่อสถานที่</button><h2>'+name(p)+'</h2><small>รัศมี 150 ม. · '+$('period').textContent+'</small><strong>'+fmt(value(p))+'</strong>เทียบค่ากลางของเมืองวันเดียวกัน · ร้อนกว่า ≥2°C จำนวน '+p[5]+' จาก '+p[6]+' ปี'+structure(p)+'<div class="metrics">'+summary([p])+'</div><hr><b>ร้อนกว่าค่ากลางเมือง 2016–2025</b><div class="bars">'+p.slice(8,18).map((x,i)=>'<div>'+(x==null?'–':(x>0?'+':'')+x.toFixed(1))+'<i style="background:'+(i+1===period?'#06645c':x>=2?'#c94730':x>=0?'#eda948':'#3aa79b')+';height:'+(x==null?0:Math.max(2,Math.abs(x)*14))+'px"></i>'+(16+i)+'</div>').join('')+'</div><small>ความสูงแท่ง = ขนาดความต่าง · ส้ม ร้อนกว่า · เขียว เย็นกว่า · ปี ค.ศ. สองหลักท้าย</small><p>'+p[2]+', '+p[3]+'</p><button class="on" id="pair">เปรียบเทียบกับจุดอื่น</button>'+osm
 $('back').onclick=()=>{show('browse');fit()}
 $('pair').onclick=()=>{pair=[places.indexOf(p),places.findIndex(q=>q[1]!==p[1])];show('compare')}
}
function compare(){
 const [a,b]=pair.map(i=>places[i])
 $('compare').innerHTML='<h2>เทียบสองสถานที่</h2>'+pair.map((id,i)=>'<select aria-label="สถานที่ '+(i+1)+'">'+places.map((p,j)=>outside(p)?'':'<option value="'+j+'" '+(j===id?'selected':'')+'>'+name(p)+'</option>').join('')+'</select>').join('')+'<p>ภาพรวมต่างกัน <b>'+Math.abs(a[7]-b[7]).toFixed(1)+'°C</b> (เทียบค่ากลางเมืองแล้ว)</p><table><tr><th>ปี</th><th>แห่งที่ 1</th><th>แห่งที่ 2</th></tr>'+a.slice(8,18).map((x,i)=>'<tr><td>'+(2016+i)+'</td><td>'+fmt(x)+'</td><td>'+fmt(b[i+8])+'</td></tr>').join('')+'</table>'
 $('compare').querySelectorAll('select').forEach((el,i)=>el.onchange=()=>{pair[i]=+el.value;show('compare')})
 const cam=map.cameraForBounds([[Math.min(a[3],b[3]),Math.min(a[2],b[2])],[Math.max(a[3],b[3]),Math.max(a[2],b[2])]],{padding:{top:90,bottom:110,left:65,right:65},maxZoom:16})
 if(cam)camera({...cam,pitch:is3d?45:0})
 for(const p of [a,b])focusPins.push(marker(p,true))
}
// Building colours live in a texture on the GPU (assets/city.js), so they fade together with the ground at no cost.
const plainColor=()=>isDarkUI()?'#5d6b70':'#ece7dc'
function tweenBuildings(j){
 if(isLive())return
 shownYear=j;shownMode=mode;const d=reduce?0:FADE
 mode?City.plain(plainColor(),d):City.year(j,d)
}
// year slider glides between steps instead of jumping
let slideRaf=0
function glide(to){
 cancelAnimationFrame(slideRaf);const el=$('year'),from=+el.value
 if(reduce||Math.abs(to-from)<.01){el.value=to;return}
 const t0=performance.now(),d=Math.min(1100,650+Math.abs(to-from)*60) // about as long as the map crossfade
 const step=()=>{const x=Math.min(1,(performance.now()-t0)/d);el.value=from+(to-from)*ease(x);if(x<1)slideRaf=requestAnimationFrame(step)};step()
}
// one legend box for all three layers: title, colour bar and ticks swap with the mode (the bar colours are in heat3d.css)
const LEG=[['ร้อนกว่าค่ากลางเมือง °C','≤−5　 −2.5　 0　 +2.5　 ≥+5'],['ความเขียว · NDVI','≤0　 0.2　 0.4　 0.6　 ≥0.8'],['สิ่งปลูกสร้าง / ดินโล่ง · NDBI','≤−0.4　 −0.2　 0　 +0.2　 ≥+0.4']]
function legend(){
 const L=document.querySelector('.legend'),[t,k]=LEG[mode],was=L.className
 L.className='legend'+(mode?' scale'+mode:'')
 L.querySelector('b').textContent=t+(period===6||period===7?' · เทา = ไม่มีข้อมูล':'');L.querySelector('small').textContent=k
 if(was!==L.className&&!reduce)L.animate([{opacity:.25,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:450,easing:'ease-out'})
}
function change(j,fromSlider=false){
 period=j;if(j&&!fromSlider)glide(j)
 $('period').textContent=j?2015+j:'2013–2025'
 if(!reduce){const el=$('period');el.classList.remove('tick');void el.offsetWidth;el.classList.add('tick')}
 document.querySelector('footer small').textContent='มี.ค.–พ.ค. · '+[52,5,2,2,6,4,2,4,4,8,8][j]+' ภาพ · Landsat 8 / 9 · หักผลอากาศรายวัน'+(j===6||j===7?' · สีเทาไม่มีข้อมูล':'')
 legend()
 $('all').classList.toggle('on',!j)
 if(ready){
  ground.go(groundUrl(mode,j),()=>tweenBuildings(j))
 }
 window.onPeriod&&onPeriod(j)
 draw()
 if(!$('detail').hidden)detail(selected,false)
}
function stop(){clearInterval(timer);timer=null;$('play').innerHTML='<i data-lucide="play"></i>';$('play').title='เล่นย้อนหลัง';lucide.createIcons()}
$('play').onclick=()=>{if(timer)return stop();$('play').innerHTML='<i data-lucide="pause"></i>';$('play').title='หยุด';const next=()=>change(period%10+1);next();timer=setInterval(next,2300)}
let dragging=false
$('year').addEventListener('pointerdown',()=>{dragging=true;cancelAnimationFrame(slideRaf)})
$('year').oninput=e=>{if(!dragging)cancelAnimationFrame(slideRaf);stop();const j=Math.round(+e.target.value);if(j!==period)change(j,true)}
$('year').onchange=e=>{dragging=false;glide(Math.round(+e.target.value))}
addEventListener('pointerup',()=>{if(dragging){dragging=false;glide(Math.max(1,period))}})
$('all').onclick=()=>{stop();change(0)}
$('q').oninput=$('sort').onchange=draw
cats.forEach((b,i)=>b.onclick=()=>{category=i-1;cats.forEach(el=>el.classList.toggle('on',el===b));draw();fit()})
$('area').onchange=()=>{$('q').value='';show('browse');fit();draw()}
$('home').onclick=()=>{show('browse');fit();draw()}
$('opacity').oninput=e=>{base=e.target.value/100;if(ready)ground.set(isReal()?base*REAL.heat:base)}
function setLayers(open){
 $('panel').hidden=!open
 $('layers').setAttribute('aria-expanded',open)
}
$('layers').onclick=()=>setLayers($('panel').hidden)
function closeCards(){
 setLayers(false)
 document.querySelectorAll('.wx:not(.closed) .wx-head').forEach(head=>head.click())
}
document.addEventListener('pointerdown',e=>{
 if(!e.target.closest('.wx,#panel,#layers'))closeCards()
})
document.addEventListener('keydown',e=>{
 if(e.key!=='Escape')return
 if(more.open){more.open=false;more.querySelector('summary').focus();return}
 if(!$('panel').hidden||document.querySelector('.wx:not(.closed)'))closeCards()
 else if(!$('explorer').hidden)$('explore-close').click()
})
$('pins').onchange=plot
$('roads').onchange=e=>{for(const id of ['road','road-case','path','rail','water','water-line'])map.setLayoutProperty(id,'visibility',e.target.checked?'visible':'none')}
$('height').oninput=e=>{exaggerate=+e.target.value;$('heightv').textContent=exaggerate;City.height=exaggerate}
// trees and shade can be switched off to see all of the ground colour
let treesOn=true;try{treesOn=localStorage.getItem('cm-trees')!=='0'}catch(e){}
const greenery=()=>{City.trees=treesOn&&is3d;if(ready)map.setLayoutProperty('ushade','visibility',treesOn&&!isLive()&&!City.lite&&!isReal()?'visible':'none')}
$('trees').checked=treesOn
$('trees').onchange=e=>{treesOn=e.target.checked;try{localStorage.setItem('cm-trees',treesOn?'1':'0')}catch(_){}greenery()}
// raised ground (Copernicus GLO-30). Switching terrain during a camera animation stalls MapLibre, so wait for the move to end.
// Off by default: measured on a real laptop it roughly doubles the cost of every frame (render-to-texture + depth passes);
// the hillshade still shows the hills. The choice is remembered (localStorage cm-relief).
let relief=false;try{relief=localStorage.getItem('cm-relief')==='1'}catch(e){}
$('relief').checked=relief
$('relief').onchange=e=>{relief=e.target.checked;try{localStorage.setItem('cm-relief',relief?'1':'0')}catch(_){}if(ready)terrain()}
function terrain(){
 if(map.isMoving())return map.once('moveend',terrain)
 const want=is3d&&relief;City.relief=want;if(!!map.getTerrain()!==want)map.setTerrain(want?{source:'dem',exaggeration:1}:null)
}
function set3d(on,move=true){
 is3d=on;$('b3d').classList.toggle('on',on);$('b3d').innerHTML='<i data-lucide="'+(on?'building-2':'map')+'"></i>'+(on?'3D':'2D');lucide.createIcons()
 $('b3d').title=on?'เปลี่ยนเป็นแผนที่แบนราบ 2D':'เปลี่ยนเป็น 3 มิติ'
 City.visible=on;greenery();if(ready)terrain()
 if(move)camera({pitch:on?55:0,bearing:on?map.getBearing()||bearings[$('area').selectedIndex]:0})
}
$('b3d').onclick=()=>set3d(!is3d)
$('list').before(Object.assign(document.createElement('small'),{id:'key'}))
const modeBtns=[...document.querySelectorAll('.modes button')]
const more=$('more')
document.addEventListener('click',e=>{if(!more.contains(e.target)||e.target.closest('a'))more.open=false})
function selectMode(button){
 for(const el of modeBtns){
  el.classList.toggle('on',el===button)
  el.setAttribute('aria-pressed',el===button)
 }
}
selectMode(modeBtns.find(b=>b.classList.contains('on')))
const setHash=h=>{if(location.hash!==h)history.replaceState(null,'',location.pathname+location.search+h)}
modeBtns.forEach(b=>b.onclick=()=>{
 if(b.dataset.m==='live'){if(!isLive()&&window.LIVE){stop();selectMode(b);setHash('#live');LIVE.enter()}return}
 const i=+b.dataset.m,wasLive=isLive()
 if(!wasLive&&location.hash==='#live')setHash('')
 if(!wasLive&&i===mode){selectMode(b);return}
 if(wasLive){LIVE.exit();setHash('');shownMode=-1;shownYear=period}
 mode=i;greenery()
 if(i)preload(i,ALL) // the other years of this layer load in the background for the slider
 selectMode(b)
 legend()
 if(wasLive){show('browse');change(period)} // fades the year's image back in and sets the building colours
 else if(ready)ground.go(groundUrl(i,period),()=>tweenBuildings(period))
})
// NDVI / NDBI images of the shown year load once the map is idle, so the first switch does not wait on the network
const idle=window.requestIdleCallback||(f=>setTimeout(f,1500))
document.addEventListener('cm:ready',()=>map.once('idle',()=>idle(()=>{preload(1,[period]);preload(2,[period])})),{once:true})

// tap anywhere on the map: 150 m neighbourhood (overall period) from data/heat3d/grid.json
let grid=null
const gridReady=fetch('data/heat3d/grid.json').then(r=>r.json()).then(g=>grid=g).catch(()=>null)
function around(lat,lng,r=150){
 if(!grid)return null
 const dx=(grid.east-grid.west)/grid.w,dy=(grid.north-grid.south)/grid.h
 const cx=Math.floor((lng-grid.west)/dx),cy=Math.floor((grid.north-lat)/dy),k=Math.ceil(r/30)+1
 const A=[],N=[],F=[],H=[];let wat=0,cnt=0
 for(let y=cy-k;y<=cy+k;y++)for(let x=cx-k;x<=cx+k;x++){
  if(x<0||y<0||x>=grid.w||y>=grid.h)continue
  const mx=(x-cx)*dx*105400,my=(y-cy)*dy*110700
  if(mx*mx+my*my>r*r)continue
  const i=y*grid.w+x;cnt++
  if(grid.anom10[i]!=null)A.push(grid.anom10[i]/10)
  if(grid.ndvi100[i]!=null)N.push(grid.ndvi100[i]/100)
  F.push(grid.bld100[i]||0);if(grid.bld100[i]>5)H.push(grid.h10[i]/10);wat+=grid.water[i]||0
 }
 if(!cnt)return null
 const med=a=>{if(!a.length)return null;a.sort((x,y)=>x-y);return a[a.length>>1]}
 const avg=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:0
 return{anom:A.length>=cnt/2?med(A):null,ndvi:med(N),bld:avg(F),h:avg(H),water:wat/cnt*100}
}
const popup=new maplibregl.Popup({closeButton:true,closeOnClick:true,maxWidth:'none',offset:18,className:'tap',focusAfterOpen:false})
const tapDot=Object.assign(document.createElement('div'),{className:'tap-dot'})
const tapMark=new maplibregl.Marker({element:tapDot})
popup.on('close',()=>{tapMark.remove();City.selected=null})
const meter=v=>v==null?'':'<div class="tp-meter" aria-hidden="true"><i style="left:'+(Math.max(-5,Math.min(5,v))*10+50)+'%"></i></div>'
const tone=v=>v==null?'':v>=2?'ร้อนกว่าเมืองชัดเจน':v>=.5?'อุ่นกว่าค่ากลางเล็กน้อย':v<=-.5?'เย็นกว่าค่ากลางของเมือง':'ใกล้ค่ากลางของเมือง'
// Exact pins retain their own name. For arbitrary taps, label proximity
// explicitly and stay within the same 150 m radius used by the heat analysis.
function placeHeading(lat,lng,place){
 if(place)return '<div class="tp-place">'+name(place)+'</div>'
 let nearest=null,distance=150
 for(const p of places){
  const d=Math.hypot((p[2]-lat)*110700,(p[3]-lng)*105400)
  if(d<=distance){nearest=p;distance=d}
 }
 if(!nearest)return ''
 const prefix=distance<1?'':'ใกล้'
 return '<div class="tp-place">'+prefix+name(nearest)+'</div>'
}
// name of the nearest named road within ~14 px of a tap (OpenStreetMap), for the popup heading
function roadNear(pt){
 if(!map.getLayer('road'))return null
 const fs=map.queryRenderedFeatures([[pt.x-14,pt.y-14],[pt.x+14,pt.y+14]],{layers:['road','path']}).filter(f=>f.properties.n)
 if(!fs.length)return null
 fs.sort((a,b)=>a.properties.c-b.properties.c);return escapeName(String(fs[0].properties.n))
}
window.roadNear=roadNear
map.on('click',async e=>{
 if(isLive())return LIVE.tap(e)
 await gridReady
 const s=around(e.lngLat.lat,e.lngLat.lng)
 const b=is3d?City.pick(e.point):null,ba=b?b.a(period):null
 City.selected=b?.id
 if(!s&&!b){popup.remove();return}
 const cls=v=>v==null?'':v>0?'hot':'cool'
 let html=placeHeading(e.lngLat.lat,e.lngLat.lng)
 const rn=roadNear(e.point)
 if(s)html+='<div class="tp-head"><small>'+(rn?rn+' · ':'')+'รัศมี 150 ม. · 2013–2025</small><b class="tp-num '+cls(s.anom)+'">'+fmt(s.anom)+'</b><span>'+tone(s.anom)+'</span>'+meter(s.anom)+'</div>'+
  '<div class="tp-grid">'+[['อาคารปกคลุม',s.bld.toFixed(0)+'%'],['สูงเฉลี่ย',s.h.toFixed(1)+' ม.'],['ความเขียว',s.ndvi==null?'–':s.ndvi.toFixed(2)],['ผิวน้ำ',s.water.toFixed(0)+'%']].map(([k,v])=>'<div><small>'+k+'</small><b>'+v+'</b></div>').join('')+'</div>'
 if(b)html+='<div class="tp-bld">'+lucide.createElement(lucide.icons.Building2).outerHTML+'<span>'+(b.name?escapeName(b.name):'อาคารนี้')+'<small>สูง ~'+b.h.toFixed(0)+' ม.'+(b.floors?' · '+b.floors+' ชั้น':'')+' · '+$('period').textContent+'</small></span><b class="'+cls(ba)+'">'+fmt(ba)+'</b></div>'
 tapMark.setLngLat(e.lngLat).addTo(map)
 popup.setLngLat(e.lngLat).setHTML(html).addTo(map)
})
// pointer cursor over buildings, checked at most every 80 ms and never while the map moves
let hoverT=0
if(matchMedia('(hover:hover)').matches)map.on('mousemove',e=>{const n=performance.now();if(n-hoverT<80||map.isMoving())return;hoverT=n;map.getCanvas().style.cursor=is3d&&City.pick(e.point)?'pointer':''})
document.addEventListener('keydown',e=>{if(e.key==='Escape')popup.remove()})

function structure(p){
 const x=p[19];if(!x)return ''
 const t=x.t[period],why=x.w>=20?'มีผิวน้ำช่วยให้เย็น':x.g>=0.45?'ต้นไม้หนาแน่นช่วยลดความร้อน':x.b>=40&&x.h<8.7?'อาคารเตี้ยหนาแน่นและต้นไม้น้อย พื้นแข็งรับแดดเต็มที่':x.b>=40?'อาคารหนาแน่น แต่อาคารสูงช่วยบังแดดบางส่วน':x.g<0.25?'ต้นไม้น้อย ควรเพิ่มร่มเงา':'โครงสร้างผสม ไม่มีปัจจัยเด่น'
 return '<div class="struct"><div><small>อุณหภูมิพื้นผิวจริง</small><b>'+(t==null?'–':t.toFixed(1)+'°C')+'</b></div><div><small>อาคารปกคลุม</small><b>'+x.b+'%</b></div><div><small>สูงเฉลี่ย</small><b>'+x.h.toFixed(1)+' ม.</b></div><div><small>ความเขียว</small><b>'+(x.g==null?'–':x.g.toFixed(2))+'</b></div></div><p class="why">'+why+'</p>'
}
function summary(list){
 const points=list.filter(p=>value(p)!=null)
 if(!points.length)return 'ไม่มีข้อมูล'
 const series=[points.map(value),...[0,1].map(i=>points.map(p=>p[18][period][i]))]
 return series.map((a,i)=>{const m=a.reduce((s,v)=>s+v,0)/a.length;return '<div>'+['เทียบเมือง','NDVI','NDBI'][i]+'<b>'+(i?m.toFixed(3):fmt(m))+'</b></div>'}).join('')+'<small>ค่าเฉลี่ย '+points.length+' จุด · '+$('period').textContent+'</small>'
}
cats[0].classList.add('on');show('browse');change(0);set3d(true)
