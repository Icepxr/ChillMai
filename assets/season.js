// CHILLMAI seasonal heat page (Claude, Dec 2026). Data: data/season.js (from GEE, see heatmap README).
{
const $=id=>document.getElementById(id),D=SEASON
const S={hot:{name:'ฤดูร้อน',months:'มี.ค.–พ.ค.',color:'#e8762f'},rain:{name:'ฤดูฝน',months:'มิ.ย.–ต.ค.',color:'#2f86b3'},cool:{name:'ฤดูหนาว',months:'พ.ย.–ก.พ.',color:'#5aa89b'}}
const Z={old:{name:'คูเมือง',color:'#bc4621'},ck:{name:'ช้างคลาน',color:'#8a5a9e'},cmu:{name:'มช.',color:'#087568'}}
const M='ม.ค. ก.พ. มี.ค. เม.ย. พ.ค. มิ.ย. ก.ค. ส.ค. ก.ย. ต.ค. พ.ย. ธ.ค.'.split(' ')
const seasonOf=m=>m>=3&&m<=5?'hot':m>=6&&m<=10?'rain':'cool'
const f1=x=>x==null?'–':x.toFixed(1),sg=x=>x==null?'–':(x>0?'+':x<0?'−':'')+Math.abs(x).toFixed(1)
const ss=D.seasons,zs=D.zones
const swing=+(ss.hot.p50-ss.cool.p50).toFixed(1)

// headline + stat cards
$('h-swing').textContent=swing.toFixed(1)+'°C'
$('stats').innerHTML=['hot','rain','cool'].map(k=>'<div class="card stat s-'+k+'"><span>'+S[k].name+' · '+S[k].months+'</span><b>'+f1(ss[k].p50)+'°C</b><small>พื้นผิวกลางเมือง · '+ss[k].n+' ภาพ</small></div>').join('')+
 '<div class="card stat hot"><span>คูเมืองร้อนกว่า มช.</span><div class="pair">'+['cool','hot','rain'].map(k=>'<div class="s-'+k+'">'+S[k].name.replace('ฤดู','')+'<b>'+f1(ss[k].oc)+'°</b></div>').join('')+'</div></div>'

// findings text
$('f1').textContent='มัธยฐานพื้นผิวทั้งเมืองขึ้นจาก '+f1(ss.cool.p50)+'°C ในฤดูหนาวเป็น '+f1(ss.hot.p50)+'°C ในฤดูร้อน (อากาศ '+f1(ss.cool.t2m)+' → '+f1(ss.hot.t2m)+'°C) เมื่อเทียบรายพิกเซล ทุกย่านร้อนขึ้นใกล้เคียงกันราว '+f1(zs.city.swing)+'°C จึงไม่มีย่านใดที่ฤดูร้อนทำให้แย่ลงเป็นพิเศษ'
$('f2').textContent='ความต่างระหว่างพื้นผิวร้อนสุดกับเย็นสุดของเมืองอยู่ราว '+f1(ss.cool.gap)+'–'+f1(ss.hot.gap)+'°C ในหน้าหนาวและหน้าร้อน แต่กว้างถึง '+f1(ss.rain.gap)+'°C ในภาพฤดูฝน และคูเมืองร้อนกว่า มช. '+f1(ss.rain.oc)+'°C เพราะดินและต้นไม้ชุ่มน้ำจึงเย็นลงมาก ขณะที่หลังคาและลานคอนกรีตแห้งเร็วและกลับมาร้อน แม้ในฤดูร้อน วันที่มีฝนตกในสัปดาห์ก่อนภาพ ช่องว่างคูเมือง–มช. ก็ยังกว้างกว่าวันแห้ง ('+D.effects.hot.wet+' เทียบ '+D.effects.hot.dry+'°C)'
$('f3').textContent='ช่วง ก.พ.–เม.ย. มีหมอกควันมาก (ค่า AOD มัธยฐาน '+ss.hot.aod.toFixed(2)+' ในฤดูร้อน เทียบ '+ss.cool.aod.toFixed(2)+' ในฤดูหนาว) วันที่ควันหนา คูเมืองร้อนกว่า มช. '+D.effects.hot.smoky+'°C ส่วนวันฟ้าใสต่างกัน '+D.effects.hot.clean+'°C ควันบังแดดและทำให้ภาพดาวเทียมเห็นความต่างน้อยลง ไม่ได้แปลว่าความร้อนลดลงจริง'
$('f4').textContent='คูเมืองร้อนกว่าค่ากลางเมือง '+sg(zs.old.cool.anom)+' ถึง '+sg(zs.old.rain.anom)+'°C ในทุกฤดู ช้างคลานใกล้ค่ากลาง ('+sg(zs.ck.cool.anom)+' ถึง '+sg(zs.ck.rain.anom)+'°C) และ มช. เย็นกว่าราว '+f1(Math.abs(zs.cmu.hot.anom))+'°C เสมอ ลำดับนี้จึงเป็นผลของโครงสร้างเมือง ไม่ใช่ผลของฤดู'
$('effects').innerHTML=[['หลังฝน (ฝน 7 วัน > 5 มม.)',D.effects.hot.wet,D.effects.hot.wetN],['วันแห้ง',D.effects.hot.dry],['วันควันหนา (AOD > 0.5)',D.effects.hot.smoky,D.effects.hot.smokyN],['วันฟ้าใส',D.effects.hot.clean]].map(([k,v,n])=>'<div><span>'+k+'</span><b>'+v.toFixed(1)+'°C</b>'+(n?'<small>'+n+' ภาพ</small>':'')+'</div>').join('')+'<small class="effects-note">คูเมืองร้อนกว่า มช. · เฉพาะภาพฤดูร้อน</small>'

// ---------- charts ----------
const svg=(w,h,inner)=>'<svg viewBox="0 0 '+w+' '+h+'" role="img">'+inner+'</svg>'
const W=640,H=300,L=40,R=46,T=14,B=34,cw=(W-L-R)/12,X=m=>L+(m-.5)*cw
function bands(){return D.months.map(r=>'<rect x="'+(L+(r.m-1)*cw)+'" y="'+T+'" width="'+cw+'" height="'+(H-T-B)+'" fill="'+S[seasonOf(r.m)].color+'" opacity=".07"/>').join('')+
 D.months.map(r=>'<text x="'+X(r.m)+'" y="'+(H-B+16)+'" text-anchor="middle">'+M[r.m-1]+'</text>').join('')+
 [['ร้อน',4,'hot'],['ฝน',8,'rain'],['หนาว',1.5,'cool'],['หนาว',11.5,'cool']].map(([t,m,k])=>'<text x="'+X(m)+'" y="'+(H-4)+'" text-anchor="middle" class="sl" fill="'+S[k].color+'">'+t+'</text>').join('')}
function line(key,Y,color,dash){
 let d='',prev=false
 for(const r of D.months){const v=r[key];if(v==null||r.n<3){prev=false;continue}d+=(prev?'L':'M')+X(r.m).toFixed(1)+' '+Y(v).toFixed(1);prev=true}
 // bridge May -> Oct across the cloudy months
 const a=D.months[4],b=D.months[9];let bridge=''
 if(a[key]!=null&&b[key]!=null)bridge='<path d="M'+X(5)+' '+Y(a[key])+'L'+X(10)+' '+Y(b[key])+'" stroke="'+color+'" stroke-width="1.5" stroke-dasharray="2 5" fill="none" opacity=".6"/>'
 const pts=D.months.filter(r=>r[key]!=null).map(r=>'<circle cx="'+X(r.m)+'" cy="'+Y(r[key])+'" r="'+(r.n<3?4:3.4)+'" fill="'+(r.n<3?'#fff':color)+'" stroke="'+color+'" stroke-width="1.6"><title>'+M[r.m-1]+' · '+r[key].toFixed(1)+' · '+r.n+' ภาพ</title></circle>').join('')
 return bridge+'<path d="'+d+'" stroke="'+color+'" stroke-width="2.4" fill="none"'+(dash?' stroke-dasharray="6 4"':'')+'/>'+pts
}
{
 const y0=20,y1=60,Y=v=>T+(H-T-B)*(1-(Math.min(y1,Math.max(y0,v))-y0)/(y1-y0))
 const ok=D.months.filter(r=>r.n>=3)
 const band='<path d="M'+ok.map(r=>X(r.m)+' '+Y(r.p90)).join('L')+'L'+ok.slice().reverse().map(r=>X(r.m)+' '+Y(r.p10)).join('L')+'Z" fill="#e8762f" opacity=".13"/>'
 const grid=[20,30,40,50,60].map(v=>'<line x1="'+L+'" x2="'+(W-R)+'" y1="'+Y(v)+'" y2="'+Y(v)+'" stroke="#e1ebea"/><text x="'+(L-6)+'" y="'+(Y(v)+4)+'" text-anchor="end">'+v+'°</text>').join('')
 const counts=D.months.map(r=>'<text x="'+X(r.m)+'" y="'+(T+12)+'" text-anchor="middle" class="'+(r.n<3?'few':'cnt')+'">'+r.n+'</text>').join('')
 $('c-temp').innerHTML=svg(W,H,bands()+grid+band+line('t2m',Y,'#5b7379',true)+line('cmu',Y,Z.cmu.color)+line('ck',Y,Z.ck.color)+line('old',Y,Z.old.color)+counts+'<text x="'+(W-R+6)+'" y="'+(T+12)+'" class="cnt">ภาพ</text>')
}
{
 const y1=12,Y=v=>T+(H-T-B)*(1-v/y1),RY=v=>T+(H-T-B)*(1-Math.min(v,60)/60)
 const grid=[0,3,6,9,12].map(v=>'<line x1="'+L+'" x2="'+(W-R)+'" y1="'+Y(v)+'" y2="'+Y(v)+'" stroke="#e1ebea"/><text x="'+(L-6)+'" y="'+(Y(v)+4)+'" text-anchor="end">'+v+'°</text>').join('')+
  [0,20,40,60].map(v=>'<text x="'+(W-R+6)+'" y="'+(RY(v)+4)+'" class="rain">'+v+'</text>').join('')+'<text x="'+(W-R+6)+'" y="'+(T-2)+'" class="rain">มม.</text>'
 const rain=D.months.map(r=>r.rain7==null?'':'<rect x="'+(X(r.m)+cw*.12)+'" y="'+RY(r.rain7)+'" width="'+cw*.22+'" height="'+(H-B-RY(r.rain7))+'" fill="#4aa3d8" opacity=".55" rx="2"><title>'+M[r.m-1]+' ฝน 7 วัน '+r.rain7+' มม.</title></rect>').join('')
 const bars=D.months.map(r=>r.gap==null?'':'<rect x="'+(X(r.m)-cw*.32)+'" y="'+Y(r.gap)+'" width="'+cw*.42+'" height="'+(H-B-Y(r.gap))+'" rx="3" fill="'+S[seasonOf(r.m)].color+'" opacity="'+(r.n<3?.35:.9)+'"><title>'+M[r.m-1]+' ต่างกัน '+r.gap+'°C · '+r.n+' ภาพ</title></rect><text x="'+(X(r.m)-cw*.11)+'" y="'+(Y(r.gap)-5)+'" text-anchor="middle" class="val">'+r.gap.toFixed(0)+'</text>').join('')
 $('c-gap').innerHTML=svg(W,H,bands()+grid+rain+bars)
}

// ---------- map ----------
const Bx={w:98.9365,s:18.749603448275863,e:99.02470168067227,n:18.8155}
const C=[[Bx.w,Bx.n],[Bx.e,Bx.n],[Bx.e,Bx.s],[Bx.w,Bx.s]]
const abs=u=>new URL(u,location.href).href
const LEG={
 lst:{t:'อุณหภูมิพื้นผิว °C (มัธยฐาน)',g:'linear-gradient(90deg,#2c7bb6,#abd9e9,#fff1c4,#f48038,#8c1630)',k:['≤26','32','38','44','≥50']},
 anom:{t:'ร้อนกว่าค่ากลางเมืองวันเดียวกัน °C',g:'linear-gradient(90deg,#006776,#00a99d,#f6f1e2,#e8762f,#a61e2d)',k:['≤−5','−2.5','0','+2.5','≥+5']},
 swing:{t:'หน้าร้อนร้อนกว่าหน้าหนาว °C',g:'linear-gradient(90deg,#264678,#78aac8,#f6f1e2,#f09646,#961e28)',k:['≤6','7.5','9','10.5','≥12']}}
let season='hot',mode='lst',map=null
function img(){return 'assets/maps/'+(mode==='swing'?'season-swing':'season-'+mode+'-'+season)+'.png'}
function side(){
 const sw=mode==='swing'
 $('side-title').textContent=sw?'ร้อนขึ้นจากหน้าหนาวเท่าไร':S[season].name+' · '+S[season].months
 $('side-text').textContent=sw?'ค่าต่างของอุณหภูมิพื้นผิวมัธยฐานฤดูร้อนลบฤดูหนาว ส่วนใหญ่อยู่ระหว่าง 8–10°C ทั่วเมือง สีส้มคือจุดที่หน้าร้อนร้อนขึ้นมากกว่าเพื่อน มักเป็นพื้นที่โล่งหรือแปลงเกษตรที่แห้งในหน้าร้อน สีน้ำเงินคือผิวน้ำและพื้นที่ต้นไม้หนาแน่นที่เปลี่ยนน้อยกว่า':
  season==='hot'?'แดดแรง ฟ้าเปิด และมีหมอกควันช่วง ก.พ.–เม.ย. พื้นผิวกลางเมืองราว '+f1(zs.city.hot.lst)+'°C อากาศตอนดาวเทียมผ่านราว '+f1(ss.hot.t2m)+'°C':
  season==='rain'?'เมฆมาก ภาพใช้ได้เพียง '+ss.rain.n+' ภาพ ส่วนใหญ่เดือนตุลาคม เป็นวันฟ้าเปิดหลังฝน จึงร้อนกว่าวันฝนทั่วไป แต่เห็นความต่างระหว่างย่านชัดที่สุด':
  'อากาศเย็นและแห้ง ฟ้าใส มีภาพมากที่สุด ('+ss.cool.n+' ภาพ) พื้นผิวกลางเมืองราว '+f1(zs.city.cool.lst)+'°C'
 $('zones').innerHTML=Object.entries(Z).map(([k,z])=>{const v=sw?zs[k].swing:mode==='anom'?zs[k][season].anom:zs[k][season].lst
  return '<div class="zone"><i style="background:'+z.color+'"></i><span>'+z.name+'</span><b>'+(mode==='anom'?sg(v):f1(v))+'°C</b>'+(sw||mode==='anom'?'':'<small>'+sg(zs[k][season].anom)+' จากค่ากลาง</small>')+'</div>'}).join('')
}
function legend(){const l=LEG[mode];$('lg-title').textContent=l.t;$('lg-scale').style.background=l.g;$('lg-ticks').innerHTML=l.k.map(t=>'<small>'+t+'</small>').join('')
 $('lg-note').textContent=season==='rain'&&mode!=='swing'?'ฤดูฝนมีภาพน้อย ('+ss.rain.n+' ภาพ) ค่าจึงไม่แน่นอนเท่าฤดูอื่น':''}
function update(){
 document.querySelectorAll('#seasons button').forEach(b=>{b.classList.toggle('on',b.dataset.s===season&&mode!=='swing');b.disabled=mode==='swing';b.setAttribute('aria-selected',b.dataset.s===season)})
 legend();side()
 if(map&&map.getSource('heat'))map.getSource('heat').updateImage({url:abs(img()),coordinates:C})
}
document.querySelectorAll('#seasons button').forEach(b=>b.onclick=()=>{season=b.dataset.s;update()})
$('mode').onchange=e=>{mode=e.target.value;update()}
$('opacity').oninput=e=>map&&map.setPaintProperty('heat','raster-opacity',e.target.value/100)
update()
if(window.maplibregl&&(!maplibregl.supported||maplibregl.supported({failIfMajorPerformanceCaveat:false}))){
 map=new maplibregl.Map({container:'map',style:{version:8,sources:{},layers:[{id:'bg',type:'background',paint:{'background-color':'#e5ecea'}}]},
  bounds:[[Bx.w,Bx.s],[Bx.e,Bx.n]],fitBoundsOptions:{padding:10},maxBounds:[[Bx.w-.03,Bx.s-.025],[Bx.e+.03,Bx.n+.025]],dragRotate:false,pitchWithRotate:false,
  attributionControl:{compact:true,customAttribution:'Landsat 8/9 (USGS) · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>'}})
 map.touchZoomRotate.disableRotation()
 map.addControl(new maplibregl.NavigationControl({showCompass:false}),'top-right')
 map.on('load',()=>{
  map.addSource('base',{type:'image',url:abs('data/wide-cache/landsat-2025-truecolor.jpg'),coordinates:C})
  map.addLayer({id:'base',type:'raster',source:'base'})
  map.addSource('heat',{type:'image',url:abs(img()),coordinates:C})
  map.addLayer({id:'heat',type:'raster',source:'heat',paint:{'raster-opacity':.85,'raster-fade-duration':0}})
  // main roads and water from the same OpenStreetMap tiles as the main map (data/heat3d/roads, scripts/roads.py)
  map.addSource('roads',{type:'vector',tiles:[abs('data/heat3d/roads/')+'{z}/{x}/{y}.pbf'],minzoom:11,maxzoom:15,bounds:[98.9245,18.7396,99.0397,18.8255]})
  map.addLayer({id:'water',type:'fill',source:'roads','source-layer':'w',paint:{'fill-color':'#3589a4','fill-opacity':.55}})
  map.addLayer({id:'water-line',type:'line',source:'roads','source-layer':'l',filter:['<=',['get','c'],1],paint:{'line-color':'#3589a4','line-opacity':.8,'line-width':['interpolate',['linear'],['zoom'],12,1,16,4]}})
  map.addLayer({id:'roads',type:'line',source:'roads','source-layer':'r',filter:['<=',['get','c'],3],layout:{'line-cap':'round','line-join':'round'},
   paint:{'line-color':'#ffffff','line-opacity':.8,'line-width':['interpolate',['exponential',1.5],['zoom'],12,['match',['get','c'],0,2,1,1.7,1.2],16,['match',['get','c'],0,9,1,8,5]]}})
  theme()
  const rect=(w,s,e,n)=>[[w,s],[e,s],[e,n],[w,n],[w,s]]
  const zf=[['old',rect(98.9801,18.781,98.9944,18.7964)],['cmu',[[98.939,18.799],[98.9418,18.7902],[98.9638,18.7894],[98.9682,18.798],[98.9636,18.8082],[98.9525,18.813],[98.943,18.8096],[98.939,18.799]]],['ck',rect(98.994,18.754,99.006,18.789)]]
  map.addSource('zones',{type:'geojson',data:{type:'FeatureCollection',features:zf.map(([k,c])=>({type:'Feature',properties:{c:Z[k].color},geometry:{type:'LineString',coordinates:c}}))}})
  map.addLayer({id:'zones',type:'line',source:'zones',paint:{'line-color':['get','c'],'line-width':2.4,'line-dasharray':[3,2]}})
  for(const [k,lng,lat] of [['old',98.9873,18.7975],['cmu',98.9525,18.806],['ck',99.0,18.7905]]){
   const el=Object.assign(document.createElement('div'),{className:'zlabel',textContent:Z[k].name});el.style.setProperty('--c',Z[k].color)
   new maplibregl.Marker({element:el,anchor:'bottom'}).setLngLat([lng,lat]).addTo(map)}
  if(innerWidth<900)document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show')
 })
  // dark mode (assets/theme.js fires cm:theme): darker background and satellite base, softer roads
  function theme(){if(!map.getLayer('roads'))return;const d=document.documentElement.classList.contains('dark'),P=(i,k,v)=>map.setPaintProperty(i,k,v)
   P('bg','background-color',d?'#0e1d22':'#e5ecea');P('base','raster-brightness-max',d?.62:1);P('roads','line-color',d?'#d6e2e4':'#ffffff');P('roads','line-opacity',d?.6:.8)
   for(const [i,k] of [['water','fill-color'],['water-line','line-color']])P(i,k,d?'#1f6c84':'#3589a4')}
  document.addEventListener('cm:theme',theme)
}else $('map').innerHTML='<p style="padding:20px">เบราว์เซอร์นี้แสดงแผนที่ไม่ได้ (ต้องเปิด WebGL)</p>'
}
