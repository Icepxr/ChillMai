// CHILLMAI realistic mode ("สมจริง"): an optional second way to draw the same 3D city. Off = nothing here runs and the map looks as before.
// How a frame is made: MapLibre draws the flat layers (satellite picture, roads, water, heat) -> that image becomes the ground colour ->
// sky, ground, far hills, buildings, roofs and trees are drawn into an off-screen image with one sun / moon and one shadow map ->
// ambient occlusion and a light bloom -> canvas. Labels and pins are HTML above the canvas, so post-processing never touches them.
// Data (data/real, built by scripts/real/*.py): sat.webp + wide.webp = Sentinel-2, median of six clear dates (10 m); dem.png + ground.png =
// Copernicus DEM; roofs.bin = roof shape and colour per building. Windows, roof shapes and leaves are generated, not surveyed.
;(()=>{'use strict'
const C=City.core,DATA='data/real/',TOUCH=matchMedia('(pointer:coarse)').matches,D2R=Math.PI/180
const store={get:k=>{try{return localStorage.getItem(k)}catch(e){return null}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}}}
let gl=null,R=null,on=false,busy=0,hour=Math.min(24,Math.max(0,parseFloat(store.get('cm-real-h')??15.5)||0)),heatOn=store.get('cm-real-heat')==='1'
const stats={calls:0,tris:0,trees:0,shadow:0,scale:1}

// ---------- shaders ----------
const HEAD='#version 300 es\nprecision highp float;precision highp int;precision highp usampler2D;precision highp sampler2DShadow;\n'
// light, sky, shadow and fog shared by every material. World = metres east / north / up from uOrg.
const LIGHT=`uniform vec3 uEye,uSun,uSunC,uZen,uHor,uGnd;uniform vec4 uFog;uniform vec2 uOrg;uniform float uNight,uDirect,uTexel,uShOn,uTime;uniform mat4 uSh;
uniform sampler2D uNz;uniform sampler2DShadow uShT;
vec3 lin(vec3 c){return pow(c,vec3(2.2));}
vec4 nz(vec2 p){return texture(uNz,p);}
float shade(vec3 w,vec3 n){if(uShOn<.01)return 1.;vec4 q=uSh*vec4(w+n*uTexel*1.6,1.);vec3 s=q.xyz*.5+.5;
 vec2 e=min(s.xy,1.-s.xy);float k=clamp(min(e.x,e.y)*24.,0.,1.);if(k<=0.||s.z>=1.)return 1.;
 float a=0.;
#ifdef SOFT
 vec2 t=1./vec2(textureSize(uShT,0));for(int i=0;i<4;i++){vec2 o=vec2(i&1,i>>1)*1.3-.65;a+=texture(uShT,vec3(s.xy+o*t,s.z));}a*=.25;
#else
 a=texture(uShT,s);
#endif
 return mix(1.,a,k*uShOn);}
vec3 amb(vec3 n){float u=n.z*.5+.5;return mix(uGnd,mix(uHor*.62,uZen*.62+uHor*.42,clamp(n.z,0.,1.)),u);}
float hash(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
vec3 sky(vec3 d,float cl){float z=max(d.z,0.);vec3 c=mix(uZen,uHor,pow(1.-z,3.2));float m=max(dot(d,uSun),0.);
 c+=uSunC*(pow(m,6.)*.022+pow(m,48.)*.05+smoothstep(.9993,.9997,m)*mix(9.,14.,uNight));
 if(cl>.5){if(uNight>.2&&z>.02){vec2 g=floor(d.xy/(d.z+.35)*210.);float s=hash(g);c+=vec3(.75,.85,1.)*step(.9965,s)*uNight*.5*z;}
  if(z>.012){vec2 p=d.xy/(z+.10)*.11+uTime;float n=nz(p).r*.6+nz(p*2.7+.3).r*.28+nz(p*7.1).r*.12,k=smoothstep(.44,.66,n)*smoothstep(.012,.07,z);
   float th=nz(p+uSun.xy*.018).r;c=mix(c,(uHor*.75+uZen*.35)*.8+uSunC*(.12+.22*clamp((n-th)*2.4+.45,0.,1.)),k*.85);}}
 return c;}
vec3 fog(vec3 c,vec3 w){vec3 v=w-uEye;float d=length(v),f=1.-exp(-max(d-uFog.x,0.)/uFog.y);vec3 h=uHor+uSunC*pow(max(dot(v/d,uSun),0.),6.)*.02;return mix(c,h,f*uFog.z);}
vec3 tone(vec3 c){c*=uFog.w;c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);return pow(clamp(c,0.,1.),vec3(1./2.2));}
vec4 done(vec3 c,vec3 w,float a){c=fog(c,w);return vec4(uDirect>.5?tone(c):min(c,vec3(40.)),a);}
`
const IDS=`uniform sampler2D uP,uRC;uniform usampler2D uB;uniform float uHeat,uEx,uRel;uniform int uSel;
vec4 rc(int id){return texelFetch(uRC,ivec2(id&2047,id>>11),0);}
vec2 dim(int id){return vec2(texelFetch(uB,ivec2(id&2047,id>>11),0).rg)*.1;}
vec3 tint(vec3 c,int id){vec3 h=pow(texelFetch(uP,ivec2(id&2047,id>>11),0).rgb,vec3(2.2));c=mix(c,h*(.45+1.1*dot(c,vec3(.333))),uHeat);return id==uSel?mix(c,vec3(1.,.72,.2),.6):c;}
`
const SHV={
// far hills and the country around the study area
wide:[HEAD+`layout(location=0) in vec2 aP;layout(location=1) in vec2 aZ;layout(location=2) in vec2 aN;uniform mat4 uM;uniform vec2 uO,uC;uniform vec4 uWB;uniform float uRel;out vec3 vW,vN;out vec2 vT,vA;
void main(){vA=aP;vW=vec3(aP-uC,mix(aZ.x,aZ.y,uRel));vN=normalize(vec3(aN,1.));vT=(aP-uWB.xy)/(uWB.zw-uWB.xy);vT.y=1.-vT.y;gl_Position=uM*vec4(vW,1.);}`,
HEAD+LIGHT+`uniform sampler2D uTx;uniform vec4 uBox;in vec3 vW,vN;in vec2 vT,vA;out vec4 o;void main(){if(all(greaterThan(vA,uBox.xy))&&all(lessThan(vA,uBox.zw)))discard;
 vec3 a=lin(texture(uTx,vT).rgb)*(.88+.24*nz(vA/256.).g)*(.92+.16*nz(vA/1024.).g),n=normalize(vN);o=done(a*(uSunC*max(dot(n,uSun),0.)*.85+amb(n)),vW,0.);}`],
// ground of the study area: colour = what MapLibre has just drawn there (satellite picture, roads, heat ...); pure blue marks water
ground:[HEAD+`layout(location=0) in vec2 aP;layout(location=1) in float aZ;uniform mat4 uM;uniform vec2 uC;uniform float uRel;out vec3 vW;void main(){vW=vec3(aP-uC,aZ*uRel);gl_Position=uM*vec4(vW,1.);}`,
HEAD+LIGHT+`uniform sampler2D uMap;uniform vec2 uRes;in vec3 vW;out vec4 o;void main(){vec3 s=texture(uMap,gl_FragCoord.xy/uRes).rgb;vec2 p=vW.xy+uOrg;float d=length(vW-uEye);
 float f=clamp(s.b-max(s.r,s.g),0.,1.),m=smoothstep(.30,.72,f);if(f>.24){s=clamp((s-vec3(0,0,f))/max(1.-f,.1),0.,1.);s.b=min(s.b,min(s.r,s.g));}
 vec3 a=lin(s);vec4 n1=nz(p/8.),n2=nz(p/64.),n3=nz(p/2.);float green=clamp((s.g-max(s.r,s.b))*9.,0.,1.),near=1.-smoothstep(250.,900.,d);
 a*=(.72+.56*n2.r)*mix(1.,.62+.76*n1.g,.55+.3*green)*mix(1.,.6+.8*n3.g,near*(.35+.4*green));
 a=mix(a,a*vec3(.92,1.06,.78),green*n2.g);
 vec3 n=normalize(vec3((n1.ba-.5)*(.25+.75*green)*near,1.));float sh=shade(vW,vec3(0,0,1));
 vec3 c=a*(uSunC*max(dot(n,uSun),0.)*sh+amb(n))+a*vec3(1.,.72,.40)*uNight*1.7*dot(s,vec3(.5,.35,.15));
 if(m>.02){vec3 v=normalize(vW-uEye);vec2 r=(nz(p/16.+uTime*3.).ba-.5)+(nz(p/4.-uTime*5.).ba-.5)*.6;vec3 w=normalize(vec3(r*.07*(1.-smoothstep(600.,2500.,d)),1.)),q=reflect(v,w);q.z=abs(q.z);
  float fr=.03+.97*pow(1.-max(dot(-v,w),0.),5.);vec3 deep=vec3(.040,.062,.045)*(uSunC*max(uSun.z,0.)*.5*(.35+.65*sh)+amb(vec3(0,0,1)));
  c=mix(c,mix(deep,sky(q,0.),clamp(fr*1.25+.05,0.,1.))+uSunC*pow(max(dot(q,uSun),0.),180.)*1.6*sh,m);}
 o=done(c,vW,0.);}`],
// buildings: same corner data as the plain mode; walls get windows, flat roofs get weathering
bld:[HEAD+IDS+`layout(location=0) in vec2 aP;layout(location=1) in uint aI;layout(location=2) in vec2 aN;layout(location=3) in uint aL;uniform mat4 uM;uniform vec2 uO;uniform int uNR;
out vec3 vW,vN;out vec4 vU;flat out int vI;flat out vec4 vR;out vec3 vC;
void main(){int id=int(aI&0xffffffu);float up=float(aI>>24);vec2 hz=dim(id);bool roof=aN==vec2(0.);vR=rc(id);int k=int(vR.a*255.+.5)>>6;float h=hz.x*uEx,z=up*h;if(roof&&k>0)z-=min(.55,h*.3);
 float g=uRel*(hz.y-3.*(1.-up)),len=float(aL)*.1,s=float((gl_VertexID-uNR)&1);vN=roof?vec3(0,0,1):vec3(normalize(aN),0.);vU=vec4(s*len,up*h,len,h);vI=roof?-id-1:id;
 vW=vec3(aP*.05+uO,z+g);vC=tint(pow(vR.rgb,vec3(2.2)),id);gl_Position=uM*vec4(aP*.05,z+g,1.);}`,
HEAD+LIGHT+IDS+`in vec3 vW,vN;in vec4 vU;flat in int vI;flat in vec4 vR;in vec3 vC;out vec4 o;
void main(){vec3 n=normalize(vN),v=normalize(vW-uEye);vec2 p=vW.xy+uOrg;float sh=shade(vW,n),nl=max(dot(n,uSun),0.);
 if(vI<0){vec4 a=nz(p/32.),b=nz(p/4.);vec3 c=vC*(.66+.5*a.r)*(.78+.44*b.g)*mix(1.,.88,smoothstep(.50,.80,a.g));o=done(c*(uSunC*nl*sh+amb(n)),vW,1.);return;}
 float r=hash(vec2(vI&1023,vI>>10)+.5),r2=fract(r*57.31),r3=fract(r*911.7),H=vU.w,L=vU.z,u=vU.x,z=vU.y;
 // plaster colours seen in Chiang Mai: white, cream, grey, brick, pale green / blue; towers mostly white or grey
 vec3 w=r<.34?vec3(.70,.68,.62):r<.56?vec3(.66,.58,.44):r<.74?vec3(.44,.44,.43):r<.84?vec3(.40,.22,.15):r<.92?vec3(.46,.54,.44):vec3(.44,.52,.60);if(H>18.)w=mix(vec3(.66,.65,.62),vec3(.42,.42,.41),step(.6,r));
 w=tint(mix(w,vC,.10),vI);
 float st=nz(vec2(u/16.,z/64.)+r).b,gr=nz(vec2(u,z)/8.+r).r;w*=(.80+.36*gr)*mix(1.,.70+.45*st,.6)*mix(.72,1.,smoothstep(0.,2.2,z))*mix(.86,1.,smoothstep(0.,.9,H-z));
 float nf=max(1.,floor(H/3.25)),fh=H/nf,nx=max(1.,floor((L-.5)/mix(2.5,4.1,r2)));vec2 q=vec2(clamp((u-.25)/max(L-.5,.1),0.,.9999)*nx,z/fh),e=fwidth(q),id=floor(q),f=q-id;bool shop=H>5.8&&H<17.&&r3<.55&&id.y<.5;
 vec4 b=shop?vec4(.07,.93,.02,.74):H>18.&&r3>.55?vec4(.05,.95,.24,.92):vec4(.24-.08*r3,.76+.08*r3,.28,.76);
 vec2 A=smoothstep(b.xz-e*.6,b.xz+e*.6,f)*(1.-smoothstep(b.yw-e*.6,b.yw+e*.6,f));float full=(b.y-b.x)*(b.w-b.z),lod=smoothstep(.28,.75,max(e.x,e.y)),win=mix(A.x*A.y,full,lod)*step(1.6,L)*step(2.2,H);
 float led=(1.-smoothstep(.05,.05+e.y*1.5,f.y))*step(.5,id.y)*(1.-lod);w*=1.-.22*led;
 vec3 c=w*(uSunC*nl*sh+amb(n)*mix(.62,1.,smoothstep(0.,9.,z)));
 float rnd=hash(id+vec2(vI&511,vI>>9)),day=1.-uNight;vec3 rf=reflect(v,n);float fr=.10+.55*pow(1.-abs(dot(v,n)),4.);
 float top=smoothstep(b.w-.20,b.w,f.y)*(1.-lod);vec3 g=mix(vec3(.055,.063,.070),vec3(.24,.22,.19),step(.62,rnd)*.6)*(uSunC*nl*sh*.6+amb(n))*(1.-.55*top)+sky(vec3(rf.xy,abs(rf.z)),0.)*fr*(.6+.4*sh);
 if(shop&&rnd>.45)g=mix(vec3(.42,.42,.40),vec3(.16,.26,.36),step(.8,rnd))*(.82+.18*step(.5,fract(z*5.)))*(uSunC*nl*sh+amb(n)*.8);
 float lit=mix(step(shop?.45:.60,fract(rnd*7.3)),.42,lod);g+=mix(vec3(1.,.62,.28),vec3(.85,.92,1.),step(.8,fract(rnd*31.)))*lit*uNight*(shop?1.5:.95)*(.55+.45*fract(rnd*17.));
 c=mix(c,g,win);
 if(shop==false&&H>5.8&&H<17.&&r3<.55){float sg=smoothstep(.02,.04,f.y)*(1.-smoothstep(.20,.22,f.y))*step(abs(id.y-1.),.1)*(1.-lod);vec3 sc=hash(vec2(vI&255,3.))<.5?vec3(.55,.10,.08):vec3(.10,.24,.42);c=mix(c,sc*(uSunC*nl*sh+amb(n)+uNight*1.1),sg*.85);}
 c+=w*vec3(1.,.66,.36)*uNight*.34*exp(-z/4.5);
 o=done(c,vW,1.);}`],
// pitched roofs: instances of one 6-triangle shape (gable / hip)
roof:[HEAD+IDS+`layout(location=0) in vec4 aV;layout(location=1) in vec2 aO;layout(location=2) in uint aI;layout(location=3) in vec4 aS;uniform mat4 uM;uniform vec2 uO;out vec3 vW,vN;out vec2 vU;out vec3 vC;flat out int vK;
void main(){int id=int(aI&0xffffffu),st=int((aI>>24)&7u);float lift=float(aI>>27)*.25,L=aS.x*.2,B=aS.y*.2,a=aS.z*3.14159265/256.,rise=aS.w*.1;vec2 hz=dim(id);vec4 q=rc(id);vK=int(q.a*255.+.5)>>6;
 float rx=st==1?max(L-B,0.):L;vec3 p=vec3(aV.x*(aV.z>.5?rx:L),aV.y*B,aV.z*rise),n=aV.w<.5?normalize(vec3(0.,sign(aV.y+.001)*rise,B)):normalize(vec3(sign(aV.x)*rise,0.,max(L-rx,.001)));if(aV.w<.5&&aV.z>.5)n.y=aV.y>=0.?abs(n.y):-abs(n.y);
 n.y=aV.w<.5?(gl_VertexID<6?-abs(n.y):abs(n.y)):0.;float c=cos(a),s=sin(a);mat2 M=mat2(c,s,-s,c);vN=vec3(M*n.xy,n.z);vU=aV.w<.5?vec2(p.x,length(vec2(p.y,p.z-rise))):vec2(p.y,length(vec2(p.x-sign(aV.x)*rx,p.z-rise)));
 vec3 t=vec3(M*p.xy+aO*.05,hz.x*uEx-.14+lift+p.z+uRel*hz.y);vW=t+vec3(uO,0.);vC=tint(pow(q.rgb,vec3(2.2)),id);gl_Position=uM*vec4(t,1.);}`,
HEAD+LIGHT+`in vec3 vW,vN;in vec2 vU;in vec3 vC;flat in int vK;out vec4 o;void main(){vec3 n=normalize(vN);if(n.z<.05){o=done(vec3(.46,.40,.32)*(uSunC*max(dot(n,uSun),0.)*shade(vW,n)+amb(n)*.7),vW,1.);return;}
 vec4 a=nz((vW.xy+uOrg)/16.),b=nz(vU/vec2(8.,4.));vec2 t=vK==3?vec2(vU.x/.8,0.):vec2(vU.x/.45,vU.y/.38),e=fwidth(t);vec2 s=abs(fract(t)-.5)*2.,k=1.-smoothstep(.25,.8,e);
 float tile=1.-.30*k.x*smoothstep(.55,1.,s.x)-(vK==3?0.:.34*k.y*smoothstep(.6,1.,s.y));vec3 c=vC*(.70+.46*a.r)*(.72+.5*b.b)*tile;if(vK==2)c*=mix(vec3(.55,.42,.34),vec3(1.),smoothstep(.25,.5,vU.y));
 float sh=shade(vW,n);vec3 v=normalize(vW-uEye),h=normalize(uSun-v);c=c*(uSunC*max(dot(n,uSun),0.)*sh+amb(n))+uSunC*sh*pow(max(dot(n,h),0.),vK==3?60.:24.)*(vK==3?.22:.06);o=done(c,vW,1.);}`],
// trees: branches + leaf cards cut out by alpha test; shape group chosen from crown proportions (the species is not in the data)
tree:[HEAD+`layout(location=0) in vec3 aV;layout(location=1) in vec3 aN;layout(location=2) in vec3 aO;layout(location=3) in vec2 aS;layout(location=4) in vec3 aT;uniform mat4 uM;uniform vec2 uO;uniform float uEx,uRel;out vec3 vW,vN;out vec4 vT;flat out vec2 vH;
void main(){float h=aS.x*uEx,r=max(aS.y*.1,.8),q=fract(sin(dot(aO.xy,vec2(.129,.783)))*437.5),q2=fract(q*37.7),a=q*6.283,c=cos(a),s=sin(a);mat2 R=mat2(c,s,-s,c);
 float slim=h/(2.*r),kind=slim>1.9?1.:q2<.34?2.:0.,half_=kind>.5&&kind<1.5?.36:.31,mid=1.-half_*1.02;vec3 v=vec3(R*aV.xy,aV.z);float z=aT.z>.5?(mid+half_*v.z)*h:(aV.z*mid)*h;
 if(aT.z<.5)v.xy=v.xy*vec2(1.)*mix(1.,1.,aV.z);
 vW=vec3(aO.xy*.05+v.xy*r*1.06,z+uRel*(aO.z*.1-1.));vN=vec3(R*aN.xy,aN.z);vT=vec4((aT.x+kind)/3.,aT.y,aT.z,clamp(aV.z*.5+.5,0.,1.));vH=vec2(q,q2);gl_Position=uM*vec4(vW,1.);vW.xy+=uO;}`,
HEAD+LIGHT+`uniform sampler2D uLf,uP;uniform float uHeat;in vec3 vW,vN;in vec4 vT;flat in vec2 vH;out vec4 o;void main(){vec3 n=normalize(vN);float sh=shade(vW,n);
 if(vT.z<.5){o=done(vec3(.17,.125,.09)*(uSunC*max(dot(n,uSun),0.)*sh+amb(n)*.6),vW,1.);return;}
 vec4 t=texture(uLf,vT.xy);float lod=max(0.,.5*log2(max(dot(dFdx(vT.xy),dFdx(vT.xy)),dot(dFdy(vT.xy),dFdy(vT.xy)))*589824.));if(t.a*(1.+lod*.30)<.46)discard;
 vec3 g=mix(mix(vec3(.040,.078,.026),vec3(.092,.118,.040),vH.x*vH.x),vec3(.098,.090,.040),step(.88,vH.y))*(.50+.95*t.r/max(t.a,.02));
 float nl=dot(n,uSun),d=clamp(nl*.72+.28,0.,1.),th=pow(max(dot(normalize(vW-uEye),uSun),0.),4.)*.5;
 vec3 c=g*(uSunC*(d*mix(.10,1.,sh)+th*sh*vec3(1.1,1.2,.5))+amb(n)*mix(.45,1.15,vT.w))+g*vec3(1.,.7,.4)*uNight*.5*(1.-vT.w);o=done(c,vW,1.);}`],
sky:[HEAD+`out vec2 vQ;void main(){vQ=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(vQ,1.,1.);}`,HEAD+LIGHT+`uniform mat4 uInv;in vec2 vQ;out vec4 o;void main(){vec4 p=uInv*vec4(vQ,1.,1.);vec3 d=normalize(p.xyz/p.w-uEye);if(p.w<0.)d=-d;vec3 c=sky(d,1.);o=vec4(uDirect>.5?tone(c):min(c,vec3(40.)),0.);}`]}
const DEPF=HEAD+'void main(){}',DEP={
bld:HEAD+`precision highp usampler2D;uniform usampler2D uB;uniform sampler2D uRC;uniform float uEx,uRel;layout(location=0) in vec2 aP;layout(location=1) in uint aI;uniform mat4 uM;void main(){int id=int(aI&0xffffffu);float up=float(aI>>24);vec2 hz=vec2(texelFetch(uB,ivec2(id&2047,id>>11),0).rg)*.1;gl_Position=uM*vec4(aP*.05,up*hz.x*uEx+uRel*(hz.y-3.*(1.-up)),1.);}`}
const FS=HEAD+'in vec2 vQ;out vec4 o;uniform sampler2D uA,uD,uO,uBl;uniform mat4 uInv;uniform vec4 uK;uniform vec2 uPx;\n',FV=SHV.sky[0]
const POST={
ao:FS+`vec3 P(vec2 t){vec4 p=uInv*vec4(t*2.-1.,texture(uD,t).r*2.-1.,1.);return p.xyz/p.w;}
void main(){vec2 t=vQ*.5+.5;float z=texture(uD,t).r;if(z>=1.){o=vec4(1.);return;}vec3 p=P(t),a=P(t+vec2(uPx.x,0))-p,b=p-P(t-vec2(uPx.x,0)),c=P(t+vec2(0,uPx.y))-p,d=p-P(t-vec2(0,uPx.y));
 vec3 n=normalize(cross(dot(a,a)<dot(b,b)?a:b,dot(c,c)<dot(d,d)?c:d));float e=length(p-uK.xyz),r=clamp(e*.014,1.4,14.),px=min(uK.w*r/e,.09),s=0.,g=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))*6.283;
 for(int i=0;i<9;i++){float q=(float(i)+.6)/9.,f=g+float(i)*2.4;vec3 v=P(t+vec2(cos(f),sin(f)*uPx.y/uPx.x)*q*px)-p;float l=dot(v,v);s+=max(0.,dot(v,n)-.03*r)/(l+.02*r*r)*max(0.,1.-l/(r*r*2.5))*r;}
 o=vec4(mix(clamp(1.-s*.13,.25,1.),1.,smoothstep(3000.,8000.,e)));}`,
bright:FS+`void main(){vec2 t=vQ*.5+.5;vec3 c=vec3(0);for(int i=0;i<4;i++)c+=min(texture(uA,t+(vec2(i&1,i>>1)-.5)*uPx*2.).rgb,vec3(6.));c*=.25*uK.x;float l=max(c.r,max(c.g,c.b));o=vec4(c*max(l-uK.y,0.)/max(l,1e-3),1.);}`,
blur:FS+`void main(){vec2 t=vQ*.5+.5;o=texture(uA,t)*.204+(texture(uA,t+uPx*1.4)+texture(uA,t-uPx*1.4))*.304+(texture(uA,t+uPx*3.3)+texture(uA,t-uPx*3.3))*.094;}`,
// last step: AO (smoothed), bloom, tone curve; depth is passed on so MapLibre's later layers sit correctly behind the buildings
out:FS+`vec3 tone(vec3 c){c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);return pow(clamp(c,0.,1.),vec3(1./2.2));}
void main(){vec2 t=vQ*.5+.5;vec4 c=texture(uA,t);float d=texture(uD,t).r;if(uK.x>.5){float a=0.;for(int i=0;i<9;i++)a+=texture(uO,t+(vec2(i%3,i/3)-1.)*uPx).r;c.rgb*=a/9.;c.rgb+=texture(uBl,t).rgb*uK.y/uK.z;c.rgb=tone(c.rgb*uK.z);}
 c.rgb+=(fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))-.5)/255.;o=vec4(c.rgb,1.);gl_FragDepth=c.a>.5?d*uK.w:1.;}`}

// ---------- GPU objects: everything made here is listed, so switching off can delete all of it ----------
const own=[];const keep=(kind,o)=>{own.push([kind,o]);return o},drop=o=>{const i=own.findIndex(x=>x[1]===o);if(i>=0){gl['delete'+own[i][0]](o);own.splice(i,1)}}
const free=()=>{while(own.length){const [k,o]=own.pop();gl['delete'+k](o)}}
const UNIT={uP:0,uB:1,uRC:2,uNz:3,uShT:4,uMap:5,uLf:6,uTx:7,uA:8,uD:9,uO_:10,uBl:11}
function prog(v,f){const q=C.prog(v,f);keep('Program',q.p);gl.useProgram(q.p);for(const [k,i] of Object.entries(UNIT))if(q.u[k])gl.uniform1i(q.u[k],i);return q}
const bind=(unit,t)=>{gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,t)}
function tex(w,h,int,fmt,type,data,o={}){const t=keep('Texture',gl.createTexture());gl.activeTexture(gl.TEXTURE15);gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!!o.pre);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1)
 data instanceof ImageBitmap||data instanceof HTMLCanvasElement?gl.texImage2D(gl.TEXTURE_2D,0,int,fmt,type,data):gl.texImage2D(gl.TEXTURE_2D,0,int,w,h,0,fmt,type,data)
 const mag=o.near?gl.NEAREST:gl.LINEAR;if(o.mip)gl.generateMipmap(gl.TEXTURE_2D);for(const [k,v] of [[gl.TEXTURE_MAG_FILTER,mag],[gl.TEXTURE_MIN_FILTER,o.mip?gl.LINEAR_MIPMAP_LINEAR:mag],[gl.TEXTURE_WRAP_S,o.rep?gl.REPEAT:gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,o.rep?gl.REPEAT:gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v)
 if(o.mip&&R.aniso)gl.texParameterf(gl.TEXTURE_2D,R.aniso.TEXTURE_MAX_ANISOTROPY_EXT,o.an||4);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);return t}
