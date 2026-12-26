// 다른 모니터 찾기(lib/monitors.js). Chrome 이 받아 주는 규칙(창의 반 넘게 화면 안)을 흉내 내어, 모니터를 여러 모양으로 놓고
// 다음 모니터로 가는지 · 모두 한 번씩 들르는지 · 한 대뿐이면 그만두는지를 본다. 진짜 Chrome 은 tests/e2e/side-monitors.e2e.mjs.
import test from 'node:test';import assert from 'node:assert/strict';
import {beside,cleanRoom,middle,nextMonitor} from '../extension/lib/monitors.js';
const overlap=(a,b)=>Math.max(0,Math.min(a.left+a.width,b.left+b.width)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.top+a.height,b.top+b.height)-Math.max(a.top,b.top));
// full: 모니터 전체. avail: 작업 표시줄을 뺀 자리. Chrome 의 거절은 전체 넓이로 셈한다고 보고(더 까다로운 쪽) 시험한다.
const screen=(left,top,width,height,bar=0,side='bottom')=>({full:{left,top,width,height},room:{left:left+(side==='left'?bar:0),top:top+(side==='top'?bar:0),width:width-(side==='left'||side==='right'?bar:0),height:height-(side==='top'||side==='bottom'?bar:0),edge:bar}});
const world=screens=>{
  const where=box=>screens.map(s=>({s,area:overlap(s.full,box)})).sort((a,b)=>b.area-a.area)[0].s;
  return {where,put:size=>async spot=>{const box={...spot,...size};return screens.reduce((sum,s)=>sum+overlap(s.full,box),0)>=size.width*size.height/2?box:null;}};
};
const SIZES=[{width:420,height:600},{width:470,height:76},{width:470,height:128}];
// 처음 자리에서 단추를 n 번 누르며 들른 모니터
async function walk(screens,start,size,n){
  const {where,put}=world(screens);let at=screens[start],trail=[];const went=[];
  for(let i=0;i<n;i++){const found=await nextMonitor(at.room,size,trail,put(size));if(!found){went.push(null);continue;}trail=found.trail;at=where(found.made);went.push(screens.indexOf(at));}
  return went;
}
const LAYOUTS={
  '왼쪽':[screen(0,0,1512,982,38,'top'),screen(-1280,0,1280,800)],'오른쪽':[screen(0,0,1920,1080,48),screen(1920,0,1920,1080,48)],
  '위':[screen(0,0,1920,1080,96),screen(0,-1080,1920,1080,96)],'아래(두꺼운 작업 표시줄)':[screen(0,0,1920,1080,150),screen(200,1080,1366,768,48)],
  '오른쪽 아래로 처짐':[screen(0,0,1920,1080,48),screen(1920,500,1280,1024,48)],'오른쪽 위로 솟음':[screen(0,0,1280,800),screen(1280,-700,1920,1080)],
  '왼쪽 작업 표시줄':[screen(0,0,1920,1080,120,'left'),screen(-1366,150,1366,768)]
};
test('두 대면 어디에 놓였든 오간다 — 사이드바 창과 납작한 도크 창 모두',async()=>{
  for(const [name,screens] of Object.entries(LAYOUTS))for(const size of SIZES)for(const start of [0,1])
    assert.deepEqual(await walk(screens,start,size,4),start?[0,1,0,1]:[1,0,1,0],name+' '+JSON.stringify(size)+' '+start);
});
test('세 대면 차례로 모두 들르고 처음으로 돌아온다 — 양옆 모니터가 서로 닿지 않아도',async()=>{
  const three={한줄:[screen(0,0,1920,1080,48),screen(1920,0,1920,1080,48),screen(3840,0,1920,1080,48)],양옆:[screen(0,0,1920,1080,48),screen(-1280,0,1280,1024,48),screen(1920,0,1366,768,48)],위와옆:[screen(0,0,1920,1080,48),screen(0,-1080,1920,1080),screen(1920,0,1080,1920)]};
  for(const [name,screens] of Object.entries(three))for(const size of SIZES)for(const start of [0,1,2]){
    const went=await walk(screens,start,size,6);
    assert.deepEqual(new Set(went.slice(0,3)),new Set([0,1,2]),name+' '+start+' '+went);assert.equal(went[2],start,name+' '+went);assert.deepEqual(went.slice(3),went.slice(0,3),name+' '+went);
  }
});
test('한 대뿐이면 null — 작업 표시줄 자리에 걸쳐 놓고 옮겼다고 하지 않는다',async()=>{
  for(const one of [screen(0,0,1512,982),screen(0,0,1920,1080,48),screen(0,0,1920,1080,150),screen(0,0,1920,1080,140,'left')])for(const size of SIZES)assert.deepEqual(await walk([one],0,size,2),[null,null]);
});
test('빼 버린 모니터가 들렀던 곳에 남아 있어도 있는 모니터로 간다. 작업 표시줄이 숨어 크기가 달라져도 같은 모니터로 본다',async()=>{
  const [a,b]=LAYOUTS.오른쪽,{put,where}=world([a,b]),size=SIZES[0];
  assert.equal(where((await nextMonitor(b.room,size,[{left:-9000,top:0,width:1920,height:1080,edge:0},a.room],put(size))).made),a);
  const alone=world([a]);assert.equal(await nextMonitor(a.room,size,[b.room],alone.put(size)),null);
  assert.equal(where((await nextMonitor(b.room,size,[a.room,{...b.room,height:1080,edge:0}],put(size))).made),a);
});
test('모니터 자리는 숫자만 받는다',()=>{
  assert.deepEqual(cleanRoom({left:'-1280',top:0,width:1280.4,height:800}),{left:-1280,top:0,width:1280,height:800,edge:0});
  for(const bad of [undefined,null,{},{left:0,top:0,width:10,height:10},{left:0,top:0,width:'x',height:900},{left:1e9,top:0,width:900,height:900},{left:0,top:0,width:900,height:900,edge:-5}])assert.throws(()=>cleanRoom(bad),/모니터 자리/);
  assert.deepEqual(middle({left:100,top:50,width:1000,height:700},{width:400,height:600}),{left:400,top:100});
  assert.ok(beside(cleanRoom({left:0,top:0,width:1000,height:800}),{width:400,height:600}).every(s=>s.left>=1060||s.left<=-460||s.top>=860||s.top<=-660));
});
