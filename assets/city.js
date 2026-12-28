// CHILLMAI 3D city: buildings and trees drawn by one custom WebGL2 layer (id 'bld') instead of ~10 MB of vector tiles.
// Why: MapLibre re-reads every building tile whenever the colours change. Here heat per building and year sits in a small
// texture, so a year / mode change is one number sent to the GPU, and distant small buildings and trees are skipped.
// data/heat3d/buildings.bin: gzip; footprints OpenStreetMap > Google Open Buildings v3 > Microsoft (Overture 2026-12), height =
//   75th percentile of Open Buildings 2.5D (0.5 m grid, 2020-2023) inside the footprint, or the OSM height / storeys where mapped.
// data/heat3d/trees.bin: gzip; crowns placed on the Meta/WRI 1 m canopy height map (CHMv2). Built by scripts/city3d/*.py
;(()=>{'use strict'
const TW=2048,NOD=-128,HR=6378137*2*Math.PI
let map=null,gl=null,H=null,TH=null,mat=null,chunks=[],treeCh=[],texA=null,texB=null,rows=0,P={},ready=false,treesState=0
let ex=1,visible=true,trees=true,lite=false,relief=false,dark=false,sel=-1,anim=null
let sun={d:[.42,-.16,.9],col:[1,1,1],dif:.42}
const rgb=h=>[1,3,5].map(i=>parseInt(h.substr(i,2),16)/255)
// a colour state: ramp stops, year row, value = m + k * anomaly, neutral = plain colour (NDVI / NDBI modes)
const blank={v:[-5,-2.5,0,2.5,5],c:['#006776','#00a99d','#f6f1e2','#e8762f','#a61e2d'],j:0,m:0,k:1,neutral:null,zero:0,n:0}
let A=blank,B=blank,t=1
const HEAD='#version 300 es\nprecision highp float;precision highp int;precision highp isampler2D;precision highp usampler2D;\n'
// Pass 1, only when colours change: one pixel per building (rows 0..R-1) and per 60 m grid cell for the crowns (below) -> colour texture
const PV=HEAD+`void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}`
const PF=HEAD+`uniform isampler2D uA,uG;uniform ivec3 uGS;uniform int uRows,uJ0,uJ1,uJN;uniform vec2 uNW;uniform float uT,uV0[8],uV1[8];uniform vec3 uC0[8],uC1[8],uN0,uN1;uniform vec4 uS0,uS1;out vec4 o; // uS = m, k, neutral on, missing counts as 0
vec3 ramp(float x,float v[8],vec3 c[8]){vec3 q=c[0];for(int i=0;i<7;i++)q=mix(q,c[i+1],clamp((x-v[i])/max(v[i+1]-v[i],1e-3),0.,1.));return q;}
void main(){ivec2 p=ivec2(gl_FragCoord.xy);float a,b,q;if(p.y<uRows){q=float(texelFetch(uA,ivec2(p.x,p.y+uRows*uJN),0).r);a=float(texelFetch(uA,ivec2(p.x,p.y+uRows*uJ0),0).r);b=float(texelFetch(uA,ivec2(p.x,p.y+uRows*uJ1),0).r);}
 else{p.y-=uRows;if(p.x>=uGS.x||p.y>=uGS.y){o=vec4(0.);return;}q=float(texelFetch(uG,ivec2(p.x,p.y+uGS.y*uJN),0).r);a=float(texelFetch(uG,ivec2(p.x,p.y+uGS.y*uJ0),0).r);b=float(texelFetch(uG,ivec2(p.x,p.y+uGS.y*uJ1),0).r);}
 vec3 x=uS0.z>.5?uN0:(a<-127.5&&uS0.w<.5?vec3(.737,.761,.788):ramp(uS0.x+uS0.y*(a<-127.5?0.:a*.1)+uNW.x*q*.05,uV0,uC0));
 vec3 y=uS1.z>.5?uN1:(b<-127.5&&uS1.w<.5?vec3(.737,.761,.788):ramp(uS1.x+uS1.y*(b<-127.5?0.:b*.1)+uNW.y*q*.05,uV1,uC1));o=vec4(mix(x,y,uT),mix(uS0.z,uS1.z,uT));}`
const COL=`uniform sampler2D uP;uniform usampler2D uB;uniform mat4 uM;uniform float uEx,uRel;uniform int uSel;uniform vec3 uSun,uSunC;uniform float uDif;
vec3 heat(int id){vec3 c=texelFetch(uP,ivec2(id&2047,id>>11),0).rgb;return id==uSel?mix(c,vec3(1.,.93,.55),.55):c;}
vec2 dim(int id){uvec2 r=texelFetch(uB,ivec2(id&2047,id>>11),0).rg;return vec2(r)*.1;}
`
// one vertex = x, y (5 cm units), building id with bit 24 = roof level, wall normal (0,0 = roof)
const BV=HEAD+COL+`layout(location=0) in vec2 aP;layout(location=1) in uint aI;layout(location=2) in vec2 aN;out vec3 vC;out vec2 vH;
void main(){int id=int(aI&0xffffffu);float up=float(aI>>24);vec2 hz=dim(id);bool roof=aN==vec2(0.);
 vC=heat(id)*(.68+uDif*max(roof?uSun.z:dot(aN,uSun.xy),0.))*uSunC;vH=roof?vec2(99.):vec2(up*hz.x,hz.x);
 gl_Position=uM*vec4(aP*.05,up*hz.x*uEx+uRel*(hz.y-3.*(1.-up)),1.);}`
// floor lines every 3.3 m help to read the height; they fade out before they get too fine to draw
const BF=HEAD+`in vec3 vC;in vec2 vH;out vec4 o;void main(){float f=vH.x/3.3,w=fwidth(f),e=abs(fract(f+.5)-.5);
 float line=(1.-smoothstep(.05,.05+w*1.5,e))*(1.-smoothstep(.16,.42,w))*step(1.5,vH.x)*step(vH.x,vH.y-1.2);
 o=vec4(vC*mix(.80,1.,smoothstep(0.,7.,vH.x))*(1.-.17*line),1.);}`
const RF=HEAD+`in vec3 vC;out vec4 o;void main(){o=vec4(vC,1.);}`
const TV=HEAD+COL+`uniform float uGrow;uniform vec3 uG0,uG1;uniform vec4 uGB;uniform vec2 uO;uniform ivec3 uGS;
layout(location=0) in vec3 aV;layout(location=1) in vec3 aN;layout(location=2) in vec3 aO;layout(location=3) in vec2 aS;out vec3 vC;
void main(){float h=aS.x*uGrow,r=aS.y*.1*uGrow,q=fract(sin(dot(aO.xy,vec2(.129,.783)))*437.5),a=q*6.283,c=cos(a),s=sin(a);mat2 R=mat2(c,s,-s,c);
 vec3 v=vec3(R*aV.xy,aV.z),n=vec3(R*aN.xy,aN.z);float z=(aV.z<-.99?0.:.60+.40*v.z)*h*uEx;
 vec2 g=(uO+aO.xy*.05-uGB.xy)/(uGB.zw-uGB.xy);ivec2 i=clamp(ivec2(g*vec2(uGS.xy)),ivec2(0),uGS.xy-1);i.y=uGS.y-1-i.y;
 vec3 leaf=mix(uG0,uG1,q*.7+.3*v.z);vec4 q4=texelFetch(uP,ivec2(i.x,i.y+uGS.z),0);leaf=mix(leaf,q4.rgb,mix(1.,.42,smoothstep(.3,1.,uGrow))*(1.-q4.a)); // crowns carry part of the heat colour below them
 vC=(aV.z<-.99||length(aN)<.5?vec3(.36,.30,.24):leaf)*(.66+uDif*1.15*max(dot(normalize(n+vec3(0,0,.15)),uSun),0.)+.10*v.z)*uSunC;
 gl_Position=uM*vec4(aO.xy*.05+v.xy*r,z+uRel*(aO.z*.1-1.),1.);}`
const prog=(v,f)=>{const p=gl.createProgram();for(const [t_,s] of [[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){const o=gl.createShader(t_);gl.shaderSource(o,s);gl.compileShader(o)
  if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(o));gl.attachShader(p,o)}
 gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));const u={};for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){const n=gl.getActiveUniform(p,i).name;u[n.replace('[0]','')]=gl.getUniformLocation(p,n)}return{p,u}}