function vao(list,index){const v=keep('VertexArray',gl.createVertexArray());gl.bindVertexArray(v)
 for(const [data,stride,parts,div] of list){let b=data;if(!(data instanceof WebGLBuffer)){b=keep('Buffer',gl.createBuffer());gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW)}else gl.bindBuffer(gl.ARRAY_BUFFER,b)
  for(const [l,n,ty,off,int] of parts){gl.enableVertexAttribArray(l);int?gl.vertexAttribIPointer(l,n,ty,stride,off):gl.vertexAttribPointer(l,n,ty,false,stride,off);gl.vertexAttribDivisor(l,div||0)}}
 if(index){const b=keep('Buffer',gl.createBuffer());gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,b);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,index,gl.STATIC_DRAW)}
 gl.bindVertexArray(null);gl.bindBuffer(gl.ARRAY_BUFFER,null);return v}
const load=async u=>{const r=await fetch(DATA+u);if(!r.ok)throw new Error(u+' '+r.status);return createImageBitmap(await r.blob(),{colorSpaceConversion:'none',premultiplyAlpha:'none'})}
const pixels=b=>{const c=document.createElement('canvas');c.width=b.width;c.height=b.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(b,0,0);return x.getImageData(0,0,b.width,b.height).data}
// one tiling noise texture for every material: r = cloudy, g = grainy, b/a = slope for bumps (b also gives streaks)
function noise(){const N=256,rnd=(x,y,s)=>{const v=Math.sin(x*127.1+y*311.7+s*74.7)*43758.5453;return v-Math.floor(v)},sm=t=>t*t*(3-2*t)
 const oct=(f,s)=>{const o=new Float32Array(N*N);for(let y=0;y<N;y++)for(let x=0;x<N;x++){const u=x*f/N,v=y*f/N,i=Math.floor(u),j=Math.floor(v),a=sm(u-i),b=sm(v-j),i1=(i+1)%f,j1=(j+1)%f;o[y*N+x]=(rnd(i,j,s)*(1-a)+rnd(i1,j,s)*a)*(1-b)+(rnd(i,j1,s)*(1-a)+rnd(i1,j1,s)*a)*b}return o}
 const mix=(L)=>{const o=new Float32Array(N*N);let w=0;for(const [f,k,s] of L){const a=oct(f,s);w+=k;for(let i=0;i<o.length;i++)o[i]+=a[i]*k}for(let i=0;i<o.length;i++)o[i]=Math.min(1,Math.max(0,(o[i]/w-.5)*1.5+.5));return o}
 const a=mix([[4,.5,1],[8,.27,2],[16,.14,3],[32,.08,4]]),g=mix([[32,.4,5],[64,.35,6],[128,.35,7]]),h=mix([[8,.4,8],[16,.3,9],[32,.2,10],[64,.1,11]]),o=new Uint8Array(N*N*4)
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){const i=y*N+x,dx=h[y*N+(x+1)%N]-h[i],dy=h[((y+1)%N)*N+x]-h[i];o.set([a[i]*255,g[i]*255,Math.max(0,Math.min(255,127.5+dx*900)),Math.max(0,Math.min(255,127.5+dy*900))],i*4)}return o}
// leaf clusters: three cut-out pictures side by side (broad leaves, narrow upright leaves, fine feathery leaves)
function leaves(){const S=256,c=document.createElement('canvas');c.width=S*3;c.height=S;const x=c.getContext('2d');let s=7;const r=()=>(s=(s*16807)%2147483647)/2147483647
 for(let k=0;k<3;k++){const n=[260,330,620][k],len=[21,25,11][k],wd=[8.5,4.2,4][k];x.save();x.beginPath();x.rect(k*S+2,2,S-4,S-4);x.clip()
  x.strokeStyle='rgb(70,70,70)';x.lineWidth=2.4;for(let i=0;i<7;i++){const a=r()*6.28;x.beginPath();x.moveTo(k*S+S/2,S/2);x.lineTo(k*S+S/2+Math.cos(a)*S*.36,S/2+Math.sin(a)*S*.36);x.stroke()}
  for(let i=0;i<n;i++){const a=r()*6.283,d=Math.sqrt(r())*S*.45*(.78+.22*Math.sin(a*5+k)),l=len*(.6+.7*r()),q=90+i/n*110+r()*45|0;x.save();x.translate(k*S+S/2+Math.cos(a)*d,S/2+Math.sin(a)*d);x.rotate(k===1?-1.57+(r()-.5)*1.3:r()*6.283);x.fillStyle=`rgb(${q},${q},${q})`;x.beginPath();x.ellipse(0,0,l/2,wd/2*(.7+.5*r()),0,0,6.283);x.fill();x.restore()}
  x.restore()}return c}
