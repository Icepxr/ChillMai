// CHILLMAI real-time mode of the main map (first mode button "เรียลไทม์", or index.html#live). Claude, Dec 2026.
// Uses the main map from explore.js (map, ground fader, grid, popup, tapMark ...). Exposes window.LIVE.
// Live sources (free, no key, fetched by the visitor's browser):
//  - Open-Meteo forecast API, 9 points around the study area, hourly for today (air temp, feels-like, humidity,
//    model surface temperature = soil 0 cm, cloud cover, wind 10 m + gusts, shortwave radiation, UV). Refreshed every 10 min.
//  - NASA GIBS: Himawari-9 clouds every 10 min (visible band by day, clean IR at night) and the daily
//    NOAA-20 VIIRS land surface temperature (~13:30, 1 km), decoded from its colour map.
//  - Chiang Mai airport weather station VTCC (same airport as TMD station 48327), every 30 min via the Iowa Environmental Mesonet:
//    corrects the model air temperature, which runs 1-2 C too cool here.
// City surface temperature = corrected air temperature - 0.7 + 10.3 x sun (kW/m2). Fitted and checked on ~2,900 clear-sky satellite
//    medians Nov 2022 - Dec 2026 (MODIS, VIIRS, Landsat, ECOSTRESS; mean error in 2026: day 2.2 C, night 1.5 C; the model's own
//    ground temperature used before: 3.7 / 2.1 C). Method and scripts: scripts/accuracy/README.md in the project folder.
// Street-level pattern = Landsat day pattern (grid.json) x recent sun + ECOSTRESS night pattern (night.json) as the sun fades.
// Local wind = model wind x an urban roughness factor from building cover / height / water (grid.json): a visual estimate.
// Cloud opacity is inferred from Himawari imagery. Shadows are illustrative.
(()=>{
const ABS=[16,'#0b4f6c',22,'#00a99d',28,'#f6f1e2',34,'#f2b14c',40,'#e8762f',46,'#a61e2d',52,'#5a1030']
window.ABS=ABS // heatscout.js colours field points on this scale
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
const TZ=7,LAT=18.79,LON=98.98 // Asia/Bangkok, no daylight saving
const nowHour=()=>((Date.now()/36e5+TZ)%24+24)%24
const todayLocal=()=>new Date(Date.now()+TZ*36e5).toISOString().slice(0,10)
const hhmm=h=>{h=((h%24)+24)%24;const m=Math.round(h*60);return String(Math.floor(m/60)%24).padStart(2,'0')+':'+String(m%60).padStart(2,'0')}
const svgI=n=>lucide.createElement(lucide.icons[n]).outerHTML
const DIRS=['เหนือ','ตะวันออกเฉียงเหนือ','ตะวันออก','ตะวันออกเฉียงใต้','ใต้','ตะวันตกเฉียงใต้','ตะวันตก','ตะวันตกเฉียงเหนือ']
const dirName=d=>DIRS[Math.round(((d%360)+360)%360/45)%8]
const TH_M=['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.']
const thDate=s=>{if(!s)return '';const [y,m,d]=s.split('-').map(Number);return d+' '+TH_M[m-1]+' '+(y+543)}
const L={on:false}
window.LIVE=L

// ---------- Open-Meteo ----------
const PTS=[];for(const lat of [18.81,18.782,18.755])for(const lon of [98.945,98.98,99.015])PTS.push([lat,lon])
const HV=['temperature_2m','apparent_temperature','relative_humidity_2m','cloud_cover','wind_speed_10m','wind_direction_10m','wind_gusts_10m','shortwave_radiation','uv_index']
const OMURL='https://api.open-meteo.com/v1/forecast?latitude='+PTS.map(p=>p[0]).join(',')+'&longitude='+PTS.map(p=>p[1]).join(',')+
 '&hourly='+HV.join(',')+'&current=is_day&wind_speed_unit=ms&timezone=Asia%2FBangkok&forecast_days=1'
let OM=null,omAt=0,omFail=0
// ---------- airport station: corrects the model air temperature ----------
const STURL='https://mesonet.agron.iastate.edu/api/1/obhistory.json?station=VTCC&network=TH__ASOS&date='
// mean station - model difference by local hour, 2023-2026: used for hours the station has not reached yet
const HBIAS=[.9,.8,.7,.7,.7,.7,.6,.4,.3,.3,.3,.5,.8,1.1,1.4,1.5,1.7,2,2.2,1.4,1,1.1,1.1,1,.9]
let OBS=[],obsDate='' // [hour, air C]
async function loadObs(){
 const day=todayLocal()
 try{
  const r=await fetch(STURL+day,{cache:'no-store',signal:AbortSignal.timeout?.(12000)});if(!r.ok)throw Error('HTTP '+r.status)
  const d=await r.json(),o=[]
  for(const x of d.data||[]){const m=/T(\d\d):(\d\d)/.exec(x.local_valid||''),c=(x.tmpf-32)/1.8
   if(m&&x.local_valid.startsWith(day)&&x.tmpf!=null&&c>0&&c<50)o.push([+m[1]+m[2]/60,c])}
  OBS=o.sort((a,b)=>a[0]-b[0]);obsDate=day
 }catch(e){console.warn('station',e.message);if(obsDate!==day)OBS=[]}
}
const hbias=h=>at(HBIAS,h)
// degrees to add to the model air temperature at hour h
function airFix(h){
 if(!OM||!OBS.length||obsDate!==OM.date)return hbias(h)
 // departure from the usual difference, averaged over the reports within 45 min (reports are whole degrees)
 const dep=q=>{const v=OBS.filter(o=>Math.abs(o[0]-q)<.76).map(o=>o[1]-mean(OM.pts.map(p=>at(p.t,o[0])))-hbias(o[0]));return v.length?mean(v):null}
 const last=OBS[OBS.length-1][0]
 if(h<=last){const v=dep(h);return hbias(h)+(v??0)}
 return hbias(h)+(dep(last)??0)*Math.exp(-(h-last)/3) // the departure fades with a 3 h time scale (best fit on 2026 data)
}
async function loadOM(){
 try{
  const r=await fetch(OMURL,{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status)
  let d=await r.json();if(!Array.isArray(d))d=[d]
  const pts=d.map(x=>{const h=x.hourly,ws=h.wind_speed_10m,wd=h.wind_direction_10m
   const vec=f=>ws.map((s,k)=>s==null||wd[k]==null?null:-s*f(wd[k]*Math.PI/180))
   return{t:h.temperature_2m,feel:h.apparent_temperature,rh:h.relative_humidity_2m,cc:h.cloud_cover,
    sw:h.shortwave_radiation,uv:h.uv_index,gust:h.wind_gusts_10m||ws,ws,u:vec(Math.sin),v:vec(Math.cos)}})
  OM={pts,date:(d[0].hourly.time[0]||'').slice(0,10),isDay:d[0].current?.is_day};omAt=Date.now();omFail=0
  return true
 }catch(e){omFail++;console.warn('open-meteo',e.message);return false}
}
function at(a,h){if(!a)return null;const i=clamp(Math.floor(h),0,a.length-1),j=Math.min(a.length-1,i+1),f=h-i,x=a[i],y=a[j]
 return x==null?y:y==null?x:x+(y-x)*f}
const mean=a=>{const b=a.filter(v=>v!=null);return b.length?b.reduce((s,v)=>s+v,0)/b.length:null}
function cityAt(h){
 if(!OM)return null
 const P=OM.pts,c=k=>mean(P.map(p=>at(p[k],h)))
 const u=c('u'),v=c('v'),ws=u==null?null:Math.hypot(u,v)
 const fix=airFix(h),t0=c('t'),f0=c('feel'),t=t0==null?null:t0+fix,sw=Math.max(0,c('sw')||0)
 // the street pattern follows the sun of the last two hours; the night pattern takes over as it fades
 const s2=[0,.5,1,1.5,2].reduce((s,b)=>s+Math.max(0,mean(P.map(p=>at(p.sw,Math.max(0,h-b))))||0),0)/5,k=clamp(.9*s2/1000,0,1),n=1-.85*Math.min(1,k/.8)
 return{h,t,feel:f0==null?null:f0+fix,rh:c('rh'),ts:t==null?null:t-.7+10.3*sw/1000,k,n,cc:c('cc'),sw,uv:c('uv'),gust:c('gust'),speed:c('ws'),u,v,ws,
  wd:ws==null?null:(Math.atan2(-u,-v)*180/Math.PI+360)%360,pts:P.map(p=>({u:at(p.u,h),v:at(p.v,h)}))}
}
// error range that held for 80% of the satellite checks: city median, and one spot on the map
const errOf=c=>{const d=clamp(c.sw/300,0,1);return{city:2.5+d,spot:3+2*d}}

// ---------- sun position (NOAA approximation) -> light and cloud shadows ----------
function sunAt(h){
 const [y,m,d]=(OM?.date||todayLocal()).split('-').map(Number),ms=Date.UTC(y,m-1,d)+(h-TZ)*36e5
 const n=ms/864e5-10957.5,r=Math.PI/180,g=(357.529+.98560028*n)*r,q=280.459+.98564736*n
 const lam=(q+1.915*Math.sin(g)+.02*Math.sin(2*g))*r,eps=(23.439-.00000036*n)*r
 const ra=Math.atan2(Math.cos(eps)*Math.sin(lam),Math.cos(lam)),dec=Math.asin(Math.sin(eps)*Math.sin(lam))
 const gmst=((18.697374558+24.06570982441908*n)%24+24)%24,H=(gmst*15+LON)*r-ra,la=LAT*r
 const el=Math.asin(Math.sin(la)*Math.sin(dec)+Math.cos(la)*Math.cos(dec)*Math.cos(H))
 const az=Math.atan2(-Math.sin(H),Math.tan(dec)*Math.cos(la)-Math.sin(la)*Math.cos(H))
 return{el:el/r,az:(az/r+360)%360}
}
let lightKey=''
function light(h){
 const s=sunAt(h),day=s.el>0,key=Math.round(s.az)+'/'+Math.round(s.el)
 if(key!==lightKey){lightKey=key
  map.setLight({anchor:'map',position:[1.5,day?s.az:200,day?clamp(90-s.el,0,88):60],color:day?(s.el<12?'#ffd9a8':'#fffaf0'):'#a9bde0',intensity:day?.42:.22})}
 return s
}

// ---------- grid helpers: day and night heat patterns, roughness ----------
let NIGHT=null,NIGHTN='',ANOM=null,ROUGH=null
const nightReady=fetch('data/heat3d/night.json').then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json()}).catch(e=>{console.warn('night',e.message);return null})
const prep=Promise.all([gridReady,nightReady]).then(([g,ng])=>{if(!g)return
 const {w,h}=g,n=w*h
 if(ng&&ng.w===w&&ng.h===h){NIGHTN=ng.scenes;NIGHT=Float32Array.from(ng.n20,v=>v/20);City.night?.((lat,lon)=>{const i=cell(lat,lon);return i<0?0:NIGHT[i]})}
 else NIGHT=new Float32Array(n)
 ANOM=new Float32Array(n);const r0=new Float32Array(n)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x
  const a=g.anom10[i];ANOM[i]=a==null?NaN:a/10
  // wind near the ground: dense and tall buildings slow it, open water speeds it up (simple roughness factor)
  r0[i]=clamp(1-.0065*(g.bld100[i]||0)-.007*(g.h10[i]||0)/10+.18*(g.water[i]||0)-(g.ndvi100[i]>55?.06:0),.35,1.18)
 }
 // smooth over ~150 m so streaks change speed gradually
 ROUGH=new Float32Array(n);const R=5
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let s=0,c=0;for(let yy=Math.max(0,y-R);yy<=Math.min(h-1,y+R);yy++)for(let xx=Math.max(0,x-R);xx<=Math.min(w-1,x+R);xx+=2){s+=r0[yy*w+xx];c++}ROUGH[y*w+x]=s/c}
})
const cell=(lat,lon)=>{if(!grid)return -1;const x=Math.floor((lon-grid.west)/(grid.east-grid.west)*grid.w),y=Math.floor((grid.north-lat)/(grid.north-grid.south)*grid.h)
 return x<0||y<0||x>=grid.w||y>=grid.h?-1:y*grid.w+x}
