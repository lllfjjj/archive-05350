'use strict';
(() => {
  const get = id => document.getElementById(id);
  const qa = window.ArchiveQA;
  const frame = get('work');
  const runAll = get('runAll');
  const times = get('times');
  const num = n => Number(n.toFixed(4)).toString();
  const values = s => [s.x,s.y,s.w,s.h,s.opacity,s.count].map(num);
  const requests = new Map();
  let serial = 0;
  function summary(status,text) {
    get('summary').textContent = text;
    get('summary').dataset.state = status;
  }
  function lock(locked) {
    runAll.disabled = locked;
    times.querySelectorAll('button').forEach(b=>{ b.disabled=locked; });
  }
  function showError(e) {
    summary('fail',e.message+' 请保持目录完整，重新打开本页。');
  }

  // file:// documents have opaque origins. Only accept messages from this specific
  // frame and matching request IDs. Never send data other than clock commands.
  function command(op,ms) {
    return new Promise((resolve,reject)=>{
      const id = 'check-' + (++serial);
      const timeout = setTimeout(()=>{
        requests.delete(id);
        reject(Error('未收到作品读数，无法判定。'));
      },8000);
      requests.set(id,{resolve,reject,timeout});
      const data = {type:'archive-test',id,op};
      if (ms!==null) data.ms=ms;
      frame.contentWindow.postMessage(data,'*');
    });
  }
  window.addEventListener('message', event=>{
    if (event.source!==frame.contentWindow || event.data?.type!=='archive-result') return;
    const {id,state} = event.data;
    const req = requests.get(id);
    if (!req) return;
    clearTimeout(req.timeout);
    requests.delete(id);
    if (!state || !qa.fields.every(k=>Number.isFinite(state[k]))) {
      req.reject(Error('作品返回的状态字段不完整。'));
      return;
    }
    req.resolve(state);
  });

  function verdict(node,status) {
    node.className = status===undefined?'waiting':status?'ok':'bad';
    node.textContent = status===undefined?'待测':status?'通过':'失败';
  }
  function row(parent,list,pass) {
    const tr = document.createElement('tr');
    for (const value of list) {
      const td = document.createElement('td');
      td.textContent = value;
      tr.append(td);
    }
    const last = document.createElement('td');
    verdict(last,pass);
    tr.append(last);
    parent.append(tr);
  }
  function behavior(item) {
    const li = document.createElement('li');
    const title = document.createElement('span');
    title.textContent = item.label;
    const tag = document.createElement('span');
    verdict(tag,item.pass);
    li.append(title,tag);
    get('behaviorRows').append(li);
  }
  function beforeRun() {
    get('progress').value = 0;
    for (const id of ['frameRows','behaviorRows','interruptRows','errors']) get(id).replaceChildren();
    for (const [k,n] of [['frame',6],['behavior',5],['interrupt',63]]) get(k+'Score').textContent='— / '+n;
    get('errors').hidden=true;
    get('peaks').textContent='按设计坐标检查每个时刻，显示值取整到小数点后四位。';
  }
  function renderReport(report) {
    const errors = get('errors');
    for (const [name,scores] of Object.entries(report.groups))
      get(name+'Score').textContent = scores.passed+' / '+scores.total;
    for (const item of report.results) {
      if (item.group==='frame') {
        row(get('frameRows'),[item.time,...values(item.steps.at(-1).actual)],item.pass);
      } else if (item.group==='behavior') {
        behavior(item);
      } else {
        const a = item.steps[2].actual;
        const delta = item.steps[3].jump;
        const z = item.steps.at(-1).actual;
        row(get('interruptRows'),[item.time,num(a.x),num(a.y),num(a.opacity),
          num(delta.px),num(delta.alpha),z.ms,z.count],item.pass);
      }
      for (const problem of item.errors) {
        const p = document.createElement('p');
        p.textContent = item.label+' · '+problem;
        errors.append(p);
        errors.hidden=false;
      }
    }
    const peak = report.peaks;
    get('peaks').textContent = '共 '+report.readings+' 次测量，最大几何误差 '+
      num(peak.px)+' px，最大不透明度误差 '+num(peak.alpha)+'。数值按四位小数显示，判定使用未舍入的测量值。';
  }

  async function compare(ms) {
    const img = get('sheet');
    img.src = '../inputs/frames/'+String(ms).padStart(3,'0')+'.svg';
    img.alt = ms+' 毫秒参考帧';
    const [s] = await Promise.all([command('seek',ms),img.decode()]);
    const target = {...qa.expected(ms),count:ms===640?8:7};
    get('target').textContent = values(target).join(' · ');
    get('actual').textContent = values(s).join(' · ');
    for (const btn of times.children)
      btn.setAttribute('aria-pressed',String(ms===Number(btn.dataset.ms)));
  }
  for (const ms of qa.keys) {
    const btn = document.createElement('button');
    btn.textContent = ms+' ms';
    btn.dataset.ms=ms;
    btn.disabled=true;
    btn.addEventListener('click',async()=>{
      lock(true);
      try { await compare(ms); } catch(err) { showError(err); }
      finally { lock(false); }
    });
    times.append(btn);
  }
  qa.cases().filter(item=>item.group==='behavior').forEach(behavior);

  runAll.addEventListener('click',async()=>{
    lock(true);
    beforeRun();
    summary('running','正在运行…');
    try {
      const report = await qa.run(command,(r,n,total)=>{
        const bar = get('progress');
        bar.max=total;
        bar.value=n;
        summary('running','正在检查 '+n+' / '+total+'　'+r.label);
      });
      renderReport(report);
      await compare(320);
      const passed = report.results.filter(r=>r.pass).length;
      summary(report.pass?'pass':'fail',passed+' / '+report.results.length+' 项通过。'+
        (report.pass?'请继续目视比对六帧。':'请查看下方失败详情。'));
    } catch(err) { showError(err); }
    finally { lock(false); }
  });

  const startup = setTimeout(()=>showError(Error('作品加载超时。')),15000);
  frame.addEventListener('load',async()=>{
    clearTimeout(startup);
    try {
      await compare(0);
      summary('ready','已连接本机作品。可逐帧查看，也可一次运行全部检查。');
      lock(false);
    } catch(err) { showError(err); }
  },{once:true});
  frame.src='../web/index.html?test=1&preview=1';
})();