// tree shapes: near = trunk, 5 branches, 26 leaf cards; mid = trunk + 7 cards; far = 3 cards. vertex: position, normal, u, v, leaf?
function treeMesh(){const V=[],I=[],parts=[];let s=11;const r=()=>(s=(s*16807)%2147483647)/2147483647,norm=v=>{const l=Math.hypot(...v)||1;return v.map(a=>a/l)},cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
 const card=(c,n,w,h,up=[0,0,1])=>{let u=cross(up,n);if(Math.hypot(...u)<.05)u=[1,0,0];u=norm(u);const t=norm(cross(n,u)),b=V.length/9
  for(const [i,j] of [[-1,-1],[1,-1],[1,1],[-1,1]]){const p=c.map((q,k)=>q+u[k]*i*w+t[k]*j*h),o=norm([p[0],p[1],p[2]*.8+.25]);V.push(...p,...o,i*.49+.5,.5-j*.49,1)}I.push(b,b+1,b+2,b,b+2,b+3,b,b+2,b+1,b,b+3,b+2)}
 const limb=(a,b,ra,rb,n=4)=>{const o=V.length/9;for(let i=0;i<n;i++){const t=i/n*6.283,c=Math.cos(t),d=Math.sin(t);V.push(a[0]+c*ra,a[1]+d*ra,a[2],c,d,0,0,0,0,b[0]+c*rb,b[1]+d*rb,b[2],c,d,.2,0,0,0)}
  for(let i=0;i<n;i++){const j=(i+1)%n;I.push(o+i*2,o+j*2,o+i*2+1,o+i*2+1,o+j*2,o+j*2+1)}}
 const part=f=>{const a=I.length;f();parts.push([a*2,I.length-a])}
 part(()=>{limb([0,0,0],[.03,.02,.86],.075,.045,5);for(let i=0;i<5;i++){const a=i*1.257+.3;limb([.02,.01,.55+.06*i],[Math.cos(a)*.55,Math.sin(a)*.55,.98+.05*(i%3)],.036,.014,3)}
  for(let i=0;i<26;i++){const z=1-2*(i+.5)/26,a=i*2.399,q=Math.sqrt(1-z*z),k=.60+.16*r(),n=[Math.cos(a)*q,Math.sin(a)*q,z],tilt=norm([n[0]+(r()-.5)*.9,n[1]+(r()-.5)*.9,n[2]*.8+.35+(r()-.5)*.6]);card([n[0]*k,n[1]*k,n[2]*k],tilt,.44+.1*r(),.44+.1*r())}})
 part(()=>{limb([0,0,0],[0,0,1],.07,.04,3);for(let i=0;i<4;i++){const a=i*.785;card([0,0,0],[Math.cos(a),Math.sin(a),.12],1.02,1.0)}card([0,0,.12],[.12,.1,1],1.02,1.02);card([.3,.1,.55],[.4,.1,1],.62,.62);card([-.3,-.1,.45],[-.4,-.2,1],.62,.62)})
 part(()=>{card([0,0,.05],[1,.1,.25],1.04,1);card([0,0,.05],[-.1,1,.25],1.04,1);card([0,0,.25],[.05,.1,1],1.0,1.0)})
 return{v:new Float32Array(V),i:new Uint16Array(I),parts}}