const roughAt=(lat,lon)=>{const i=cell(lat,lon);return i<0||!ROUGH?1:ROUGH[i]}

// ---------- ground estimate ----------
const LUT=(()=>{const st=[];for(let i=0;i<ABS.length;i+=2){const c=ABS[i+1];st.push([ABS[i],[1,3,5].map(k=>parseInt(c.slice(k,k+2),16))])}
 const out=new Uint8Array(501*3)
 for(let q=0;q<=500;q++){const v=clamp(10+q/10,st[0][0],st[st.length-1][0]);let i=0;while(i<st.length-2&&v>st[i+1][0])i++
  const [a,c1]=st[i],[b,c2]=st[i+1],t=(v-a)/(b-a);for(let k=0;k<3;k++)out[q*3+k]=Math.round(c1[k]+(c2[k]-c1[k])*t)}
 return out})()
const colorOf=v=>{const q=clamp(Math.round((v-10)*10),0,500)*3;return 'rgb('+LUT[q]+','+LUT[q+1]+','+LUT[q+2]+')'}
const cv=document.createElement('canvas'),cx=cv.getContext('2d')
let lastStats=null
function estimate(c,paint=true){
 if(!grid||!ANOM||!c||c.ts==null)return null
 const {w,h}=grid,n=w*h,k=c.k,kn=c.n,base=c.ts
 if(paint&&cv.width!==w){cv.width=w;cv.height=h}
 const img=paint?cx.createImageData(w,h):null,d=img?img.data:null,vals=new Float32Array(n);let m=0
 for(let i=0;i<n;i++){
  const a=ANOM[i];if(a!==a)continue
  const v=base+k*a+kn*NIGHT[i];vals[m++]=v
  if(!d)continue
  const q=clamp(Math.round((v-10)*10),0,500)*3;d[i*4]=LUT[q];d[i*4+1]=LUT[q+1];d[i*4+2]=LUT[q+2];d[i*4+3]=255
 }
 if(img)cx.putImageData(img,0,0)
 const s=vals.subarray(0,m).sort(),st={med:s[m>>1],hot:s[Math.floor(m*.98)],cool:s[Math.floor(m*.02)],k}
 if(paint)lastStats=st
 return st
}
function estAt(lat,lon,c){
 const i=cell(lat,lon);if(i<0||!ANOM||!c||c.ts==null)return null
 const a=ANOM[i],d=(a===a?c.k*a:0)+c.n*NIGHT[i];return{v:c.ts+d,anom:d,base:c.ts,i}
}

