/* Regression test for room-tool/js/calib.js (floor calibration from the old floor's joints).
   Renders synthetic plank / tile floors with a KNOWN camera (pitch, roll, lens, plank direction), runs the same
   line detection + fit the room tool runs, and checks how far the predicted joint directions are from the true ones
   over the whole visible floor. Run:  node tools/test_floor_calib.js   (no dependencies; exit code 1 on failure) */
const C = require(require("path").join(__dirname, "../room-tool/js/calib.js"));
const DEG = Math.PI/180;
function rnd(s){ let x=s; return ()=>{ x=(x*1664525+1013904223)%4294967296; return x/4294967296; }; }
let failed = 0;
function run(tc){
  const W=1200,H=900, diag=Math.hypot(W,H);
  const P={ f: tc.mm/43.27*diag, pitch: tc.pitch*DEG, roll: tc.roll*DEG, yaw: tc.yaw*DEG };
  const camH=1.45, r=rnd(tc.seed||7);
  const gray=new Float32Array(W*H), mask=new Float32Array(W*H);
  const noise=new Float32Array(W*H).map(()=>r());
  for(let y=0;y<H;y++) for(let x=0;x<W;x++){
    const d=C.rayOf(x,y,P,W,H); const i=y*W+x;
    if(d[1]<=1e-4){ gray[i]=.8; continue; }
    const t=camH/d[1], X=d[0]*t, Z=d[2]*t;
    if (Z>tc.depth || (tc.sofa && x>W*.55 && y<H*.6)) { gray[i]=.75; continue; }
    mask[i]=1;
    const ca=Math.cos(P.yaw), sa=Math.sin(P.yaw);
    const u = X*ca - Z*sa, v = X*sa + Z*ca;     // u across planks, v along planks (direction (sin a,0,cos a))
    const pw=tc.tile?0.6:0.19, pl=tc.tile?0.6:1.22;
    const row=Math.floor(u/pw), fu=u/pw-row, off=(Math.sin(row*12.9898)*43758.5453%1+1)%1*pl;
    const fv=((v+off)/pl)%1, fv2=fv<0?fv+1:fv;
    const jw=0.004;
    let g=.55 + .05*Math.sin(row*7.1) + .03*Math.sin((u*40+Math.sin(v*3)*2)); // grain-ish
    if (Math.min(fu,1-fu)*pw<jw || Math.min(fv2,1-fv2)*pl<jw) g-=.18;
    gray[i]=g+(noise[i]-.5)*.06;
  }
  const t0=Date.now();
  const segs=C.segments(gray,mask,W,H,{side:+process.env.SIDE||1000});
  const top=[]; for(let x=0;x<W;x+=40){ for(let y=0;y<H;y++) if(mask[y*W+x]>.5){top.push([x,y]);break;} }
  const t1=Date.now();
  const R=C.fit(segs,{W,H,f0:26/43.27*diag,fExif:false,top,kRoll:.015});
  const T=C.vps(P,W,H), E=C.vps(R,W,H); let se=0,mx=0,n=0;
  for(let y=0;y<H;y+=30) for(let x=0;x<W;x+=30){ if(!mask[y*W+x]) continue; for(let k=0;k<2;k++){ const a=Math.atan2(T[k][1]-y*T[k][2],T[k][0]-x*T[k][2]); let best=9; for(const e of E){ const b=Math.atan2(e[1]-y*e[2],e[0]-x*e[2]); let d=Math.abs(a-b)%Math.PI; d=Math.min(d,Math.PI-d); best=Math.min(best,d);} se+=best; mx=Math.max(mx,best); n++; } }
  const t2=Date.now();
  const yawd=R.yaw/DEG, ty=((tc.yaw%90)+90)%90;
  let dy=Math.abs(yawd-ty); dy=Math.min(dy,90-dy);
  const pass = R.ok && se/n/DEG < 1 && mx/DEG < 4; if (!pass) failed++;
  console.log(pass ? 'PASS' : 'FAIL', JSON.stringify(tc), `segs=${segs.length} ${t1-t0}ms fit ${t2-t1}ms | pitch ${(R.pitch/DEG).toFixed(2)} roll ${(R.roll/DEG).toFixed(2)} mm ${(R.f/diag*43.27).toFixed(1)} yawErr ${dy.toFixed(2)} nA ${R.nA} nB ${R.nB} frac ${R.frac.toFixed(2)} ok ${R.ok} | lineErr mean ${(se/n/DEG).toFixed(2)}° max ${(mx/DEG).toFixed(2)}°`);
}
[
 {pitch:30,roll:0,mm:26,yaw:0,depth:8},
 {pitch:30,roll:2.5,mm:26,yaw:25,depth:8},
 {pitch:20,roll:-3,mm:32,yaw:40,depth:7},
 {pitch:40,roll:1,mm:22,yaw:10,depth:6},
 {pitch:25,roll:0,mm:26,yaw:60,depth:6,tile:true},
 {pitch:15,roll:4,mm:28,yaw:5,depth:9,sofa:true},
].forEach(run);
console.log(failed ? failed + ' case(s) failed' : 'all cases passed'); process.exitCode = failed ? 1 : 0;
