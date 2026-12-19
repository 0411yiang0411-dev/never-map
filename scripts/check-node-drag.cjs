// Run against the local production preview on port 4190 with Playwright + Chrome.
// Intercept only the test page's entry module. No debug API ships in the app.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const origin='http://127.0.0.1:4190';
const near=(a,b,why)=>assert.ok(Math.abs(a-b)<.01,why+' ('+a+' vs '+b+')');

async function check(browser){
  const ctx=await browser.newContext({viewport:{width:1300,height:640},serviceWorkers:'block'});
  const p=await ctx.newPage(),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(9000);
  await ctx.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin||url.pathname.startsWith('/api/'))return route.abort();
    if(!/assets\/index-.*\.js$/.test(url.pathname))return route.continue();
    const response=await route.fetch();
    const body=(await response.text()).replace(/excalidrawAPI:([\w$]+)=>\{/,'excalidrawAPI:$1=>{window.editor=$1;');
    await route.fulfill({response,body});
  });
  await p.goto(origin);
  await p.waitForFunction(()=>window.editor);
  const wait=ms=>p.waitForTimeout(ms);
  const button=name=>p.getByRole('button',{name,exact:true}).first();
  if(await button('关闭').isVisible())await button('关闭').click();
  await button('全部工具').click();
  await button('思维导图').click();
  await p.waitForFunction(()=>window.editor.getSceneElements().filter(b=>b.customData?.mapNode).length===4);
  await wait(500);
  await p.mouse.click(155,132);
  await p.evaluate(()=>{
    const api=window.editor;
    window.badFrames=0;
    window.snapshot=()=>{
      const es=api.getSceneElements(),app=api.getAppState(),z=app.zoom.value;
      return es.filter(b=>b.customData?.mapNode).map(b=>{
        const t=es.find(t=>t.containerId===b.id);
        const centered=t&&b.boundElements.some(r=>r.id===t.id)&&
          Math.abs(t.x+t.width/2-b.x-b.width/2)<.01&&Math.abs(t.y+t.height/2-b.y-b.height/2)<.01;
        return {x:(b.x+b.width/2+app.scrollX)*z+app.offsetLeft,
          y:(b.y+b.height/2+app.scrollY)*z+app.offsetTop,centered,version:b.version};
      });
    };
    api.onChange(()=>{if(window.snapshot().some(b=>!b.centered))window.badFrames++});
  });
  const snap=()=>p.evaluate(()=>window.snapshot());
  const run=async(i,dx,dy)=>{
    const before=await snap(),b=before[i];
    await p.mouse.move(b.x,b.y);
    await p.mouse.down();
    await wait(80);
    if(dx||dy)await p.mouse.move(b.x+dx,b.y+dy,{steps:4});
    await wait(65);
    const stopped=await snap();
    await wait(650);
    assert.deepEqual(await snap(),stopped,'no movement or node writes during hold');
    await p.mouse.up();
    await wait(170);
    const end=await snap();
    for(const [j,n] of end.entries()){
      assert.ok(n.centered,'node '+j+' caption');
      near(n.x,stopped[j].x,'release X');
      near(n.y,stopped[j].y,'release Y');
      if(i!==j||Math.hypot(dx,dy)<3)assert.deepEqual(n,before[j],'unmoved node '+j);
    }
    if(Math.hypot(dx,dy)>20){
      assert.ok(Math.abs(end[i].x-b.x-dx)<10&&Math.abs(end[i].y-b.y-dy)<10,'follows pointer within snap range');
    }
    return end;
  };
  await run(0,0,0);
  await run(0,2,0);
  const aligned=await run(1,5,-31);
  near(aligned[1].x,aligned[2].x,'still snaps to static sibling');
  await run(0,-31,-39);
  await run(1,125,19);
  await run(1,0,0);
  await run(1,-22,-38);
  await run(2,0,-4);
  await run(0,-80,20);
  assert.equal(await p.evaluate(()=>window.badFrames),0,'no transient drift');
  assert.deepEqual(errors,[]);
  console.log('PASS stationary press, jitter, native snap, drag, hold, release and all caption frames');
}

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{await check(browser)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