// ---------- map layers (added once, hidden until live mode) ----------
const BLANK=(()=>{const c=document.createElement('canvas');c.width=c.height=1;return c.toDataURL()})()
function addLayers(){
 if(map.getSource('sat'))return
 map.addSource('sat',{type:'image',url:BLANK,coordinates:CORNERS})
 map.addSource('cshade',{type:'image',url:BLANK,coordinates:CORNERS})
 map.addSource('clouds',{type:'image',url:BLANK,coordinates:CORNERS})
 map.addLayer({id:'sat',type:'raster',source:'sat',paint:{'raster-opacity':0,'raster-opacity-transition':{duration:reduce?0:700,delay:0},'raster-fade-duration':0,'raster-resampling':'nearest'}},'outline')
 map.addLayer({id:'cshade',type:'raster',source:'cshade',paint:{'raster-opacity':0,'raster-opacity-transition':{duration:reduce?0:900,delay:0},'raster-fade-duration':0,'raster-resampling':'linear'}},'focus-fill')
 map.addLayer({id:'clouds',type:'raster',source:'clouds',paint:{
  'raster-opacity':0,'raster-fade-duration':0,'raster-opacity-transition':{duration:reduce?0:420,delay:0}}})
}
function onReady(){
 addLayers()
 // Follow the selected tab so an early mode switch wins over the default.
 if(document.querySelector('.modes .lv-mode.on'))L.enter()
}
// the map can finish loading before this script has run (small inline style): then start right away
ready?setTimeout(onReady):document.addEventListener('cm:ready',onReady,{once:true})
addEventListener('hashchange',()=>{if(location.hash==='#live'&&!L.on)document.querySelector('.modes .lv-mode')?.click()})

// ---------- state + drawing ----------
let hour=nowHour(),follow=true,playing=0,dragging=false,lastGround=0,lastBld=0,pendT=0,cur=null
const slider=$('hour')
L.setHour=h=>{follow=false;stopPlay();setHour(h)};Object.defineProperty(L,'hour',{get:()=>hour})
function setHour(h,{from='code'}={}){hour=clamp(h,0,23.99);if(from!=='slider')slider.value=hour;draw(false)}
const busy=()=>!!(playing||dragging)
function draw(force){
 if(!L.on)return
 cur=cityAt(hour)
 if(ready&&cur){
  const t=performance.now()
  if(force||!busy()||t-lastGround>110){lastGround=t;paintGround(cur)}
  if(force||!busy()||t-lastBld>1200){lastBld=t;paintBuildings(cur);if(!busy())plot()} // each building recolour re-reads every tile: rarely while playing
  clearTimeout(pendT);if(busy())pendT=setTimeout(()=>{paintGround(cur);paintBuildings(cur);card(cur);plot()},300)
  wind.target(cur);light(hour);if(isReal())REAL.follow(hour)
 }
 cloudShow();card(cur);clock();chartCursor();hot(cur)
 if(!busy())refreshTap()
}
let firstGround=true
function paintGround(c){
 const s=estimate(c);if(!s)return
 const url=cv.toDataURL()
 if(firstGround){firstGround=false;ground.go(url)}else ground.now(url)
}
let bldKey=''
function paintBuildings(c){
 if(!c||c.ts==null)return
 const q=busy()?2:10,k=Math.round(c.k*q*2)/(q*2),m=Math.round(c.ts*q)/q,n=1-.85*Math.min(1,k/.8),key=k+'/'+m // coarser steps while playing or dragging
 if(key===bldKey)return // re-colouring all buildings is the costly step: skip when nothing visible changed
 bldKey=key
 City.live(m,k,ABS,busy()||reduce?0:600,n)
}

// ---------- now card ----------
const shown={}
function num(el,to){
 const k=el.dataset.k,d=+(el.dataset.d||0)
 if(to==null||!Number.isFinite(to)){el.textContent='–';shown[k]=null;return}
 const from=shown[k];shown[k]=to
 if(from==null||reduce||busy()){el.textContent=to.toFixed(d);return}
 const t0=performance.now(),tick=()=>{const x=Math.min(1,(performance.now()-t0)/500),v=from+(to-from)*ease(x);el.textContent=v.toFixed(d);if(x<1&&shown[k]===to)requestAnimationFrame(tick)};tick()
}
let arrowDeg=null
function card(c){
 if(!c){$('now-when').textContent=omFail?'โหลดข้อมูลสดไม่ได้ จะลองใหม่อัตโนมัติ':'กำลังโหลดข้อมูลสด…';return}
 const st=ready&&lastStats?lastStats:estimate(c,false)
 const v={ts:st?.med,tmax:st?.hot,tmin:st?.cool,t:c.t,feel:c.feel,rh:c.rh,uv:c.uv,ws:c.ws,cc:c.cc,sw:c.sw}
 $('now').querySelectorAll('[data-k]').forEach(el=>num(el,v[el.dataset.k]))
 $('lv-dir').textContent=c.wd==null?'–':dirName(c.wd)
 if(c.wd!=null){let to=c.wd+180;if(arrowDeg!=null){while(to-arrowDeg>180)to-=360;while(arrowDeg-to>180)to+=360}arrowDeg=to;$('lv-arrow').style.transform='rotate('+to+'deg)'}
 const n=nowHour(),isNow=Math.abs(hour-n)<.25
 $('now-title').textContent=isNow?'ตอนนี้':hour<n?'วันนี้ ย้อนหลัง':'วันนี้ พยากรณ์'
 $('now-when').textContent=hhmm(hour)+' น.'+(st?' · คลาดเคลื่อนราว ±'+errOf(c).city.toFixed(1)+'°':'')
 $('lv-sum').textContent=hhmm(hour)+' · พื้นผิว '+(st?st.med.toFixed(0):'–')+'° · ลม '+(c.ws==null?'–':c.ws.toFixed(1))
}
function clock(){
 const n=nowHour()
 $('clock').textContent=hhmm(hour)
 $('nowmark').style.left=(n/24*100)+'%'
 $('lnow').classList.toggle('on',follow)
 $('lv-foot').textContent=OM?('วันนี้ '+thDate(OM.date)+' · '+(Math.abs(hour-n)<.25?'ค่าปัจจุบัน':hour<n?'ค่าวิเคราะห์ย้อนหลัง':'ค่าพยากรณ์')+' · Open-Meteo · '+(OBS.length&&obsDate===OM.date?'สถานีสนามบิน '+hhmm(OBS[OBS.length-1][0])+' น.':'สถานีสนามบิน (ไม่มีข้อมูลวันนี้)')+' · Himawari · VIIRS'):'กำลังโหลดข้อมูลสด…'
}

