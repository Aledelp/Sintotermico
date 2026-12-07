export const pad=n=>String(n).padStart(2,'0');
export const eps=1e-6;
export const DEFAULTS={usualTime:'07:30',route:'oral',useCervix:false,prevLengths:[],prevHighs:[],lastOvulatory:false,mode:'posponer',remMorning:false,remEvening:false,eveningTime:'22:00'};
export const SENS_Q={S:0,'0':1,h:2,H:2,M:4,L:4};
export const SENS_AB={S:'S','0':'Ø',h:'h',H:'H',M:'M',L:'L'};
export const APP_MP=new Set(['T','Tr','E','F','B']);
export const APP_M=new Set(['Bl','O','G','Cr','P']);
export const QLABEL=['S','Ø','h','M','M+'];
export const PH={
  menses:{c:'var(--menses)',t:'Menstruación'},
  'pre-menses':{c:'var(--pre)',t:'Regla · relativamente infértil'},
  pre:{c:'var(--pre)',t:'Relativamente infértil'},
  'pre-pending':{c:'var(--pre)',t:'Relativamente infértil si sigues seca'},
  fertile:{c:'var(--fertile)',t:'Fértil'},
  'post-night':{c:'var(--post)',t:'Fértil de día · infértil desde la noche'},
  post:{c:'var(--post)',t:'Infértil postovulatoria'},
  nodata:{c:'var(--muted)',t:'Sin registro'}
};

/* ---------- fechas ---------- */
export function todayStr(){const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());}
export function toN(s){const p=s.split('-').map(Number);return Math.round(Date.UTC(p[0],p[1]-1,p[2])/864e5);}
export function fromN(n){const d=new Date(n*864e5);return d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1)+'-'+pad(d.getUTCDate());}
export const fmtLong=new Intl.DateTimeFormat('es-ES',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'});
export const fmtShort=new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'short',timeZone:'UTC'});
export const fmtShortY=new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
export const dLong=n=>fmtLong.format(new Date(n*864e5));
export const dShort=n=>fmtShort.format(new Date(n*864e5)).replace('.','');
export const tFmt=t=>t.toFixed(2).replace('.',',');
export const round05=x=>Math.round(x*20)/20;

/* ---------- estado ---------- */

export function quality(d){
  if(!d)return null;let q=null;
  if(d.sens!=null&&d.sens!==''&&d.sens in SENS_Q)q=SENS_Q[d.sens];
  (d.app||[]).forEach(a=>{if(APP_MP.has(a))q=Math.max(q??0,4);else if(APP_M.has(a))q=Math.max(q??0,3);});
  return q;
}
export function minutes(hm){if(!hm)return null;const p=hm.split(':').map(Number);return p[0]*60+p[1];}
export function tempCorr(d,S){
  const a=minutes(d.time),b=minutes(S.usualTime);
  if(a==null||b==null)return 0;
  const diffH=(a-b)/60;if(Math.abs(diffH)<0.25)return 0;
  return Math.max(-0.2,Math.min(0.2,round05(-diffH*0.1)));
}
export function effTemp(d,S){
  if(!d||d.temp==null||d.temp===''||isNaN(+d.temp))return null;
  return round05(+d.temp+tempCorr(d,S));
}

