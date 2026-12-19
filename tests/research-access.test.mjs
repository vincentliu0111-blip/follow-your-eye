import test from 'node:test';
import assert from 'node:assert/strict';
import {timingSafeEqual,randomBytes} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {authorize} from '../study/gate.mjs';
import {buildPreview} from '../study/build.mjs';

const page = buildPreview();
const origin = 'https://vincentliu.ai';
const env = {STUDY_CODE:randomBytes(12).toString('hex').toUpperCase(), ATTEMPTS:{limit:async()=>({success:true})}};
const submit = ({code,method='POST',site=origin,bindings=env,path='/unlock',body=JSON.stringify({code}),type='application/json'}={}) => {
  const headers = {'Origin':site,'Content-Type':type,'Content-Length':String(Buffer.byteLength(body))};
  const request = new Request('https://test.invalid'+path,{method,headers,body:method==='POST'?body:undefined});
  return authorize(request,bindings,page,timingSafeEqual);
};
test('unauthorized requests never return the preview',async()=>{
  for (const [input,status] of [
    [{method:'GET'},405],[{code:''},403],[{code:'EYE-15'},403],[{code:'G'.repeat(24)},403],
    [{body:'invalid'},400],[{body:'x'.repeat(24577)},413],[{code:env.STUDY_CODE,type:'text/plain'},415],
    [{code:env.STUDY_CODE,site:'https://example.org'},403],[{path:'/unlock?test=1'},404],
    [{path:'/pairs.json'},404],[{bindings:{}},503],[{bindings:{...env,STUDY_CODE:''}},503],
    [{code:env.STUDY_CODE,bindings:{...env,ATTEMPTS:{limit:async()=>({success:false})}}},429]
  ]) {
    const result=await submit(input);
    assert.equal(result.status,status);
    assert.equal(await result.text(),'');
    assert.match(result.headers.get('Cache-Control'),/no-store/);
  }
});
test('approved origin can preflight and submit a valid code once per visit',async()=>{
  const check=await submit({method:'OPTIONS'});
  assert.equal(check.status,204);
  assert.equal(check.headers.get('Access-Control-Allow-Origin'),origin);
  const allowed=await submit({code:env.STUDY_CODE});
  assert.equal(allowed.status,200);
  assert.equal(allowed.headers.get('Access-Control-Allow-Origin'),origin);
  assert.match(allowed.headers.get('Cache-Control'),/no-store/);
  assert.equal(await allowed.text(),page);
  assert.ok(page.startsWith('<!doctype html>'));
  assert.ok(!page.includes(env.STUDY_CODE));
  assert.match(page,/id="study-bank"/);
  assert.doesNotMatch(page,/<script[^>]*src=|fetch\(|\bimport /);
  assert.equal((await submit({})).status,403);
});
test('Pages only serves the access form at the study URL',()=>{
  assert.deepEqual(readdirSync(new URL('../web/study-preview/',import.meta.url)),['index.html']);
  const read = file => readFileSync(new URL('../web/'+file,import.meta.url),'utf8');
  const home = read('index.html'), gate = read('study-preview/index.html'), client = read('research-access.mjs');
  for(const html of [home,gate]) {
    assert.match(html,/id="study-code" type="password"/);
    assert.match(html,/research-access\.mjs/);
    assert.doesNotMatch(html,/preview\.mjs|pairs\.json|id="study-bank"/);
  }
  assert.match(home,/aria-expanded="false"/);
  assert.match(home,/id="study-fields" hidden/);
  assert.match(gate,/id="study-fields">/);
  assert.doesNotMatch(client,/EYE-15|localStorage|sessionStorage|allow-same-origin/);
  assert.match(client,/referrerPolicy:'no-referrer'/);
});

test('validated synthetic return links leave the preview frame on an explicit click',()=>{
  assert.match(page,/link\.href = returnPaths\[key\];\s*link\.target = '_top';\s*link\.rel = 'noreferrer'/);
  assert.doesNotMatch(page,/location\.assign\(/);
  const client=readFileSync(new URL('../web/research-access.mjs',import.meta.url),'utf8');
  assert.match(client,/allow-top-navigation-by-user-activation/);
});

const custom = value => ({ ...env, STUDY_CODE:'v2:' + Buffer.from(value.normalize('NFC')).toString('base64') });
test('custom code accepts owner-selected text and preserves case, punctuation and spaces',async()=>{
  for (const code of ['7', '007', 'Blue / 画廊 ✨', ' a!@#:$&=+ ', 'ART'.repeat(21), '夏'.repeat(1249), 'v2:abc']) {
    const bindings=custom(code);
    assert.equal((await submit({code,bindings})).status,200);
    assert.equal((await submit({code:code+'x',bindings})).status,403);
  }
  const bindings=custom('A课');
  for (const code of ['a课','A课 ',' A课','A話','a語','A课\n',null,42, '', '   ',env.STUDY_CODE]) {
    assert.equal((await submit({code,bindings})).status,403);
  }
  assert.equal((await submit({code:'e\u0301',bindings:custom('é')})).status,200);
  assert.equal((await submit({code:'x'.repeat(3748),bindings:custom('x'.repeat(3748))})).status,403);
  assert.equal((await submit({code:env.STUDY_CODE.toLowerCase()})).status,200);
  assert.equal((await submit({code:'',bindings:custom('')})).status,503);
  assert.equal((await submit({code:'short',bindings:{...env,STUDY_CODE:'short'}})).status,503);
});
test('both forms and the shared client pass the unchanged code',()=>{
  for(const path of ['index.html','study-preview/index.html']){
    const html=readFileSync(new URL('../web/'+path, import.meta.url),'utf8');
    assert.doesNotMatch(html,/id="study-code"[^>]+maxlength=/);
    assert.match(html,/research-access\.mjs\?v=2/);
  }
  const js=readFileSync(new URL('../web/research-access.mjs',import.meta.url),'utf8');
  assert.match(js,/const value = code\.value;/);
  assert.match(js,/JSON\.stringify\(\{code:value\}\)/);
});