// ---------- day chart ----------
const CW=360,CH=150,PL=28,PR=8,PT=12,PB=22
let yr=null
function chartData(){
 if(!OM)return
 const c=[...Array(24).keys()].map(h=>cityAt(h)),S=c.map(x=>x.ts),A=c.map(x=>x.t),R=c.map(x=>x.sw)
 const all=[...S,...A].filter(v=>v!=null);if(!all.length)return
 const lo=Math.floor(Math.min(...all)/2)*2-2,hi=Math.ceil(Math.max(...all)/2)*2+2;yr=[lo,hi]
 const X=h=>PL+h/24*(CW-PL-PR),Y=v=>PT+(1-(v-lo)/(hi-lo))*(CH-PT-PB)
 const line=a=>a.map((v,h)=>v==null?'':(h&&a[h-1]!=null?'L':'M')+X(h).toFixed(1)+' '+Y(v).toFixed(1)).join('')
 const rmax=Math.max(900,...R)
 const area='M'+X(0)+' '+(CH-PB)+R.map((v,h)=>'L'+X(h).toFixed(1)+' '+(CH-PB-(v/rmax)*(CH-PT-PB)*.55).toFixed(1)).join('')+'L'+X(23)+' '+(CH-PB)+'Z'
 let ticks='';for(let v=lo;v<=hi;v+=hi-lo>16?4:2)ticks+='<line x1="'+PL+'" x2="'+(CW-PR)+'" y1="'+Y(v)+'" y2="'+Y(v)+'"/><text x="'+(PL-4)+'" y="'+(Y(v)+3)+'" text-anchor="end">'+v+'</text>'
 for(const h of [0,6,12,18])ticks+='<text x="'+X(h)+'" y="'+(CH-6)+'" text-anchor="middle">'+String(h).padStart(2,'0')+':00</text>'
 const sv=S.filter(v=>v!=null),iS=S.indexOf(Math.max(...sv)),tMax=Math.max(...A),iA=A.indexOf(tMax)
 $('chart').innerHTML='<svg viewBox="0 0 '+CW+' '+CH+'" role="img" aria-label="อุณหภูมิรายชั่วโมงวันนี้"><g class="ax">'+ticks+'</g><path class="ar" d="'+area+'"/><path class="la" d="'+line(A)+'"/><path class="ls" d="'+line(S)+'"/>'+
  '<line class="nowl" y1="'+PT+'" y2="'+(CH-PB)+'"/><g id="cur"><line y1="'+PT+'" y2="'+(CH-PB)+'"/><circle class="cs" r="4"/><circle class="ca" r="3.5"/></g>'+
  '<g class="pk"><circle cx="'+X(iS)+'" cy="'+Y(S[iS])+'" r="3"/><text x="'+X(iS)+'" y="'+(Y(S[iS])-7)+'" text-anchor="middle">'+S[iS].toFixed(0)+'°</text></g></svg>'
 const sunny=c.filter(x=>x.sw>50).length
 $('lv-story').innerHTML='วันนี้พื้นผิวในเมืองร้อนสุดราว <b>'+S[iS].toFixed(0)+'°C</b> ช่วง '+String(iS).padStart(2,'0')+':00 น. (จุดร้อนสุดอาจสูงกว่านั้น) อากาศสูงสุด <b>'+tMax.toFixed(0)+'°C</b> ราว '+String(iA).padStart(2,'0')+':00 น. '+(sunny?'มีแดดราว '+sunny+' ชั่วโมง':'ไม่มีแดดแรง')+' · เมฆเฉลี่ยทั้งวัน '+mean(c.map(x=>x.cc)).toFixed(0)+'%'
 chartCursor()
}
function chartCursor(){
 const g=document.getElementById('cur');if(!g||!yr||!cur)return
 const X=h=>PL+h/24*(CW-PL-PR),Y=v=>PT+(1-(v-yr[0])/(yr[1]-yr[0]))*(CH-PT-PB)
 g.setAttribute('transform','translate('+X(hour).toFixed(1)+' 0)')
 if(cur.ts!=null)g.querySelector('.cs').setAttribute('cy',Y(cur.ts));if(cur.t!=null)g.querySelector('.ca').setAttribute('cy',Y(cur.t))
 const nl=document.querySelector('#chart .nowl');if(nl){const x=X(nowHour());nl.setAttribute('x1',x);nl.setAttribute('x2',x)}
}
function chartPick(e){const r=$('chart').getBoundingClientRect(),x=(e.clientX-r.left)/r.width*CW;stopPlay();follow=false;setHour((x-PL)/(CW-PL-PR)*24)}
$('chart').addEventListener('pointerdown',e=>{dragging=true;chartPick(e);const mv=ev=>chartPick(ev)
 addEventListener('pointermove',mv);addEventListener('pointerup',()=>{removeEventListener('pointermove',mv);dragging=false;draw(true)},{once:true})})

// ---------- hottest places at the chosen hour ----------
const hotTop=[...places].filter(p=>p[7]!=null)
let hotKey=''
function hot(c){
 const el=$('hotlist');if(!c||!ANOM||c.ts==null)return
 const list=hotTop.map(p=>{const e=estAt(p[2],p[3],c);return[p,e?.v,e?.anom]}).filter(x=>x[1]!=null).sort((a,b)=>b[1]-a[1]).slice(0,6)
 const dark=c.k<.05,key=dark+list.map(x=>x[0][4]).join()
 if(hotKey!==key){hotKey=key
  el.innerHTML=(dark?'<p class="lv-night">'+svgI('Moon')+'<span>กลางคืนแต่ละจุดต่างกันเพียงราว 1–2°C (รูปแบบจากดาวเทียม ECOSTRESS '+NIGHTN+' ภาพ) ลำดับจึงเป็นแนวโน้ม ไม่ใช่ค่าวัด</span></p>':'')+list.map(([p],i)=>'<button data-i="'+i+'"><i class="hb"></i><span>'+escapeName(p[0])+'<small></small></span><b></b></button>').join('')
  el.querySelectorAll('button').forEach(b=>b.onclick=()=>L.place(list[+b.dataset.i][0]))}
 el.querySelectorAll('button').forEach((b,i)=>{const v=list[i][1];b.querySelector('b').textContent=v.toFixed(1)+'°C';b.querySelector('small').textContent='ร้อนกว่าค่ากลางเมือง +'+list[i][2].toFixed(1)+'°C ในเวลานี้';b.querySelector('.hb').style.background=colorOf(v)})
}

// ---------- tap: heat, wind and cloud at one point ----------
let tapLL=null
function windAt(lat,lon,c){
 let su=0,sv=0,sw=0;for(let k=0;k<9;k++){const p=c.pts[k];if(p.u==null)continue;const dx=(lon-PTS[k][1])*105.4,dy=(lat-PTS[k][0])*110.7,w=1/(dx*dx+dy*dy+.25);su+=w*p.u;sv+=w*p.v;sw+=w}
 if(!sw)return null
 const r=roughAt(lat,lon),u=su/sw*r,v=sv/sw*r,s=Math.hypot(u,v),gf=c.gust&&c.speed?c.gust/Math.max(.3,c.speed):1.6
 return{s,r,d:(Math.atan2(-u,-v)*180/Math.PI+360)%360,gust:s*Math.max(1,gf)*(1.15-.15*r)}
}
function tapHTML(ll){
 const heading=ll.heading
 const c=cur,e=estAt(ll.lat,ll.lng,c)
 if(!e)return heading?heading+'<small>'+(omFail?'โหลดข้อมูลอากาศไม่ได้':c?(cell(ll.lat,ll.lng)<0?'อยู่นอกกรอบข้อมูลดาวเทียม จึงยังไม่มีค่าความร้อน':'ไม่มีข้อมูลจุดนี้'):'กำลังโหลดข้อมูล…')+'</small>':null
 const w=windAt(ll.lat,ll.lng,c),cl=cloudAt(ll.lat,ll.lng),sv=satAt(ll.lat,ll.lng)
 const wnote=!w?'':w.r<.7?'อ่อนลงเพราะอาคารหนาแน่น':w.r>1.05?'แรงขึ้นเพราะพื้นที่โล่ง/ผิวน้ำ':'ใกล้เคียงลมของเมือง'
 const rn=window.roadNear?.(map.project(ll))
 return heading+'<div class="tp-head"><small>'+(rn?rn+' · ':'')+hhmm(hour)+' น. · ค่าประมาณ ไม่ใช่ค่าวัด</small><b class="tp-num" style="color:'+(e.v>=34?'#b4471c':e.v<=24?'var(--cm-teal-deep)':'var(--cm-ink)')+'">'+e.v.toFixed(1)+'°C</b><span>อุณหภูมิพื้นผิวโดยประมาณ · คลาดเคลื่อนราว ±'+errOf(c).spot.toFixed(0)+'°</span></div>'+
  '<div class="tp-grid"><div><small>ค่ากลางเมือง</small><b>'+e.base.toFixed(1)+'°C</b></div><div><small>จุดนี้ต่างจากเมือง</small><b>'+(e.anom==null?'–':(e.anom>0?'+':'')+e.anom.toFixed(1)+'°C')+'</b></div>'+
  (w?'<div class="tp-wide"><small>ลมที่จุดนี้</small><b><svg viewBox="-12 -12 24 24" aria-hidden="true"><path style="transform:rotate('+(w.d+180).toFixed(0)+'deg)" d="M0 -8L4.5 1H1.3V8H-1.3V1H-4.5Z"/></svg>'+w.s.toFixed(1)+' ม./วิ</b><em>จาก'+dirName(w.d)+' · กระโชก ~'+w.gust.toFixed(1)+' · '+wnote+'</em></div>':'')+
  '<div class="tp-wide"><small>สัญญาณเมฆโดยประมาณ</small><b>'+(cl==null?'–':cl<.15?'น้อย':cl<.5?'บางส่วน':'มาก')+'</b><em>'+(cl==null?(nearNow()?'ไม่มีภาพที่ใช้ได้':'แสดงเฉพาะเวลาปัจจุบัน'):'Himawari '+hhmm((CL.time/36e5+TZ)%24)+' น. · ~'+(CL.day?'1':'2')+' กม.')+'</em></div>'+
  (sv?'<div class="tp-wide"><small>VIIRS วัดจริง '+sv.label+' (ช่อง 1 กม.)</small><b>'+sv.v.toFixed(1)+'°C</b></div>':'')+'</div>'
}
L.tap=e=>{
 if(map.getLayer('hs-pt')&&map.queryRenderedFeatures(e.point,{layers:['hs-pt']}).length){tapMark.remove();return}
 tapAt(e.lngLat)
}
function tapAt({lng,lat},place){
 const ll={lng,lat,heading:placeHeading(lat,lng,place)}
 const h=tapHTML(ll)
 if(!h){popup.remove();return}
 tapLL=ll
 tapMark.setLngLat(ll).addTo(map)
 popup.setLngLat(ll).setHTML(h).addTo(map)
}
const refreshTap=()=>{if(L.on&&popup.isOpen()&&tapLL){const h=tapHTML(tapLL);if(h)popup.setHTML(h)}}
L.place=p=>{
 // Reserve space above the selected pin for the live observations.
 map.easeTo({center:[p[3],p[2]],offset:[0,map.getContainer().clientHeight*.19],zoom:outside(p)?14:16,pitch:is3d?58:0,duration:reduce?0:900})
 tapAt({lng:p[3],lat:p[2]},p)
 if(map.isMoving())map.once('moveend',refreshTap)
}
L.color=p=>{const e=cur&&estAt(p[2],p[3],cur);return e?colorOf(e.v):'#bcc2c9'}
L.label=p=>{const e=cur&&estAt(p[2],p[3],cur);return e?e.v.toFixed(1)+'°C (ประมาณ '+hhmm(hour)+' น.)':'–'}