// ---------- camera, sun and sky ----------
function inverse(m){const a=[...m],r=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];for(let i=0;i<4;i++){let p=i;for(let k=i+1;k<4;k++)if(Math.abs(a[k*4+i])>Math.abs(a[p*4+i]))p=k
  if(p!==i)for(let c=0;c<4;c++){[a[i*4+c],a[p*4+c]]=[a[p*4+c],a[i*4+c]];[r[i*4+c],r[p*4+c]]=[r[p*4+c],r[i*4+c]]}
  const d=a[i*4+i]||1e-30;for(let c=0;c<4;c++){a[i*4+c]/=d;r[i*4+c]/=d}for(let k=0;k<4;k++)if(k!==i){const f=a[k*4+i];for(let c=0;c<4;c++){a[k*4+c]-=f*a[i*4+c];r[k*4+c]-=f*r[i*4+c]}}}return r}
const mul=(m,x,y,z,w=1)=>[0,1,2,3].map(i=>m[i]*x+m[4+i]*y+m[8+i]*z+m[12+i]*w),pt=(m,x,y,z)=>{const p=mul(m,x,y,z);return[p[0]/p[3],p[1]/p[3],p[2]/p[3]]}
function sunAt(h){const d=new Date(Date.now()+7*36e5),ms=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate())+(h-7)*36e5,n=ms/864e5-10957.5,g=(357.529+.98560028*n)*D2R,q=280.459+.98564736*n
 const lam=(q+1.915*Math.sin(g)+.02*Math.sin(2*g))*D2R,ep=23.439*D2R,ra=Math.atan2(Math.cos(ep)*Math.sin(lam),Math.cos(lam)),dec=Math.asin(Math.sin(ep)*Math.sin(lam)),gm=((18.697374558+24.06570982441908*n)%24+24)%24,H=(gm*15+98.98)*D2R-ra,la=18.785*D2R
 const el=Math.asin(Math.sin(la)*Math.sin(dec)+Math.cos(la)*Math.cos(dec)*Math.cos(H)),az=Math.atan2(-Math.sin(H),Math.tan(dec)*Math.cos(la)-Math.sin(la)*Math.cos(H));return{el:el/D2R,az:(az/D2R+360)%360}}
