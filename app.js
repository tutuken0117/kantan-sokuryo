// かんたん測量 本体
{
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const f3=v=>v==null||isNaN(v)?'--':v.toFixed(3);
const num=id=>{const v=parseFloat($(id).value);return isNaN(v)?null:v};
const toast=t=>{$('toast').textContent=t;$('toast').classList.add('on');clearTimeout(toast.t);toast.t=setTimeout(()=>$('toast').classList.remove('on'),1800)};
const ZONES=[[33,129.5],[33,131],[36,132+1/6],[33,133.5],[36,134+1/3],[36,136],[36,137+1/6],[36,138.5],[36,139+5/6],[40,140+5/6],[44,140.25],[44,142.25],[44,144.25],[26,142],[26,127.5],[26,124],[26,131],[20,136],[26,154]];
const ROMA=['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV','XV','XVI','XVII','XVIII','XIX'];
const SAMPLE_AREAS=[{name:'見本A',p:[[1000,2000,10.5,'P1'],[1000,2012,10.5,'P2'],[1006,2012,10.5,'P3'],[1006,2016.5,10.2,'P4'],[1015,2016.5,10.2,'P5'],[1015,2006,10.2,'P6'],[1009,2006,10.5,'P7'],[1009,2000,10.5,'P8']]},{name:'見本B',p:[[995,2020,10.8,'Q1'],[995,2026,10.8,'Q2'],[1001,2026,10.8,'Q3'],[1001,2020,10.8,'Q4']]}];

// ===== 保存
let S={zone:9,slope:0.5,tol:3,ant:0,off:[0,0,0],src:'demo',pts:[],lines:[],lineI:0,rec:[],lv:[],lvBM:'',f:{},pitch:20};
try{Object.assign(S,JSON.parse(localStorage.getItem('kantan-sokuryo')||'{}'))}catch(e){}
const save=()=>{try{localStorage.setItem('kantan-sokuryo',JSON.stringify(S,(k,v)=>k==='_c'?undefined:v))}catch(e){toast('保存できませんでした')}};
function idb(op,key,val){return new Promise(res=>{try{const q=indexedDB.open('kantan-sokuryo',1);q.onupgradeneeded=()=>q.result.createObjectStore('kv');
  q.onsuccess=()=>{const st=q.result.transaction('kv',op==='put'?'readwrite':'readonly').objectStore('kv');const r=op==='put'?st.put(val,key):st.get(key);r.onsuccess=()=>res(r.result);r.onerror=()=>res(null)};q.onerror=()=>res(null)}catch(e){res(null)}})}

// ===== 緯度経度 → 平面直角座標(国土地理院の計算式)
function toXY(lat,lon,zone){
  const a=6378137,F=298.257222101,m0=0.9999,n=1/(2*F-1),r=Math.PI/180,[p0,l0]=ZONES[zone-1];
  const A=[1+n**2/4+n**4/64,-1.5*(n-n**3/8-n**5/64),15/16*(n**2-n**4/4),-35/48*(n**3-5/16*n**5),315/512*n**4,-693/1280*n**5];
  const al=[0,n/2-2*n**2/3+5*n**3/16+41*n**4/180-127*n**5/288,13*n**2/48-3*n**3/5+557*n**4/1440+281*n**5/630,61*n**3/240-103*n**4/140+15061*n**5/26880,49561*n**4/161280-179*n**5/168,34729*n**5/80640];
  const Ab=m0*a/(1+n)*A[0];let S0=A[0]*p0*r;for(let j=1;j<=5;j++)S0+=A[j]*Math.sin(2*j*p0*r);S0*=m0*a/(1+n);
  const ph=lat*r,dl=(lon-l0)*r,k=2*Math.sqrt(n)/(1+n);
  const t=Math.sinh(Math.atanh(Math.sin(ph))-k*Math.atanh(k*Math.sin(ph))),tb=Math.sqrt(1+t*t);
  const xi=Math.atan2(t,Math.cos(dl)),et=Math.atanh(Math.sin(dl)/tb);
  let x=xi,y=et;for(let j=1;j<=5;j++){x+=al[j]*Math.sin(2*j*xi)*Math.cosh(2*j*et);y+=al[j]*Math.cos(2*j*xi)*Math.sinh(2*j*et)}
  return [Ab*x-S0,Ab*y];
}

// ===== 計画面(三角形の面 と 区域)
let plan={tins:[],areas:[]},tins=[],areas=[],tris=[];
function mkTin(name,F){ // 面の向きが変わる辺=折れ線、その端=折れ点
  const N=F.map(([a,b,c])=>{let nx=(b.y-a.y)*(c.z-a.z)-(b.z-a.z)*(c.y-a.y),ny=(b.z-a.z)*(c.x-a.x)-(b.x-a.x)*(c.z-a.z),nz=(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);if(nz<0){nx=-nx;ny=-ny;nz=-nz}const l=Math.hypot(nx,ny,nz)||1;return [nx/l,ny/l,nz/l]});
  const key=p=>p.x.toFixed(4)+','+p.y.toFixed(4),E=new Map();
  F.forEach((f,i)=>{for(let k=0;k<3;k++){const a=f[k],b=f[(k+1)%3],ka=key(a),kb=key(b),id=ka<kb?ka+'|'+kb:kb+'|'+ka;if(!E.has(id))E.set(id,{e:[a,b],f:[]});E.get(id).f.push(i)}});
  const brk=[],bv=new Map();
  for(const {e,f} of E.values()){const isB=f.length===1,turn=!isB&&N[f[0]].reduce((s,v,j)=>s+v*N[f[1]][j],0)<0.99985;if(isB||turn){brk.push({e,b:isB});bv.set(key(e[0]),e[0]);bv.set(key(e[1]),e[1])}}
  let x0=1e18,x1=-1e18,y0=1e18,y1=-1e18;for(const f of F)for(const p of f){x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);y0=Math.min(y0,p.y);y1=Math.max(y1,p.y)}
  return {name,F,brk,bv:[...bv.values()],bb:[x0,x1,y0,y1]};
}
function triangulate(P){
  const ar=P.reduce((s,p,i)=>{const q=P[(i+1)%P.length];return s+p.y*q.x-q.y*p.x},0);
  let idx=P.map((_,i)=>i);if(ar<0)idx.reverse();
  const T=[],cr=(a,b,c)=>(b.y-a.y)*(c.x-a.x)-(b.x-a.x)*(c.y-a.y);let g=0;
  while(idx.length>3&&g++<2000){let cut=false;
    for(let i=0;i<idx.length;i++){const a=P[idx[(i+idx.length-1)%idx.length]],b=P[idx[i]],c=P[idx[(i+1)%idx.length]];
      if(cr(a,b,c)<=0)continue;
      if(idx.some(j=>{const p=P[j];return p!==a&&p!==b&&p!==c&&cr(a,b,p)>=0&&cr(b,c,p)>=0&&cr(c,a,p)>=0}))continue;
      T.push([a,b,c]);idx.splice(i,1);cut=true;break}
    if(!cut)break}
  if(idx.length===3)T.push(idx.map(i=>P[i]));return T;
}
function usePlan(){
  tins=plan.tins.map(t=>{const P=t.P.map(([x,y,z,n])=>({x,y,z,n:n||''}));return mkTin(t.name,t.F.map(f=>f.map(i=>P[i])))});
  areas=plan.areas.map(a=>({name:a.name,p:a.p.map(([x,y,z,n])=>({x,y,z,n:n||''}))}));
  tris=areas.map(a=>triangulate(a.p));
}
function packTin(name,faces){
  const P=[],ix=new Map(),F=[];
  for(const f of faces)F.push(f.map(([x,y,z,n])=>{const k=x.toFixed(4)+','+y.toFixed(4)+','+z.toFixed(4);if(!ix.has(k)){ix.set(k,P.length);P.push([x,y,z,n||''])}return ix.get(k)}));
  return {name,P,F};
}
const allBV=()=>[...areas.flatMap(a=>a.p),...tins.flatMap(t=>t.bv)];
function inTri(a,b,c,x,y){const d=(b.y-c.y)*(a.x-c.x)+(c.x-b.x)*(a.y-c.y);if(!d)return null;
  const u=((b.y-c.y)*(x-c.x)+(c.x-b.x)*(y-c.y))/d,v=((c.y-a.y)*(x-c.x)+(a.x-c.x)*(y-c.y))/d,w=1-u-v;
  return u>=-1e-9&&v>=-1e-9&&w>=-1e-9?u*a.z+v*b.z+w*c.z:null}