// ---------- wind: streaks blended from 9 model points, slowed by buildings, with a little turbulence ----------
let windOn=!reduce
const wind=(()=>{
 const el=document.createElement('canvas');el.className='wind';el.setAttribute('aria-hidden','true')
 $('map').append(el)
 const ctx=el.getContext('2d'),PX=26,TAIL=.7
 const P=PTS.map(()=>({u:0,v:0,tu:0,tv:0}));let parts=[],raf=0,last=0,dpr=1,W=0,H=0,init=false,skip=0
 const N=()=>(innerWidth<900?120:250)*(document.body.classList.contains("lite")?.6:1)
 const spawn=p=>{p.lng=B.w+Math.random()*(B.e-B.w);p.lat=B.s+Math.random()*(B.n-B.s);p.age=0;p.life=2.5+Math.random()*3;p.k=.8+Math.random()*.4;p.ph=Math.random()*6.28;return p}
 function field(lng,lat,t,ph){
  let su=0,sv=0,sw=0;for(let k=0;k<9;k++){const dx=(lng-PTS[k][1])*105.4,dy=(lat-PTS[k][0])*110.7,w=1/(dx*dx+dy*dy+.25);su+=w*P[k].u;sv+=w*P[k].v;sw+=w}
  const u=su/sw,v=sv/sw,r=roughAt(lat,lng)
  // rougher ground: slower, and the direction wanders more (eddies around buildings)
  const a=Math.sin(t*1.7+ph)*.5*(1.15-r)+Math.sin(t*.53+ph*2)*.12,cs=Math.cos(a),sn=Math.sin(a)
  return[(u*cs-v*sn)*r,(u*sn+v*cs)*r]
 }
 function size(){dpr=Math.min(1.5,devicePixelRatio||1);W=el.clientWidth;H=el.clientHeight;el.width=W*dpr;el.height=H*dpr;ctx.setTransform(dpr,0,0,dpr,0,0)}
 function frame(t){
  raf=requestAnimationFrame(frame)
  if((skip=(skip+1)%2))return // ~30 fps: half the work, still smooth for slow streaks
  const dt=Math.min(.08,(t-(last||t))/1000);last=t
  for(const q of P){q.u+=(q.tu-q.u)*Math.min(1,dt/.45);q.v+=(q.tv-q.v)*Math.min(1,dt/.45)}
  if(el.width!==Math.round(el.clientWidth*dpr))size()
  ctx.clearRect(0,0,W,H)
  const mpp=156543.03*Math.cos(18.78*Math.PI/180)/2**map.getZoom()*PX,ts=t/1000,tilt=map.getPitch()>15
  // 3 depth bands (far streaks thinner) x 3 fade levels, each drawn as one path
  const bands=Array.from({length:9},()=>[])
  for(const p of parts){
   p.age+=dt;if(p.age>p.life)spawn(p)
   const [u,v]=field(p.lng,p.lat,ts,p.ph),c=111320*Math.cos(p.lat*Math.PI/180),s=mpp*p.k
   p.lng+=u*s*dt/c;p.lat+=v*s*dt/110574
   if(p.lng<B.w||p.lng>B.e||p.lat<B.s||p.lat>B.n){spawn(p);continue}
   const h=map.project([p.lng,p.lat]);if(h.x<-30||h.y<-30||h.x>W+30||h.y>H+30)continue
   const q=map.project([p.lng-u*s*TAIL/c,p.lat-v*s*TAIL/110574])
   const a=Math.min(1,p.age*1.5,(p.life-p.age)*1.5),d=tilt?clamp(Math.floor(h.y/H*3),0,2):2
   bands[d*3+(a>.66?2:a>.33?1:0)].push(q.x,q.y,h.x,h.y)
  }
  ctx.lineCap='round'
  for(const [w,col] of [[3.4,'rgba(6,42,50,.3)'],[1.7,'rgba(255,255,255,.97)']])for(let b=0;b<9;b++){
   const S=bands[b];if(!S.length)continue
   const fa=[.3,.65,1][b%3];ctx.lineWidth=w*[.55,.8,1.05][Math.floor(b/3)];ctx.strokeStyle=col
   ctx.globalAlpha=fa*.35;ctx.beginPath();for(let i=0;i<S.length;i+=4){ctx.moveTo(S[i],S[i+1]);ctx.lineTo((S[i]+S[i+2])/2,(S[i+1]+S[i+3])/2)}ctx.stroke()
   ctx.globalAlpha=fa;ctx.beginPath();for(let i=0;i<S.length;i+=4){ctx.moveTo((S[i]+S[i+2])/2,(S[i+1]+S[i+3])/2);ctx.lineTo(S[i+2],S[i+3])}ctx.stroke()
  }
  ctx.globalAlpha=1
 }
 function start(){if(raf||reduce)return;size();parts=Array.from({length:N()},()=>spawn({}));parts.forEach(p=>p.age=Math.random()*p.life);last=0;raf=requestAnimationFrame(frame);el.classList.add('on')}
 function stopW(){cancelAnimationFrame(raf);raf=0;el.classList.remove('on');setTimeout(()=>{if(!raf)ctx.clearRect(0,0,W,H)},400)}
 addEventListener('resize',()=>raf&&size())
 document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(raf);raf=0}else if(windOn&&L.on)start()})
 return{target(c){if(!c)return;c.pts.forEach((p,k)=>{if(p.u==null)return;P[k].tu=p.u;P[k].tv=p.v;if(!init){P[k].u=p.u;P[k].v=p.v}});init=true},start,stop:stopW}
})()
function toggle(id,on){const b=$(id);b.setAttribute('aria-pressed',on);b.classList.toggle('on',on)}
function windBtn(on){windOn=on;toggle('t-wind',on);on&&L.on?wind.start():wind.stop()}
$('t-wind').onclick=()=>windBtn(!windOn)
if(reduce){$('t-wind').disabled=true;$('t-wind').title='ปิดภาพเคลื่อนไหวตามการตั้งค่าเครื่อง'}

