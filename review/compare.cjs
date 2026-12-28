#!/usr/bin/env node
'use strict';
// node review/compare.cjs --browser chrome --in ../proof-chrome --out ../compare-chrome
const fs = require('node:fs');
const path = require('node:path');
const {parseArgs} = require('node:util');

const root = path.resolve(__dirname, '..');
const phases = [
  ['000', '静置'], ['160', '提起'], ['320', '飞行中点'],
  ['480', '对准槽口'], ['560', '半透明入槽'], ['640', '归档完成']
];
const modes = {desktop: '桌面视口', mobile: '窄屏视口'};
const names = {chrome: 'Chrome', msedge: 'Edge', chromium: 'Chromium'};
let PNG;
let step = 'Check command-line options';
class InputError extends Error {}
function check(ok, message) {
  if (!ok) throw new InputError(message);
}
function outputDir(folder) {
  const target = path.resolve(folder);
  const outside = p => {
    const rel = path.relative(fs.realpathSync(root), p);
    check(path.isAbsolute(rel) || rel === '..' || rel.startsWith('..' + path.sep),
      'Choose an output directory outside the submission.');
  };
  outside(target);
  let ancestor = target;
  while (!fs.existsSync(ancestor)) {
    const parent = path.dirname(ancestor);
    check(parent !== ancestor, 'Invalid output directory.');
    ancestor = parent;
  }
  outside(fs.realpathSync(ancestor));
  fs.mkdirSync(target, {recursive:true});
  outside(fs.realpathSync(target));
  check(!fs.readdirSync(target).length, 'Choose a new or empty output directory.');
  return target;
}
function readReport(dir, mode, browserVersion) {
  const file = mode + '-results.json';
  step = 'Check ' + file;
  const {browser, view, layout} = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
  check(browser === browserVersion, 'Use the same browser build as review/run.cjs.');
  check(view.name === mode && [view.width, view.height].every(n =>
    Number.isInteger(n) && n > 0 && n <= 4096), 'Invalid viewport in ' + file);
  const {width, height, left, top, dpr} = layout;
  check([width,height,left,top].every(Number.isFinite) && dpr === 1 &&
    width >= 240 && width <= view.width && Math.abs(height-width*200/480)<0.1 &&
    left >= 0 && top >= 0 && top+height <= view.height, 'Invalid stage layout in ' + file);
  return {view,layout};
}
const pngURL = b => 'data:image/png;base64,' + b.toString('base64');

// Use the fractional origin and size that run.cjs measured. The reference page
// renders the static drawing alone and never loads any code from the product.
async function renderReference(page, layout, key) {
  const svg = fs.readFileSync(path.join(root,'inputs','frames',key+'.svg'));
  const {width,height,left,top} = layout;
  await page.setContent(`<!doctype html><meta charset="UTF-8">
    <style>body{margin:0} img{display:block;position:absolute;left:${left}px;top:${top}px;
      width:${width}px;height:${height}px}</style>
    <img alt="" src="data:image/svg+xml;base64,${svg.toString('base64')}">`);
  await page.evaluate(async()=>{
    await document.images[0].decode();
    await document.fonts.ready;
  });
  return page.locator('img').screenshot({animations:'disabled',scale:'css'});
}
function stats(total, pixels) {
  const each = total.map(v => v / pixels);
  return [...each, (each[0]+each[1]+each[2])/3];
}
function logLine(tag, sums, pixels) {
  const values = stats(sums,pixels).map(v=>v.toFixed(6));
  const info = ['R','G','B','RGB'].map((c,i)=>c+'='+values[i]);
  console.log(tag+' pixels='+pixels+' '+info.join(' '));
}
function difference(a,b) {
  check(a.width===b.width && a.height===b.height,'Image sizes differ. Re-run review/run.cjs.');
  const sums=[0,0,0];
  for (let i=0; i<a.data.length; i+=4) {
    check(a.data[i+3]===255 && b.data[i+3]===255,'An opaque stage capture is required.');
    for (let c=0;c<3;c++) sums[c]+=Math.abs(a.data[i+c]-b.data[i+c]);
  }
  return sums;
}