// sun height -> zenith, horizon, sunlight (linear colours), exposure
const KEYS=[[-14,[.0035,.006,.016],[.012,.016,.032],[0,0,0],1.5],[-5,[.018,.030,.080],[.13,.080,.085],[0,0,0],1.35],[0,[.075,.10,.21],[.66,.33,.20],[.55,.17,.05],1.05],[7,[.12,.19,.40],[.80,.55,.38],[2.3,1.35,.68],.84],[18,[.12,.26,.60],[.68,.66,.62],[3.4,2.75,2.0],.68],[45,[.12,.29,.68],[.60,.72,.84],[4.0,3.65,3.1],.60],[90,[.12,.29,.68],[.60,.72,.84],[4.2,3.9,3.4],.58]]
const lerp=(a,b,t)=>Array.isArray(a)?a.map((v,i)=>v+(b[i]-v)*t):a+(b-a)*t
let sunKey='',L=null
function light(){const k=hour.toFixed(3);if(k===sunKey)return;sunKey=k;const s=sunAt(hour);let i=0;while(i<KEYS.length-2&&s.el>KEYS[i+1][0])i++
 const a=KEYS[i],b=KEYS[i+1],t=Math.min(1,Math.max(0,(s.el-a[0])/(b[0]-a[0]))),q=[1,2,3,4].map(j=>lerp(a[j],b[j],t)),night=Math.min(1,Math.max(0,(2-s.el)/7)),day=s.el>-.5
 const az=(day?s.az:215)*D2R,el=(day?Math.max(s.el,1.2):48)*D2R,moon=day?0:Math.min(1,(-.5-s.el)/7),dir=[Math.sin(az)*Math.cos(el),Math.cos(az)*Math.cos(el),Math.sin(el)],sc=day?q[2].map(v=>v*Math.min(1,(s.el+.5)/1.5)):[.055*moon,.075*moon,.13*moon]
 const e=sc.map((v,j)=>v*dir[2]*.30+q[0][j]*.55);L={el:s.el,dir,sun:sc,zen:q[0],hor:q[1],gnd:e.map((v,j)=>v*[.42,.40,.36][j]+q[1][j]*.05),exp:q[3],night,sh:day?Math.min(1,Math.max(0,(s.el-.5)/3)):moon*.8,key:day?'d'+s.az.toFixed(1)+'/'+s.el.toFixed(1):'n'}
 R.styleNight!==Math.round(night*8)&&styleNight(Math.round(night*8))}

// ---------- off-screen images ----------
const LEVEL=TOUCH?[1,.85,.7,.58]:[1,1,.85,.72,.6];let level=0,refine=false // first step down on a computer switches off multisampling
function targets(W,H){const k=refine?1:LEVEL[level],ms=!TOUCH&&(refine?R.msIdle:level===0),w=Math.max(2,Math.round(W*k)),h=Math.max(2,Math.round(H*k)),key=[W,H,w,h,ms].join();stats.scale=k;if(R.tk===key)return;R.tk=key
 for(const o of R.fb||[])drop(o);R.fb=[];const T=(...a)=>{const t=tex(...a);R.fb.push(t);return t},F=(c,d)=>{const f=keep('Framebuffer',gl.createFramebuffer());R.fb.push(f);gl.bindFramebuffer(gl.FRAMEBUFFER,f);if(c)gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,c,0);if(d)gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,d,0);return f}
 const hdr=R.hdr,img=(a,b)=>hdr?T(a,b,gl.RGBA16F,gl.RGBA,gl.HALF_FLOAT,null):T(a,b,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,null)
 R.map=T(W,H,gl.RGB8,gl.RGB,gl.UNSIGNED_BYTE,null);R.w=w;R.h=h;R.col=img(w,h);R.dep=T(w,h,gl.DEPTH_COMPONENT24,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null,{near:1});R.main=F(R.col,R.dep);R.ms=null
 if(ms){const f=keep('Framebuffer',gl.createFramebuffer());R.fb.push(f);gl.bindFramebuffer(gl.FRAMEBUFFER,f);for(const [at,fm] of [[gl.COLOR_ATTACHMENT0,hdr?gl.RGBA16F:gl.RGBA8],[gl.DEPTH_ATTACHMENT,gl.DEPTH_COMPONENT24]]){const b=keep('Renderbuffer',gl.createRenderbuffer());R.fb.push(b);gl.bindRenderbuffer(gl.RENDERBUFFER,b);gl.renderbufferStorageMultisample(gl.RENDERBUFFER,4,fm,w,h);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,at,gl.RENDERBUFFER,b)}
  gl.bindRenderbuffer(gl.RENDERBUFFER,null);if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE)R.ms=f}
 if(hdr){R.aw=w+1>>1;R.ah=h+1>>1;R.ao=T(R.aw,R.ah,gl.R8,gl.RED,gl.UNSIGNED_BYTE,null);R.aoF=F(R.ao);R.bw=w+3>>2;R.bh=h+3>>2;R.b1=img(R.bw,R.bh);R.b2=img(R.bw,R.bh);R.b1F=F(R.b1);R.b2F=F(R.b2)}}

// ---------- drawing ----------
function common(u,M){gl.uniform3fv(u.uEye,V.eye);gl.uniform3fv(u.uSun,L.dir);gl.uniform3fv(u.uSunC,L.sun);gl.uniform3fv(u.uZen,L.zen);gl.uniform3fv(u.uHor,L.hor);gl.uniform3fv(u.uGnd,L.gnd);gl.uniform4f(u.uFog,V.dist*1.7,9000+V.dist*2.4,.9,L.exp)
 gl.uniform2fv(u.uOrg,V.org);gl.uniform1f(u.uNight,L.night);gl.uniform1f(u.uDirect,R.hdr?0:1);gl.uniform1f(u.uTexel,S.texel);gl.uniform1f(u.uShOn,S.ok?L.sh:0);gl.uniform1f(u.uTime,0);if(S.ok)gl.uniformMatrix4fv(u.uSh,false,S.use)
 if(u.uHeat)gl.uniform1f(u.uHeat,heatOn?.82:0);if(u.uEx)gl.uniform1f(u.uEx,C.ex);if(u.uRel)gl.uniform1f(u.uRel,C.relief?1:0);if(u.uSel)gl.uniform1i(u.uSel,C.sel);if(M&&u.uM)gl.uniformMatrix4fv(u.uM,false,M)}
let V={}
const S={ok:false,texel:1,mat:null,use:new Float32Array(16),key:'',n:0,skip:0}
function camera(mat){const H=C.H,map=C.map,c=maplibregl.MercatorCoordinate.fromLngLat(map.getCenter()),cx=((c.x-.5)*C.HR-H.o[0])*H.k,cy=((.5-c.y)*C.HR-H.o[1])*H.k,ox=Math.round(cx/64)*64,oy=Math.round(cy/64)*64
 const M=C.local(ox,oy),I=inverse(M),e=mul(I,0,0,1,0);V={ox,oy,M,I,eye:[e[0]/e[3],e[1]/e[3],e[2]/e[3]],org:[((ox%2048)+2048)%2048,((oy%2048)+2048)%2048],cx:cx-ox,cy:cy-oy};V.dist=Math.hypot(V.eye[0]-V.cx,V.eye[1]-V.cy,V.eye[2]);V.I32=new Float32Array(I);V.eye32=V.eye
 const zoom=map.getZoom();V.zoom=zoom;V.ppm=512*2**zoom/(C.HR*H.k);V.wc=M[3]*V.cx+M[7]*V.cy+M[15]}
