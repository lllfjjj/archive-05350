// This suite issues commands only. Expected poses come from a frozen measurement table.
// The browser and command-line adapters collect their readings independently.
(function (scope) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const samples = node ? require('./expected.js') : scope.archiveSamples;
  const keys = [0,160,320,480,560,640];
  const epsilon = {px:1,alpha:0.01,ms:0.001,turnPx:0.05,turnAlpha:0.001};
  const fields = ['ms','x','y','w','h','opacity','count','direction'];
  const geometry = ['x','y','w','h'];
  const round = n => Number(n.toFixed(6));

  function expected(ms) {
    // At 1 ms the blend weight is 478/4096000 in the first interval.
    const d = 478/4096000;
    const row = ms === 1 ? [1,24,72-8*d,240-24*d,60-6*d,1]
      : ms === 639 ? [639,360,24-4*d,64,16,d] : samples[ms/10];
    if (!row || row[0] !== ms) throw Error('缺少基准帧 ' + ms + ' ms');
    const [,x,y,w,h,opacity] = row;
    return {ms,x,y,w,h,opacity};
  }
  function difference(a,b) {
    return {
      px: Math.max(...geometry.map(key => Math.abs(a[key]-b[key]))),
      alpha: Math.abs(a.opacity-b.opacity)
    };
  }

  // A separate instruction table fixes the sequence, clock, expected count and direction.
  // Only the adapter knows how to control the page.
  function cases() {
    const plans = [];
    const item = (group, label, steps, time) => plans.push({group,label,steps,time});
    const reset = ['reset',null,0,7,0];
    const start = ['archive',null,0,7,1];
    const go = (dt,t,n=7,d=1) => ['advance',dt,t,n,d];
    const intent = (op,t,n,d) => [op,null,t,n,d,true];
    const seek = t => ['seek',t,t,t===640?8:7,0];
    for (const t of keys) item('frame',t+' ms',[reset,seek(t),['read',null,t,t===640?8:7,0]],t);
    item('behavior','半程撤销，经过第二帧再归位',[
      reset,start,go(320,320),intent('undo',320,7,-1),go(160,160,7,-1),go(160,0,7,0)
    ]);
    item('behavior','三次归档和端点防重计数',[
      reset,start,go(80,80),intent('archive',80,7,1),go(80,160),intent('archive',160,7,1),
      go(479,639),go(1,640,8,0),intent('archive',640,8,0),go(320,640,8,0),
      intent('undo',640,8,-1),go(320,320,8,-1),go(319,1,8,-1),go(1,0,7,0),
      intent('undo',0,7,0),go(90,0,7,0)
    ]);
    item('behavior','反向途中再次归档，再从终点退回',[
      reset,start,go(400,400),intent('undo',400,7,-1),go(80,320,7,-1),
      intent('archive',320,7,1),go(500,640,8,0),intent('undo',640,8,-1),go(200,440,8,-1),
      intent('undo',440,8,-1),go(30,410,8,-1),intent('archive',410,8,1),go(230,640,8,0),
      intent('undo',640,8,-1),go(900,0,7,0)
    ]);
    item('behavior','暂停定位和重置清空进度',[
      reset,start,go(200,200),seek(560),go(180,560,7,0),seek(640),seek(320),reset,go(320,0,7,0)
    ]);
    const sweep = [reset,start];
    for (let t=10;t<=640;t+=10) sweep.push(go(10,t,t===640?8:7,t===640?0:1));
    sweep.push(intent('undo',640,8,-1));
    for (let t=630;t>=0;t-=10) sweep.push(go(10,t,t===0?7:8,t===0?0:-1));
    item('behavior','每 10 ms 正向与反向全程取样',sweep);
    for (let t=10;t<=630;t+=10) {
      const steps = [reset,start,go(t,t),intent('undo',t,7,-1)];
      if (t>10) steps.push(go(10,t-10,7,-1));
      steps.push(go(Math.max(10,t-10),0,7,0),go(10,0,7,0));
      item('interrupt',t+' ms',steps,t);
    }
    return plans;
  }

  async function run(send,onCase=()=>{}) {
    const plans = cases(), results = [];
    const peaks = {px:0,alpha:0,turnPx:0,turnAlpha:0};
    let readings = 0;
    for (const plan of plans) {
      const record = {group:plan.group,label:plan.label,time:plan.time,steps:[],errors:[]};
      let last;
      for (const [op,arg,ms,count,direction,turn] of plan.steps) {
        const raw = await send(op,arg);
        const tag = op + (arg===null?'':'('+arg+')') + ' @ '+ms+' ms';
        if (!raw || !fields.every(key=>Number.isFinite(raw[key]))) {
          throw Error(plan.label+' · '+tag+' 返回值不完整，请检查页面连接和测试接口。');
        }
        const s = Object.fromEntries(fields.map(k=>[k,raw[k]]));
        const target = {...expected(ms),count,direction};
        const delta = difference(s,target);
        peaks.px = Math.max(peaks.px,delta.px);
        peaks.alpha = Math.max(peaks.alpha,delta.alpha);
        const errors = [];
        if (Math.abs(s.ms-ms)>epsilon.ms) errors.push('时钟读数 '+s.ms);
        if (s.count!==count) errors.push('计数应为 '+count+'，实测 '+s.count);
        if (s.direction!==direction) errors.push('方向应为 '+direction+'，实测 '+s.direction);
        if (delta.px>epsilon.px) errors.push('几何误差 '+round(delta.px)+' px');
        if (delta.alpha>epsilon.alpha) errors.push('不透明度误差 '+round(delta.alpha));
        if (s.x<0||s.y<0||s.x+s.w>480||s.y+s.h>200||s.w<=0||s.h<=0)
          errors.push('卡片超出画板或尺寸无效');
        if (s.opacity<0||s.opacity>1) errors.push('不透明度超出范围');
        const step = {op,arg,target,actual:s,delta};
        if (turn) {
          step.jump = difference(s,last);
          peaks.turnPx = Math.max(peaks.turnPx,step.jump.px);
          peaks.turnAlpha = Math.max(peaks.turnAlpha,step.jump.alpha);
          if (step.jump.px>epsilon.turnPx||step.jump.alpha>epsilon.turnAlpha)
            errors.push('指令切换瞬间跳变');
        }
        if (errors.length) record.errors.push(tag+'，'+errors.join('，'));
        record.steps.push(step);
        last = s;
        readings++;
      }
      record.pass = !record.errors.length;
      results.push(record);
      onCase(record,results.length,plans.length);
    }
    const groups = {};
    for (const g of ['frame','behavior','interrupt']) {
      const set = results.filter(s=>s.group===g);
      groups[g] = {passed:set.filter(s=>s.pass).length,total:set.length};
    }
    return {pass:results.every(t=>t.pass),readings,groups,peaks,results};
  }
  const api = {run,cases,keys,epsilon,expected,fields};
  if (node) module.exports=api;
  else scope.ArchiveQA=api;
})(globalThis);
