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