// ground area on screen (metres from V.ox, V.oy), cut at a few camera distances; the shadow map is fitted to it
function footprint(){const far=V.dist*3.2+300,z0=C.relief?330:0,P=[];for(const [x,y] of [[-1,-1],[1,-1],[1,1],[-1,1],[0,1],[0,-1]]){const a=pt(V.I,x,y,.2),d=a.map((v,i)=>v-V.eye[i]),h=Math.hypot(d[0],d[1])||1,t=d[2]<0?(z0-V.eye[2])/d[2]:1e9,m=Math.min(t,far/h*Math.max(.2,1));P.push([V.eye[0]+d[0]*m,V.eye[1]+d[1]*m])}return P}
function shadow(trees){S.ok=false;if(L.sh<=.01)return;const d=L.dir,l=Math.hypot(d[0],d[1])||1,X=[d[1]/l,-d[0]/l,0],Y=[-d[0]*d[2]/l,-d[1]*d[2]/l,l],zt=(C.relief?640:0)+130*C.ex,zb=C.relief?290:0,dot=(a,x,y,z)=>a[0]*x+a[1]*y+a[2]*z
 let a=1e9,b=-1e9,c=1e9,e=-1e9;for(const p of footprint())for(const z of [zb,zb+30*C.ex]){const x=dot(X,p[0]+V.ox,p[1]+V.oy,z),y=dot(Y,p[0]+V.ox,p[1]+V.oy,z);a=Math.min(a,x);b=Math.max(b,x);c=Math.min(c,y);e=Math.max(e,y)}
 const need=Math.max(b-a,e-c),same=[L.key,C.ex,C.visible,trees,C.relief,C.treesState2].join(),B=S.box
 const fits=B&&a>=B[0]&&b<=B[1]&&c>=B[2]&&e<=B[3]&&(B[1]-B[0])<need*1.9,moving=C.map.isMoving()
 let draw=!B||!fits||S.key!==same;if(draw&&B&&(moving||S.drag)&&S.skip++<2&&S.key.split(',').slice(1).join()===same.split(',').slice(1).join()){draw=false;requestAnimationFrame(()=>C.map.triggerRepaint())} // at most every third frame while something moves
 if(draw){S.skip=0;S.key=same;const N=R.shN,size=need*(moving?1.35:1.12),step=size/N*4,mx=Math.round((a+b)/2/step)*step,my=Math.round((c+e)/2/step)*step,h=size/2;S.box=[mx-h,mx+h,my-h,my+h];S.texel=size/N
  // light matrix in city metres; z covers everything between the highest roof and the ground
  let z0=1e9,z1=-1e9;for(const p of footprint())for(const z of [zb-20,zt]){const q=dot(d,p[0]+V.ox,p[1]+V.oy,z);z0=Math.min(z0,q);z1=Math.max(z1,q)}z0-=size*.4+200;z1+=size*.4+600;const kz=-2/(z1-z0)
  S.m=[X[0]/h,Y[0]/h,d[0]*kz,0,X[1]/h,Y[1]/h,d[1]*kz,0,X[2]/h,Y[2]/h,d[2]*kz,0,-mx/h,-my/h,1-z0*kz-2+0,1];S.m[14]=-(z1+z0)/2*kz
  gl.bindFramebuffer(gl.FRAMEBUFFER,R.shF);gl.viewport(0,0,N,N);gl.depthRange(0,1);gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.clearDepth(1);gl.clear(gl.DEPTH_BUFFER_BIT);gl.colorMask(false,false,false,false);gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1.5,2);gl.disable(gl.CULL_FACE)
  const cut=(k,hm)=>{let u=1e9,v=-1e9,w=1e9,t=-1e9;for(let i=0;i<8;i++){const x=k.x+(i&1?C.H.cs+30:-30),y=k.y+(i&2?C.H.cs+30:-30),z=i&4?zb+hm*C.ex+(C.relief?350:0):zb,q=dot(X,x,y,z),r=dot(Y,x,y,z);u=Math.min(u,q);v=Math.max(v,q);w=Math.min(w,r);t=Math.max(t,r)}return v<S.box[0]||u>S.box[1]||t<S.box[2]||w>S.box[3]}
  const at=k=>{const m=new Float32Array(S.m);for(let i=0;i<3;i++)m[12+i]=S.m[i]*k.x+S.m[4+i]*k.y+S.m[12+i];return m}
  const min=S.texel*1.6;if(C.visible){gl.useProgram(R.dB.p);let u=R.dB.u;gl.uniform1f(u.uEx,C.ex);gl.uniform1f(u.uRel,C.relief?1:0);const list=C.chunks.filter(k=>!cut(k,k.hm+6))
   for(const k of list){const n=C.bis(k.ar,min*min);if(!n)continue;gl.uniformMatrix4fv(u.uM,false,at(k));gl.bindVertexArray(k.va);if(k.cw[n])gl.drawElements(gl.TRIANGLES,k.cw[n],k.it,0);gl.drawElements(gl.TRIANGLES,k.ct[n],k.it,k.rs);stats.shadow+=(k.cw[n]+k.ct[n])/3}
   if(S.texel<1.6){gl.useProgram(R.dR.p);u=R.dR.u;gl.uniform1f(u.uEx,C.ex);gl.uniform1f(u.uRel,C.relief?1:0);for(const k of list){const q=R.roofs[C.chunks.indexOf(k)];if(!q.n)continue;gl.uniformMatrix4fv(u.uM,false,at(k));gl.bindVertexArray(q.va);gl.drawArraysInstanced(gl.TRIANGLES,0,18,q.n);stats.shadow+=q.n*6}}}
  if(trees&&S.texel<2.2){gl.useProgram(R.dT.p);const u=R.dT.u;gl.uniform1f(u.uEx,C.ex);gl.uniform1f(u.uRel,C.relief?1:0);const q=R.mesh.parts[S.texel<.5?1:2];let left=R.maxTree;for(const k of R.trees){if(left<=0||cut(k,k.hm+4))continue;const n=Math.min(left,Math.round(k.n*Math.min(1,.9/S.texel)));left-=n;gl.uniformMatrix4fv(u.uM,false,at(k));gl.bindVertexArray(k.rva);gl.drawElementsInstanced(gl.TRIANGLES,q[1],gl.UNSIGNED_SHORT,q[0],n);stats.shadow+=n*q[1]/3}}
  gl.disable(gl.POLYGON_OFFSET_FILL);gl.colorMask(true,true,true,true);S.n++}
 // city metres -> this frame's origin
 for(let i=0;i<16;i++)S.use[i]=S.m[i];for(let i=0;i<3;i++)S.use[12+i]=S.m[i]*V.ox+S.m[4+i]*V.oy+S.m[12+i];S.ok=true}
const tri=()=>{gl.bindVertexArray(R.empty);gl.drawArrays(gl.TRIANGLES,0,3)}
function frame(g,mat){
 if(!R||!R.ready)return
 const P=C.map.painter,W=gl.drawingBufferWidth,H=gl.drawingBufferHeight,main=gl.getParameter(gl.FRAMEBUFFER_BINDING);pace();light();camera(mat);C.colours();targets(W,H)
 Object.assign(stats,{calls:0,tris:0,trees:0,shadow:0})
 gl.bindFramebuffer(gl.FRAMEBUFFER,main);bind(5,R.map);gl.copyTexSubImage2D(gl.TEXTURE_2D,0,0,0,0,0,W,H)
 const wantTrees=C.trees&&C.visible&&V.zoom>14.6;if(wantTrees){C.needTrees();treeArrays()}const trees=wantTrees&&!!R.trees
 bind(0,C.texP);bind(1,C.texB);bind(2,R.rc);bind(3,R.nz);bind(6,R.lf);bind(7,R.wideT);bind(4,null);gl.disable(gl.BLEND);gl.disable(gl.STENCIL_TEST);gl.disable(gl.SCISSOR_TEST);gl.depthFunc(gl.LEQUAL);gl.frontFace(gl.CCW);gl.cullFace(gl.BACK)
 shadow(trees);bind(4,R.sh)
 gl.bindFramebuffer(gl.FRAMEBUFFER,R.ms||R.main);gl.viewport(0,0,R.w,R.h);gl.depthRange(0,1);gl.colorMask(true,true,true,true);gl.depthMask(true);gl.enable(gl.DEPTH_TEST);gl.clearColor(0,0,0,0);gl.clearDepth(1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.enable(gl.CULL_FACE)
 if(C.visible){const vis=C.chunks.map((k,i)=>{const v=C.view(k,V.ppm,V.wc);if(v)v.i=i;return v}).filter(Boolean).sort((a,b)=>a.near-b.near),min=level>2?3.6:TOUCH?3.2:2.4
  let q=R.bld,u=q.u;gl.useProgram(q.p);common(u);for(const v of vis){const s=min/v.px;v.n=C.bis(v.c.ar,s*s);if(!v.n)continue;const w=v.c.cw[v.n],r=v.c.ct[v.n];gl.uniformMatrix4fv(u.uM,false,v.m);gl.uniform2f(u.uO,v.c.x-V.ox,v.c.y-V.oy);gl.uniform1i(u.uNR,v.c.X.length);gl.bindVertexArray(v.c.va);if(w)gl.drawElements(gl.TRIANGLES,w,v.c.it,0);gl.drawElements(gl.TRIANGLES,r,v.c.it,v.c.rs);stats.calls+=2;stats.tris+=(w+r)/3}
  q=R.roof;u=q.u;gl.useProgram(q.p);common(u);for(const v of vis){const k=R.roofs[v.i],n=Math.min(k.n,Math.ceil(k.n*v.n/v.c.n*1.02));if(!n||v.px<.12)continue;gl.uniformMatrix4fv(u.uM,false,v.m);gl.uniform2f(u.uO,v.c.x-V.ox,v.c.y-V.oy);gl.bindVertexArray(k.va);gl.drawArraysInstanced(gl.TRIANGLES,0,18,n);stats.calls++;stats.tris+=n*6}}
 if(trees){const q=R.tree,u=q.u;gl.useProgram(q.p);common(u);gl.disable(gl.CULL_FACE);let left=level>1?R.maxTree>>1:R.maxTree
  for(const v of R.trees.map(k=>C.view(k,V.ppm,V.wc)).filter(Boolean).sort((a,b)=>a.near-b.near)){const f=Math.min(1,Math.max(0,(v.px-.2)/.8)),n=Math.min(left,Math.round(v.c.n*f));if(n<1)continue;left-=n;const p=R.mesh.parts[v.px>R.nearPx?0:v.px>.85?1:2];gl.uniformMatrix4fv(u.uM,false,v.m);gl.uniform2f(u.uO,v.c.x-V.ox,v.c.y-V.oy);gl.bindVertexArray(v.c.rva);gl.drawElementsInstanced(gl.TRIANGLES,p[1],gl.UNSIGNED_SHORT,p[0],n);stats.calls++;stats.trees+=n;stats.tris+=n*p[1]/3}
  gl.enable(gl.CULL_FACE)}
 const M32=new Float32Array(V.M);for(const [q,k] of [[R.ground,R.gGrid],[R.wide,R.wGrid]]){gl.useProgram(q.p);common(q.u,M32);gl.uniform2f(q.u.uC,V.ox,V.oy);gl.uniform2f(q.u.uRes,R.w,R.h);if(q.u.uBox){gl.uniform4fv(q.u.uBox,R.box);gl.uniform4fv(q.u.uWB,R.wb)}gl.bindVertexArray(k.va);gl.drawElements(gl.TRIANGLES,k.n,gl.UNSIGNED_SHORT,0);stats.calls++;stats.tris+=k.n/3}
 gl.useProgram(R.sky.p);common(R.sky.u);gl.uniformMatrix4fv(R.sky.u.uInv,false,V.I32);gl.depthMask(false);tri();gl.disable(gl.CULL_FACE)
 if(R.ms){gl.bindFramebuffer(gl.READ_FRAMEBUFFER,R.ms);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,R.main);gl.blitFramebuffer(0,0,R.w,R.h,0,0,R.w,R.h,gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT,gl.NEAREST);gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER,[gl.COLOR_ATTACHMENT0,gl.DEPTH_ATTACHMENT])}
 bind(8,R.col);bind(9,R.dep);gl.disable(gl.DEPTH_TEST)
 const pass=(q,f,w,h,k,px)=>{gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.viewport(0,0,w,h);gl.useProgram(q.p);gl.uniform4fv(q.u.uK,k);gl.uniform2fv(q.u.uPx,px);if(q.u.uInv)gl.uniformMatrix4fv(q.u.uInv,false,V.I32);tri();stats.calls++}
 if(R.hdr){pass(R.pAo,R.aoF,R.aw,R.ah,[...V.eye,1/(2*Math.tan(.3218))*R.h/R.w],[1/R.w,1/R.h]);pass(R.pBr,R.b1F,R.bw,R.bh,[L.exp,1.05,0,0],[1/R.w,1/R.h])
  for(let i=0;i<2;i++){bind(8,R.b1);pass(R.pBl,R.b2F,R.bw,R.bh,[0,0,0,0],[(1+i)/R.bw,0]);bind(8,R.b2);pass(R.pBl,R.b1F,R.bw,R.bh,[0,0,0,0],[0,(1+i)/R.bh])}bind(8,R.col);bind(10,R.ao);bind(11,R.b1)}
 gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.ALWAYS);gl.depthMask(true);pass(R.pOut,main,W,H,[R.hdr?1:0,.35+.35*L.night,L.exp,P.depthRangeFor3D?P.depthRangeFor3D[1]:.98],R.hdr?[1/R.aw,1/R.ah]:[0,0]);gl.depthFunc(gl.LEQUAL)
 bind(4,null);bind(8,null);bind(9,null);bind(10,null);bind(11,null);bind(5,null)
}

