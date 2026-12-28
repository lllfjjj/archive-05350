// Original UI motion study: archive one document, then reverse mid-flight.
'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const frames=[
 [0,24,72,240,60,1],
 [160,24,64,216,54,1],
 [480,360,20,64,16,1],
 [640,360,24,64,16,0]
];
function at(ms){
  ms=Math.max(0,Math.min(640,ms));
  let p=frames.findIndex(row=>row[0]>=ms);
  if(p===0)return frames[0].slice(1);
  let a=frames[p-1],b=frames[p];
  let q=(ms-a[0])/(b[0]-a[0]),weight=q*q*(3-2*q);
  return a.slice(1).map((x,i)=>x+(b[i+1]-x)*weight);
}
function player(){
 let t=0,d=0,count=7;
 return {
    intent(command){
      if(command==='archive'&&t<640)d=1;
      if(command==='undo'&&t>0)d=-1;
    },
    move(dt){
      t=Math.min(640,Math.max(0,t+dt*d));
      if(t===640){count=8; d=0}
      if(t===0){count=7;d=0}
    },
    read(){return {at:t,count,pose:at(t)}}
 }
}
const specs=[[0,24,72,240,60,1],[160,24,64,216,54,1],[320,192,42,140,35,1],[480,360,20,64,16,1],[560,360,22,64,16,.5],[640,360,24,64,16,0]];
for(const [t,...expected] of specs)assert.deepEqual(at(t),expected);
let a=player();a.intent('archive');a.move(320);
const before=a.read();
a.intent('undo');a.move(0);assert.deepEqual(a.read(),before);
a.move(160);assert.deepEqual(a.read(),{at:160,pose:at(160),count:7});
a.move(160);assert.deepEqual(a.read(),{at:0,pose:at(0),count:7});
a.intent('archive');a.move(80);a.intent('archive');a.move(80);a.intent('archive');a.move(479);
assert.equal(a.read().count,7);a.move(1);assert.equal(a.read().count,8);
a.intent('archive');a.move(320);assert.equal(a.read().count,8);
a.intent('undo');a.move(640);assert.equal(a.read().count,7);
let trials=0;
for(let delay=10;delay<640;delay+=10){
    const p=player();p.intent('archive');p.move(delay);const prev=p.read();
    p.intent('undo');assert.deepEqual(p.read(),prev);p.move(delay);
    assert.deepEqual(p.read(),{at:0,count:7,pose:at(0)});trials++;
}
const proof={stage:{width:480,height:200},fields:['time_ms','left','top','width','height','opacity'],specs,trials};
fs.writeFileSync(path.join(__dirname,'filing-proof.json'),JSON.stringify(proof,null,2));
console.log('six poses,',trials,'reversals, count checks passed. t=320',before);
