#!/usr/bin/env node
'use strict';
// From the package root: node review/run.cjs --browser chrome [--out ../proof-chrome]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { parseArgs } = require('node:util');
const qa = require('./suite.js');

const root = path.resolve(__dirname, '..');
const home = pathToFileURL(path.join(root,'web','index.html')).href;
const checks = pathToFileURL(path.join(__dirname,'checks.html')).href;
const views = [
  {name:'desktop',width:1280,height:900},
  {name:'mobile',width:390,height:844}
];
const key = n => String(n).padStart(3,'0');
const format = n => Number(n.toFixed(6));

function verifyTable() {
  const rows = fs.readFileSync(path.join(root,'inputs','keyframes.csv'),'utf8')
    .replace(/^\uFEFF/,'').trim().split(/\r?\n/);
  assert.equal(rows.shift(),'time_ms,left,top,width,height,opacity,count');
  assert.equal(rows.length,qa.keys.length);
  for (const [i,t] of qa.keys.entries()) {
    const v = qa.expected(t);
    assert.deepEqual(rows[i].split(',').map(Number),[t,v.x,v.y,v.w,v.h,v.opacity,t===640?8:7]);
  }
}

// Only an empty, explicitly named folder outside the submission can receive artifacts.
function outputFolder(dir) {
  if (!dir) return null;
  const out = path.resolve(dir);
  function check(url) {
    const rel = path.relative(fs.realpathSync(root),url);
    if (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..'+path.sep))
      throw Error('Choose an empty output directory outside the submission.');
  }
  check(out);
  let parent = out;
  while (!fs.existsSync(parent)) parent = path.dirname(parent);
  check(fs.realpathSync(parent));
  fs.mkdirSync(out,{recursive:true});
  check(fs.realpathSync(out));
  assert.equal(fs.readdirSync(out).length,0,'Choose a new or empty output directory.');
  return out;
}

function csvOf(report) {
  const header = ['interrupt_ms','before_x','before_y','before_w','before_h','before_opacity',
    'before_count','reverse_direction','jump_max_px','jump_opacity','rest_ms','rest_x','rest_y',
    'rest_w','rest_h','rest_opacity','rest_count','rest_direction','pass'];
  const data = report.results.filter(r=>r.group==='interrupt').map(r=>{
    const a = r.steps[2].actual, u = r.steps[3], z = r.steps.at(-1).actual;
    return [r.time,...[a.x,a.y,a.w,a.h,a.opacity].map(format),a.count,u.actual.direction,
      format(u.jump.px),format(u.jump.alpha),...qa.fields.map(k=>format(z[k])),Number(r.pass)];
  });
  return [header,...data].map(row=>row.join(',')).join('\n')+'\n';
}

async function settle(page) {
  await page.evaluate(async()=>{
    await document.fonts.ready;
    await Promise.all(Array.from(document.images, img=>img.decode()));
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  });
}

async function checkLayout(page,view) {
  const info = await page.evaluate(()=>{
    const stage = document.querySelector('#stage').getBoundingClientRect();
    return {width:stage.width,height:stage.height,left:stage.left,right:stage.right,
      top:stage.top,bottom:stage.bottom,x:stage.x,y:stage.y,
      overflow:document.documentElement.scrollWidth-innerWidth, dpr:devicePixelRatio};
  });
  assert.equal(info.dpr,1);
  assert(info.width>0 && Math.abs(info.height-info.width*200/480)<0.1, 'Stage must be 480:200');
  assert(info.overflow<=1 && info.left>=-1 && info.right<=view.width+1,'Horizontal overflow');
  return info;
}

// The adapter takes only time and direction from the control bridge. Box, opacity and
// counter come directly from the rendered DOM, including after reversals.
async function measure(page) {
  const original = await page.locator('#card').elementHandle();
  try {
    return await qa.run((op,arg)=>page.evaluate(({op,arg,original})=>{
      const clock = window.archiveTest(op,arg);
      const stage = document.getElementById('stage');
      const card = document.getElementById('card');
      if (original!==card || !stage.contains(card) || stage.querySelectorAll('#card').length!==1)
        throw Error('Card lost, replaced or duplicated');
      const box = stage.getBoundingClientRect(), r = card.getBoundingClientRect();
      const factor = 480 / box.width;
      const style = getComputedStyle(card);
      const count = Number(document.getElementById('count').textContent.trim());
      for (const n of [7,8]) {
        const img = document.getElementById('desk'+n);
        const shown = img.getClientRects().length!==0 && getComputedStyle(img).visibility==='visible';
        if (shown!==(n===count)) throw Error('Backdrop counter disagrees with UI counter');
      }
      if (style.visibility!=='visible' && clock.ms!==640) throw Error('Card unexpectedly hidden');
      return {ms:clock.ms,direction:clock.direction,
        x:(r.left-box.left)*factor,y:(r.top-box.top)*factor,
        w:r.width*factor,h:r.height*factor,opacity:Number(style.opacity),
        count};
    },{op,arg,original}));
  } finally { await original.dispose(); }
}

async function snapshots(page,view,out) {
  await page.mouse.move(0,0);
  for (const ms of qa.keys) {
    await page.evaluate(t=>window.archiveTest('seek',t),ms);
    await settle(page);
    await page.locator('#stage').screenshot({
      path:path.join(out,view.name+'-'+key(ms)+'.png'),animations:'disabled',scale:'css'
    });
  }
}

// Real controls in production mode, with neither the bridge nor a page clock shim.
async function realPlayback(page,view,out) {
  await page.goto(home);
  await settle(page);
  await checkLayout(page,view);
  const count = page.locator('#count');
  const readings = [];
  async function sample(action,ms,files) {
    const observation = await page.evaluate(()=>({
      slider:Number(document.getElementById('timeline').value),
      label:Number(document.getElementById('time').textContent.trim()),
      count:Number(document.getElementById('count').textContent.trim())
    }));
    assert.equal(observation.slider,observation.label,action+' timing');
    assert.equal(observation.count,files,action+' count');
    if (ms!==null) assert.equal(observation.slider,ms,action+' position');
    readings.push({action,...observation});
    return observation.slider;
  }
  const waitCount = async n=>page.waitForFunction(n=>
    Number(document.getElementById('count').textContent.trim())===n,n,{timeout:6000});
  assert.equal(await count.innerText(),'7');
  if (out) {
    await page.mouse.move(0,0);
    await page.screenshot({fullPage:true,animations:'disabled',scale:'css',
      path:path.join(out,view.name+'-page.png')});
  }
  await page.locator('#archive').click();
  await waitCount(8);
  await sample('archive',640,8);
  await page.locator('#undo').click();
  await waitCount(7);
  await sample('undo',0,7);
  await page.locator('#timeline').press('End');
  await waitCount(8);
  await page.locator('#timeline').press('Home');
  await waitCount(7);
  await sample('Home',0,7);
  const slider = page.locator('#timeline');
  await slider.scrollIntoViewIfNeeded();
  const rail = await slider.boundingBox();
  await page.mouse.move(rail.x+7,rail.y+rail.height/2);
  await page.mouse.down();
  await page.mouse.move(rail.x+rail.width/2,rail.y+rail.height/2,{steps:10});
  await page.mouse.up();
  const dragged = await sample('drag',null,7);
  assert(Math.abs(dragged-320)<=8,'Dragged slider should stop at the midpoint');
  await page.locator('#guide').click();
  await page.locator('#help').waitFor({state:'visible'});
  await page.keyboard.press('Escape');
  await page.locator('#help').waitFor({state:'hidden'});
  const buttons = page.locator('#frames button');
  assert.equal(await buttons.count(),6);
  for (const [i,ms] of qa.keys.entries()) {
    await buttons.nth(i).click();
    await sample('frame-'+ms,ms,ms===640?8:7);
  }
  await buttons.nth(2).click();
  await page.locator('#undo').click();
  await page.waitForFunction(()=>document.getElementById('timeline').value==='0',null,{timeout:5000});
  await sample('half-undo',0,7);
  await page.locator('[data-rate="0.25"]').click();
  await page.locator('#archive').click();
  await page.waitForFunction(()=>Number(document.getElementById('timeline').value)>0);
  await buttons.nth(4).click();
  await sample('seek-during-play',560,7);
  // Wait for several real animation ticks. The slider must not drift after seeking.
  await page.evaluate(async()=>{
    for(let i=0;i<8;i++) await new Promise(resolve=>requestAnimationFrame(resolve));
  });
  await sample('hold-after-8-frames',560,7);
  await page.locator('#reset').click();
  await page.locator('[data-rate="1"]').click();
  await page.locator('#archive').click();
  await waitCount(8);
  await page.locator('#reset').click();
  await waitCount(7);
  await settle(page);
  const end = await page.evaluate(()=>{
    const s = document.getElementById('stage').getBoundingClientRect();
    const c = document.getElementById('card').getBoundingClientRect();
    return {x:(c.left-s.left)*480/s.width,y:(c.top-s.top)*480/s.width,
      opacity:Number(getComputedStyle(document.getElementById('card')).opacity),
      ms:Number(document.getElementById('timeline').value)};
  });
  assert(Math.abs(end.x-24)<=1 && Math.abs(end.y-72)<=1 &&
    end.opacity===1 && end.ms===0,'Production reset did not restore the card');
  await sample('reset',0,7);
  return readings;
}

async function offlineChecks(page) {
  await page.goto(checks);
  await page.locator('#runAll').click({timeout:12000});
  await page.waitForFunction(()=>['pass','fail'].includes(document.getElementById('summary').dataset.state),
    null,{timeout:60000});
  const valid = await page.evaluate(()=>({
    pass:document.getElementById('summary').dataset.state==='pass',
    rows:document.querySelectorAll('#interruptRows tr').length,
    overflow:document.documentElement.scrollWidth-innerWidth
  }));
  assert(valid.pass && valid.rows===63 && valid.overflow<=1,'Check review/checks.html results or layout');
}

async function test(browser,view,out) {
  const ctx = await browser.newContext({
    viewport:{width:view.width,height:view.height},deviceScaleFactor:1,
    locale:'zh-CN',reducedMotion:'no-preference',offline:true,serviceWorkers:'block'
  });
  const issues = [];
  try {
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror',e=>issues.push('Page error: '+e.message));
    page.on('request',r=>{if (/^https?:/i.test(r.url())) issues.push('Unexpected external request');});
    page.on('requestfailed',r=>{if (r.url().startsWith('file:')) issues.push('Failed local file: '+path.basename(r.url()));});
    page.on('websocket',()=>issues.push('Unexpected web socket'));
    await page.goto(home+'?test=1');
    await page.waitForFunction(()=>typeof window.archiveTest==='function');
    await settle(page);
    const layout = await checkLayout(page,view);
    const report = await measure(page);
    const {px,alpha,turnPx,turnAlpha} = report.peaks;
    const parts = Object.entries(report.groups).map(([k,g])=>k+'='+g.passed+'/'+g.total);
    console.log(view.name+' '+view.width+'x'+view.height+' '+parts.join(' ')+' samples='+report.readings);
    console.log('max_px='+format(px)+' max_opacity='+format(alpha)+
      ' jump_px='+format(turnPx)+' jump_opacity='+format(turnAlpha));
    let controls = [], complete = false;
    try {
      if (!report.pass) {
        const bad = report.results.find(t=>!t.pass);
        throw Error(bad.label+' / '+bad.errors[0]);
      }
      report.endpointDisplay = await page.evaluate(()=>{
        const step = window.archiveTest;
        const results = [];
        function check(delta,expectedMs,expectedDisplay,expectedCount) {
          const {ms,count} = step('advance',delta);
          const label = Number(document.getElementById('time').textContent);
          const slider = Number(document.getElementById('timeline').value);
          if (ms!==expectedMs || label!==expectedDisplay || slider!==expectedDisplay || count!==expectedCount)
            throw Error('Display/count mismatch at '+ms+' ms');
          results.push({ms,label,slider,count});
        }
        step('reset'); step('archive');
        check(639.75,639.75,639,7);
        check(0.25,640,640,8);
        step('undo');
        check(639.75,0.25,1,8);
        check(0.25,0,0,7);
        return results;
      });
      console.log('endpoint_display=4/4');
      if (out) await snapshots(page,view,out);
      controls = await realPlayback(page,view,out);
      await offlineChecks(page);
      if (issues.length) throw Error(issues.join(' | '));
      complete=true;
      console.log('real_controls=pass local_review=pass external_requests=0 page_errors=0');
    } finally {
      if (out) {
        fs.writeFileSync(path.join(out,view.name+'-results.json'),
          JSON.stringify({browser:browser.version(),view,layout,...report,controls,complete})+'\n',{flag:'wx'});
        fs.writeFileSync(path.join(out,view.name+'-interruptions.csv'),csvOf(report),{flag:'wx'});
      }
    }
  } finally { await ctx.close(); }
}

async function main() {
  const {values} = parseArgs({options:{browser:{type:'string',default:'chrome'},out:{type:'string'}}});
  const channel = values.browser==='edge'?'msedge':values.browser;
  if (!['chrome','msedge','chromium'].includes(channel))
    throw Error('Expected --browser chrome, msedge or chromium');
  verifyTable();
  const out = outputFolder(values.out);
  const {chromium} = require('playwright');
  const browser = await chromium.launch({channel:channel==='chromium'?undefined:channel,headless:true});
  try {
    console.log('Node '+process.version+' '+process.platform+'/'+process.arch+' Playwright '+
      require('playwright/package.json').version+' '+channel+' '+browser.version());
    console.log('file:// offline=true dpr=1 locale=zh-CN design_table=6/6');
    for (const view of views) await test(browser,view,out);
    console.log('PASS');
  } finally { await browser.close(); }
}
main().catch(error=>{console.error('FAIL: '+error.message);process.exitCode=1;});