function planZ(x,y){
  for(const T of tins){const [x0,x1,y0,y1]=T.bb;if(x<x0||x>x1||y<y0||y>y1)continue;
    for(const [a,b,c] of T.F){const z=inTri(a,b,c,x,y);if(z!=null)return {z,in:true,area:T.name,face:[a,b,c]}}}
  for(let k=0;k<tris.length;k++)for(const [a,b,c] of tris[k]){const z=inTri(a,b,c,x,y);if(z!=null)return {z,in:true,area:areas[k].name}}
  if(!areas.length)return null;
  let best=null;
  for(const A of areas)for(let i=0;i<A.p.length;i++){const p=A.p[i],q=A.p[(i+1)%A.p.length],dx=q.x-p.x,dy=q.y-p.y,L=dx*dx+dy*dy;
    const t=L?Math.max(0,Math.min(1,((x-p.x)*dx+(y-p.y)*dy)/L)):0,d=Math.hypot(x-p.x-t*dx,y-p.y-t*dy);
    if(!best||d<best.d)best={d,z:p.z+t*(q.z-p.z),area:A.name}}
  return {z:best.z+(S.slope>0?best.d/S.slope:0),in:false,d:best.d,area:best.area};
}

// ===== ファイルの読み込み(中身で振り分け)
const dec=b=>{let t=new TextDecoder('utf-8').decode(b);if(t.includes(String.fromCharCode(65533)))try{t=new TextDecoder('shift_jis').decode(b)}catch(e){}return t};
function readLandXML(t,out){
  const d=new DOMParser().parseFromString(t,'application/xml');
  for(const sf of d.getElementsByTagName('Surface')){const P={},F=[];
    for(const e of sf.getElementsByTagName('P')){const v=e.textContent.trim().split(/\s+/).map(Number);if(v.length>=3&&!v.some(isNaN))P[e.getAttribute('id')]=[v[0],v[1],v[2],e.getAttribute('name')||'']}
    for(const e of sf.getElementsByTagName('F')){if(e.getAttribute('i')==='1')continue;const f=e.textContent.trim().split(/\s+/).map(i=>P[i]);if(f.length===3&&f.every(Boolean))F.push(f)}
    if(F.length)out.tins.push(packTin(sf.getAttribute('name')||'計画面',F))}
  for(const e of d.getElementsByTagName('CgPoint')){const v=e.textContent.trim().split(/\s+/).map(Number);if(v.length>=2&&!isNaN(v[0])&&!isNaN(v[1]))out.pts.push({n:e.getAttribute('name')||e.getAttribute('oID')||'',x:v[0],y:v[1],z:v.length>2&&!isNaN(v[2])?v[2]:null})}
  const xy=e=>{const v=e?e.textContent.trim().split(/\s+/).map(Number):null;return v&&v.length>=2&&!isNaN(v[0])&&!isNaN(v[1])?[v[0],v[1]]:null};
  for(const al of d.getElementsByTagName('Alignment')){const cg=al.getElementsByTagName('CoordGeom')[0];if(!cg)continue;const pl=[];
    for(const g of cg.children){const s=xy(g.getElementsByTagName('Start')[0]),e=xy(g.getElementsByTagName('End')[0]);if(!s||!e)continue;
      if(g.tagName==='Curve'){const c=xy(g.getElementsByTagName('Center')[0]);if(!c){pl.push(s,e);continue}
        const R=Math.hypot(s[0]-c[0],s[1]-c[1]),a0=Math.atan2(s[1]-c[1],s[0]-c[0]),a1=Math.atan2(e[1]-c[1],e[0]-c[0]);
        // X北Y東では、角度が増える向きが時計回り(cw)
        const cw=g.getAttribute('rot')==='cw';let da=a1-a0;if(cw&&da<0)da+=2*Math.PI;if(!cw&&da>0)da-=2*Math.PI;
        const n=Math.max(2,Math.ceil(Math.abs(da)*R/0.5));for(let i=0;i<=n;i++){const a=a0+da*i/n;pl.push([c[0]+R*Math.cos(a),c[1]+R*Math.sin(a)])}}
      else pl.push(s,e)}
    const clean=pl.filter((p,i)=>!i||Math.hypot(p[0]-pl[i-1][0],p[1]-pl[i-1][1])>1e-6);
    if(clean.length>=2)out.lines.push({name:al.getAttribute('name')||'中心線',p:clean,s0:parseFloat(al.getAttribute('staStart'))||0})}
}
function readDXF(t,out){
  const L=t.split(/\r?\n/).map(s=>s.trim()),faces=[];
  for(let i=0;i<L.length-1;i++){if(L[i]!=='0'||L[i+1]!=='3DFACE')continue;const g={};let j=i+2;
    for(;j<L.length-1&&L[j]!=='0';j+=2)g[L[j]]=parseFloat(L[j+1]);
    // DXF は x=Y(東) y=X(北)
    const v=[0,1,2,3].map(k=>[g[20+k],g[10+k],g[30+k]]);if(v.slice(0,3).some(p=>p.some(isNaN)))continue;
    faces.push(v.slice(0,3));const d=v[3];if(!d.some(isNaN)&&Math.hypot(d[0]-v[2][0],d[1]-v[2][1],d[2]-v[2][2])>1e-6)faces.push([v[0],v[2],d])}
  // 真上から見て面積のない面(壁など)は外す
  const flat=faces.filter(([a,b,c])=>Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))>1e-6);
  if(flat.length)out.tins.push(packTin('DXFの面',flat));
}
function readSIMA(t,out){
  const L=t.split(/\r?\n/).map(s=>s.trim()),P={};
  for(const l of L){const c=l.split(',');if(c[0]==='A01'){const p={n:c[2]||c[1],x:+c[3],y:+c[4],z:c[5]===''||c[5]==null||isNaN(+c[5])?null:+c[5]};if(!isNaN(p.x)&&!isNaN(p.y)){P[c[1]]=p;out.pts.push(p)}}}
  let cur=null;for(const l of L){const c=l.split(',');
    if(c[0]==='D00')cur={name:c[2]||c[1]||'区画',p:[]};else if(c[0]==='B01'&&cur&&P[c[1]])cur.p.push(P[c[1]]);
    else if(c[0]==='D99'&&cur){if(cur.p.length>2&&cur.p.every(p=>p.z!=null))out.areas.push({name:cur.name,p:cur.p.map(p=>[p.x,p.y,p.z,p.n])});cur=null}}
}
function readCSV(t,out){const m=new Map(),isN=v=>v!=null&&v!==''&&!isNaN(+v);
  for(const l of t.split(/\r?\n/)){const c=l.trim().split(/[,\t]/).map(s=>s.trim());if(c.length<3)continue;
    if(c.length>=5&&isN(c[2])&&isN(c[3])&&isN(c[4])&&!isN(c[0])){if(!m.has(c[0]))m.set(c[0],[]);m.get(c[0]).push([+c[2],+c[3],+c[4],c[1]])}
    else if(isN(c[1])&&isN(c[2]))out.pts.push({n:c[0],x:+c[1],y:+c[2],z:isN(c[3])?+c[3]:null})}
  for(const [k,p] of m)if(p.length>=3)out.areas.push({name:k,p});
}
async function readFiles(files){
  const out={tins:[],areas:[],pts:[],lines:[]};
  for(const f of files){const t=dec(await f.arrayBuffer()),nm=f.name.toLowerCase();
    try{if(/<LandXML/i.test(t))readLandXML(t,out);else if(/^\s*3DFACE\s*$/m.test(t)||nm.endsWith('.dxf'))readDXF(t,out);else if(/^A01,/m.test(t)||/\.sima?$/.test(nm))readSIMA(t,out);else readCSV(t,out)}
    catch(e){toast(f.name+' が読めませんでした')}}
  const msg=[];
  if(out.tins.length||out.areas.length){plan={tins:out.tins,areas:out.areas};await idb('put','plan',plan);usePlan();fit();
    msg.push('計画面: '+[...out.tins.map(t=>`${t.name}(三角形 ${t.F.length}枚)`),...out.areas.map(a=>`${a.name}(${a.p.length}点)`)].join('、'))}
  if(out.pts.length){let n=0;for(const p of out.pts){p.n=String(p.n||'').trim()||newName('点');const i=S.pts.findIndex(q=>q.n===p.n);if(i>=0)S.pts[i]=p;else{S.pts.push(p);n++}}msg.push(`座標一覧: ${out.pts.length}点(新しい点 ${n})`)}
  if(out.lines.length){S.lines.push(...out.lines);S.lineI=S.lines.length-1;msg.push('中心線: '+out.lines.map(l=>l.name).join('、'))}
  save();refreshData();render();
  $('fRes').innerHTML=msg.length?msg.map(esc).join('<br>'):'読める中身が見つかりませんでした。形式を確かめてください。';
}

