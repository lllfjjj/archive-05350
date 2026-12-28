// Read-only integrity check. No npm dependencies.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const root = path.resolve(__dirname,'..');
const rows = fs.readFileSync(path.join(root,'SHA256SUMS'),'utf8').trimEnd().split(/\r?\n/);
const seen = new Set();
for (const row of rows) {
  const m = /^([a-f0-9]{64})  ([a-zA-Z0-9._/-]+)$/.exec(row);
  if (!m || m[2].split('/').some(p => ['', '.', '..', '.git'].includes(p)) || seen.has(m[2])) {
    throw new Error('Invalid or duplicate manifest entry');
  }
  let p=root;
  for (const part of m[2].split('/')) {
    p=path.join(p,part);
    if (fs.lstatSync(p).isSymbolicLink()) throw Error('Unexpected link: '+m[2]);
  }
  const actual = createHash('sha256').update(fs.readFileSync(p)).digest('hex');
  if (actual !== m[1]) throw Error('File differs: '+m[2]);
  seen.add(m[2]);
}
console.log('SHA256 OK '+seen.size+'/'+rows.length+' listed files');