// ---------- GIBS tiles ----------
const GIBS=(layer,time,tms,z,y,x)=>'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/'+layer+'/default/'+time+'/'+tms+'/'+z+'/'+y+'/'+x+'.png'
const wx=(lon,z)=>(lon+180)/360*256*2**z
const wy=(lat,z)=>{const s=Math.sin(lat*Math.PI/180);return(.5-Math.log((1+s)/(1-s))/(4*Math.PI))*256*2**z}
const ilon=(X,z)=>X/(256*2**z)*360-180
const ilat=(Y,z)=>Math.atan(Math.sinh(Math.PI*(1-2*Y/(256*2**z))))*180/Math.PI
const tileXY=z=>[Math.floor(wx((B.w+B.e)/2,z)/256),Math.floor(wy((B.s+B.n)/2,z)/256)]
async function tileCrop(url,z,box){
 const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status)
 const bmp=await createImageBitmap(await r.blob()),[tx,ty]=tileXY(z)
 const x0=Math.floor(wx(box[0],z))-tx*256,x1=Math.ceil(wx(box[2],z))-tx*256,y0=Math.floor(wy(box[3],z))-ty*256,y1=Math.ceil(wy(box[1],z))-ty*256
 const w=x1-x0,h=y1-y0,c=document.createElement('canvas');c.width=w;c.height=h
 const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(bmp,-x0,-y0)
 bmp.close()
 return{time:Date.parse(r.headers.get("layer-time-actual")),canvas:c,data:g.getImageData(0,0,w,h).data,w,h,X0:tx*256+x0,Y0:ty*256+y0,z,
  corners:[[ilon(tx*256+x0,z),ilat(ty*256+y0,z)],[ilon(tx*256+x1,z),ilat(ty*256+y0,z)],[ilon(tx*256+x1,z),ilat(ty*256+y1,z)],[ilon(tx*256+x0,z),ilat(ty*256+y1,z)]]}
}

// Himawari cloud evidence, not calibrated cloud-cover probabilities.
let cloudOn=true,cloudChecked=false,CL=null,loadingClouds=false
const CBOX=[B.w-.3,B.s-.25,B.e+.3,B.n+.25]
const fresh=t=>Number.isFinite(t)&&t<=Date.now()&&Date.now()-t<=36e5
const nearNow=()=>Math.abs(hour-nowHour())<.25
const ramp=(v,a,b)=>clamp((v-a)/(b-a),0,1)
async function band(visible,stamp='default'){
 const z=visible?7:6,[tx,ty]=tileXY(z)
 const layer=visible?'Himawari_AHI_Band3_Red_Visible_1km':'Himawari_AHI_Band13_Clean_Infrared'
 const c=await tileCrop(GIBS(layer,stamp,'GoogleMapsCompatible_Level'+z,z,ty,tx),z,CBOX)
 if(!fresh(c.time))return null
 const a=new Float32Array(c.w*c.h).fill(NaN)
 for(let i=0;i<a.length;i++){
  const j=i*4,r=c.data[j],g=c.data[j+1],b=c.data[j+2]
  if(c.data[j+3]<128)continue
  // NASA GIBS Clean_Longwave_Infrared_Window_Band.xml: coloured bins are
  // very cold. The neutral ramp is about 2.55 grey levels per degree C.
  a[i]=visible?r:Math.max(r,g,b)-Math.min(r,g,b)>5?-20:(148-r)/2.55
 }
 return {...c,a}
}
function sample(c,x,y){
 const i=Math.floor(x),j=Math.floor(y)
 if(i<0||j<0||i+1>=c.w||j+1>=c.h)return NaN
 const u=x-i,v=y-j,k=j*c.w+i,a=c.a
 return (a[k]*(1-u)+a[k+1]*u)*(1-v)+(a[k+c.w]*(1-u)+a[k+c.w+1]*u)*v
}
function field(vis,ir){
 const c=vis||ir,a=new Float32Array(c.w*c.h).fill(NaN)
 const sun=sunAt((c.time/36e5+TZ)%24)
 const daylight=Math.max(.35,Math.sin(sun.el*Math.PI/180))
 const air=cityAt((c.time/36e5+TZ)%24)?.t??24
 let hits=0,total=0,valid=0
 for(let i=0;i<a.length;i++){
  const X=c.X0+i%c.w+.5,Y=c.Y0+Math.floor(i/c.w)+.5
  const lon=ilon(X,c.z),lat=ilat(Y,c.z),inside=lon>=B.w&&lon<=B.e&&lat>=B.s&&lat<=B.n
  if(inside)total++
  if(!Number.isFinite(c.a[i]))continue
  const temp=ir?(vis?sample(ir,X/2-ir.X0-.5,Y/2-ir.Y0-.5):ir.a[i]):NaN
  const cold=Number.isFinite(temp)?ramp(air-temp,7,30):0
  const bright=vis?ramp(vis.a[i]/Math.sqrt(daylight),48,165):0
  a[i]=vis?Math.max(.85*cold,bright*(.78+.22*cold)):cold
  if(inside){valid++;if(a[i]>.35)hits++}
 }
 if(!valid||valid<total*.9)return null
 return {...c,a,sun,frac:hits/valid,day:!!vis,combined:!!vis&&!!ir}
}
async function loadClouds(){
 if(loadingClouds)return
 loadingClouds=true
 try{
  const [visLatest,irLatest]=await Promise.all([sunAt(nowHour()).el>6?band(true).catch(()=>null):null,band(false).catch(()=>null)])
  let vis=visLatest,ir=irLatest
  if(vis&&sunAt((vis.time/36e5+TZ)%24).el<8)vis=null
  if(vis&&ir&&vis.time!==ir.time){
   const stamp=new Date(vis.time).toISOString().replace('.000','')
   const paired=await band(false,stamp).catch(()=>null)
   ir=paired?.time===vis.time?paired:null
  }
  const next=(vis&&field(vis,ir))||(irLatest&&field(null,irLatest))
  if(next&&(!CL||next.time>=CL.time)){
   CL=next
   buildClouds()
  }else if(!fresh(CL?.time)){CL=null}
 }finally{
  cloudChecked=true;loadingClouds=false
  cloudShow();satLine();refreshTap()
 }
}
function cloudAt(lat,lon){
 if(!CL||!fresh(CL.time)||!nearNow())return null
 const v=sample(CL,wx(lon,CL.z)-CL.X0-.5,wy(lat,CL.z)-CL.Y0-.5)
 return Number.isFinite(v)?v:null
}
// Render a continuous, geographically aligned surface. Texture and shading
// affect appearance only, never the satellite samples or the city estimate.
// Fixed noise in world pixels adds soft detail without shifting the observed mask.
function texture(x,y){
 const hash=(i,j)=>{
  let h=Math.imul(i,374761393)+Math.imul(j,668265263)
  h=Math.imul(h^(h>>>13),1274126177)
  return (h^(h>>>16))/2147483648
 }
 const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j
 const t=u*u*(3-2*u),s=v*v*(3-2*v)
 return (1-s)*((1-t)*hash(i,j)+t*hash(i+1,j))+s*((1-t)*hash(i,j+1)+t*hash(i+1,j+1))
}
function buildClouds(){
 const S=CL.day?10:20,canvas=document.createElement('canvas')
 const w=canvas.width=CL.w*S,h=canvas.height=CL.h*S
 const ctx=canvas.getContext('2d'),img=ctx.createImageData(w,h),rgba=img.data
 const az=CL.sun.az*Math.PI/180,sx=Math.sin(az)*.45,sy=-Math.cos(az)*.45
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
  const x=(i+.5)/S-.5,y=(j+.5)/S-.5,k=4*(j*w+i)
  const a=sample(CL,x,y)
  if(!(a>0))continue
  const edge=clamp(Math.min(x,y,CL.w-1-x,CL.h-1-y)/3,0,1)
  const lit=sample(CL,x-sx,y-sy)-sample(CL,x+sx,y+sy)
  const u=(CL.X0*S+i)/9,v=(CL.Y0*S+j)/9
  const relief=texture(u,v)*.13+texture(2*u,2*v)*.08+texture(4*u,4*v)*.04
  const light=clamp(.42+a*.36+(lit||0)*.8+relief,0,1)
  rgba[k]=165+90*light;rgba[k+1]=184+71*light;rgba[k+2]=204+51*light
  rgba[k+3]=255*edge*a
 }
 ctx.putImageData(img,0,0)
 map.getSource('clouds').updateImage({url:canvas.toDataURL(),coordinates:CL.corners})
 if(CL.sun.el<=0)return
 // Illustrative 1.7 km cloud base. Project away from the sun at capture time.
 const d=Math.min(6000,1700/Math.tan(CL.sun.el*Math.PI/180))
 const dx=-Math.sin(az)*d/(111320*Math.cos(LAT*Math.PI/180)),dy=-Math.cos(az)*d/110574
 ctx.globalCompositeOperation='source-in';ctx.fillStyle='#142b41';ctx.fillRect(0,0,w,h)
 map.getSource('cshade').updateImage({url:canvas.toDataURL(),coordinates:CL.corners.map(([x,y])=>[x+dx,y+dy])})
}
function cloudShow(){
 if(!ready||!map.getLayer('clouds'))return
 const show=L.on&&cloudOn&&nearNow()&&fresh(CL?.time)
 toggle('t-cloud',show)
 map.setPaintProperty('clouds','raster-opacity',show?(isReal()?.24:.68):0) // thinner over the realistic city: it has its own light
 map.setPaintProperty('cshade','raster-opacity',show&&CL.sun.el>0?.23:0)
 $('t-cloud').title=nearNow()?'เมฆโดยประมาณจาก Himawari':'แสดงเมฆเฉพาะเวลาปัจจุบัน'
}
$('t-cloud').onclick=()=>{cloudOn=!nearNow()||!cloudOn;if(cloudOn&&!nearNow()){follow=true;glideTo(nowHour())}cloudShow()}