// ===== 中心線(測点と中心からの距離)
const curLine=()=>S.lines[S.lineI]||null;
function lineCum(L){if(!L._c){let s=0;L._c=L.p.map((p,i)=>i?(s+=Math.hypot(p[0]-L.p[i-1][0],p[1]-L.p[i-1][1])):0)}return L._c}
function toSta(L,x,y){const c=lineCum(L);let best=null;
  for(let i=0;i<L.p.length-1;i++){const [ax,ay]=L.p[i],[bx,by]=L.p[i+1],dx=bx-ax,dy=by-ay,l2=dx*dx+dy*dy;if(!l2)continue;
    const t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/l2)),d=Math.hypot(x-ax-t*dx,y-ay-t*dy);
    if(!best||d<best.d){const l=Math.sqrt(l2),side=(dx*(y-ay)-dy*(x-ax))/l; // 進む向きの右が+
      best={d,s:L.s0+c[i]+t*l,o:side,out:(t===0&&i===0)||(t===1&&i===L.p.length-2)}}}
  return best}
function fromSta(L,s,o){const c=lineCum(L),r=s-L.s0;
  for(let i=0;i<L.p.length-1;i++){if(r<=c[i+1]+1e-9||i===L.p.length-2){const [ax,ay]=L.p[i],[bx,by]=L.p[i+1],l=c[i+1]-c[i];if(!l)continue;const ux=(bx-ax)/l,uy=(by-ay)/l,t=r-c[i];
    return {x:ax+ux*t-uy*o,y:ay+uy*t+ux*o}}}return null}
const staTxt=s=>{const p=S.pitch;if(!(p>0))return s.toFixed(2)+'m';const n=Math.floor(s/p+1e-9),r=s-n*p;return `No.${n}+${r.toFixed(2)}`};

// ===== 状態
let pos=null,raw=null,acc=null,running=false,watch=null,demoOff=0.12,view={cx:0,cy:0,sc:20},follow=true,tab='navi',target=null,heading=null;

// ===== 描画
const svg=$('map');
function fit(){const P=[...allBV(),...S.pts];if(!P.length)return;
  const xs=P.map(p=>p.x),ys=P.map(p=>p.y),W=svg.clientWidth||300,H=svg.clientHeight||300;
  view.cx=(Math.min(...xs)+Math.max(...xs))/2;view.cy=(Math.min(...ys)+Math.max(...ys))/2;
  view.sc=Math.max(0.2,Math.min(400,Math.min(W,H)*0.8/Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys),5)))}