// low-poly crown: 6 sides, two rings and a cap, plus a thin trunk
function crown(){const V=[],ring=(z,r,o)=>[...Array(6)].map((_,i)=>{const a=(i+o)*Math.PI/3;return[Math.cos(a)*r,Math.sin(a)*r,z]})
 const nrm=p=>{const l=Math.hypot(p[0],p[1],p[2]*.8+.12)||1;return[p[0]/l,p[1]/l,(p[2]*.8+.12)/l]}
 const T=(...ps)=>ps.forEach(p=>V.push(...p,...nrm(p))),r0=ring(-.72,.55,0),r1=ring(-.1,1,.5),r2=ring(.62,.66,0),top=[0,0,1]
 for(let i=0;i<6;i++){const j=(i+1)%6;T(r0[i],r0[j],r1[i]);T(r0[j],r1[j],r1[i]);T(r1[i],r1[j],r2[j]);T(r1[i],r2[j],r2[i]);T(r2[i],r2[j],top)}
 const n=V.length/6;for(let i=0;i<3;i++){const a=i*2.094,b=a+2.094,p=[Math.cos(a)*.13,Math.sin(a)*.13],q=[Math.cos(b)*.13,Math.sin(b)*.13]
  for(const v of [[...p,-1],[...q,-1],[...q,-.5],[...p,-1],[...q,-.5],[...p,-.5]])V.push(...v,0,0,0)}
  const all=V.length/6,f=ring(-.05,.98,0),lo=[0,0,-.75];// far crowns: a 6-sided double cone, 12 triangles
 for(let i=0;i<6;i++){const j=(i+1)%6;T(lo,f[j],f[i]);T(f[i],f[j],top)}
 // share equal corners: ~4x fewer corner calculations per tree
 const K=new Map(),A=[],I=[];for(let i=0;i<V.length;i+=6){const v=V.slice(i,i+6),k=v.map(x=>x.toFixed(4)).join();let j=K.get(k);if(j===undefined){K.set(k,j=A.length/6);A.push(...v)}I.push(j)}
 return{a:new Float32Array(A),i:new Uint16Array(I),all,far:I.length-all}}