/* ---------- 3 sobre 6 ---------- */
export function threeOverSix(L){
  for(let i=6;i<L.length;i++){
    const six=L.slice(i-6,i);const base=Math.max(...six.map(x=>x.t));
    if(!(L[i].t>base+eps))continue;
    const a=L[i+1],b=L[i+2],c=L[i+3];
    const hi=x=>x.t>base+eps,hi2=x=>x.t>=base+0.2-eps;
    const res={base,firstHighN:L[i].n,six:six.map(x=>x.n),startN:six[0].n};
    if(!a||!b)return {...res,status:'pending',seq:[L[i],a].filter(Boolean),note:'Primera temperatura alta encontrada. Faltan las siguientes para confirmar.'};
    const lows=[a,b].filter(x=>!hi(x)).length;
    if(lows===0){
      if(hi2(b))return {...res,status:'ok',confirmN:b.n,seq:[L[i],a,b],rule:'la 3.ª temperatura alta está 0,2 °C o más sobre la línea base'};
      if(!c)return {...res,status:'pending',seq:[L[i],a,b],note:'La 3.ª temperatura alta no llega a 0,2 °C sobre la línea: se espera a la 4.ª, que basta con que esté por encima.'};
      if(hi(c))return {...res,status:'ok',confirmN:c.n,seq:[L[i],a,b,c],rule:'excepción 1: la 4.ª temperatura está por encima de la línea base'};
      continue;
    }
    if(lows===1){
      if(!c)return {...res,status:'pending',seq:[L[i],a,b],note:'Una temperatura bajó hasta la línea: la 4.ª tiene que estar 0,2 °C por encima.'};
      if(hi2(c)&&hi(c))return {...res,status:'ok',confirmN:c.n,seq:[L[i],a,b,c],rule:'excepción 2: tras una bajada a la línea, la 4.ª está 0,2 °C por encima'};
      continue;
    }
  }
  return {status:'none'};
}