const scr=(x,y)=>[svg.clientWidth/2+(y-view.cy)*view.sc,svg.clientHeight/2-(x-view.cx)*view.sc];
function render(){if(tab==='navi'||tab==='stake')drawMap();infoNavi();infoStake()}
function drawMap(){
  const W=svg.clientWidth,H=svg.clientHeight;if(!W)return;
  if(follow&&pos){view.cx=pos[0];view.cy=pos[1]}
  let h='';const inV=(sx,sy)=>sx>-40&&sy>-40&&sx<W+40&&sy<H+40;
  const step=[0.5,1,2,5,10,20,50,100,200,500].find(s=>s*view.sc>=40)||1000;
  const x0=view.cx-H/2/view.sc,x1=view.cx+H/2/view.sc,y0=view.cy-W/2/view.sc,y1=view.cy+W/2/view.sc;
  for(let g=Math.ceil(y0/step)*step;g<y1;g+=step){const s=scr(0,g)[0];h+=`<line x1="${s}" y1="0" x2="${s}" y2="${H}" stroke="var(--line)"/>`}
  for(let g=Math.ceil(x0/step)*step;g<x1;g+=step){const s=scr(g,0)[1];h+=`<line x1="0" y1="${s}" x2="${W}" y2="${s}" stroke="var(--line)"/>`}
  h+=`<text x="12" y="${H-74}" font-size="12" fill="var(--sub)">方眼 ${step}m・上が北</text>`;
  const cur=pos?planZ(pos[0],pos[1]):null;
  for(const A of areas){const on=cur&&cur.area===A.name;
    h+=`<polygon points="${A.p.map(p=>scr(p.x,p.y).join(',')).join(' ')}" fill="${on?'rgba(255,106,0,.16)':'rgba(120,130,140,.12)'}" stroke="${on?'var(--acc)':'var(--ink)'}" stroke-width="${on?4:2.5}" stroke-linejoin="round"/>`}
  for(const T of tins)for(const {e,b} of T.brk){const [a,c]=e.map(p=>scr(p.x,p.y));if(!inV(a[0],a[1])&&!inV(c[0],c[1])&&Math.hypot(a[0]-c[0],a[1]-c[1])<W)continue;
    h+=`<line x1="${a[0]}" y1="${a[1]}" x2="${c[0]}" y2="${c[1]}" stroke="var(--ink)" stroke-width="${b?3:2}" ${b?'':'stroke-dasharray="7 4"'} stroke-linecap="round"/>`}
  const L=curLine();if(L)h+=`<polyline points="${L.p.map(p=>scr(p[0],p[1]).join(',')).join(' ')}" fill="none" stroke="#8a3ffc" stroke-width="3"/>`;
  // 折れ点と座標一覧: 点はいつも全部出す。文字は近い順に、重ならない所へ
  const ref=pos||[view.cx,view.cy],boxes=[];let lab='';
  const items=[...allBV().map(p=>({p,k:'b'})),...S.pts.map(p=>({p,k:'s'}))].map(o=>(o.d=Math.hypot(o.p.x-ref[0],o.p.y-ref[1]),o)).sort((a,b)=>a.d-b.d);
  for(const {p,k} of items){const [sx,sy]=scr(p.x,p.y);if(!inV(sx,sy))continue;
    h+=k==='b'?`<circle cx="${sx}" cy="${sy}" r="6" fill="var(--card)" stroke="var(--ink)" stroke-width="2.5"/>`:`<rect x="${sx-6}" y="${sy-6}" width="12" height="12" fill="var(--lo)" stroke="#fff" stroke-width="2"/>`;
    const nm=p.n?esc(p.n):'',zt=p.z!=null?p.z.toFixed(3):'',w=Math.max(nm.length*9,zt?52:0,10),hh=(nm?17:0)+(zt?16:0);if(!hh)continue;
    for(const [ox,oy] of [[10,-hh-4],[10,6],[-w-10,-hh-4],[-w-10,6]]){const bx=sx+ox,by=sy+oy;
      if(boxes.some(q=>bx<q[0]+q[2]&&bx+w>q[0]&&by<q[1]+q[3]&&by+hh>q[1]))continue;boxes.push([bx,by,w,hh]);
      if(nm)lab+=`<text x="${bx}" y="${by+14}" font-size="15" font-weight="800" fill="${k==='b'?'var(--ink)':'var(--lo)'}" stroke="var(--map)" stroke-width="4" paint-order="stroke">${nm}</text>`;
      if(zt)lab+=`<text x="${bx}" y="${by+(nm?30:13)}" font-size="13" font-weight="600" fill="var(--sub)" stroke="var(--map)" stroke-width="4" paint-order="stroke">${zt}</text>`;break}}
  h+=lab;
  if(tab==='stake'&&target){const [tx,ty]=scr(target.x,target.y);h+=`<circle cx="${tx}" cy="${ty}" r="16" fill="none" stroke="var(--hi)" stroke-width="4"/><line x1="${tx-24}" y1="${ty}" x2="${tx+24}" y2="${ty}" stroke="var(--hi)" stroke-width="2"/><line x1="${tx}" y1="${ty-24}" x2="${tx}" y2="${ty+24}" stroke="var(--hi)" stroke-width="2"/>`}
  if(pos){const [sx,sy]=scr(pos[0],pos[1]);
    if(tab==='stake'&&target){const [tx,ty]=scr(target.x,target.y);h+=`<line x1="${sx}" y1="${sy}" x2="${tx}" y2="${ty}" stroke="var(--hi)" stroke-width="2.5" stroke-dasharray="6 5"/>`}
    else{const n=nearBV();if(n){const [nx,ny]=scr(n.p.x,n.p.y);h+=`<line x1="${sx}" y1="${sy}" x2="${nx}" y2="${ny}" stroke="var(--acc)" stroke-width="2" stroke-dasharray="6 5"/>`}}
    if(acc&&S.src!=='demo')h+=`<circle cx="${sx}" cy="${sy}" r="${Math.max(acc*view.sc,0)}" fill="rgba(28,95,209,.12)" stroke="rgba(28,95,209,.4)"/>`;
    h+=`<circle cx="${sx}" cy="${sy}" r="13" fill="var(--acc)" stroke="#fff" stroke-width="4"/>`}
  svg.innerHTML=h;
}
function nearBV(){if(!pos)return null;let n=null;for(const p of allBV()){const d=Math.hypot(p.x-pos[0],p.y-pos[1]);if(!n||d<n.d)n={p,d}}return n}
function infoNavi(){
  const cur=pos?planZ(pos[0],pos[1]):null,z=pos?pos[2]:null,D=$('diff');
  $('zNow').textContent=f3(z);$('zPlan').textContent=cur?f3(cur.z):'--';
  $('acc').textContent=S.src==='demo'?'試し':acc!=null?(acc<1?(acc*100).toFixed(0)+'cm':acc.toFixed(1)+'m'):'--';
  if(cur&&z!=null){const d=(z-cur.z)*100;D.className='big '+(Math.abs(d)<=S.tol?'ok':d>0?'hi':'lo');
    $('dlab').textContent=Math.abs(d)<=S.tol?'OK(計画どおり)':d>0?'計画より高い(掘る)':'計画より低い(盛る)';$('dnum').textContent=(d>0?'+':d<0?'−':'')+Math.abs(d).toFixed(0)+'cm';
    $('dwhy').textContent=cur.in?`${cur.area} の上`:`${cur.area} の外 ${cur.d.toFixed(2)}m(法勾配 1:${S.slope} で計算)`}
  else{D.className='big';$('dnum').textContent='--';
    if(pos&&!plan.tins.length&&!plan.areas.length){$('dlab').textContent='計画面がありません';$('dwhy').textContent='「データ」でファイルを読み込みます'}
    else if(pos&&z==null){$('dlab').textContent='高さが取れていません';$('dwhy').textContent='機器の高さの出力を確かめてください'}
    else if(pos){$('dlab').textContent='計画面の外です';$('dwhy').textContent='計画面の中に入ると差が出ます'}
    else{$('dlab').textContent='位置を待っています';$('dwhy').textContent=S.src==='demo'?'図をタップしてください':'「測る」を押してください'}}
  const L=curLine(),st=L&&pos?toSta(L,pos[0],pos[1]):null;
  $('staLine').innerHTML=st?`中心線 <b>${esc(L.name)}</b>: 測点 <b>${staTxt(st.s)}</b>、中心から <b>${st.o>=0?'右':'左'} ${Math.abs(st.o).toFixed(2)}m</b>${st.out?'(線の外)':''}`:'';
  const n=nearBV();$('near').innerHTML=n?`近い折れ点: <b>${esc(n.p.n||'名前なし')}</b> まで <b>${n.d.toFixed(2)}m</b>(高さ ${n.p.z.toFixed(3)})`:'';
  $('dZ').textContent='計画'+(demoOff>=0?'+':'−')+Math.abs(Math.round(demoOff*100))+'cm';
}

// ===== 杭打ち
function setTarget(){const n=$('tgN').value.trim(),s=num('tgS'),o=num('tgO')||0,L=curLine();
  if(n){const p=findPt(n);target=p?{x:p.x,y:p.y,z:p.z,n:p.n}:null}
  else if(s!=null&&L){const q=fromSta(L,s,o),pz=q?planZ(q.x,q.y):null;target=q?{x:q.x,y:q.y,z:pz?pz.z:null,n:`測点 ${staTxt(s)} ${o>=0?'右':'左'}${Math.abs(o).toFixed(2)}m`}:null}
  else target=null;render()}