// ---------- VIIRS (NOAA-20) daily land surface temperature ----------
const LSTMAP='3eff6f:-4.45,42ff67:-3.85,45ff5e:-3.25,49ff56:-2.65,4dff4d:-2.05,50ff45:-1.45,54ff3c:-0.85,57ff34:-0.25,5bff2b:0.35,5fff23:0.95,62ff1a:1.55,66ff12:2.15,6aff09:2.75,6dff01:3.35,71ff00:3.95,75ff00:4.55,78ff00:5.15,7cff00:5.75,80ff00:6.35,83ff00:6.95,87ff00:7.55,8aff00:8.15,8eff00:8.75,92ff00:9.35,95ff00:9.95,99ff00:10.55,9dff00:11.15,a0ff00:11.75,a4ff00:12.35,a8ff00:12.95,abff00:13.55,afff00:14.15,b3ff00:14.75,b6ff00:15.35,baff00:15.95,bdff00:16.55,c5ff00:17.15,c8ff00:17.75,ccff00:18.35,d0ff00:18.95,d3ff00:19.55,d7ff00:20.15,dbff00:20.75,deff00:21.35,e2ff00:21.95,e6ff00:22.55,e9ff00:23.15,edff00:23.75,f0ff00:24.35,f4ff00:24.95,f8ff00:25.55,fbff00:26.15,ffff00:26.75,fffd00:27.35,fffa00:27.95,fff700:28.55,fff400:29.15,fff100:29.75,ffee00:30.35,ffeb00:30.95,ffe800:31.55,ffe500:32.15,ffe200:32.75,ffdf00:33.35,ffdc00:33.95,ffd900:34.55,ffd600:35.15,ffd300:35.75,ffd000:36.35,ffcd00:36.95,ffca00:37.55,ffc700:38.15,ffc400:38.75,ffc100:39.35,ffbe00:39.95,ffbb00:40.55,ffb800:41.15,ffb500:41.75,ffb200:42.35,ffaf00:42.95,ffac00:43.55,ffa900:44.15,ffa600:44.75,ffa300:45.35,ffa000:45.95,ff9d00:46.55,ff9700:47.15,ff9400:47.75,ff9100:48.35,ff8e00:48.95,ff8b00:49.55,ff8800:50.15,ff8500:50.75,ff8200:51.35,ff7f00:51.95,ff7c00:52.55,ff7900:53.15,ff7600:53.75,ff7300:54.35,ff7000:54.95,ff6d00:55.55,ff6a00:56.15,ff6700:56.75,ff6400:57.35,ff6100:57.95,ff5e00:58.55,ff5b00:59.15,ff5800:59.75,ff5500:60.35,ff5200:60.95,ff4f00:61.55,ff4c00:62.15,ff4900:62.75,ff4600:63.35,ff4300:63.95,ff4000:64.55,ff3d00:65.15,ff3a00:65.75,ff3700:66.35,ff3400:66.95,ff3100:67.55,ff2e00:68.15,ff2b00:68.75,ff2800:69.35,ff2500:69.95,ff2200:70.55,ff1f00:71.15,ff1c00:71.75,ff1900:72.35,ff1600:72.95,ff1300:73.55,ff1000:74.15,ff0d00:74.75,ff0a00:75.35,ff0700:75.95,ff0400:76.55'
 .split(',').map(s=>{const [c,v]=s.split(':');return[parseInt(c.slice(0,2),16),parseInt(c.slice(2,4),16),parseInt(c.slice(4,6),16),+v]})
