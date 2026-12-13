// CHILLMAI main map: 3D, weather-adjusted heat (MapLibre GL). Rewritten from Leaflet by Claude, Dec 2026.
// Ground: assets/maps/adj10-<period>.png (30 m anomaly, smooth-resampled to 10 m). Buildings: data/heat3d/tiles (Google Open Buildings v3 + 2.5D heights).
const $=id=>document.getElementById(id)
const B={w:98.9365,s:18.749603448275863,e:99.02470168067227,n:18.8155}
const CORNERS=[[B.w,B.n],[B.e,B.n],[B.e,B.s],[B.w,B.s]]
const STOPS=[-5,'#006776',-2.5,'#00a99d',0,'#f6f1e2',2.5,'#e8762f',5,'#a61e2d']
const abs=u=>new URL(u,location.href).href
// [west,south],[east,north] for: whole area, old city, CMU, Chang Khlan
const areas=[[[B.w,B.s],[B.e,B.n]],[[98.979,18.78],[98.995,18.797]],[[98.94,18.79],[98.966,18.813]],[[98.994,18.754],[99.006,18.789]]]
const bearings=[-10,-18,-28,14]
const inArea=(i,p)=>{const a=areas[i];return p[3]>=a[0][0]&&p[3]<=a[1][0]&&p[2]>=a[0][1]&&p[2]<=a[1][1]}
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches
let is3d=true,exaggerate=1.5,ready=false

if(!window.maplibregl||(maplibregl.supported&&!maplibregl.supported({failIfMajorPerformanceCaveat:false}))){
 $('map').innerHTML='<p style="padding:24px">เบราว์เซอร์นี้แสดงแผนที่ 3 มิติไม่ได้ (ต้องเปิด WebGL) ลองเปิดด้วย Chrome, Safari หรือ Edge รุ่นใหม่</p>'
}
const map=new maplibregl.Map({container:'map',
 style:{version:8,sources:{},layers:[{id:'bg',type:'background',paint:{'background-color':'#d4dedc'}}]},
 bounds:areas[0],fitBoundsOptions:{padding:20},pitch:50,bearing:bearings[0],maxPitch:70,
 maxBounds:[[B.w-.03,B.s-.025],[B.e+.03,B.n+.025]],dragRotate:true,
 attributionControl:{compact:true,customAttribution:'Landsat 8/9 (USGS) · Google Open Buildings 2.5D · Sentinel-2 · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>'}})
map.addControl(new maplibregl.NavigationControl({visualizePitch:true}),'top-right')
map.addControl(new maplibregl.ScaleControl({unit:'metric'}),'bottom-right')
// building colour for year a blended toward year b by t (0..1); missing years fall back to the other year
const bmix=(a,b,t)=>{const va=['coalesce',['get','a'+a],['get','a'+b]],vb=['coalesce',['get','a'+b],['get','a'+a]]
 return ['case',['any',['has','a'+a],['has','a'+b]],['interpolate',['linear'],['/',t<=0?va:t>=1?vb:['+',['*',va,1-t],['*',vb,t]],10],...STOPS],'#bcc2c9']}