function infoStake(){
  const clr=()=>{$('tgDist').textContent='--';$('tgDir').textContent='';$('arrow').innerHTML='';['tgZn','tgDz'].forEach(i=>$(i).textContent='--')};
  if(!target){clr();$('tgZ').textContent='--';$('tgName').textContent=$('tgN').value.trim()?'その点名が見つかりません':$('tgS').value&&!curLine()?'中心線がありません(「データ」で作ります)':'点を選んでください';return}
  $('tgName').textContent=target.n;$('tgZ').textContent=f3(target.z);
  if(!pos){clr();$('tgDir').textContent='位置を待っています';return}
  const dx=target.x-pos[0],dy=target.y-pos[1],d=Math.hypot(dx,dy),az=Math.atan2(dy,dx)*180/Math.PI,here=d<0.02;
  $('tgDist').textContent=here?'ここです':(d<1?(d*100).toFixed(0)+'cm':d.toFixed(2)+'m');$('tgDist').style.color=here?'var(--ok)':'';
  let rot=az,how='矢印は図の上(北)が基準です';
  if(heading!=null){rot=az-heading;how='矢印は端末の向きに合わせています'}
  const L=curLine();
  if(L){const a=toSta(L,pos[0],pos[1]),b=toSta(L,target.x,target.y);if(a&&b&&a.d<50){const ds=b.s-a.s,dof=b.o-a.o;how=`線に沿って${ds>=0?'先へ':'手前へ'} ${Math.abs(ds).toFixed(2)}m、${dof>=0?'右へ':'左へ'} ${Math.abs(dof).toFixed(2)}m`}}
  $('tgDir').textContent=how;
  $('arrow').innerHTML=here?`<circle r="46" fill="var(--ok)"/><path d="M-20 0 L-6 16 L22 -14" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>`:`<circle r="56" fill="var(--bg)"/><g transform="rotate(${rot})"><path d="M0 -48 L26 6 L8 2 L8 40 L-8 40 L-8 2 L-26 6 Z" fill="var(--hi)"/></g>`;
  $('tgZn').textContent=f3(pos[2]);
  if(target.z!=null&&pos[2]!=null){const dz=(pos[2]-target.z)*100;$('tgDz').textContent=(dz>0?'+':dz<0?'−':'')+Math.abs(dz).toFixed(0)+'cm';$('tgDz').style.color=Math.abs(dz)<=S.tol?'var(--ok)':dz>0?'var(--hi)':'var(--lo)'}else $('tgDz').textContent='--';
}
['tgN','tgS','tgO'].forEach(id=>$(id).addEventListener('input',()=>{if(id==='tgN'&&$('tgN').value){$('tgS').value='';$('tgO').value=''}if(id!=='tgN'&&$(id).value)$('tgN').value='';setTarget()}));
window.addEventListener('deviceorientationabsolute',e=>{if(e.alpha==null)return;heading=(360-e.alpha+(screen.orientation?.angle||0))%360;if(tab==='stake')infoStake()});

// ===== 図の操作(1本指で動かす、2本指で拡大、試しはタップで位置)
const ptr=new Map();let moved=0,pinch=null;
svg.addEventListener('pointerdown',e=>{svg.setPointerCapture(e.pointerId);ptr.set(e.pointerId,[e.clientX,e.clientY]);moved=0;
  if(ptr.size===2){const [a,b]=[...ptr.values()];pinch={d:Math.hypot(a[0]-b[0],a[1]-b[1]),sc:view.sc}}});
svg.addEventListener('pointermove',e=>{if(!ptr.has(e.pointerId))return;const o=ptr.get(e.pointerId),dx=e.clientX-o[0],dy=e.clientY-o[1];ptr.set(e.pointerId,[e.clientX,e.clientY]);
  if(ptr.size===2&&pinch){const [a,b]=[...ptr.values()];view.sc=Math.max(0.2,Math.min(400,pinch.sc*Math.hypot(a[0]-b[0],a[1]-b[1])/pinch.d));moved=99;drawMap();return}
  moved+=Math.abs(dx)+Math.abs(dy);if(moved>8){follow=false;view.cy-=dx/view.sc;view.cx+=dy/view.sc;drawMap()}});
svg.addEventListener('pointerup',e=>{if(!ptr.has(e.pointerId))return;ptr.delete(e.pointerId);if(ptr.size<2)pinch=null;
  if(moved<8&&S.src==='demo'){const r=svg.getBoundingClientRect();demoAt(view.cx-(e.clientY-r.top-r.height/2)/view.sc,view.cy+(e.clientX-r.left-r.width/2)/view.sc)}});
svg.addEventListener('pointercancel',e=>{ptr.delete(e.pointerId);pinch=null});
svg.addEventListener('wheel',e=>{e.preventDefault();view.sc=Math.max(0.2,Math.min(400,view.sc*(e.deltaY<0?1.15:1/1.15)));drawMap()},{passive:false});
$('zin').onclick=()=>{view.sc=Math.min(400,view.sc*1.4);drawMap()};$('zout').onclick=()=>{view.sc=Math.max(0.2,view.sc/1.4);drawMap()};
$('me').onclick=()=>{follow=true;render()};$('fitb').onclick=()=>{follow=false;fit();drawMap()};
function demoAt(x,y){const pz=planZ(x,y);pos=[x,y,pz?Math.round((pz.z+demoOff)*1000)/1000:(pos?pos[2]:null)];render()}
const bump=v=>{demoOff=Math.round((demoOff+v)*1000)/1000;if(pos)demoAt(pos[0],pos[1]);else infoNavi()};
$('dUp').onclick=()=>bump(0.05);$('dDn').onclick=()=>bump(-0.05);

// ===== 位置の取り方
function applyRaw(){if(!raw)return;pos=[raw[0]+S.off[0],raw[1]+S.off[1],raw[2]==null||isNaN(raw[2])?null:raw[2]+S.off[2]];render()}
let lock=null,port=null,reader=null,btLines=[];
function srcUI(){$('demo').style.display=S.src==='demo'?'':'none';$('bRun').style.display=S.src==='demo'?'none':'';
  $('bRun').textContent=running?'止める':'測る';$('bRun').className=running?'':'pri';
  if(S.src==='demo')$('pill').textContent='試し: 図をタップすると、そこに立ったことにします';else if(!running)$('pill').textContent=S.src==='gps'?'スマホのGPS: 止まっています':'Bluetoothの機器: つないでいません'}
async function start(){
  try{lock=await navigator.wakeLock?.request('screen')}catch(e){}
  if(S.src==='gps'){if(!navigator.geolocation){toast('この端末では位置情報が使えません');return}
    running=true;follow=true;srcUI();$('pill').textContent='GPSを探しています…';
    watch=navigator.geolocation.watchPosition(p=>{const c=p.coords,[x,y]=toXY(c.latitude,c.longitude,S.zone);raw=[x,y,c.altitude==null?null:c.altitude-S.ant];acc=c.accuracy;
      $('pill').textContent=c.altitude==null?'高さが取れていません':acc>0.1?`スマホのGPS(ずれ ±${acc.toFixed(1)}m)`:'受信中';applyRaw()},
      err=>{$('pill').textContent=err.code===1?'位置情報の許可をオンにしてください':'位置が取れません'},{enableHighAccuracy:true,maximumAge:0,timeout:20000});return}
  if(!('serial' in navigator)){toast('この端末ではBluetoothの機器が使えません(AndroidのChromeで開いてください)');return}
  try{port=await navigator.serial.requestPort();await port.open({baudRate:9600})}catch(e){toast(e.name==='NotFoundError'?'機器が選ばれませんでした':'つなげませんでした');port=null;return}
  running=true;follow=true;srcUI();$('pill').textContent='つながりました。データを待っています…';
  const td=new TextDecoder();let buf='';
  while(port&&port.readable&&running){reader=port.readable.getReader();
    try{for(;;){const {value,done}=await reader.read();if(done)break;buf+=td.decode(value,{stream:true});const ls=buf.split(/\r?\n/);buf=ls.pop();
      for(const l of ls){btLog(l);if(l.startsWith('$'))nmea(l)}
      if(buf.length>300){btLog('[16進] '+[...value].map(b=>b.toString(16).padStart(2,'0')).join(' '));buf=''}}}
    catch(e){$('pill').textContent='受信が止まりました'}finally{reader.releaseLock()}}
}
async function stop(){running=false;if(watch!=null){navigator.geolocation.clearWatch(watch);watch=null}
  try{await reader?.cancel();await port?.close()}catch(e){}port=null;try{lock?.release()}catch(e){}srcUI()}