const unzip=async u=>{const r=await fetch(u);if(!r.ok)throw new Error(u+' '+r.status);const b=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
 const n=new Uint32Array(b,0,1)[0];return{h:JSON.parse(new TextDecoder().decode(new Uint8Array(b,4,n))),b,o:4+n}}
const pause=()=>new Promise(r=>{const c=new MessageChannel();c.port1.onmessage=()=>r();c.port2.postMessage(0)})
const buf=(d,loc,parts,stride)=>{const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,d,gl.STATIC_DRAW)
 for(const [l,n,ty,off,int] of parts){gl.enableVertexAttribArray(l);int?gl.vertexAttribIPointer(l,n,ty,stride,off):gl.vertexAttribPointer(l,n,ty,ty===gl.BYTE,stride,off);gl.vertexAttribDivisor(l,loc)}return b}
const tex=(f,i,ty,w,hh,dt)=>{const x=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,x);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false)
  gl.texImage2D(gl.TEXTURE_2D,0,i,w,hh,0,f,ty,dt);for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.NEAREST);for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);return x}
async function loadBuildings(url){
 const F=await unzip(url);H=F.h;rows=Math.ceil(H.n/TW)
 const a=new Int8Array(TW*rows*(H.years+1)).fill(NOD,0,TW*rows*H.years), // last block = night pattern (City.night), 0.05 C steps
  d=new Uint16Array(TW*rows*2),TY={u1:Uint8Array,u2:Uint16Array,i1:Int8Array,i2:Int16Array}
 let id0=0,last=performance.now()
 for(const c of H.chunks){let o=F.o+c.off;const p=c.p.map(([ty,n])=>{const x=new TY[ty](F.b,o,n);o+=Math.ceil(x.byteLength/4)*4;return x})
  const [nv,nt,nr,rl,h,z,ar,an,dx,dy,hid,tr]=p,n=c.n,X=new Int16Array(dx.length),Y=new Int16Array(dy.length)
  for(let i=0,sx=0,sy=0;i<dx.length;i++){X[i]=sx+=dx[i];Y[i]=sy+=dy[i]}
  for(let i=0;i<n;i++){d[(id0+i)*2]=h[i];d[(id0+i)*2+1]=z[i];for(let y=0;y<H.years;y++)a[y*rows*TW+id0+i]=an[y*n+i]}
  let nw=0;for(let i=0;i<dx.length;i++)nw+=hid[i>>3]>>(7-(i&7))&1?0:1
  // roof corners first, then four corners per wall; triangles are listed large building to small so a prefix can be drawn
  const N=dx.length+nw*4,D=new ArrayBuffer(N*12),Ds=new Int16Array(D),Du=new Uint32Array(D),Db=new Int8Array(D),IX=N>65535?Uint32Array:Uint16Array,I=new IX(nw*6+tr.length)
  const put=(o,x,y,id,u,a,b,len=0)=>{Ds[o*6+5]=len;Ds[o*6]=x;Ds[o*6+1]=y;Du[o*3+1]=id+u*16777216;Db[o*12+8]=a;Db[o*12+9]=b}
  const cw=new Uint32Array(n+1),ct=new Uint32Array(n+1),cv=new Uint32Array(n+1);let v=0,w=0,s=0,rp=0,o4=dx.length
  for(let i=0;i<n;i++){const id=id0+i;let left=nv[i],st=v
   for(let r=0;r<nr[i];r++){const m=r<nr[i]-1?rl[rp++]:left;left-=m
    for(let e=0;e<m;e++){const f=st+e,g=st+(e+1)%m;put(f,X[f],Y[f],id,1,0,0);if(hid[f>>3]>>(7-(f&7))&1)continue
     let a=Y[g]-Y[f],b=X[f]-X[g];const l=Math.hypot(a,b)||1,q=Math.round(l*.5);a=Math.round(a/l*127)||0;b=Math.round(b/l*127)||0;if(!a&&!b)a=1
     put(o4,X[f],Y[f],id,0,a,b,q);put(o4+1,X[g],Y[g],id,0,a,b,q);put(o4+2,X[f],Y[f],id,1,a,b,q);put(o4+3,X[g],Y[g],id,1,a,b,q)
     I[w++]=o4;I[w++]=o4+1;I[w++]=o4+2;I[w++]=o4+2;I[w++]=o4+1;I[w++]=o4+3;o4+=4}st+=m}
   for(let k=0;k<nt[i]*3;k++,s++)I[nw*6+s]=v+tr[s]
   v+=nv[i];cv[i+1]=v;cw[i+1]=w;ct[i+1]=s}
  const va=gl.createVertexArray();gl.bindVertexArray(va);buf(D,0,[[0,2,gl.SHORT,0],[1,1,gl.UNSIGNED_INT,4,1],[2,2,gl.BYTE,8],[3,1,gl.UNSIGNED_SHORT,10,1]],12)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,I,gl.STATIC_DRAW)
  gl.bindVertexArray(null);gl.bindBuffer(gl.ARRAY_BUFFER,null)
  chunks.push({x:c.x,y:c.y,hm:c.hm,z:c.z,n,id0,va,rs:nw*6*IX.BYTES_PER_ELEMENT,it:IX===Uint32Array?gl.UNSIGNED_INT:gl.UNSIGNED_SHORT,cw,ct,cv,X,Y,h,ar,an,nr,rl:rl.length?rl:null});id0+=n
  if(performance.now()-last>10){await pause();last=performance.now()}}
 texA=tex(gl.RED_INTEGER,gl.R8I,gl.BYTE,TW,rows*(H.years+1),a);texB=tex(gl.RG_INTEGER,gl.RG16UI,gl.UNSIGNED_SHORT,TW,rows,d);map.painter.context.setDirty()
 ready=true;nightRows();map.triggerRepaint();document.dispatchEvent(new Event('cm:city'))
}
async function loadTrees(url){
 treesState=1;const F=await unzip(url),m=crown(),mb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,mb);gl.bufferData(gl.ARRAY_BUFFER,m.a,gl.STATIC_DRAW);P.mesh=m;const ib=gl.createBuffer();gl.bindVertexArray(null);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,m.i,gl.STATIC_DRAW)
 let last=performance.now()
 for(const c of F.h.chunks){const va=gl.createVertexArray();gl.bindVertexArray(va);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bindBuffer(gl.ARRAY_BUFFER,mb)
  for(const [l,o] of [[0,0],[1,12]]){gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,3,gl.FLOAT,false,24,o)}
  buf(new Uint8Array(F.b,F.o+c.off,c.n*8),1,[[2,3,gl.UNSIGNED_SHORT,0],[3,2,gl.UNSIGNED_BYTE,6]],8);gl.bindVertexArray(null);treeCh.push({...c,va})
  if(performance.now()-last>10){await pause();last=performance.now()}}
 const g=F.h.g,ga=new Int8Array(g.w*g.h*(g.n+1));ga.set(new Int8Array(F.b,F.o+g.off,g.w*g.h*g.n));P.g=g;P.gt=tex(gl.RED_INTEGER,gl.R8I,gl.BYTE,g.w,g.h*(g.n+1),ga);nightRows()
 gl.bindBuffer(gl.ARRAY_BUFFER,null);map.painter.context.setDirty();treesState=2;painted=false;map.triggerRepaint()
}
// night heat pattern: one value per building (and per crown cell) in the block after the last year
let nightAt=null
function nightRows(){
 if(!nightAt||!ready)return
 const ll=(x,y)=>new maplibregl.MercatorCoordinate(.5+(H.o[0]+x/H.k)/HR,.5-(H.o[1]+y/H.k)/HR).toLngLat(),q=(x,y)=>{const l=ll(x,y);return Math.max(-120,Math.min(120,Math.round(nightAt(l.lat,l.lng)*20)))}
 const put=(t,y,w,h,d)=>{gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);gl.texSubImage2D(gl.TEXTURE_2D,0,0,y,w,h,gl.RED_INTEGER,gl.BYTE,d)}
 if(!P.nA){const d=new Int8Array(TW*rows);for(const c of chunks)for(let i=0;i<c.n;i++){let x=0,y=0;const s=c.cv[i],e=c.cv[i+1];for(let k=s;k<e;k++){x+=c.X[k];y+=c.Y[k]}d[c.id0+i]=q(c.x+x/(e-s)*.05,c.y+y/(e-s)*.05)}
  put(texA,rows*H.years,TW,rows,d);P.nA=1}
 if(P.g&&!P.nG){const g=P.g,[x0,y0,x1,y1]=g.b,d=new Int8Array(g.w*g.h);for(let y=0;y<g.h;y++)for(let x=0;x<g.w;x++)d[y*g.w+x]=q(x0+(x+.5)/g.w*(x1-x0),y1-(y+.5)/g.h*(y1-y0))
  put(P.gt,g.h*g.n,g.w,g.h,d);P.nG=1}
 map.painter.context.setDirty();painted=false;map.triggerRepaint()
}
// matrix from chunk-local metres (east, north, up) to clip space
function local(x,y){const s=1/(H.k*HR),ox=.5+(H.o[0]+x/H.k)/HR,oy=.5-(H.o[1]+y/H.k)/HR,m=mat,o=new Float32Array(16)
 for(let i=0;i<4;i++){o[i]=m[i]*s;o[4+i]=-m[4+i]*s;o[8+i]=m[8+i]*s;o[12+i]=m[i]*ox+m[4+i]*oy+m[12+i]}return o}