/* ---------- ciclos ---------- */
export function buildCycles(days){
  const dates=Object.keys(days).sort();
  const starts=dates.filter(d=>days[d].start).map(toN);
  const tN=toN(todayStr());
  const lastRec=dates.length?toN(dates[dates.length-1]):tN;
  return starts.map((s,i)=>{
    const closed=i<starts.length-1;
    const endN=closed?starts[i+1]-1:Math.max(tN,lastRec);
    return {startN:s,endN,closed,len:closed?endN-s+1:null};
  });
}
export function analyze(cy,hist,S,days){
  const rec=n=>days[fromN(cy.startN+n-1)];
  const lastN=cy.endN-cy.startN+1;
  const tN=toN(todayStr());
  const todayDay=tN-cy.startN+1;
  const L=[];
  for(let n=1;n<=lastN;n++){const d=rec(n);if(d&&!d.excl){const t=effTemp(d,S);if(t!=null)L.push({n,t});}}
  const temp=threeOverSix(L);
  const lens=hist.lengths.slice(-12),highs=hist.highs.slice(-12);
  let calc=null;
  if(highs.length>=12){const m=Math.min(...highs);calc={rule:'T‑8',day:m-8,why:'1.ª Tª alta más precoz de 12 gráficas: día '+m};}
  else if(lens.length>=12){const m=Math.min(...lens);calc={rule:'C‑20',day:m-20,why:'ciclo más corto de 12: '+m+' días'};}
  else if(lens.length>=6){const l6=lens.slice(-6),m=Math.min(...l6);calc={rule:'C‑21',day:m-21,why:'ciclo más corto de 6: '+m+' días'};}
  const useCx=!!S.useCervix;
  const experienced=!!calc||useCx;
  let mensEnd=0;for(let n=1;n<=lastN;n++){if(rec(n)&&rec(n).bleed==='regla')mensEnd=n;else break;}
  let firstMucus=null,firstCx=null,firstSpot=null;
  for(let n=1;n<=lastN;n++){
    const d=rec(n);const q=quality(d);
    if(firstMucus==null&&q!=null&&q>=2)firstMucus=n;
    if(useCx&&firstCx==null&&d&&d.cervix&&d.cervix!=='inf')firstCx=n;
    if(firstSpot==null&&n>mensEnd&&d&&d.bleed)firstSpot=n;
  }
  const cands=[];
  if(calc)cands.push(calc.day);
  if(firstMucus)cands.push(firstMucus-1);
  if(firstCx)cands.push(firstCx-1);
  if(firstSpot)cands.push(firstSpot-1);
  if(temp.firstHighN)cands.push(temp.firstHighN-1);
  const preEnd=cands.length?Math.min(...cands):Infinity;
  const shortest=lens.length?Math.min(...lens):null;
  const mensReasons=[];
  if(!experienced)mensReasons.push('aún no hay 6 ciclos conocidos ni autopalpación');
  if(hist.prevOvulatory!==true)mensReasons.push('no consta que el ciclo anterior fuera ovulatorio');
  if(shortest==null||shortest<25)mensReasons.push(shortest==null?'no se conoce el ciclo más corto':'el ciclo más corto conocido duró '+shortest+' días (menos de 25)');
  const mensesOK=mensReasons.length===0;
  // día pico
  let lastMP=null;for(let n=1;n<=lastN;n++)if(quality(rec(n))===4)lastMP=n;
  let peak=null,mucusClose=null,postPeakSeen=0;
  if(lastMP){const nq=quality(rec(lastMP+1));if(nq!=null&&nq<4)peak=lastMP;}
  if(peak){for(let k=1;k<=3;k++){if(quality(rec(peak+k))!=null)postPeakSeen=k;else break;}if(postPeakSeen>=3)mucusClose=peak+3;}
  // cuello
  let cxClose=null,lastCxF=null;
  if(useCx){for(let n=1;n<=lastN;n++){const d=rec(n);if(d&&d.cervix&&d.cervix!=='inf')lastCxF=n;}
    if(lastCxF&&[1,2,3].every(k=>rec(lastCxF+k)&&rec(lastCxF+k).cervix==='inf'))cxClose=lastCxF+3;}
  const closures=[];
  if(temp.status==='ok')closures.push({k:'temperatura',n:temp.confirmN,night:false});
  if(mucusClose)closures.push({k:'moco',n:mucusClose,night:true});
  if(cxClose)closures.push({k:'cuello',n:cxClose,night:true});
  let post=null;
  if(closures.length>=2){const m=Math.max(...closures.map(c=>c.n));post={n:m,night:closures.some(c=>c.n===m&&c.night),by:closures};}
  const status=n=>{
    const d=rec(n);const q=quality(d);
    if(post&&(n>post.n||(n===post.n&&!post.night)))return 'post';
    if(post&&n===post.n)return 'post-night';
    if(n<=mensEnd){
      if(n<=preEnd&&mensesOK&&(q==null||q<2))return 'pre-menses';
      return 'menses';
    }
    if(n<=preEnd){
      if(!d||q==null)return n>=todayDay?'pre-pending':'nodata';
      if(q<=1)return 'pre';
      return 'fertile';
    }
    return 'fertile';
  };
  return {cy,lastN,todayDay,rec,temp,calc,experienced,mensEnd,firstMucus,firstCx,firstSpot,preEnd,mensesOK,mensReasons,shortest,peak,lastMP,postPeakSeen,mucusClose,useCx,lastCxF,cxClose,post,status,L};
}
export function analyzeAll(S,days){
  const cycles=buildCycles(days);
  const hist={lengths:(S.prevLengths||[]).slice(),highs:(S.prevHighs||[]).slice(),prevOvulatory:S.lastOvulatory?true:null};
  const out=[];
  cycles.forEach(cy=>{
    const a=analyze(cy,{lengths:hist.lengths.slice(),highs:hist.highs.slice(),prevOvulatory:hist.prevOvulatory},S,days);
    out.push(a);
    if(cy.closed){hist.lengths.push(cy.len);if(a.temp.status==='ok')hist.highs.push(a.temp.firstHighN);hist.prevOvulatory=a.temp.status==='ok';}
  });
  return out;
}

/* ---------- ejemplo ---------- */
export function demoData(){
  const tN=toN(todayStr());const s=tN-20;
  const temps=[null,null,null,null,36.40,36.35,36.45,36.30,36.40,36.35,36.45,36.40,36.30,36.35,36.40,36.60,36.70,36.70,36.75,36.70,36.80];
  const sens=['','','','','','S','S','S','0','h','H','H','L','L','L','S','0','S','S','S','S'];
  const app=[[],[],[],[],[],[],[],[],[],[],['Cr','Bl'],['P','O'],['T','E'],['T','E','F'],['T','F'],['P'],[],[],[],[],[]];
  const days={};
  for(let i=0;i<21;i++){
    const date=fromN(s+i);
    days[date]={date,start:i===0,bleed:i<5?'regla':'',temp:temps[i],time:temps[i]!=null?'07:30':'',excl:false,sens:sens[i],app:app[i],cervix:'',lh:i===13?'pos':'',rel:i===5||i===19,note:i===13?'Test de LH positivo por la tarde':''};
  }
  return {settings:{...DEFAULTS,prevLengths:[28,30,33,30,29,32]},days};
}