function btLog(t){btLines.push(t);if(btLines.length>40)btLines.shift();$('btLog').value=btLines.join('\n')}
function nmea(l){const c=l.split('*')[0].split(',');if(!/^\$..GGA$/.test(c[0])||!c[2]||!c[4])return;
  const dm=(v,h,dg)=>{const r=parseInt(v.slice(0,dg))+parseFloat(v.slice(dg))/60;return h==='S'||h==='W'?-r:r};
  const q=+c[6],[x,y]=toXY(dm(c[2],c[3],2),dm(c[4],c[5],3),S.zone),alt=parseFloat(c[9]);raw=[x,y,isNaN(alt)?null:alt-S.ant];acc=q===4?0.02:q===5?0.3:q===2?1:5;
  $('pill').textContent=['測位できていません','単独測位(数mずれます)','DGPS(1m前後)','','RTK FIX(cm)','RTK FLOAT(数十cm)'][q]||'受信中';applyRaw()}
$('bRun').onclick=()=>running?stop():start();
$('btCopy').onclick=async()=>{try{await navigator.clipboard.writeText(btLines.join('\n'));toast('コピーしました')}catch(e){$('btLog').select()}};

// ===== 記録
$('bRec').onclick=()=>{if(!pos){toast('位置がまだありません');return}const cur=planZ(pos[0],pos[1]),L=curLine(),st=L?toSta(L,pos[0],pos[1]):null;
  let i=S.rec.length+1;while(S.rec.some(r=>r.n==='記録'+i))i++;
  const r={n:'記録'+i,x:pos[0],y:pos[1],z:pos[2],pz:cur?cur.z:null,t:new Date().toLocaleString('ja-JP'),s:st?st.s:null,o:st?st.o:null};
  S.rec.push(r);save();refreshData();toast(`「${r.n}」を記録しました`)};

// ===== 点の一覧
const known=()=>[...S.pts,...allBV().filter(p=>p.n)];
const findPt=n=>S.pts.find(p=>p.n===n)||allBV().find(p=>p.n===n);
function newName(pre){let i=1;while(known().some(p=>p.n===pre+i))i++;return pre+i}
function dl(name,text,type){const b=new Blob([text],{type}),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}
const bom='﻿';
function refreshData(){
  $('plist').innerHTML=known().map(p=>`<option value="${esc(p.n)}">`).join('');
  $('plInfo').innerHTML=!plan.tins.length&&!plan.areas.length?'まだありません。上でファイルを読み込みます。':[...plan.tins.map(t=>`${esc(t.name)}: 三角形 ${t.F.length}枚`),...plan.areas.map(a=>`${esc(a.name)}: ${a.p.length}点の区域`)].join('<br>')+(plan.sample?'<br><span class="note">(見本のデータです)</span>':'');
  $('ptTbl').innerHTML=S.pts.length?`<table><tr><th>点名</th><th>X</th><th>Y</th><th>Z</th><th></th></tr>${S.pts.map((p,i)=>`<tr><td>${esc(p.n)}</td><td>${f3(p.x)}</td><td>${f3(p.y)}</td><td>${p.z==null?'':f3(p.z)}</td><td><button class="sm" data-pdel="${i}">消す</button></td></tr>`).join('')}</table>`:'<p class="note" style="padding:8px">まだありません。</p>';
  $('lnSel').innerHTML=S.lines.length?S.lines.map((l,i)=>`<option value="${i}" ${i===S.lineI?'selected':''}>${esc(l.name)}(長さ ${lineCum(l).at(-1).toFixed(1)}m)</option>`).join(''):'<option>中心線はまだありません</option>';
  $('lnP').value=S.pitch;
  $('recTbl').innerHTML=S.rec.length?`<table><tr><th>名前</th><th>X</th><th>Y</th><th>Z</th><th>計画高</th><th>差cm</th><th>時刻</th><th></th></tr>${S.rec.map((r,i)=>`<tr><td>${esc(r.n)}</td><td>${f3(r.x)}</td><td>${f3(r.y)}</td><td>${f3(r.z)}</td><td>${f3(r.pz)}</td><td>${r.z!=null&&r.pz!=null?((r.z-r.pz)*100).toFixed(1):''}</td><td>${esc(r.t)}</td><td><button class="sm" data-rdel="${i}">消す</button></td></tr>`).join('')}</table>`:'<p class="note" style="padding:8px">「現在地」の「この位置を記録」で増えます。</p>';
  $('slope').value=S.slope;$('tol').value=S.tol;$('ant').value=S.ant;$('zone').value=S.zone;$('src').value=S.src;
  $('offs').textContent=S.off.every(v=>!v)?'直しはありません':`いまの直し: X ${S.off[0]>=0?'+':''}${S.off[0].toFixed(3)} / Y ${S.off[1]>=0?'+':''}${S.off[1].toFixed(3)} / Z ${S.off[2]>=0?'+':''}${S.off[2].toFixed(3)}`;
}
$('ptTbl').onclick=e=>{const i=e.target.dataset.pdel;if(i==null)return;S.pts.splice(+i,1);save();refreshData();render()};
$('recTbl').onclick=e=>{const i=e.target.dataset.rdel;if(i==null)return;S.rec.splice(+i,1);save();refreshData()};
$('nAdd').onclick=()=>{const x=num('nX'),y=num('nY');if(x==null||y==null){toast('XとYを入れてください');return}
  const n=$('nN').value.trim()||newName('K'),p={n,x,y,z:num('nZ')},i=S.pts.findIndex(q=>q.n===n);if(i>=0)S.pts[i]=p;else S.pts.push(p);save();['nN','nX','nY','nZ'].forEach(i=>$(i).value='');refreshData();render()};