// ---------- keeping it smooth: resolution goes down when frames stay slow while the map moves, up again when they are quick ----------
let dts=[],last=0,fast=0,idleT=0
function pace(){const moving=C.map.isMoving()||S.drag,t=performance.now();if(!moving){last=0;return}
 if(refine){refine=false}clearTimeout(idleT);idleT=setTimeout(rest,260)
 if(last&&t-last<1500)dts.push(t-last);last=t;if(dts.length<24&&(dts.length<5||dts.reduce((a,b)=>a+b)<1200))return // very slow devices are judged after five frames
 const m=[...dts].sort((a,b)=>a-b)[dts.length>>1];dts=[];const lim=Math.max(24,1.45*Math.min(R.rate||16.7,34))
 if(m>lim){fast=0;if(level<LEVEL.length-1){level++;R.peak=level}}else if(m<lim*.78&&level>0&&++fast>=(R.peak===level?10:5)){fast=0;level--}}
const rest=()=>{if(!on)return;if(C.map.isMoving())return void(idleT=setTimeout(rest,260));S.drag=false;if(level>0&&!refine){refine=true}C.map.triggerRepaint()} // sharp again once the view is still
function measure(){const d=[];let l=0;const f=t=>{if(!on||!R)return;if(C.map.isMoving()){l=0;return void requestAnimationFrame(f)}if(l)d.push(t-l);l=t;d.length<14?requestAnimationFrame(f):R.rate=d.sort((a,b)=>a-b)[7]};requestAnimationFrame(f)}

// ---------- loading and unloading ----------
async function build(){const my=++busy;gl=C.gl;R={ready:false,aniso:gl.getExtension('EXT_texture_filter_anisotropic'),maxTree:TOUCH?9000:42000,nearPx:TOUCH?2.6:1.35,shN:TOUCH?1024:2048,msIdle:!TOUCH}
 const ok=()=>{if(my!==busy)throw 0}
 R.hdr=!TOUCH&&!!(gl.getExtension('EXT_color_buffer_float')||gl.getExtension('EXT_color_buffer_half_float'))
 const [rf,wide,dem,grd]=await Promise.all([C.unzip(DATA+'roofs.bin'),load('wide.webp'),load('dem.png'),load('ground.png')]);ok()
 while(!City.ready){await new Promise(r=>setTimeout(r,120));ok()}
 const soft=s=>TOUCH?s:s.replace('precision highp sampler2DShadow;\n','precision highp sampler2DShadow;\n#define SOFT\n')
 for(const k in SHV){R[k]=prog(SHV[k][0],soft(SHV[k][1]));await C.pause();ok()}
 // the shadow pass reuses the vertex shaders of roofs and trees; only the leaves need a cut-out
 R.dB=prog(DEP.bld,DEPF);R.dR=prog(SHV.roof[0],DEPF);R.dT=prog(SHV.tree[0],HEAD+'uniform sampler2D uLf;in vec4 vT;void main(){if(vT.z>.5&&texture(uLf,vT.xy).a<.42)discard;}')
 if(R.hdr){R.pAo=prog(FV,POST.ao);R.pBr=prog(FV,POST.bright);R.pBl=prog(FV,POST.blur)}R.pOut=prog(FV,POST.out.replaceAll('uO','uO_').replace('uO_','uO_'));await C.pause();ok()
 R.empty=vao([]);R.nz=tex(256,256,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,noise(),{mip:1,rep:1});R.lf=tex(768,256,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,leaves(),{mip:1,pre:1});R.wideT=tex(0,0,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,wide,{mip:1,an:8});await C.pause();ok()
 R.rc=tex(C.TW,rf.h.rows,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(rf.b,rf.o+rf.h.col,C.TW*rf.h.rows*4),{near:1})
 const q=(x,y,z,w)=>[x,y,z,w],G=new Float32Array([q(-1,-1,0,0),q(1,-1,0,0),q(1,0,1,0),q(-1,-1,0,0),q(1,0,1,0),q(-1,0,1,0),q(1,1,0,0),q(-1,1,0,0),q(-1,0,1,0),q(1,1,0,0),q(-1,0,1,0),q(1,0,1,0),q(1,-1,0,1),q(1,1,0,1),q(1,0,1,1),q(-1,1,0,1),q(-1,-1,0,1),q(-1,0,1,1)].flat())
 const gb=keep('Buffer',gl.createBuffer());gl.bindBuffer(gl.ARRAY_BUFFER,gb);gl.bufferData(gl.ARRAY_BUFFER,G,gl.STATIC_DRAW)
 R.roofs=[];for(const c of rf.h.chunks){R.roofs.push({n:c.n,va:c.n?vao([[gb,16,[[0,4,gl.FLOAT,0]]],[new Uint8Array(rf.b,rf.o+c.off,c.n*12),12,[[1,2,gl.SHORT,0],[2,1,gl.UNSIGNED_INT,4,1],[3,4,gl.UNSIGNED_BYTE,8]],1]]):null});if(R.roofs.length%24===0){await C.pause();ok()}}
 // ground grids in city metres
 const H=C.H,toM=(lng,lat)=>{const m=maplibregl.MercatorCoordinate.fromLngLat([lng,lat]);return[((m.x-.5)*C.HR-H.o[0])*H.k,((.5-m.y)*C.HR-H.o[1])*H.k]},a=toM(B.w,B.s),b=toM(B.e,B.n),wa=toM(98.76,18.62),wb=toM(99.20,18.98);R.box=[...a,...b];R.wb=[...wa,...wb]
 const grid=(bm,p0,p1,nx,ny,make)=>{const px=pixels(bm),w=bm.width,h=bm.height,z=(i,j)=>{const x=Math.min(w-1,Math.max(0,Math.round(i/nx*(w-1)))),y=Math.min(h-1,Math.max(0,Math.round((1-j/ny)*(h-1)))),k=(y*w+x)*4;return(px[k]*256+px[k+1])/10},A=[],I=[]
  for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++)A.push(...make(p0[0]+(p1[0]-p0[0])*i/nx,p0[1]+(p1[1]-p0[1])*j/ny,z(i,j),(z(Math.min(nx,i+1),j)-z(Math.max(0,i-1),j))/(2*(p1[0]-p0[0])/nx),(z(i,Math.min(ny,j+1))-z(i,Math.max(0,j-1)))/(2*(p1[1]-p0[1])/ny)))
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const k=j*(nx+1)+i;I.push(k,k+1,k+nx+2,k,k+nx+2,k+nx+1)}return{A:new Float32Array(A),I:new Uint16Array(I)}}
 const g=grid(grd,a,b,200,160,(x,y,z)=>[x,y,z]),w=grid(dem,wa,wb,250,216,(x,y,z,dx,dy)=>{const out=Math.max(a[0]-x,x-b[0],a[1]-y,y-b[1],0),k=Math.min(1,out/1800),s=k*k*(3-2*k);return[x,y,Math.max(0,z-312)*s-(out?0:4),z-(out?0:25),-dx*s*1.3,-dy*s*1.3]})
 R.gGrid={va:vao([[g.A,12,[[0,2,gl.FLOAT,0],[1,1,gl.FLOAT,8]]]],g.I),n:g.I.length};R.wGrid={va:vao([[w.A,24,[[0,2,gl.FLOAT,0],[1,2,gl.FLOAT,8],[2,2,gl.FLOAT,16]]]],w.I),n:w.I.length};for(const i of [wide,dem,grd])i.close()
 R.mesh=treeMesh()
 const N=R.shN;R.sh=tex(N,N,gl.DEPTH_COMPONENT24,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL)
 const fb=gl.getParameter(gl.FRAMEBUFFER_BINDING);R.shF=keep('Framebuffer',gl.createFramebuffer());gl.bindFramebuffer(gl.FRAMEBUFFER,R.shF);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,R.sh,0);gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);gl.bindFramebuffer(gl.FRAMEBUFFER,fb)
 S.key='';S.box=null;sunKey='';C.map.painter.context.setDirty();R.ready=true}
