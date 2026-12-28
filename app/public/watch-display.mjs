import { clockAm, duration } from './ui.mjs';

// Keep a clock-time estimate distinct from the duration remaining in the round.
export function watchPace(s) {
 const low=s.finishLow??s.finish,high=s.finishHigh??s.finish;
 const format=value=>!Number.isFinite(value)?'Updating':clockAm(value,s.tz||Intl.DateTimeFormat().resolvedOptions().timeZone);
 return { low:format(low),high:format(high),range:Number.isFinite(low)&&Number.isFinite(high)&&low!==high,
  remaining:Number.isFinite(s.remaining)&&s.remaining>=0?duration(Math.round(s.remaining)):'Updating',
  zone:s.timeZoneLabel||'Local time' };
}
// The watch always measures to the pin, even with an older snapshot containing a target.
export function watchYardage(s) {
 return {label:s.onGreen?'To pin':s.source==='Tee estimate'?'Pin from tee':'Pin',
  value:s.onGreen?(s.units==='metres'?s.greenMetres:s.greenFeet):s.middle,
  units:s.onGreen?(s.units==='metres'?'m':'ft'):s.units==='metres'?'m':'yd',
  playsLike:s.onGreen?null:s.playsLike};
}

// A fresh companion heartbeat is not a fresh location fix. Never infer one from the other.
export function watchLocation(s, now = Date.now()) {
 const l=s.location;
 if(!l) return {label:'Location unconfirmed',tone:'old'};
 if(l.kind==='simulated') return {label:'Demo position',tone:'demo'};
 if(l.kind==='manual') return {label:'Manual position',tone:'manual'};
 if(l.kind==='tee') return {label:'From tee · no GPS',tone:'old'};
 if(l.kind==='updating') return {label:'Finding location…',tone:'old'};
 const age=Number.isFinite(l.fixAt)?Math.max(0,Math.floor((now-l.fixAt)/1000)):null;
 if(age===null) return {label:'Location unconfirmed',tone:'old'};
 if(age>30) return {label:`Last GPS · ${age<60?`${age}s`:`${Math.floor(age/60)}m`} ago`,tone:'old'};
 if(l.accuracy>25) return {label:'Approximate GPS',tone:'old'};
 return {label:'Live GPS',tone:'live'};
}