const bcolor=j=>mode?'#ece7dc':bmix(j,j,1)
const FADE=900
// preload every year's ground image so the fade starts without waiting for the network
for(let j=0;j<11;j++)Object.assign(new Image(),{src:'assets/maps/adj10-'+j+'.png'})
let front='heat',base=.82,heatTok=0,bldTok=0,shownYear=0
const roadsFC={type:'FeatureCollection',features:streets.map(([k,pts])=>({type:'Feature',properties:{k},geometry:{type:'LineString',coordinates:pts.map(([la,ln])=>[ln,la])}}))}
const empty={type:'FeatureCollection',features:[]}
map.on('load',()=>{
 map.addSource('base',{type:'image',url:abs('data/wide-cache/landsat-2025-truecolor.jpg'),coordinates:CORNERS})
 map.addSource('heat',{type:'image',url:abs('assets/maps/adj10-0.png'),coordinates:CORNERS})
 map.addSource('heat2',{type:'image',url:abs('assets/maps/adj10-0.png'),coordinates:CORNERS})
 map.addSource('idx',{type:'image',url:abs('assets/maps/index1-0.png'),coordinates:CORNERS})
 map.addSource('roads',{type:'geojson',data:roadsFC})
 map.addSource('focus',{type:'geojson',data:empty})
 map.addSource('bld',{type:'vector',tiles:[abs('data/heat3d/tiles/')+'{z}/{x}/{y}.pbf'],minzoom:11,maxzoom:15,bounds:[B.w,B.s,B.e,B.n]})
 map.addLayer({id:'base',type:'raster',source:'base',paint:{'raster-fade-duration':0}})
 for(const [id,o] of [['heat',base],['heat2',0]])map.addLayer({id,type:'raster',source:id,paint:{'raster-opacity':o,'raster-opacity-transition':{duration:reduce?0:FADE,delay:0},'raster-fade-duration':0,'raster-resampling':'linear'}})
 map.addLayer({id:'idx',type:'raster',source:'idx',layout:{visibility:'none'},paint:{'raster-opacity':.82,'raster-fade-duration':0}})
 map.addLayer({id:'outline',type:'line',source:{type:'geojson',data:{type:'Feature',geometry:{type:'LineString',coordinates:[...CORNERS,CORNERS[0]]}}},paint:{'line-color':'#074e57','line-width':2,'line-dasharray':[3,2.5]}})
 map.addLayer({id:'water',type:'line',source:'roads',filter:['==',['get','k'],2],paint:{'line-color':'#3589a4','line-width':['interpolate',['linear'],['zoom'],12,1.5,16,4],'line-opacity':.85}})
 map.addLayer({id:'road',type:'line',source:'roads',filter:['!=',['get','k'],2],paint:{'line-color':'#fff','line-opacity':['case',['==',['get','k'],0],.5,.86],'line-width':['interpolate',['linear'],['zoom'],12,['case',['==',['get','k'],0],.6,1.6],16,['case',['==',['get','k'],0],2,5]]}})
 map.addLayer({id:'focus-fill',type:'fill',source:'focus',paint:{'fill-color':'#153747','fill-opacity':.08}})
 map.addLayer({id:'focus-line',type:'line',source:'focus',paint:{'line-color':'#153747','line-width':2}})
 map.addLayer({id:'bld',type:'fill-extrusion',source:'bld','source-layer':'b',minzoom:11,
  paint:{'fill-extrusion-color':bcolor(0),'fill-extrusion-height':['*',['get','h'],exaggerate],'fill-extrusion-opacity':['interpolate',['linear'],['zoom'],11,.75,14,.93],'fill-extrusion-vertical-gradient':true}})
 ready=true;change(period);plot()
 if(innerWidth<900)document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show')
})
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
const types={
 School:['โรงเรียน','#006776'],Landmark:['วัด','#97420b'],
 Store:['ตลาด','#a12458'],Images:['พิพิธภัณฑ์ / ศิลปะ','#514095'],MapPin:['จุดอื่น ๆ','#21527b']
}
const symbols=Object.fromEntries(Object.keys(types).map(k=>[k,lucide.createElement(lucide.icons[k]).outerHTML]))
function icon(p){
 if(!p[1])return 'School'
 if(/พิพิธภัณฑ์|หอนิทรรศการ|หอศิลป์|gallery|museum|photography/i.test(p[0]))return 'Images'
 if(/^วัด/.test(p[0]))return 'Landmark'
 if(/ตลาด|ถนนคนเดิน|^กาด|market|bazaar/i.test(p[0]))return 'Store'
 return 'MapPin'
}
const nav=[...document.querySelectorAll('nav button')],cats=[...$('cats').children]
let pins=[],focusPins=[]
const clearFocus=()=>{focusPins.forEach(m=>m.remove());focusPins=[];map.getSource('focus')?.setData(empty)}
function show(id){
 for(const el of document.querySelectorAll('article'))el.hidden=el.id!==id
 nav.forEach((b,i)=>b.classList.toggle('on',i===({browse:0,detail:0,compare:1,method:2})[id]))
 document.querySelector('aside').scrollTop=0
 clearFocus();popup?.remove()
 if(id==='compare')compare()
 if(id==='browse')selected=null
}
nav.forEach((b,i)=>b.onclick=()=>show(['browse','compare','method'][i]))
function marker(p,active=false){
 const z=map.getZoom(),size=active?40:z>=15?30:23,k=icon(p)
 const el=document.createElement('button')
 el.className='pin3d';el.style.width=el.style.height=size+'px'
 el.title=types[k][0]+' · '+p[0]+' · '+fmt(value(p));el.setAttribute('aria-label',el.title)
 el.innerHTML='<div class="pin" style="background:'+types[k][1]+'">'+symbols[k]+'</div>'
 el.onclick=e=>{e.stopPropagation();detail(p)}
 const m=new maplibregl.Marker({element:el}).setLngLat(ll(p)).addTo(map)
 if(active)el.style.zIndex=5
 return m
}
function plot(){
 pins.forEach(m=>m.remove());pins=[]
 if(!$('pins').checked){$('key').textContent='ซ่อนหมุดสถานที่';return}
 const used=[],z=map.getZoom(),c=map.getCanvas(),W=c.clientWidth,H=c.clientHeight
 for(const p of visible){
  const pt=map.project(ll(p))
  if(pt.x<-20||pt.y<-20||pt.x>W+20||pt.y>H+20)continue
  if(z<16&&used.some(q=>Math.hypot(pt.x-q.x,pt.y-q.y)<(z<15?31:35)))continue
  used.push(pt);pins.push(marker(p))
 }
 $('key').innerHTML=Object.keys(types).filter(k=>visible.some(p=>icon(p)===k)).map(k=>'<span style="color:'+types[k][1]+'">'+symbols[k]+types[k][0]+'</span>').join('')
}
map.on('moveend',plot)
function draw(){
 const query=$('q').value.trim().toLowerCase(),sort=$('sort').selectedIndex
 visible=places.filter(p=>(category<0||p[1]===category)&&(p[0].toLowerCase().includes(query)||(query==='ช้างคลาน'&&inArea(3,p))||(p[0]==='Chiang Mai Night Bazaar'&&'ไนท์บาซาร์'.includes(query)))&&inArea($('area').selectedIndex,p))
 visible.sort((a,b)=>sort===1?b[5]-a[5]:value(a)==null?1:value(b)==null?-1:(sort===2?-1:1)*(value(b)-value(a)))
 $('count').textContent=visible.length+' สถานที่'
 $('summary').textContent=$('area').selectedOptions[0].text+' · รัศมี 150 ม.'
 $('metrics').innerHTML=summary(visible)
 $('list').innerHTML=visible.map(p=>'<button><i class="type-symbol" style="background:'+types[icon(p)][1]+'">'+symbols[icon(p)]+'</i><span>'+name(p)+'<small>ร้อนกว่าเมือง ≥2°C · '+p[5]+' จาก '+p[6]+' ปี</small></span><b style="color:'+(value(p)>=2?'#b63527':value(p)<0?'#00796f':'#195965')+'">'+fmt(value(p))+'</b></button>').join('')||'ไม่พบสถานที่ในกรอบที่เลือก'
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
 if(move)camera({center:ll(p),zoom:16,pitch:is3d?58:0})
 map.getSource('focus')?.setData(circle(ll(p)))
 focusPins.push(marker(p,true))
 $('detail').innerHTML='<button id="back">← รายชื่อสถานที่</button><h2>'+name(p)+'</h2><small>รัศมี 150 ม. · '+$('period').textContent+'</small><strong>'+fmt(value(p))+'</strong>เทียบค่ากลางของเมืองวันเดียวกัน · ร้อนกว่า ≥2°C จำนวน '+p[5]+' จาก '+p[6]+' ปี'+structure(p)+'<div class="metrics">'+summary([p])+'</div><hr><b>ร้อนกว่าค่ากลางเมือง 2016–2025</b><div class="bars">'+p.slice(8,18).map((x,i)=>'<div>'+(x==null?'–':(x>0?'+':'')+x.toFixed(1))+'<i style="background:'+(i+1===period?'#06645c':x>=2?'#c94730':x>=0?'#eda948':'#3aa79b')+';height:'+(x==null?0:Math.max(2,Math.abs(x)*14))+'px"></i>'+(16+i)+'</div>').join('')+'</div><small>ความสูงแท่ง = ขนาดความต่าง · ส้ม ร้อนกว่า · เขียว เย็นกว่า · ปี ค.ศ. สองหลักท้าย</small><p>'+p[2]+', '+p[3]+'</p><button class="on" id="pair">เปรียบเทียบกับจุดอื่น</button><a target="_blank" href="https://www.openstreetmap.org/'+(p[4][0]==='n'?'node':'way')+'/'+p[4].slice(1)+'">ดูตำแหน่งต้นทาง ↗</a>'
 $('back').onclick=()=>{show('browse');fit()}
 $('pair').onclick=()=>{pair=[places.indexOf(p),places.findIndex(q=>q[1]!==p[1])];show('compare')}
}
function compare(){
 const [a,b]=pair.map(i=>places[i])
 $('compare').innerHTML='<h2>เทียบสองสถานที่</h2>'+pair.map((id,i)=>'<select aria-label="สถานที่ '+(i+1)+'">'+places.map((p,j)=>'<option value="'+j+'" '+(j===id?'selected':'')+'>'+name(p)+'</option>').join('')+'</select>').join('')+'<p>ภาพรวมต่างกัน <b>'+Math.abs(a[7]-b[7]).toFixed(1)+'°C</b> (เทียบค่ากลางเมืองแล้ว)</p><table><tr><th>ปี</th><th>แห่งที่ 1</th><th>แห่งที่ 2</th></tr>'+a.slice(8,18).map((x,i)=>'<tr><td>'+(2016+i)+'</td><td>'+fmt(x)+'</td><td>'+fmt(b[i+8])+'</td></tr>').join('')+'</table>'
 $('compare').querySelectorAll('select').forEach((el,i)=>el.onchange=()=>{pair[i]=+el.value;show('compare')})
 const cam=map.cameraForBounds([[Math.min(a[3],b[3]),Math.min(a[2],b[2])],[Math.max(a[3],b[3]),Math.max(a[2],b[2])]],{padding:{top:90,bottom:110,left:65,right:65},maxZoom:16})
 if(cam)camera({...cam,pitch:is3d?45:0})
 for(const p of [a,b])focusPins.push(marker(p,true))
}
// smooth year-to-year change: new ground image fades in on top; building colours blend in a few steps
function fadeHeat(j,then){
 const back=front==='heat'?'heat2':'heat',tok=++heatTok,url=abs('assets/maps/adj10-'+j+'.png')
 let done=false
 const show=()=>{if(done||tok!==heatTok)return;done=true
  then&&then();map.moveLayer(back,'idx');map.setPaintProperty(back,'raster-opacity',base)
  const old=front;front=back;setTimeout(()=>{if(front!==old)map.setPaintProperty(old,'raster-opacity',0)},reduce?0:FADE)}
 const onData=e=>{if(e.sourceId===back&&e.isSourceLoaded){map.off('sourcedata',onData);show()}}
 map.on('sourcedata',onData);map.setPaintProperty(back,'raster-opacity',0)
 map.getSource(back).updateImage({url,coordinates:CORNERS})
 setTimeout(()=>{map.off('sourcedata',onData);show()},2500) // fallback if the load event is missed
}
function tweenBuildings(j){
 const from=shownYear,tok=++bldTok;shownYear=j
 if(mode||reduce||from===j){map.setPaintProperty('bld','fill-extrusion-color',bcolor(j));return}
 const steps=innerWidth<900?4:8,t0=performance.now();let last=-1
 const tick=()=>{if(tok!==bldTok)return
  const x=Math.min(1,(performance.now()-t0)/FADE),e=x<.5?2*x*x:1-(-2*x+2)**2/2,q=Math.round(e*steps)/steps
  if(q!==last){last=q;map.setPaintProperty('bld','fill-extrusion-color',bmix(from,j,q))}
  if(x<1)requestAnimationFrame(tick)}
 tick()
}
function change(j){
 period=j;if(j)$('year').value=j
 $('period').textContent=j?2015+j:'2013–2025'
 if(!reduce){const el=$('period');el.classList.remove('tick');void el.offsetWidth;el.classList.add('tick')}
 document.querySelector('footer small').textContent='มี.ค.–พ.ค. · '+[52,5,2,2,6,4,2,4,4,8,8][j]+' ภาพ · Landsat 8 / 9 · หักผลอากาศรายวัน'+(j===6||j===7?' · สีเทาไม่มีข้อมูล':'')
 document.querySelector('.legend b').textContent='ร้อนกว่าค่ากลางเมือง °C'+(j===6||j===7?' · เทา = ไม่มีข้อมูล':'')
 $('all').classList.toggle('on',!j)
 if(ready){
  fadeHeat(j,()=>tweenBuildings(j))
  if(mode)map.getSource('idx').updateImage({url:abs('assets/maps/index'+mode+'-'+j+'.png'),coordinates:CORNERS})
 }
 draw()
 if(!$('detail').hidden)detail(selected,false)
}
function stop(){clearInterval(timer);timer=null;$('play').innerHTML='<i data-lucide="play"></i>';$('play').title='เล่นย้อนหลัง';lucide.createIcons()}
$('play').onclick=()=>{if(timer)return stop();$('play').innerHTML='<i data-lucide="pause"></i>';$('play').title='หยุด';const next=()=>change(period%10+1);next();timer=setInterval(next,2300)}
$('year').oninput=e=>{stop();change(+e.target.value)}
$('all').onclick=()=>{stop();change(0)}
$('q').oninput=$('sort').onchange=draw
cats.forEach((b,i)=>b.onclick=()=>{category=i-1;cats.forEach(el=>el.classList.toggle('on',el===b));draw();fit()})
$('area').onchange=()=>{$('q').value='';show('browse');fit();draw()}
$('home').onclick=()=>{show('browse');fit();draw()}
$('opacity').oninput=e=>{base=e.target.value/100;if(ready){map.setPaintProperty(front,'raster-opacity',base);map.setPaintProperty('idx','raster-opacity',base)}}
$('layers').onclick=()=>$('panel').hidden=!$('panel').hidden
$('pins').onchange=plot
$('roads').onchange=e=>{for(const id of ['road','water'])map.setLayoutProperty(id,'visibility',e.target.checked?'visible':'none')}
$('height').oninput=e=>{exaggerate=+e.target.value;$('heightv').textContent=exaggerate;if(ready)map.setPaintProperty('bld','fill-extrusion-height',['*',['get','h'],exaggerate])}
function set3d(on){
 is3d=on;$('b3d').classList.toggle('on',on);$('b3d').innerHTML='<i data-lucide="'+(on?'building-2':'map')+'"></i>'+(on?'3D':'2D');lucide.createIcons()
 $('b3d').title=on?'เปลี่ยนเป็นแผนที่แบนราบ 2D':'เปลี่ยนเป็น 3 มิติ'
 if(ready)map.setLayoutProperty('bld','visibility',on?'visible':'none')
 camera({pitch:on?55:0,bearing:on?map.getBearing()||bearings[$('area').selectedIndex]:0})
}
$('b3d').onclick=()=>set3d(!is3d)
$('list').before(Object.assign(document.createElement('small'),{id:'key'}))
document.querySelectorAll('.modes button').forEach((b,i)=>b.onclick=()=>{
 mode=i
 document.querySelectorAll('.modes button').forEach(el=>el.classList.toggle('on',el===b))
 $('factor').hidden=!i
 if(i){
  $('factor').className='scale'+i
  $('factor').textContent=i===1?'ความเขียว · NDVI 0 ถึง 0.8':'สิ่งปลูกสร้าง · NDBI −0.4 ถึง 0.4'
 }
 if(!ready)return
 if(i)map.getSource('idx').updateImage({url:abs('assets/maps/index'+i+'-'+period+'.png'),coordinates:CORNERS})
 map.setLayoutProperty('idx','visibility',i?'visible':'none')
 for(const id of ['heat','heat2'])map.setLayoutProperty(id,'visibility',i?'none':'visible')
 map.setPaintProperty('bld','fill-extrusion-color',bcolor(period))
})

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
popup.on('close',()=>tapMark.remove())
const meter=v=>v==null?'':'<div class="tp-meter" aria-hidden="true"><i style="left:'+(Math.max(-5,Math.min(5,v))*10+50)+'%"></i></div>'
const tone=v=>v==null?'':v>=2?'ร้อนกว่าเมืองชัดเจน':v>=.5?'อุ่นกว่าค่ากลางเล็กน้อย':v<=-.5?'เย็นกว่าค่ากลางของเมือง':'ใกล้ค่ากลางของเมือง'
map.on('click',async e=>{
 await gridReady
 const s=around(e.lngLat.lat,e.lngLat.lng)
 const f=ready&&is3d&&map.getLayer('bld')?map.queryRenderedFeatures(e.point,{layers:['bld']})[0]:null
 const b=f?.properties,ba=b&&b['a'+period]!=null?b['a'+period]/10:null
 if(!s&&!b){popup.remove();return}
 const cls=v=>v==null?'':v>0?'hot':'cool'
 let html=''
 if(s)html+='<div class="tp-head"><small>รัศมี 150 ม. · 2013–2025</small><b class="tp-num '+cls(s.anom)+'">'+fmt(s.anom)+'</b><span>'+tone(s.anom)+'</span>'+meter(s.anom)+'</div>'+
  '<div class="tp-grid">'+[['อาคารปกคลุม',s.bld.toFixed(0)+'%'],['สูงเฉลี่ย',s.h.toFixed(1)+' ม.'],['ความเขียว',s.ndvi==null?'–':s.ndvi.toFixed(2)],['ผิวน้ำ',s.water.toFixed(0)+'%']].map(([k,v])=>'<div><small>'+k+'</small><b>'+v+'</b></div>').join('')+'</div>'
 if(b)html+='<div class="tp-bld">'+lucide.createElement(lucide.icons.Building2).outerHTML+'<span>อาคารนี้<small>สูง ~'+(+b.h).toFixed(0)+' ม. · '+$('period').textContent+'</small></span><b class="'+cls(ba)+'">'+fmt(ba)+'</b></div>'
 tapMark.setLngLat(e.lngLat).addTo(map)
 popup.setLngLat(e.lngLat).setHTML(html).addTo(map)
})
map.on('mousemove','bld',()=>map.getCanvas().style.cursor='pointer')
map.on('mouseleave','bld',()=>map.getCanvas().style.cursor='')
document.addEventListener('keydown',e=>{if(e.key==='Escape')popup.remove()})

