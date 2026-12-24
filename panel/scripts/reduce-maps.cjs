const fs=require("fs"),path=require("path");const root=process.argv[2];const S=10;
function tokens(d){return d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi)}
function abs(d){ // -> subpaths: {pts:[{x,y,c?}], closed}
 const t=tokens(d);let i=0,cmd="",x=0,y=0,sx=0,sy=0,subs=[],cur=null;const isN=()=>i<t.length&&!/^[a-df-z]$/i.test(t[i]);const n=()=>{const v=Number(t[i++]);if(!Number.isFinite(v))throw Error("num "+t[i-1]);return v};
 while(i<t.length){ if(!isN())cmd=t[i++]; const r=cmd===cmd.toLowerCase();const C=cmd.toUpperCase();
  if(C==="Z"){cur.closed=true;x=sx;y=sy;continue}
  if(C==="M"){let nx=n(),ny=n();if(r){nx+=x;ny+=y}x=sx=nx;y=sy=ny;cur={pts:[{x,y}],closed:false};subs.push(cur);cmd=r?"l":"L";continue}
  if(C==="L"){let nx=n(),ny=n();if(r){nx+=x;ny+=y}x=nx;y=ny;cur.pts.push({x,y});continue}
  if(C==="C"){const a=[n(),n(),n(),n(),n(),n()];if(r)for(let k=0;k<6;k++)a[k]+=k%2?y:x;x=a[4];y=a[5];cur.pts.push({x,y,c:a.slice(0,4)});continue}
  throw Error("cmd "+cmd)} return subs}
function dp(p,tol){if(p.length<3)return p;const keep=new Uint8Array(p.length);keep[0]=keep[p.length-1]=1;const st=[[0,p.length-1]];
 while(st.length){const[a,b]=st.pop();let m=0,k=-1;const dx=p[b].x-p[a].x,dy=p[b].y-p[a].y,L=dx*dx+dy*dy;
  for(let i=a+1;i<b;i++){let u=L?((p[i].x-p[a].x)*dx+(p[i].y-p[a].y)*dy)/L:0;u=Math.max(0,Math.min(1,u));const d=Math.hypot(p[i].x-p[a].x-u*dx,p[i].y-p[a].y-u*dy);if(d>m){m=d;k=i}}
  if(m>tol){keep[k]=1;st.push([a,k],[k,b])}}return p.filter((_,i)=>keep[i])}
const area=p=>{let s=0;for(let i=0;i<p.length;i++){const q=p[(i+1)%p.length];s+=p[i].x*q.y-q.x*p[i].y}return Math.abs(s/2)};
const R=v=>Math.round(v*S);
function emit(pts){ // relative ints computed from ROUNDED absolutes => no accumulation
 let px=R(pts[0].x),py=R(pts[0].y),o=`M${px} ${py}`,last="";const f=a=>a.map((v,i)=>(i&&v>=0?" ":"")+v).join("");
 for(const q of pts.slice(1)){const x=R(q.x),y=R(q.y);const v=q.c?q.c.map((w,k)=>R(w)-(k%2?py:px)).concat(x-px,y-py):[x-px,y-py];const straight=!q.c;
  if(straight&&!v[0]&&!v[1])continue;const c=q.c?"c":"l";const s=f(v);o+=c===last?(s[0]==="-"?s:" "+s):c+s;last=c;px=x;py=y}
 return o+"z"}
for(const[name,tol]of[["turkey",0],["world",0.09]]){const m=JSON.parse(fs.readFileSync(path.join(root,"src/lib/geo",name+".json"),"utf8"));let maxErr=0,dropped=0;
 const locs=m.locations.map(l=>{let subs=abs(l.path);if(tol){const A=subs.map(s=>area(s.pts));const mx=Math.max(...A);const kept=subs.filter((s,i)=>A[i]===mx||A[i]>=0.12);dropped+=subs.length-kept.length;
   subs=kept.map(s=>{let q=dp(s.pts,tol);if(q.length<4)q=s.pts;return{pts:q}})}
  let d=subs.map(s=>emit(s.pts)).join("");
  // tiny places: guarantee visible/clickable mark
  if(tol){const xs=subs.flatMap(s=>s.pts.map(p=>p.x)),ys=subs.flatMap(s=>s.pts.map(p=>p.y));const w=Math.max(...xs)-Math.min(...xs),h=Math.max(...ys)-Math.min(...ys);if(w<1.4&&h<1.4){const cx=R((Math.max(...xs)+Math.min(...xs))/2),cy=R((Math.max(...ys)+Math.min(...ys))/2);d=`M${cx-7} ${cy}l7-7 7 7-7 7z`}}
  // verify end points
  const back=abs(d);if(!tol)back.forEach((s,i)=>s.pts.forEach((p,k)=>{const o=subs[i].pts[k];if(o)maxErr=Math.max(maxErr,Math.hypot(p.x/S-o.x,p.y/S-o.y))}));
  else back.forEach((s,i)=>{if(subs[i]&&s.pts.length>4){const a=s.pts.at(-1);maxErr=Math.max(maxErr,Math.min(...subs[i].pts.map(o=>Math.hypot(a.x/S-o.x,a.y/S-o.y))))}});
  return{code:l.code,name:l.name,path:d}});
 const vb=m.viewBox.split(/\s+/).map(v=>Math.round(+v*S)).join(" ");const out=JSON.stringify({viewBox:vb,locations:locs});fs.mkdirSync(path.join(root,"public/maps"),{recursive:true});fs.writeFileSync(path.join(root,"public/maps",name+".json"),out);
 console.log(name,out.length,"gz",require("zlib").gzipSync(out).length,"maxErr",maxErr.toFixed(3),"dropped",dropped,vb)}