const at=(m,x,y,z)=>[m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[3]*x+m[7]*y+m[11]*z+m[15]]
// visible? and how many screen pixels one metre covers there
function view(c,ppm,wc){const m=local(c.x,c.y),z0=relief?c.z[0]:0,z1=(relief?c.z[1]:0)+c.hm*ex,S=H.cs;let l=0,r=0,b=0,u=0,k=0,near=1e9
 for(let i=0;i<8;i++){const p=at(m,i&1?S+30:-30,i&2?S+30:-30,i&4?z1:z0);if(p[0]<-p[2])l++;if(p[0]>p[2])r++;if(p[1]<-p[2])b++;if(p[1]>p[2])u++;if(p[2]<=0)k++;near=Math.min(near,p[2])}
 if(l>7||r>7||b>7||u>7||k>7)return null;return{c,m,near,px:ppm*wc/Math.max(near,wc*.3)}}
const bis=(a,v)=>{let lo=0,hi=a.length;while(lo<hi){const m=lo+hi>>1;a[m]>=v?lo=m+1:hi=m}return lo} // a is sorted large to small
function state(u,n,s){const N=s.v.length,v=new Float32Array(8),c=new Float32Array(24);for(let i=0;i<8;i++){const q=Math.min(i,N-1);v[i]=s.v[q]+(i>=N?(i-N+1)*1e3:0);c.set(rgb(s.c[q]),i*3)}
 gl.uniform1fv(u['uV'+n],v);gl.uniform3fv(u['uC'+n],c);gl.uniform1i(u['uJ'+n],s.j);gl.uniform4f(u['uS'+n],s.m,s.k,s.neutral?1:0,s.zero);gl.uniform3fv(u['uN'+n],rgb(s.neutral||'#ffffff'))}