$('ptCsv').onclick=()=>dl('座標一覧.csv',bom+'点名,X,Y,Z\n'+S.pts.map(p=>[p.n,f3(p.x),f3(p.y),p.z==null?'':f3(p.z)].join(',')).join('\n'),'text/csv');
$('ptSim').onclick=()=>dl('座標一覧.sim','G00,01,かんたん測量,\nZ00,座標データ,\nA00,\n'+S.pts.map((p,i)=>`A01,${i+1},${p.n},${f3(p.x)},${f3(p.y)},${p.z==null?'':f3(p.z)},`).join('\n')+'\nA99,\nZ99,\n','text/plain');
const twice=(b,fn)=>{if(b.dataset.arm){delete b.dataset.arm;b.textContent=b.dataset.t;fn();return}b.dataset.t=b.textContent;b.dataset.arm=1;b.textContent='もう一度押すと消します';setTimeout(()=>{if(b.dataset.arm){delete b.dataset.arm;b.textContent=b.dataset.t}},3000)};
$('ptClr').onclick=e=>twice(e.target,()=>{S.pts=[];save();refreshData();render()});
$('recClr').onclick=e=>twice(e.target,()=>{S.rec=[];save();refreshData()});
$('plClr').onclick=e=>twice(e.target,async()=>{plan={tins:[],areas:[]};await idb('put','plan',plan);usePlan();refreshData();render()});
$('recCsv').onclick=()=>dl('記録.csv',bom+'名前,X,Y,Z,計画高,差(cm),測点(m),中心から(m),時刻\n'+S.rec.map(r=>[r.n,f3(r.x),f3(r.y),f3(r.z),r.pz==null?'':f3(r.pz),r.z!=null&&r.pz!=null?((r.z-r.pz)*100).toFixed(1):'',r.s==null?'':r.s.toFixed(3),r.o==null?'':r.o.toFixed(3),r.t].join(',')).join('\n'),'text/csv');
$('file').onchange=e=>{readFiles([...e.target.files]);e.target.value=''};
$('lnSel').onchange=()=>{S.lineI=+$('lnSel').value||0;save();render()};
$('lnP').oninput=()=>{S.pitch=num('lnP')||0;save();render()};
$('lnAdd').onclick=()=>{const ns=$('lnPts').value.split(/[,、\s]+/).filter(Boolean),ps=ns.map(findPt);
  if(ps.length<2||!ps.every(Boolean)){toast(ps.length<2?'点名を2つ以上入れてください':'見つからない点名: '+ns.filter((n,i)=>!ps[i]).join(','));return}
  S.lines.push({name:ns[0]+'〜'+ns.at(-1),p:ps.map(p=>[p.x,p.y]),s0:num('lnS0')||0});S.lineI=S.lines.length-1;save();refreshData();render();toast('中心線を作りました')};
$('lnDel').onclick=e=>{if(!S.lines.length)return;twice(e.target,()=>{S.lines.splice(S.lineI,1);S.lineI=0;save();refreshData();render()})};
$('zone').innerHTML=ROMA.map((r,i)=>`<option value="${i+1}">${r}系</option>`).join('');
for(const id of ['slope','tol','ant','zone'])$(id).addEventListener('input',()=>{S[id]=parseFloat($(id).value)||0;if(id==='zone'&&!S.zone)S.zone=9;save();render()});
$('src').onchange=async()=>{await stop();S.src=$('src').value;pos=null;raw=null;acc=null;save();srcUI();render()};
$('kN').addEventListener('change',()=>{const p=findPt($('kN').value.trim());if(p){$('kX').value=p.x;$('kY').value=p.y;$('kZ').value=p.z??''}});
$('kGo').onclick=()=>{const k=['kX','kY','kZ'].map(num);if(!raw){toast('先に「測る」で位置を取ってください');return}if(k[0]==null||k[1]==null){toast('XとYを入れてください');return}
  S.off=[k[0]-raw[0],k[1]-raw[1],k[2]!=null&&raw[2]!=null?k[2]-raw[2]:S.off[2]];save();refreshData();applyRaw();toast('合わせました')};
$('kClr').onclick=()=>{S.off=[0,0,0];save();refreshData();applyRaw()};
$('bkOut').onclick=()=>dl(`かんたん測量_${new Date().toLocaleDateString('ja-JP').replace(/\//g,'-')}.json`,JSON.stringify({S,plan},(k,v)=>k==='_c'?undefined:v),'application/json');
$('bkIn').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;
  try{const d=JSON.parse(await f.text());if(!d.S)throw 0;S=Object.assign(S,d.S);plan=d.plan||{tins:[],areas:[]};save();await idb('put','plan',plan);usePlan();fit();refreshData();render();toast('戻しました')}catch(_){toast('このファイルは戻せません')}};

// ===== 計算: 座標
const dms=a=>{a=((a%360)+360)%360;let d=Math.floor(a),m=Math.floor((a-d)*60),s=((a-d)*60-m)*60;if(s>=59.95){s=0;m++}if(m>=60){m=0;d++}return `${d}°${String(m).padStart(2,'0')}′${s.toFixed(1).padStart(4,'0')}″`};
const LBL={iA:'点A',iB:'点B',rA:'もとの点',lA:'始点',lB:'終点',xA:'点1',xB:'点2',xC:'点3',xD:'点4'};
for(const el of document.querySelectorAll('[data-pt]')){const k=el.dataset.pt;el.className='g3';
  el.innerHTML=`<label>${LBL[k]}<input id="${k}n" list="plist" placeholder="点名"></label><label>X<input id="${k}x" type="number" inputmode="decimal" step="0.001"></label><label>Y<input id="${k}y" type="number" inputmode="decimal" step="0.001"></label>`;
  $(k+'n').addEventListener('change',()=>{const p=findPt($(k+'n').value.trim());if(p){$(k+'x').value=p.x;$(k+'y').value=p.y;calc()}})}
const P=k=>{const x=num(k+'x'),y=num(k+'y');return x==null||y==null?null:{x,y,n:$(k+'n').value.trim()}};
const fx=v=>v.toFixed(3);let last={};
function calc(){
  const a=P('iA'),b=P('iB');
  if(a&&b){const dx=b.x-a.x,dy=b.y-a.y,L=Math.hypot(dx,dy),za=findPt(a.n)?.z,zb=findPt(b.n)?.z,dz=za!=null&&zb!=null?zb-za:null;
    $('rInv').innerHTML=`距離 <b>${fx(L)} m</b><br>方向角 <b>${dms(Math.atan2(dy,dx)*180/Math.PI)}</b>${dz!=null&&L?`<br>高さの差 ${dz>=0?'+':''}${fx(dz)} m(勾配 ${(dz/L*100).toFixed(2)}%)`:''}`}else $('rInv').textContent='2点を入れてください';
  const r=P('rA'),L=num('rL'),ang=(num('rD')||0)+(num('rM')||0)/60+(num('rS')||0)/3600;
  if(r&&L!=null){const t=ang*Math.PI/180;last.rRad={x:r.x+L*Math.cos(t),y:r.y+L*Math.sin(t)};$('rRad').innerHTML=`X <b>${fx(last.rRad.x)}</b>　Y <b>${fx(last.rRad.y)}</b>`}else{last.rRad=null;$('rRad').textContent='もとの点・方向角・距離を入れてください'}
  const la=P('lA'),lb=P('lB'),ll=num('lL'),lo=num('lO')||0;last.rLine=null;
  if(la&&lb&&ll!=null){const dx=lb.x-la.x,dy=lb.y-la.y,D=Math.hypot(dx,dy);if(D){const ux=dx/D,uy=dy/D;last.rLine={x:la.x+ux*ll-uy*lo,y:la.y+uy*ll+ux*lo};$('rLine').innerHTML=`X <b>${fx(last.rLine.x)}</b>　Y <b>${fx(last.rLine.y)}</b><br>始点から終点まで ${fx(D)} m`}else $('rLine').textContent='始点と終点が同じです'}else $('rLine').textContent='始点・終点・距離を入れてください';
  const p1=P('xA'),p2=P('xB'),p3=P('xC'),p4=P('xD');last.rX=null;
  if(p1&&p2&&p3&&p4){const d=(p2.x-p1.x)*(p4.y-p3.y)-(p2.y-p1.y)*(p4.x-p3.x);
    if(Math.abs(d)<1e-12)$('rX').textContent='2本の線が平行です';else{const t=((p3.x-p1.x)*(p4.y-p3.y)-(p3.y-p1.y)*(p4.x-p3.x))/d;last.rX={x:p1.x+t*(p2.x-p1.x),y:p1.y+t*(p2.y-p1.y)};$('rX').innerHTML=`X <b>${fx(last.rX.x)}</b>　Y <b>${fx(last.rX.y)}</b>`}}else $('rX').textContent='4点を入れてください';
  const names=$('aL').value.split(/[,、\s]+/).filter(Boolean),ps=names.map(findPt);
  if(ps.length>=3&&ps.every(Boolean)){let A=0,Lp=0;ps.forEach((p,i)=>{const q=ps[(i+1)%ps.length];A+=p.x*q.y-q.x*p.y;Lp+=Math.hypot(q.x-p.x,q.y-p.y)});$('rA').innerHTML=`面積 <b>${Math.abs(A/2).toFixed(3)} m²</b><br>まわりの長さ ${fx(Lp)} m`}
  else $('rA').textContent=names.length&&!ps.every(Boolean)?'見つからない点名: '+names.filter((n,i)=>!ps[i]).join(', '):'3点以上の点名を入れてください';
}
document.querySelectorAll('#cCo input').forEach(i=>i.addEventListener('input',calc));
for(const b of document.querySelectorAll('[data-save]'))b.onclick=()=>{const v=last[b.dataset.save];if(!v){toast('先に計算してください');return}const n=newName('K');S.pts.push({n,x:v.x,y:v.y,z:null});save();refreshData();toast(`「${n}」として入れました`)};