// Fail if the contact sheet's layout, colour conversion or CSS changes a pixel.
function verifySheet(data, rects, originals) {
  const sheet=PNG.sync.read(data);
  check(rects.length===originals.length, 'Missing image on contact sheet.');
  for (const [i,{x,y,width,height}] of rects.entries()) {
    const img=originals[i];
    check([x,y,width,height].every(Number.isInteger) && width===img.width && height===img.height &&
      x>=0 && y>=0 && x+width<=sheet.width && y+height<=sheet.height, 'Image scaled or clipped.');
    for (let row=0;row<height;row++) {
      const start=4*((y+row)*sheet.width+x), offset=4*row*width;
      check(img.data.subarray(offset,offset+4*width).equals(sheet.data.subarray(start,start+4*width)),
        'Sheet differs from input pixels. Check colour and zoom settings.');
    }
  }
}
const maeLabels = numbers => numbers.map((v,i)=>
  `<span>${['R','G','B','均值'][i]} <b>${v.toFixed(3)}</b></span>`).join('');
async function contactSheet(page, meta, frames) {
  const {view,browser,mode,width,height,average} = meta;
  const W=width*2+96;
  await page.setViewportSize({width:W,height:800});
  const rows=frames.map(({key,label,ref,actual,mae})=>`
    <section>
      <div class="caption"><strong>${key} ms</strong>${label}
        <div class="mae">${maeLabels(mae)}</div></div>
      <div class="pair"><img alt="" src="${pngURL(ref)}"><img alt="" src="${pngURL(actual)}"></div>
    </section>`).join('');
  await page.setContent(`<!doctype html><html lang="zh-CN"><meta charset="utf-8">
    <style>
      * { box-sizing:border-box }
      body { margin:0; padding:26px 36px; color:#102639; background:#f7f6ef;
             font:15px/1.5 "Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif }
      header, .caption, footer { display:flex; align-items:center; gap:14px }
      header { justify-content:space-between; border-bottom:2px solid #173649; padding-bottom:18px }
      h1 { margin:0; font-size:26px; line-height:36px }
      .overline, .caption strong, b, .meta { font-family:Consolas,monospace }
      .overline { font-size:13px; line-height:22px; color:#1f7068; font-weight:bold; letter-spacing:1.5px }
      .meta { text-align:right; color:#41586a; line-height:24px; font-size:14px }
      .meta strong { color:#102639; font-family:"Microsoft YaHei",sans-serif }
      .pair { display:grid; grid-template-columns:${width}px ${width}px; gap:24px }
      .labels { padding:18px 0 12px; border-bottom:1px solid #c5cfcc; font-size:17px; font-weight:bold }
      .labels div { border-left:5px solid #21877d; padding-left:10px; line-height:24px }
      .labels div+div { border-color:#e68d44 }
      small { padding-left:8px; font-weight:normal; font-size:13px; color:#516777 }
      section { padding-bottom:14px; border-bottom:1px solid #c5cfcc }
      img { display:block; width:auto; height:auto }
      .caption { height:46px; font-size:14px; font-weight:bold }
      .caption strong { color:#176b63; font-size:17px }
      .mae { display:flex; gap:16px; margin-left:auto; color:#546473; font-weight:normal; font-size:13px }
      .mae b { font-size:14px; color:#132e42 }
      footer { margin-top:18px; font-weight:bold; line-height:26px }
      p { font-size:13px; color:#42596b; margin:8px 0 0; line-height:22px }
      @media(max-width:700px) {
        h1 { font-size:21px } small { display:none } .mae { gap:7px }
        header,.caption,footer { gap:6px } .meta { font-size:12px }
      }
    </style>
    <header><div><div class="overline">TIDE ARCHIVE · 05350</div><h1>归档动效 · 六帧对照</h1></div>
      <div class="meta"><strong>${modes[mode]}　${view.width} × ${view.height}</strong><br>
      ${browser}　·　DPR 1</div></header>
    <div class="pair labels"><div>设计参考<small>静态 SVG</small></div>
      <div>网页实测<small>画板原图 ${width} × ${height} px</small></div></div>
    ${rows}
    <footer>六帧平均绝对差<div class="mae">${maeLabels(average)}</div></footer>
    <p>两列均按原始像素展示。每个通道取全部像素的绝对色阶差平均值，范围 0 至 255，均值取三通道平均。<br>
      字形、抗锯齿和像素取整可能产生微差。色差仅用于辅助检查，几何与不透明度按轨迹记录判定。</p>
    </html>`);
  const rects=await page.evaluate(async()=>{
    await document.fonts.ready;
    await Promise.all(Array.from(document.images,i=>i.decode()));
    return Array.from(document.images,i=>{
      const {x,y,width,height}=i.getBoundingClientRect();
      return {x,y,width,height};
    });
  });
  const image=await page.screenshot({fullPage:true,scale:'css'});
  verifySheet(image,rects,frames.flatMap(f=>[f.refPixels,f.actualPixels]));
  return image;
}
async function compare(browser,channel,dir,mode) {
  const {view,layout}=readReport(dir,mode,browser.version());
  const page=await browser.newPage({viewport:{width:view.width,height:view.height},
    deviceScaleFactor:1,locale:'zh-CN',offline:true,serviceWorkers:'block'});
  try {
    const frames=[], sums=[0,0,0];
    let pixels=0;
    for (const [key,label] of phases) {
      step='Check '+mode+'-'+key+'.png and frames/'+key+'.svg';
      const actual=fs.readFileSync(path.join(dir,mode+'-'+key+'.png'));
      const ref=await renderReference(page,layout,key);
      const refPixels=PNG.sync.read(ref), actualPixels=PNG.sync.read(actual);
      const diffs=difference(refPixels,actualPixels);
      const n=actualPixels.width*actualPixels.height;
      pixels+=n;
      diffs.forEach((d,i)=>sums[i]+=d);
      frames.push({key,label,ref,actual,refPixels,actualPixels,mae:stats(diffs,n)});
      logLine(mode+' '+key+'ms '+actualPixels.width+'x'+actualPixels.height,diffs,n);
    }
    logLine(mode+' all',sums,pixels);
    step='Verify '+mode+' contact sheet';
    const {width,height}=frames[0].refPixels;
    return await contactSheet(page,{view,mode,width,height,
      browser:names[channel]+' '+browser.version(),average:stats(sums,pixels)},frames);
  } finally { await page.close(); }
}
async function main(){
  const {values}=parseArgs({options:{browser:{type:'string',default:'chrome'},
    in:{type:'string'},out:{type:'string'}}});
  const channel=values.browser==='edge'?'msedge':values.browser;
  check(Object.hasOwn(names,channel)&&values.in&&values.out,
    'Use --browser chrome|msedge|chromium --in <proof> --out <empty folder>.');
  step='Check input and output directories';
  const dir=fs.realpathSync(values.in);
  const out=outputDir(values.out);
  step='Install playwright and pngjs for optional comparison';
  const {chromium}=require('playwright');
  PNG=require('pngjs').PNG;
  step='Check browser installation';
  const browser=await chromium.launch({channel:channel==='chromium'?undefined:channel,headless:true});
  try {
    console.log('Node '+process.version+' Playwright '+require('playwright/package.json').version+
      ' pngjs '+require('pngjs/package.json').version+' '+channel+' '+browser.version());
    console.log('Offline comparison. RGB channel MAE (0..255) is descriptive only. No acceptance threshold.');
    const desktop=await compare(browser,channel,dir,'desktop');
    const mobile=await compare(browser,channel,dir,'mobile');
    step='Write comparison sheets';
    fs.writeFileSync(path.join(out,'desktop.png'),desktop,{flag:'wx'});
    fs.writeFileSync(path.join(out,'mobile.png'),mobile,{flag:'wx'});
    console.log('desktop.png mobile.png 12 pairs. Each of the 24 panels matches its own source PNG pixel for pixel.');
  } finally { await browser.close(); }
}
main().catch(e=>{
  // Do not copy local paths, user names or raw browser logs into evidence.
  console.error('FAIL: '+(e instanceof InputError?e.message:step));
  process.exitCode=1;
});
