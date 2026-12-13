const $=id=>document.getElementById(id)
const bounds=[[18.749603448275863,98.9365],[18.8155,99.02470168067227]]
const map=L.map('map',{zoomControl:false,maxZoom:17,zoomSnap:.1,maxBounds:bounds,maxBoundsViscosity:1,preferCanvas:true})
const areas=[bounds,[[18.78,98.979],[18.797,98.995]],[[18.79,98.94],[18.813,98.966]],[[18.754,98.994],[18.789,99.006]]].map(b=>L.latLngBounds(b))
const outline=L.rectangle(bounds,{interactive:false,color:'#074e57',weight:2,dashArray:'6 5',fill:false})
function fit(){
 const i=$('area').selectedIndex
 map.setMinZoom(map.getBoundsZoom(bounds))
 map.fitBounds(areas[i],{animate:false})
 if(i)outline.setBounds(areas[i]).addTo(map)
 else outline.remove()
}
fit()
map.on('resize',fit)
L.control.zoom({position:'topright'}).addTo(map)
L.imageOverlay('data/wide-cache/landsat-2025-truecolor.jpg',bounds,{attribution:'USGS · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>'}).addTo(map)
const heat=L.imageOverlay('assets/maps/explore-0.png',bounds,{opacity:.82}).addTo(map)
const lines=L.layerGroup().addTo(map),markers=L.layerGroup().addTo(map),focus=L.layerGroup().addTo(map)
for(const [lat,lng,text] of [[18.802,98.95,'มหาวิทยาลัยเชียงใหม่'],[18.789,98.986,'เมืองเก่า'],[18.797,98.967,'นิมมานเหมินท์'],[18.805,98.982,'ช้างเผือก'],[18.773,99.002,'ช้างคลาน'],[18.785,99.001,'ไนท์บาซาร์']]){
 L.marker([lat,lng],{interactive:false,keyboard:false,icon:L.divIcon({className:'label',html:text,iconSize:[140,20]})}).addTo(lines)
}
L.control.scale({imperial:false,position:'topright'}).addTo(map)
for(let k of [0,1,2]){
 const paths=streets.filter(r=>r[0]===k).map(r=>r[1])
 if(paths.length)L.polyline(paths,{interactive:false,color:k===2?'#3589a4':'white',weight:[1,2.4,3][k],opacity:[.47,.86,.85][k]}).addTo(lines)
}
let period=0,category=-1,selected=null,timer,visible=[],pair=[0,1]
const escapeName=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const name=p=>escapeName(p[0]),value=p=>p[7+period],fmt=x=>x==null?'ไม่มีข้อมูล':x.toFixed(1)+'°C'
const xy=p=>[p[2],p[3]]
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
function show(id){
 for(const el of document.querySelectorAll('article'))el.hidden=el.id!==id
 nav.forEach((b,i)=>b.classList.toggle('on',i===({browse:0,detail:0,compare:1,method:2})[id]))
 document.querySelector('aside').scrollTop=0
 focus.clearLayers()
 if(id==='compare')compare()
 if(id==='browse')selected=null
}
nav.forEach((b,i)=>b.onclick=()=>show(['browse','compare','method'][i]))
function marker(p,group,active=false){
 const z=map.getZoom(),size=active?40:z>=15?32:26
 const k=icon(p)
 const html='<div class="pin" style="background:'+types[k][1]+'">'+symbols[k]+'</div>'
 const m=L.marker(xy(p),{title:p[0]+" · "+types[k][0],alt:p[0]+" · "+types[k][0],icon:L.divIcon({className:'',html,iconSize:[size,size]}),zIndexOffset:active?2000:0}).addTo(group)
 m.bindTooltip(types[k][0]+' · '+name(p)+' · '+fmt(value(p))).on('click',()=>detail(p))
}
function plot(){
 markers.clearLayers()
 if(!$('pins').checked){$('key').textContent='ซ่อนหมุดสถานที่';return}
 const used=[]
 for(const p of visible){
  const pt=map.latLngToLayerPoint(xy(p))
  if(map.getZoom()<16&&used.some(q=>pt.distanceTo(q)<(map.getZoom()<15?31:35)))continue
  used.push(pt);marker(p,markers)
 }
 $('key').innerHTML=Object.keys(types).filter(k=>visible.some(p=>icon(p)===k)).map(k=>'<span style="color:'+types[k][1]+'">'+symbols[k]+types[k][0]+'</span>').join('')
}
map.on('zoomend',plot)
function draw(){
 const query=$('q').value.trim().toLowerCase(),sort=$('sort').selectedIndex
 visible=places.filter(p=>(category<0||p[1]===category)&&(p[0].toLowerCase().includes(query)||(query==='ช้างคลาน'&&areas[3].contains(xy(p)))||(p[0]==='Chiang Mai Night Bazaar'&&'ไนท์บาซาร์'.includes(query)))&&
 areas[$('area').selectedIndex].contains(xy(p)))
 visible.sort((a,b)=>sort===1?b[5]-a[5]:value(a)==null?1:value(b)==null?-1:(sort===2?-1:1)*(value(b)-value(a)))
 $('count').textContent=visible.length+' สถานที่'
 $('summary').textContent=$('area').selectedOptions[0].text+' · รัศมี 150 ม.'
 $('metrics').innerHTML=summary(visible)
 $('list').innerHTML=visible.map(p=>'<button><i class="type-symbol" style="background:'+types[icon(p)][1]+'">'+symbols[icon(p)]+'</i><span>'+name(p)+'<small>≥45°C · '+p[5]+' จาก '+p[6]+' ปี</small></span><b style="color:'+(value(p)>=45?'#b63527':'#195965')+'">'+fmt(value(p))+'</b></button>').join('')||'ไม่พบสถานที่ในกรอบที่เลือก'
 Array.from($('list').children).forEach((b,i)=>b.onclick=()=>detail(visible[i]))
 lucide.createIcons();plot()
}
function detail(p,move=true){
 selected=p;show('detail')
 if(move)map.setView(xy(p),16,{animate:false})
 L.circle(xy(p),{radius:150,color:'#153747',weight:2,fillOpacity:.08}).addTo(focus)
 marker(p,focus,true)
 $('detail').innerHTML='<button id="back">← รายชื่อสถานที่</button><h2>'+name(p)+'</h2><small>รัศมี 150 ม. · '+$('period').textContent+'</small><strong>'+fmt(value(p))+'</strong>พื้นผิว ≥45°C จำนวน '+p[5]+' จาก '+p[6]+' ปี<div class="metrics">'+summary([p])+'</div><hr><b>อุณหภูมิพื้นผิว 2016–2025</b><div class="bars">'+p.slice(8,18).map((x,i)=>'<div>'+(x==null?'–':x.toFixed(1))+'<i style="background:'+(i+1===period?'#06645c':x>=45?'#c94730':'#eda948')+';height:'+Math.max(0,(x-25)*4)+'px"></i>'+(16+i)+'</div>').join('')+'</div><small>ฐานกราฟ 25°C · ปี ค.ศ. สองหลักท้าย</small><p>'+p[2]+', '+p[3]+'</p><button class="on" id="pair">เปรียบเทียบกับจุดอื่น</button><a target="_blank" href="https://www.openstreetmap.org/'+(p[4][0]==='n'?'node':'way')+'/'+p[4].slice(1)+'">ดูตำแหน่งต้นทาง ↗</a>'
 $('back').onclick=()=>{show('browse');fit()}
 $('pair').onclick=()=>{pair=[places.indexOf(p),places.findIndex(q=>q[1]!==p[1])];show('compare')}
}
function compare(){
 const [a,b]=pair.map(i=>places[i])
 $('compare').innerHTML='<h2>เทียบสองสถานที่</h2>'+pair.map((id,i)=>'<select aria-label="สถานที่ '+(i+1)+'">'+places.map((p,j)=>'<option value="'+j+'" '+(j===id?'selected':'')+'>'+name(p)+'</option>').join('')+'</select>').join('')+'<p>มัธยฐานสิบปีต่างกัน <b>'+fmt(Math.abs(a[7]-b[7]))+'</b></p><table><tr><th>ปี</th><th>แห่งที่ 1</th><th>แห่งที่ 2</th></tr>'+a.slice(8,18).map((x,i)=>'<tr><td>'+(2016+i)+'</td><td>'+fmt(x)+'</td><td>'+fmt(b[i+8])+'</td></tr>').join('')+'</table>'
 $('compare').querySelectorAll('select').forEach((el,i)=>el.onchange=()=>{pair[i]=+el.value;show('compare')})
 map.fitBounds([xy(a),xy(b)],{padding:[65,90],maxZoom:16})
 for(const p of [a,b])marker(p,focus,true)
}
function change(j){
 period=j;if(j)$('year').value=j
 $('period').textContent=j?2015+j:'2016–2025'
 document.querySelector('footer small').textContent='มี.ค.–พ.ค. · '+[41,6,3,4,4,5,2,3,5,6,3][j]+' ภาพ · Landsat 7 / 8 / 9'+(j===6?' · สีเทาไม่มีข้อมูล':'')
 document.querySelector('.legend b').textContent=j===6?'°C · เทา = ไม่มีข้อมูล':'อุณหภูมิพื้นผิว °C'
 $('all').classList.toggle('on',!j)
 if(mode)layer.setUrl('assets/maps/index'+mode+'-'+j+'.png')
 heat.setUrl('assets/maps/explore-'+j+'.png')
 draw()
 if(!$('detail').hidden)detail(selected,false)
}
function stop(){clearInterval(timer);timer=null;$('play').innerHTML='<i data-lucide="play"></i>';$('play').title='เล่นย้อนหลัง';lucide.createIcons()}
$('play').onclick=()=>{if(timer)return stop();$('play').innerHTML='<i data-lucide="pause"></i>';$('play').title='หยุด';const next=()=>change(period%10+1);next();timer=setInterval(next,1600)}
$('year').oninput=e=>{stop();change(+e.target.value)}
$('all').onclick=()=>{stop();change(0)}
$('q').oninput=$('sort').onchange=draw
cats.forEach((b,i)=>b.onclick=()=>{category=i-1;cats.forEach(el=>el.classList.toggle('on',el===b));draw();fit()})
$('area').onchange=()=>{$('q').value='';show('browse');fit();draw()}
$('home').onclick=()=>{show('browse');fit();draw()}
$('opacity').oninput=e=>{heat.setOpacity(e.target.value/100);layer.setOpacity(e.target.value/100)}
$('layers').onclick=()=>$('panel').hidden=!$('panel').hidden
$('pins').onchange=plot
$('roads').onchange=e=>e.target.checked?lines.addTo(map):lines.remove()
$('list').before(Object.assign(document.createElement('small'),{id:'key'}))
let mode=0
const layer=L.imageOverlay('assets/maps/index1-0.png',bounds,{opacity:.82})
const slider=$('swipe').querySelector('input')
function clip(){
 if(!mode)return
 const x=map.containerPointToLayerPoint([map.getSize().x*slider.value/100,0]).x-map.latLngToLayerPoint(bounds[0]).x
 layer.getElement().style.clipPath='inset(0 0 0 '+Math.max(0,x)+'px)'
 $('swipe').style.setProperty('--cut',slider.value+'%')
}
map.on('move zoomend resize',clip)
layer.on('load',clip)
slider.oninput=clip
document.querySelectorAll('.modes button').forEach((b,i)=>b.onclick=()=>{
 mode=i
 document.querySelectorAll('.modes button').forEach(el=>el.classList.toggle('on',el===b))
 $('swipe').hidden=$('factor').hidden=!i
 if(!i){layer.remove();return}
 $('factor').className='scale'+i
 $('factor').textContent=i===1?'ความเขียว · NDVI 0 ถึง 0.8':'สิ่งปลูกสร้าง · NDBI −0.4 ถึง 0.4'
 layer.setUrl('assets/maps/index'+i+'-'+period+'.png').addTo(map);clip()
})
function summary(list){
 const points=list.filter(p=>value(p)!=null)
 if(!points.length)return 'ไม่มีข้อมูล'
 const series=[points.map(value),...[0,1].map(i=>points.map(p=>p[18][period][i]))]
 return series.map((a,i)=>'<div>'+['LST °C','NDVI','NDBI'][i]+'<b>'+(a.reduce((s,v)=>s+v,0)/a.length).toFixed(i?3:1)+'</b></div>').join('')+'<small>ค่าเฉลี่ย '+points.length+' จุด · '+$('period').textContent+'</small>'
}
cats[0].classList.add('on');show('browse');change(0)
