
require('../game/config.js'); require('../game/logic.js');
var VB=globalThis.VB; var src=require('fs').readFileSync(__dirname+'/sim-test.js','utf8');
eval(src.split('function run')[0].replace(/global\.window[^\n]*\n|require[^\n]*\n|var VB[^\n]*\n/g,''));
var agg={};
for(var s=1;s<=10;s++){var sim=new VB.Sim({diff:'normal',seed:s*13}),rng=Math.random,t=0;
 while(sim.status==='play'&&t<200000){var lk=sim.lastKind,lt=sim.lastTeam,bf=sim.ball.fault;sim.step(1/60,bot(sim,0.8,rng));t++;
  sim.events.forEach(function(e){if(e.type==='land'){var k=lt+lk+(bf?'F':'')+(e.inside?'in':'OUT');agg[k]=(agg[k]||0)+1;}});sim.events.length=0;}}
console.log(JSON.stringify(agg));
