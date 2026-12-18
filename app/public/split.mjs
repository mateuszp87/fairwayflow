// Explicit capacity scenario. No conversion from minutes saved to sellable inventory.
export function revenueScenario(v) {
  const num=(key,min,max)=>{const n=Number(v[key]);if(!Number.isFinite(n)||n<min||n>max)throw Error('Invalid scenario input: '+key);return n;};
  const starts=num('starts',0,4),players=num('players',1,4),occupancy=num('occupancy',0,100)/100,fee=num('fee',0,250),days=num('days',0,250),variable=num('variable',0,100),daily=num('daily',0,500),fixed=num('fixed',0,12000);
  if(!Number.isInteger(starts)||!Number.isInteger(players)||!Number.isInteger(days))throw Error('Starts, players and days must be whole numbers.');
  const golfers=starts*players*occupancy,gross=golfers*fee*days,costs=(golfers*variable+daily)*days+fixed;
  return {golfers,gross,costs,net:gross-costs,confirmed:v.capacity===true};
}
export function startWorth(box) {
 const inputs=[...box.querySelectorAll('input')],out=k=>box.querySelector(`[data-out=${k}]`),money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(n);
 const work=()=>{const v=Object.fromEntries(inputs.map(i=>[i.name,i.type==='checkbox'?i.checked:+i.value])),r=revenueScenario(v);for(const i of inputs){if(i.type==='checkbox')continue;const o=i.parentElement.querySelector('output');o.textContent=['fee','variable','daily','fixed'].includes(i.name)?money(v[i.name]):`${v[i.name]}${i.dataset.unit?' '+i.dataset.unit:''}`;i.style.setProperty('--fill',`${((i.value-i.min)/(i.max-i.min))*100}%`);}out('times').textContent=v.starts;out('label').textContent='additional starts assumed';out('gross').textContent=r.confirmed?money(r.gross):'Confirm feasibility first';out('net').textContent=r.confirmed?money(r.net):'Not yet assessed';out('why').textContent=r.confirmed?`At your ${v.occupancy}% occupancy assumption: ${r.golfers.toFixed(1)} additional golfers per eligible day. ${r.net<0?'Entered costs exceed gross revenue.':''}`:'Check the operating conditions before showing financial results. This calculator does not establish that additional inventory exists.';};
 inputs.forEach(i=>i.addEventListener(i.type==='checkbox'?'change':'input',work));work();
}