const decode=(r,g,b)=>{let best=1e9,v=null;for(const e of LSTMAP){const d=(e[0]-r)**2+(e[1]-g)**2+(e[2]-b)**2;if(d<best){best=d;v=e[3]}}return best<300?v:null}
let satOn=false,SAT=null
const SBOX=[B.w-.03,B.s-.025,B.e+.03,B.n+.025]
async function loadSat(){
 const [tx,ty]=tileXY(7)
 for(let k=0;k<5;k++){
  const d=new Date(Date.now()-k*864e5).toISOString().slice(0,10)
  try{
   const c=await tileCrop(GIBS('VIIRS_NOAA20_Land_Surface_Temp_Day',d,'GoogleMapsCompatible_Level7',7,ty,tx),7,SBOX)
   const vals=new Array(c.w*c.h).fill(null),inside=[];let cells=0
   for(let y=0;y<c.h;y++)for(let x=0;x<c.w;x++){
    const i=(y*c.w+x)*4,lon=ilon(c.X0+x+.5,7),lat=ilat(c.Y0+y+.5,7),inBox=lon>=B.w&&lon<=B.e&&lat>=B.s&&lat<=B.n
    if(inBox)cells++
    if(c.data[i+3]<128)continue
    const v=decode(c.data[i],c.data[i+1],c.data[i+2]);vals[y*c.w+x]=v;if(v!=null&&inBox)inside.push(v)}
   if(!inside.length||inside.length<cells*.5)continue // mostly cloud or not processed yet: try the day before
   inside.sort((a,b)=>a-b)
   const out=document.createElement('canvas');out.width=c.w;out.height=c.h;const g=out.getContext('2d'),im=g.createImageData(c.w,c.h)
   vals.forEach((v,i)=>{if(v==null)return;const q=clamp(Math.round((v-10)*10),0,500)*3;im.data[i*4]=LUT[q];im.data[i*4+1]=LUT[q+1];im.data[i*4+2]=LUT[q+2];im.data[i*4+3]=255})
   g.putImageData(im,0,0)
   SAT={date:d,vals,c,med:inside[inside.length>>1],lo:inside[0],hi:inside[inside.length-1]}
   if(ready&&map.getSource('sat'))map.getSource('sat').updateImage({url:out.toDataURL(),coordinates:c.corners})
   satLine();satShow();refreshTap();return true
  }catch(e){console.warn('viirs',d,e.message)}
 }
 SAT={fail:true};satLine();return false
}
function satAt(lat,lon){
 if(!SAT||SAT.fail)return null
 const c=SAT.c,x=Math.floor(wx(lon,7)-c.X0),y=Math.floor(wy(lat,7)-c.Y0)
 if(x<0||y<0||x>=c.w||y>=c.h)return null
 const v=SAT.vals[y*c.w+x];return v==null?null:{v,label:thDate(SAT.date)+' ~13:30 น.'}
}
function satLine(){
 const el=$('lv-sat').querySelector('span');let t=''
 if(SAT&&!SAT.fail){
  t='ดาวเทียม VIIRS วัดจริง '+thDate(SAT.date)+' ~13:30 น.: ค่ากลาง <b>'+SAT.med.toFixed(0)+'°C</b> ('+SAT.lo.toFixed(0)+'–'+SAT.hi.toFixed(0)+') ช่อง 1 กม.'
  if(OM&&SAT.date===OM.date){const s=estimate(cityAt(13.5),false);if(s)t+=' · ค่าประมาณของเรา 13:30 = '+s.med.toFixed(0)+'°C'}
 }else t=SAT?.fail?'ภาพดาวเทียมวัดความร้อน 5 วันล่าสุดมีเมฆบังหรือโหลดไม่ได้':'กำลังค้นภาพดาวเทียมวัดความร้อนล่าสุด…'
 if(fresh(CL?.time))t+='<br>Himawari '+hhmm((CL.time/36e5+TZ)%24)+' น. · '+(CL.combined?'แสงและอินฟราเรด':CL.day?'แสงที่มองเห็น':'อินฟราเรด')+' · พบสัญญาณเมฆราว <b>'+Math.round(CL.frac*100)+'%</b> ของพื้นที่'
 else if(cloudChecked)t+='<br>ไม่มีภาพเมฆที่ใช้ได้ในช่วงชั่วโมงล่าสุด'
 el.innerHTML=t
}
function satShow(){
 if(!ready||!map.getLayer('sat'))return
 map.setPaintProperty('sat','raster-opacity',L.on&&satOn&&SAT&&!SAT.fail?.92:0)
 if(L.on)ground.set(satOn?0:isReal()?base*REAL.heat:base)
 document.querySelector('.lv-legend b').textContent=satOn?'VIIRS วัดจริง °C (ช่อง 1 กม.)':'อุณหภูมิพื้นผิวโดยประมาณ °C'
}
$('t-sat').onclick=()=>{satOn=!satOn;toggle('t-sat',satOn);satShow()}

// ---------- hour slider, play, now ----------
let slideRaf=0
function glideTo(to){cancelAnimationFrame(slideRaf);const from=hour;if(reduce||Math.abs(to-from)<.02){setHour(to);return}
 const t0=performance.now(),d=Math.min(900,300+Math.abs(to-from)*60)
 const step=()=>{const x=Math.min(1,(performance.now()-t0)/d);setHour(from+(to-from)*ease(x));if(x<1)slideRaf=requestAnimationFrame(step);else draw(true)};step()}
slider.addEventListener('pointerdown',()=>{dragging=true;stopPlay();cancelAnimationFrame(slideRaf);follow=false})
slider.oninput=e=>{follow=false;stopPlay();setHour(+e.target.value,{from:'slider'})}
const endDrag=()=>{if(dragging&&L.on){dragging=false;draw(true)}}
slider.onchange=endDrag;addEventListener('pointerup',endDrag)
$('lnow').onclick=()=>{stopPlay();follow=true;glideTo(nowHour())}
function stopPlay(){if(!playing)return;cancelAnimationFrame(playing);playing=0;$('lplay').innerHTML=svgI('Play');$('lplay').title='เล่นทั้งวัน';draw(true)}
$('lplay').onclick=()=>{
 if(playing)return stopPlay()
 follow=false;cancelAnimationFrame(slideRaf);$('lplay').innerHTML=svgI('Pause');$('lplay').title='หยุด'
 let last=performance.now();if(hour>23.5)hour=0
 const step=t=>{const dt=Math.min(.1,(t-last)/1000);last=t;let h=hour+dt*1.6;if(h>=24)h-=24;setHour(h);playing=requestAnimationFrame(step)} // one day in 15 s
 playing=requestAnimationFrame(step)
}
const head=document.querySelector('#now .wx-head')
const setOpen=o=>{$('now').classList.toggle('closed',!o);head.setAttribute('aria-expanded',o)}
head.onclick=()=>setOpen($('now').classList.contains('closed'))
setOpen(false)
L.open=setOpen

// ---------- enter / leave live mode ----------
L.clouds=()=>cloudShow()
L.enter=()=>{
 if(!ready||!map.getSource('sat'))return // onReady checks the selected tab
 if(L.on)return
 L.on=true;document.body.classList.add('live')
 greenery() // the baked late-morning shade is wrong for other hours
 $('lvfoot').hidden=$('now').hidden=false;document.querySelector('.lv-legend').hidden=false
 popup.remove();show('live')
 firstGround=true;hotKey='';bldKey='';lightKey='';follow=true;hour=nowHour();slider.value=hour
 window.HeatScout?.visible?.(true)
 windBtn(windOn);toggle('t-cloud',cloudOn);satShow()
 if(!OM||Date.now()-omAt>6e5)refresh(true);else{chartData();draw(true);if(!fresh(CL?.time))loadClouds()}
}
L.exit=()=>{
 if(!L.on)return
 L.on=false;document.body.classList.remove('live')
 $('lvfoot').hidden=$('now').hidden=true;document.querySelector('.lv-legend').hidden=true
 if(playing){cancelAnimationFrame(playing);playing=0;$('lplay').innerHTML=svgI('Play')}
 cancelAnimationFrame(slideRaf);clearTimeout(pendT);wind.stop();popup.remove()
 cloudShow();satShow();ground.set(isReal()?base*REAL.heat:base)
 window.HeatScout?.visible?.(false)
}
window.showScout=()=>{setExplorer(true);if(!L.on)document.querySelector('.modes .lv-mode')?.click();setTimeout(()=>$('hs-h')?.scrollIntoView({behavior:reduce?'auto':'smooth',block:'start'}),300)}

// ---------- refresh ----------
async function refresh(first){
 await prep
 const [ok]=await Promise.all([loadOM(),loadObs()])
 if(ok){chartData();if(follow&&!playing)setHour(nowHour());else draw(true);$('lv-upd').textContent='เชียงใหม่ · อัปเดตล่าสุด '+hhmm(nowHour())+' น. · อัปเดตเองทุก 10 นาที'}
 else{card(null);setTimeout(()=>L.on&&refresh(false),6e4)}
 if(first||Date.now()-(loadSat.at||0)>36e5){loadSat.at=Date.now();loadSat()}
 loadClouds()
}
setInterval(()=>{if(L.on&&!document.hidden)refresh(false)},6e5)
setInterval(()=>{if(!L.on)return;cloudShow();satLine();if(OM&&OM.date!==todayLocal())return refresh(false);if(follow&&!busy())setHour(nowHour());else{clock();chartCursor()}},6e4)
})()
