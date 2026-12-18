
require('../game/config.js'); require('../game/logic.js');
var VB=globalThis.VB; var src=require('fs').readFileSync(__dirname+'/sim-test.js','utf8');
eval(src.split('function run')[0].replace(/global\.window[^\n]*\n|require[^\n]*\n|var VB[^\n]*\n/g,''));
var outs=[];
for(var s=1;s<=4;s++){var sim=new VB.Sim({diff:'normal',seed:s*13}),rng=Math.random,t=0,last=null;
 while(sim.status==='play'&&t<200000){sim.step(1/60,bot(sim,0.8,rng));t++;
  sim.events.forEach(function(e){if(e.type==='touch'&&e.team===0&&e.kind==='spike')last={q:+e.q.toFixed(2),x:+e.x.toFixed(1),y:+e.y.toFixed(2),z:+e.z.toFixed(1),v:[sim.ball.vx,sim.ball.vy,sim.ball.vz].map(v=>+v.toFixed(1))};
   if(e.type==='land'&&sim.lastKind==='spike'&&sim.lastTeam===0&&!e.inside)outs.push([last,+e.x.toFixed(1),+e.z.toFixed(1)]);});sim.events.length=0;}}
console.log(outs.length, JSON.stringify(outs.slice(0,12)));