let painted=false,fbo=null,texP=null
function paint(){const h=rows+(P.g?P.g.h:0),fb=gl.getParameter(gl.FRAMEBUFFER_BINDING),vp=gl.getParameter(gl.VIEWPORT),{p,u}=P.p
 if(!texP||P.ph!==h){texP=tex(gl.RGBA,gl.RGBA8,gl.UNSIGNED_BYTE,TW,h,null);P.ph=h;fbo=fbo||gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texP,0)}
 gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.viewport(0,0,TW,h);gl.disable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);gl.disable(gl.SCISSOR_TEST);gl.useProgram(p)
 gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,P.gt||texA);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texA)
 gl.uniform1i(u.uA,0);gl.uniform1i(u.uG,1);gl.uniform1i(u.uRows,rows);gl.uniform3i(u.uGS,P.g?P.g.w:0,P.g?P.g.h:0,0);gl.uniform1i(u.uJN,H.years);gl.uniform2f(u.uNW,A.n,B.n);gl.uniform1f(u.uT,t);state(u,0,A);state(u,1,B)
 gl.bindVertexArray(P.va);gl.drawArrays(gl.TRIANGLES,0,3);gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.viewport(...vp);painted=true}
// colour fades, then the colour texture (used by the drawing below and by the realistic mode, assets/real.js)
function colours(){if(anim){const x=(performance.now()-anim.t0)/anim.d;t=x>=1?1:x<.5?2*x*x:1-(2-2*x)**2/2;if(x>=1)anim=null;else map.triggerRepaint();painted=false}
 gl.disable(gl.BLEND);gl.disable(gl.STENCIL_TEST);gl.colorMask(true,true,true,true);if(!painted)paint()}