// ===== 計算: レベル
const LVC=['n','bs','is','fs','pl'];
function lvDraw(){if(!S.lv.length)S.lv=[{n:'BM'},{},{}];
  $('lvB').innerHTML=S.lv.map((r,i)=>`<tr>${LVC.map(c=>`<td><input data-r="${i}" data-c="${c}" value="${esc(r[c]??'')}" ${c==='n'?'':'type="number" inputmode="decimal" step="0.001"'}></td>`).join('')}<td id="ih${i}"></td><td id="gh${i}"></td><td id="df${i}"></td></tr>`).join('');lvCalc()}
function lvCalc(){let IH=null,lastGH=null;const bm=num('lvBM');
  S.lv.forEach((r,i)=>{const f=c=>{const v=parseFloat(r[c]);return isNaN(v)?null:v};let gh=null;
    if(i===0)gh=bm;else if(IH!=null&&f('fs')!=null)gh=IH-f('fs');else if(IH!=null&&f('is')!=null)gh=IH-f('is');
    if(gh!=null&&f('bs')!=null)IH=gh+f('bs');if(gh!=null)lastGH=gh;
    $('ih'+i).textContent=f('bs')!=null&&IH!=null&&gh!=null?fx(IH):'';$('gh'+i).textContent=gh!=null?fx(gh):'';
    const pl=f('pl'),d=$('df'+i);if(pl!=null&&gh!=null){const v=(gh-pl)*100;d.textContent=(v>0?'+':'')+v.toFixed(1);d.style.color=Math.abs(v)<=S.tol?'var(--ok)':v>0?'var(--hi)':'var(--lo)'}else d.textContent=''});
  const chk=num('lvChk');$('lvRes').innerHTML=lastGH==null?'BMの高さと後視から始めてください':`最後の地盤高 <b>${fx(lastGH)}</b>`+(chk!=null?`<br>誤差 <b>${((lastGH-chk)*1000).toFixed(0)} mm</b>`:'');
  const ih=num('hIH'),ht=num('hT');$('hRes').innerHTML=ih!=null&&ht!=null?`標尺の読み <span class="bg">${fx(ih-ht)}</span> m<br>この読みになる所が ${fx(ht)} m です`:'器械高と出したい高さを入れてください'}
$('lvB').addEventListener('input',e=>{const t=e.target;if(t.dataset.r==null)return;S.lv[+t.dataset.r][t.dataset.c]=t.value;save();lvCalc()});
$('lvBM').value=S.lvBM;$('lvBM').oninput=()=>{S.lvBM=$('lvBM').value;save();lvCalc()};
['lvChk','hIH','hT'].forEach(i=>$(i).addEventListener('input',lvCalc));
$('lvAdd').onclick=()=>{S.lv.push({});save();lvDraw()};
$('lvClr').onclick=e=>twice(e.target,()=>{S.lv=[];save();lvDraw()});

// ===== 計算: 丁張
function chCalc(){
  const H0=num('cH0'),n=num('cN'),dir=+$('cDir').value,L=num('cL'),Hn=num('cHn');
  if(H0==null||n==null||Hn==null)$('cRes').textContent='法尻の高さ・勾配・貫の高さを入れてください';
  else{const x=(Hn-H0)*dir*n;let t=`貫の高さで法面が通る所: 法尻から外へ <b>${fx(x)} m</b>`;
    if(x<0)t+='<br><span style="color:var(--hi)">貫の高さが法面の反対側です。高さを確かめてください</span>';
    if(L!=null){const o=x-L;t+=`<br>貫の上で、杭から <span class="bg">${fx(Math.abs(o))} m</span> ${o>=0?'外側(法尻と反対)':'内側(法尻の方)'} に印`}
    t+=`<br>法尻からの法長 ${fx(Math.abs(Hn-H0)*Math.hypot(1,n))} m`;$('cRes').innerHTML=t}
  const kh=num('kH'),kd=num('kD')||0,ki=num('kIH');
  $('kRes').innerHTML=kh!=null&&ki!=null?`貫の上の高さ ${fx(kh+kd)} m<br>標尺の読み <span class="bg">${fx(ki-kh-kd)}</span> m の所に貫の上を合わせる`:'計画高と器械高を入れてください'}
document.querySelectorAll('#cCh input,#cCh select').forEach(i=>i.addEventListener('input',()=>{S.f[i.id]=i.value;save();chCalc()}));
for(const [k,v] of Object.entries(S.f||{}))if($(k))$(k).value=v;
$('cHere').onclick=()=>{if(!pos){toast('先に位置を取ってください');return}const c=planZ(pos[0],pos[1]);if(!c){toast('今の位置に計画面がありません');return}
  $('kH').value=c.z.toFixed(3);$('cN').value=S.slope;S.f.kH=$('kH').value;S.f.cN=$('cN').value;save();chCalc();toast('今の位置の計画高さを入れました')};

// ===== タブ
for(const b of document.querySelectorAll('#tabs button'))b.onclick=()=>{tab=b.dataset.t;
  document.querySelectorAll('#tabs button').forEach(x=>x.classList.toggle('on',x===b));
  const map=tab==='navi'||tab==='stake';$('scrMap').classList.toggle('on',map);$('scrCalc').classList.toggle('on',tab==='calc');$('scrData').classList.toggle('on',tab==='data');
  $('pNavi').style.display=tab==='navi'?'':'none';$('pStake').style.display=tab==='stake'?'':'none';
  if(map)requestAnimationFrame(render);if(tab==='data')refreshData();if(tab==='calc'){calc();lvCalc();chCalc()}};
for(const b of document.querySelectorAll('.seg button'))b.onclick=()=>{document.querySelectorAll('.seg button').forEach(x=>x.classList.toggle('on',x===b));document.querySelectorAll('.sub').forEach(s=>s.classList.toggle('on',s.id===b.dataset.s))};

// ===== はじめ
new ResizeObserver(()=>{if(tab==='navi'||tab==='stake')drawMap()}).observe(svg);
(async()=>{
  const p=await idb('get','plan');
  plan=p||{tins:[],areas:SAMPLE_AREAS,sample:true};usePlan();fit();srcUI();refreshData();lvDraw();chCalc();render();
})();
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
// テスト用
window.__ks={toXY,planZ,toSta,fromSta,readDXF,readCSV,readSIMA,readLandXML};
}
