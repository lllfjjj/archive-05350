'use strict';
(() => {
  const get = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const manual = params.get('test') === '1';
  if (manual && params.get('preview') === '1') document.body.classList.add('preview');

  const duration = 640;
  // The mid-flight and half-opacity drawings are check points, not extra stops.
  const knots = [
    [0,   24, 72, 240, 60, 1],
    [160, 24, 64, 216, 54, 1],
    [480,360, 20,  64, 16, 1],
    [640,360, 24,  64, 16, 0]
  ];
  const frames = [[0,'出发前'], [160,'抬起卡片'], [320,'飞行中点'],
                  [480,'对准投口'], [560,'渐隐过半'], [640,'完成归档']];
  const card = get('card'), track = get('timeline');
  const digits = n => String(Math.round(n)).padStart(3,'0');
  const buttons = frames.map(([t,label],i) => {
    const b = document.createElement('button');
    b.className = 'key';
    b.dataset.ms = t;
    b.innerHTML = '<span class="num">0'+(i+1)+'</span><i class="diamond"></i>'+label+
                  '<span class="stamp">'+digits(t)+'<small>ms</small></span>';
    b.onclick = () => seek(t);
    get('frames').append(b);
    return b;
  });

  let ms = 0, dir = 0, count = 7, rate = 1, pausedDirection = 0;
  let turnAtHalf = false, last = 0, animation = 0;
  function pose(at) {
    const section = at < 160 ? 0 : at < 480 ? 1 : 2;
    const a = knots[section], b = knots[section+1];
    const t = (at-a[0])/(b[0]-a[0]);
    const mix = t*t*(3-2*t);
    return a.slice(1).map((v,i) => v+(b[i+1]-v)*mix);
  }
  const label = v => String(Number(v.toFixed(1)));
  function put(id, text) {
    const el = get(id);
    if (el.textContent !== String(text)) el.textContent = text;
  }
  function render() {
    const [x,y,w,h,a] = pose(ms);
    card.style.left = x/480*100+'%';
    card.style.top = y/200*100+'%';
    card.style.width = w/480*100+'%';
    card.style.height = h/200*100+'%';
    card.style.opacity = a;
    get('desk7').hidden = count!==7;
    get('desk8').hidden = count!==8;
    put('count', count);
    put('position', label(x)+', '+label(y));
    put('size', label(w)+' × '+label(h));
    put('alpha', label(a*100)+'%');
    // Reserve 000 and 640 for the two committed endpoints, even between whole ms.
    const displayMs = ms===0 || ms===duration ? ms : Math.min(duration-1,Math.max(1,Math.round(ms)));
    put('time', digits(displayMs));
    track.value = displayMs;
    track.style.setProperty('--pct', (ms/duration)*100+'%');
    const status = dir===1 ? '归档中' : dir===-1 ? '撤销中' :
                   ms===0 ? '待归档' : ms===duration ? '已入盒' : '已暂停';
    put('status',status);
    get('status').classList.toggle('moving',dir!==0);
    get('archive').setAttribute('aria-disabled',ms===duration && dir>=0);
    get('undo').setAttribute('aria-disabled',ms===0 && dir<=0);
    const tooltip = dir ? '暂停' : ms===duration ? '从头播放' : '播放';
    get('play').title = tooltip;
    get('play').setAttribute('aria-label',tooltip);
    get('play-icon').setAttribute('href',dir ? '#i-pause' : '#i-play');
    for (const b of buttons) {
      const selected = +b.dataset.ms === ms;
      b.classList.toggle('current',selected);
      b.setAttribute('aria-current',String(selected));
    }
  }
  // The only way to commit an animated change is to cross the appropriate endpoint.
  // The count is a latch, never an increment triggered by a click or a timer callback.
  function advance(delta) {
    if (!dir || !Number.isFinite(delta) || delta<=0) return;
    if (turnAtHalf && dir===1 && ms+delta>=320) {
      delta -= 320-ms;
      ms = 320;
      dir = -1;
      turnAtHalf = false;
    }
    ms = Math.max(0, Math.min(duration, ms+dir*delta));
    if (ms===duration) { count=8; dir=0; }
    if (ms===0) { count=7; dir=0; }
    render();
  }
  function tick(now) {
    animation = 0;
    const dt = Math.max(0,now-last);
    last = Math.max(last,now);
    advance(dt*rate);
    if (dir) animation = requestAnimationFrame(tick);
  }
  function clock() {
    cancelAnimationFrame(animation);
    animation = 0;
    last = performance.now();
    if (!manual && dir) animation = requestAnimationFrame(tick);
    render();
  }
  function seek(t) {
    if (!Number.isFinite(t)) return;
    ms = Math.max(0,Math.min(duration,t));
    count = ms===duration ? 8 : 7;
    dir=pausedDirection=0;
    turnAtHalf=false;
    clock();
  }
  function direct(d) {
    // Reverse from the last *drawn* pose. Repeating the same intent is a no-op.
    if (dir===d && !turnAtHalf) return;
    turnAtHalf=false;
    pausedDirection=0;
    dir = (d>0 && ms===duration) || (d<0 && ms===0) ? 0 : d;
    clock();
  }
  function toggle() {
    if (dir) {
      pausedDirection=dir;
      dir=0;
    } else if (pausedDirection) {
      dir=pausedDirection;
      pausedDirection=0;
    } else {
      if (ms===duration) seek(0);
      dir=1;
    }
    clock();
  }
  get('archive').onclick = () => direct(1);
  get('undo').onclick = () => direct(-1);
  get('reset').onclick = () => seek(0);
  get('play').onclick = toggle;
  get('demo').onclick = () => {
    seek(0);
    turnAtHalf=true;
    dir=1;
    clock();
  };
  track.oninput = () => seek(Number(track.value));
  const speeds = document.querySelectorAll('[data-rate]');
  for (const button of speeds) button.onclick = () => {
    rate=Number(button.dataset.rate);
    for (const b of speeds) b.setAttribute('aria-pressed',b===button);
  };
  get('guide').onclick = () => {
    if (dir) toggle();
    get('help').showModal();
  };
  get('close').onclick = () => get('help').close();
  window.addEventListener('keydown',e => {
    if (get('help').open || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
    const key = e.key.toLowerCase();
    if (key===' ' && !e.target.closest('button,input,a')) {
      e.preventDefault();
      if (!e.repeat) toggle();
    } else if (!e.repeat && ['a','u','r'].includes(key)) {
      get({a:'archive',u:'undo',r:'reset'}[key]).click();
    }
  });
  render();

  // The external test driver and normal UI use the same motion state and renderer.
  // Only test mode accepts clock commands. Nothing reads files or accesses a network.
  if (!manual) return;
  function measure() {
    const s=get('stage').getBoundingClientRect(), r=card.getBoundingClientRect();
    const unit=480/s.width;
    return {ms,direction:dir,count:Number(get('count').textContent),
      x:(r.left-s.left)*unit, y:(r.top-s.top)*unit, w:r.width*unit, h:r.height*unit,
      opacity:Number(getComputedStyle(card).opacity)};
  }
  window.archiveTest = function (op,arg) {
    switch (op) {
      case 'reset': seek(0); break;
      case 'seek': seek(arg); break;
      case 'archive': direct(1); break;
      case 'undo': direct(-1); break;
      case 'advance': advance(arg); break;
      case 'read': break;
      default: throw new Error('Unknown command');
    }
    return measure();
  };
  addEventListener('message',e => {
    if (e.source!==parent || parent===window || e.data?.type!=='archive-test') return;
    const {id,op,ms:t}=e.data;
    if (typeof id!=='string' || !['reset','seek','archive','undo','advance','read'].includes(op)) return;
    const state = window.archiveTest(op,t);
    e.source.postMessage({type:'archive-result',id,state},'*');
  });
})();