const stats={walls:0,roofs:0,trees:0,tris:0,calls:0}
const layer={id:'bld',type:'custom',renderingMode:'3d',
 onAdd(m,g){gl=g;P.b=prog(BV,BF);P.t=prog(TV,RF);P.p=prog(PV,PF);P.va=gl.createVertexArray()},
 render(g,args){mat=args.defaultProjectionData?args.defaultProjectionData.mainMatrix:args
  Object.assign(stats,{walls:0,roofs:0,trees:0,tris:0,calls:0});if(!ready)return
  if(API.real){API.real(gl,mat);gl.bindVertexArray(null);return}
  if(!visible)return
  const z=map.getZoom(),c=map.getCenter(),mc=maplibregl.MercatorCoordinate.fromLngLat(c),ppm=512*2**z/(HR*H.k),wc=mat[3]*mc.x+mat[7]*mc.y+mat[15]
  const vis=chunks.map(k=>view(k,ppm,wc)).filter(Boolean).sort((p,q)=>p.near-q.near) // near first: hidden pixels are skipped early
  colours()
  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.depthMask(true);gl.colorMask(true,true,true,true);gl.enable(gl.CULL_FACE);gl.frontFace(gl.CCW);gl.cullFace(gl.BACK)
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,texB);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texP)
  const min=lite?5:3 // buildings narrower than this many pixels are left out
  for(const v of vis){const s=min/v.px;v.n=bis(v.c.ar,s*s)}
  {const {p,u}=P.b;gl.useProgram(p);gl.uniform1i(u.uP,0);gl.uniform1i(u.uB,1);gl.uniform1i(u.uSel,sel);gl.uniform1f(u.uEx,ex);gl.uniform1f(u.uRel,relief?1:0)
   gl.uniform3fv(u.uSun,sun.d);gl.uniform3fv(u.uSunC,sun.col);gl.uniform1f(u.uDif,sun.dif)
   for(const v of vis){const w=v.c.cw[v.n],r=v.c.ct[v.n];if(!v.n)continue;gl.uniformMatrix4fv(u.uM,false,v.m);gl.bindVertexArray(v.c.va)
    if(w)gl.drawElements(gl.TRIANGLES,w,v.c.it,0);gl.drawElements(gl.TRIANGLES,r,v.c.it,v.c.rs);stats.calls+=2;stats.walls+=w/6;stats.roofs+=r/3;stats.tris+=(w+r)/3}}
  if(trees&&z>14.8){if(!treesState)loadTrees(API.base+'trees.bin').catch(e=>{treesState=3;console.warn('trees',e)})
   if(treesState===2){const {p,u}=P.t,grow=.3+.7*Math.min(1,(z-14.8)/.5);gl.useProgram(p);gl.uniform1i(u.uP,0);gl.uniform4fv(u.uGB,P.g.b);gl.uniform3i(u.uGS,P.g.w,P.g.h,rows);gl.uniform1f(u.uEx,ex);gl.uniform1f(u.uRel,relief?1:0);gl.uniform1f(u.uGrow,grow);gl.uniform3fv(u.uSun,sun.d);gl.uniform3fv(u.uSunC,sun.col);gl.uniform1f(u.uDif,sun.dif)
    gl.uniform3fv(u.uG0,rgb(dark?'#2f5b45':'#5d8a5a'));gl.uniform3fv(u.uG1,rgb(dark?'#4b7a58':'#8db07a'))
    const tv=treeCh.map(k=>view(k,ppm,wc)).filter(Boolean).sort((a,b)=>a.near-b.near);let left=lite?14000:60000
    for(const v of tv){const f=Math.min(1,Math.max(0,(v.px-.25)/.95)),n=Math.min(left,Math.round(v.c.n*f*(lite?.5:1)));if(n<1)continue;left-=n
     gl.uniformMatrix4fv(u.uM,false,v.m);gl.bindVertexArray(v.c.va);gl.uniform2f(u.uO,v.c.x,v.c.y);const near=v.px>1.1,nv=near?P.mesh.all:P.mesh.far;gl.drawElementsInstanced(gl.TRIANGLES,nv,gl.UNSIGNED_SHORT,near?0:P.mesh.all*2,n);stats.calls++;stats.trees+=n;stats.tris+=n*nv/3}}}
  gl.bindVertexArray(null);gl.disable(gl.CULL_FACE)}}