function structure(p){
 const x=p[19];if(!x)return ''
 const t=x.t[period],why=x.w>=20?'มีผิวน้ำช่วยให้เย็น':x.g>=0.45?'ต้นไม้หนาแน่นช่วยลดความร้อน':x.b>=40&&x.h<7?'อาคารเตี้ยหนาแน่นและต้นไม้น้อย พื้นแข็งรับแดดเต็มที่':x.b>=40?'อาคารหนาแน่น แต่อาคารสูงช่วยบังแดดบางส่วน':x.g<0.25?'ต้นไม้น้อย ควรเพิ่มร่มเงา':'โครงสร้างผสม ไม่มีปัจจัยเด่น'
 return '<div class="struct"><div><small>อุณหภูมิพื้นผิวจริง</small><b>'+(t==null?'–':t.toFixed(1)+'°C')+'</b></div><div><small>อาคารปกคลุม</small><b>'+x.b+'%</b></div><div><small>สูงเฉลี่ย</small><b>'+x.h.toFixed(1)+' ม.</b></div><div><small>ความเขียว</small><b>'+(x.g==null?'–':x.g.toFixed(2))+'</b></div></div><p class="why">'+why+'</p>'
}
function summary(list){
 const points=list.filter(p=>value(p)!=null)
 if(!points.length)return 'ไม่มีข้อมูล'
 const series=[points.map(value),...[0,1].map(i=>points.map(p=>p[18][period][i]))]
 return series.map((a,i)=>{const m=a.reduce((s,v)=>s+v,0)/a.length;return '<div>'+['เทียบเมือง','NDVI','NDBI'][i]+'<b>'+(i?m.toFixed(3):fmt(m))+'</b></div>'}).join('')+'<small>ค่าเฉลี่ย '+points.length+' จุด · '+$('period').textContent+'</small>'
}
cats[0].classList.add('on');show('browse');change(0);set3d(true)