// tree instances already sit in the plain mode's buffers; new vertex arrays pair them with the new shape
function treeArrays(){if(R.trees||City.treesState!==2)return;const m=R.mesh,vb=keep('Buffer',gl.createBuffer()),ib=keep('Buffer',gl.createBuffer());gl.bindVertexArray(null);gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,m.v,gl.STATIC_DRAW);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,m.i,gl.STATIC_DRAW)
 R.trees=C.treeCh.map(k=>{gl.bindVertexArray(k.va);const inst=gl.getVertexAttrib(2,gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING);const va=vao([[vb,36,[[0,3,gl.FLOAT,0],[1,3,gl.FLOAT,12],[4,3,gl.FLOAT,24]]],[inst,8,[[2,3,gl.UNSIGNED_SHORT,0],[3,2,gl.UNSIGNED_BYTE,6]],1]]);gl.bindVertexArray(va);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bindVertexArray(null);return{...k,rva:va}});S.key=''}

// ---------- flat map layers while the mode is on (old values are put back afterwards) ----------
let saved=null
const M2=[17,14,11,8,5,3.2,1.6],width=(k,add,lo)=>['interpolate',['exponential',2],['zoom'],12,byClass(lo,lo[4]),16,byClass(M2.map(m=>+((m*k+add)*.885).toFixed(3)),4),20,byClass(M2.map(m=>+((m*k+add)*14.17).toFixed(2)),60)]
const paint=(id,k,v)=>{if(!map.getLayer(id))return;saved.p.push([id,k,map.getPaintProperty(id,k)]);map.setPaintProperty(id,k,v)}
function style(){saved={p:[]}
 if(!map.getSource('realsat'))map.addSource('realsat',{type:'image',url:abs(DATA+'sat.webp'),coordinates:CORNERS})
 map.addLayer({id:'realsat',type:'raster',source:'realsat',paint:{'raster-fade-duration':0,'raster-resampling':'linear'}},'g1');const bottom=map.getStyle().layers.findIndex(l=>l.id==='g2')<map.getStyle().layers.findIndex(l=>l.id==='g1')?'g2':'g1';map.moveLayer('realsat',bottom)
 const vis=$('roads').checked?'visible':'none'
 map.addLayer({id:'realglow',type:'line',source:'roads','source-layer':'r',filter:['<=',['get','c'],4],layout:{'line-cap':'round','line-join':'round',visibility:vis},paint:{'line-color':byClass(['#ffc27a','#ffbd74','#ffb76c','#ffb164','#e39a55','#e39a55','#e39a55'],'#e39a55'),'line-width':width(1.9,6,[7,6,5,4,2,1,1]),'line-blur':['interpolate',['exponential',2],['zoom'],12,1.5,20,110],'line-opacity':0}},'outline')
 map.addLayer({id:'realmark',type:'line',source:'roads','source-layer':'r',minzoom:15.6,filter:['<=',['get','c'],3],layout:{'line-join':'round',visibility:vis},paint:{'line-color':'#e9e6da','line-opacity':.8,'line-width':['interpolate',['exponential',2],['zoom'],16,.5,20,4.2],'line-dasharray':[10,12]}},'path')
 paint('water','fill-color','#0000ff');paint('water','fill-opacity',1);paint('water-line','line-color','#0000ff');paint('water-line','line-opacity',1);paint('water-line','line-width',['interpolate',['exponential',2],['zoom'],12,['match',['get','c'],0,1.4,1,.5,.15],20,['match',['get','c'],0,230,1,70,22]])
 paint('road','line-color',nightRoad(0));paint('road','line-opacity',.94);paint('road','line-width',width(1,0,[2,1.6,1.2,.9,.4,.25,.2]))
 paint('road-case','line-color','#a7a399');paint('road-case','line-opacity',1);paint('road-case','line-width',width(1,3.4,[2.4,2,1.6,1.2,.6,.4,.4]));paint('path','line-color','#b3a78f');paint('path','line-opacity',.5);paint('rail','line-color','#5b4a3e');paint('outline','line-opacity',.14)
 R.styleNight=-1;sunKey='';ground&&ground.set(isLive()&&map.getPaintProperty('sat','raster-opacity')>0?0:base*REAL.heat);greenery()}
const nightRoad=n=>byClass(['#6b6d70','#6e7072','#717375','#757676','#83827f','#8f8b83','#a39a8a'].map(h=>'#'+[1,3,5].map(i=>Math.round(parseInt(h.substr(i,2),16)*(1-.45*n)).toString(16).padStart(2,'0')).join('')),'#83827f')
function styleNight(k){R.styleNight=k;const n=k/8;if(!map.getLayer('realsat'))return;map.setPaintProperty('realsat','raster-brightness-max',1-.72*n);map.setPaintProperty('road-case','line-opacity',1-.85*n);map.setPaintProperty('realglow','line-opacity',.9*n);map.setPaintProperty('road','line-opacity',.94-.62*n);map.setPaintProperty('road','line-color',nightRoad(n))}
function unstyle(){if(!saved)return;for(const [id,k,v] of saved.p.reverse())if(map.getLayer(id))map.setPaintProperty(id,k,v);saved=null;for(const id of ['realsat','realglow','realmark'])if(map.getLayer(id))map.removeLayer(id);if(map.getSource('realsat'))map.removeSource('realsat')}

// ---------- switch, bar, memory ----------
const btn=$('breal'),bar=document.createElement('div');bar.id='realbar';bar.hidden=true
bar.innerHTML='<div class="rl-row"><i data-lucide="sunrise"></i><input id="rl-h" type="range" min="0" max="23.99" step="0.05" aria-label="เวลาของวัน กลางวันหรือกลางคืน"><i data-lucide="moon-star"></i><b id="rl-t"></b></div><label title="ปิดเพื่อดูสีจริง เปิดเพื่อเห็นความร้อนบนเมืองสมจริง"><input type="checkbox" id="rl-heat"> ซ้อนสีของข้อมูล</label><small id="rl-s" role="status"></small>'
document.querySelector('.tools').after(bar);lucide.createIcons();const hh=$('rl-h'),say=t=>{$('rl-s').textContent=t;$('rl-s').hidden=!t}
$('rl-heat').checked=heatOn
const clock=h=>{const m=Math.round(h*60)%1440;return String(m/60|0).padStart(2,'0')+':'+String(m%60).padStart(2,'0')}
let raf=0,want=0
function setTime(h,from){hour=Math.min(23.99,Math.max(0,h));if(from!=='slider')hh.value=hour;$('rl-t').textContent=clock(hour);if(on)map.triggerRepaint()}
// many slider events, one light update per frame
hh.oninput=()=>{want=+hh.value;S.drag=true;clearTimeout(idleT);idleT=setTimeout(rest,300);if(!raf)raf=requestAnimationFrame(()=>{raf=0;if(isLive())LIVE.setHour(want);setTime(want,'slider');store.set('cm-real-h',want)})}
$('rl-heat').onchange=e=>{heatOn=e.target.checked;store.set('cm-real-heat',heatOn?'1':'0');if(on){if(!(isLive()&&map.getPaintProperty('sat','raster-opacity')>0))ground.set(base*REAL.heat);map.triggerRepaint()}}
$('roads').addEventListener('change',e=>{for(const id of ['realglow','realmark'])if(map.getLayer(id))map.setLayoutProperty(id,'visibility',e.target.checked?'visible':'none')})
document.addEventListener('cm:theme',()=>{if(on&&saved)restyle()}) // the page theme has just reset the road colours: put the realistic ones back
function restyle(){const keepP=saved.p;for(const id of ['realglow','realmark','realsat'])if(map.getLayer(id))map.removeLayer(id);style();saved.p=[...saved.p.filter(([id,k])=>!keepP.some(q=>q[0]===id&&q[1]===k)),...keepP]}
const REAL=window.REAL={get on(){return on},get ready(){return !!(on&&R&&R.ready)},get heat(){return heatOn?.75:0},stats,get level(){return level},get count(){return own.length},S,
 time:h=>setTime(h),follow(h){if(on)setTime(h)},
 async set(v,save=true){if(v===on)return;on=v;btn.classList.toggle('on',on);btn.setAttribute('aria-pressed',on);btn.title=on?'กลับไปแผนที่แบบเดิม':'เปิดโหมดสมจริง: ภาพดาวเทียม แสง เงา และท้องฟ้า';bar.hidden=!on;document.body.classList.toggle('real',on);if(save)store.set('cm-real',on?'1':'0')
  if(!on)return off()
  say('กำลังโหลดฉากสมจริง…');if(isLive()&&LIVE.hour!=null)hour=LIVE.hour;setTime(hour)
  try{await build();if(!on)return;style();City.real=frame;window.LIVE&&LIVE.clouds&&LIVE.clouds();map.setMaxPitch(80);level=0;measure();say('');map.triggerRepaint()}
  catch(e){if(e===0)return;console.warn('realistic mode',e);REAL.set(false,false);bar.hidden=false;say('เปิดโหมดสมจริงบนอุปกรณ์นี้ไม่ได้ แผนที่ปกติยังใช้ได้');setTimeout(()=>{if(!on)bar.hidden=true},6000)}}}
function off(){busy++;clearTimeout(idleT);City.real=null;map.setMaxPitch(70);unstyle();if(gl){free();map.painter.context.setDirty()}R=null;S.box=null;S.ok=false;refine=false;if(ready){themeMap();window.LIVE&&LIVE.clouds&&LIVE.clouds();ground.set(isLive()&&map.getPaintProperty('sat','raster-opacity')>0?0:base);greenery()}map.triggerRepaint()}
btn.onclick=()=>REAL.set(!on)
addEventListener('pagehide',e=>{if(!e.persisted&&on&&gl){City.real=null;free()}})
const start=()=>{if(store.get('cm-real')==='1')REAL.set(true)};ready?start():document.addEventListener('cm:ready',start,{once:true})
})()