// which building is under a screen point? (roof or wall nearest to the camera)
function pick(pt){if(!ready||!visible||!mat)return null
 const w=map.getCanvas().clientWidth,hh=map.getCanvas().clientHeight,g=maplibregl.MercatorCoordinate.fromLngLat(map.unproject(pt)),gx=((g.x-.5)*HR-H.o[0])*H.k,gy=((.5-g.y)*HR-H.o[1])*H.k,reach=1+Math.tan(map.getPitch()*Math.PI/180)*1.15
 let best=null;const inside=(q,x,y)=>{let r=false;for(let i=0,j=q.length-1;i<q.length;j=i++){const a=q[i],b=q[j];if(a[1]>y!==b[1]>y&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])r=!r}return r}
 for(const c of chunks){const dx=gx-c.x,dy=gy-c.y,far=c.hm*ex*reach+120;if(dx<-far||dy<-far||dx>H.cs+far||dy>H.cs+far)continue
  const m=local(c.x,c.y),scr=(x,y,z)=>{const p=at(m,x,y,z);return[(p[0]/p[2]*.5+.5)*w,(.5-p[1]/p[2]*.5)*hh,p[2]]}
  for(let i=0;i<c.n;i++){const s=c.cv[i],e=c.cv[i+1],he=c.h[i]*.1*ex,x=c.X[s]*.05,y=c.Y[s]*.05,r=he*reach+Math.sqrt(c.ar[i])*2.2+15;if(Math.abs(x-dx)>r||Math.abs(y-dy)>r)continue
   const R=[],Q=[];for(let k=s;k<e;k++){R.push(scr(c.X[k]*.05,c.Y[k]*.05,he));Q.push(scr(c.X[k]*.05,c.Y[k]*.05,0))}
   let dep=null;const d=a=>a.reduce((u,v)=>u+v[2],0)/a.length
   if(inside(R,pt.x,pt.y))dep=d(R);for(let k=0;k<R.length;k++){const l=(k+1)%R.length,q=[Q[k],Q[l],R[l],R[k]];if(inside(q,pt.x,pt.y)){const v=d(q);if(dep==null||v<dep)dep=v}}
   if(dep!=null&&(!best||dep<best.dep)){const id=c.id0+i,nm=H.names[id];best={dep,id,h:c.h[i]/10,area:c.ar[i],a:y_=>{const v=c.an[y_*c.n+i];return v===NOD?null:v/10},name:nm&&nm[0]||'',floors:nm&&nm[1]||0}}}}
 return best}
function go(s,d=900){if(anim)t=1;A=B;B={...blank,...s};if(d>0){t=0;anim={t0:performance.now(),d}}else{t=1;anim=null}painted=false;map&&map.triggerRepaint()}
const needTrees=()=>{if(!treesState)loadTrees(API.base+'trees.bin').catch(e=>{treesState=3;console.warn('trees',e)})}
const API=window.City={base:'data/heat3d/',layer,stats,pick,
 // what the realistic mode (assets/real.js) needs to draw the same city; City.real = its draw function while it is on
 real:null,core:{prog,unzip,pause,bis,view,local,colours,needTrees,TW,HR,get map(){return map},get gl(){return gl},get H(){return H},get P(){return P},get chunks(){return chunks},get treeCh(){return treeCh},get rows(){return rows},
  get texB(){return texB},get texP(){return texP},get ex(){return ex},get visible(){return visible},get trees(){return trees},get relief(){return relief},get sel(){return sel}},
 init(m){map=m;const sl=m.setLight.bind(m);m.setLight=l=>{API.light(l);return sl(l)}
  loadBuildings(API.base+'buildings.bin').catch(e=>console.warn('buildings',e))},
 night:f=>{nightAt=f;P.nA=P.nG=0;nightRows()}, // f(lat, lon) -> C above the city at night
 // colours: year j on the heat scale / plain colour / live estimate m + k * anomaly + n * night pattern on its own scale
 year:(j,d)=>go({j},d),plain:(c,d)=>go({neutral:c},d),live:(m,k,stops,d,n=0)=>go({m,k,n,zero:1,v:stops.filter((_,i)=>i%2===0),c:stops.filter((_,i)=>i%2)},d),
 light(l){const [,az,po]=l.position||[1,200,40],a=az*Math.PI/180,q=po*Math.PI/180,c=l.color&&l.color[0]==='#'?rgb(l.color):[1,1,1]
  sun={d:[Math.sin(a)*Math.sin(q),Math.cos(a)*Math.sin(q),Math.cos(q)],col:c.map(v=>.6+.4*v),dif:Math.min(.46,(l.intensity??.42))};map&&map.triggerRepaint()},
 set height(v){ex=v;map&&map.triggerRepaint()},set visible(v){visible=v;map&&map.triggerRepaint()},set trees(v){trees=v;map&&map.triggerRepaint()},set lite(v){lite=v;map&&map.triggerRepaint()},get lite(){return lite},set relief(v){relief=v;map&&map.triggerRepaint()},
 set dark(v){dark=v;map&&map.triggerRepaint()},set selected(v){sel=v==null?-1:v;map&&map.triggerRepaint()},get ready(){return ready},get chunks(){return chunks},get treesState(){return treesState}}
})()
