import {test} from 'node:test';
import assert from 'node:assert/strict';
import {routeLink} from '../src/link-route.mjs';

const box=(x,y,width=100,height=60,id='')=>({x,y,width,height,id});
const root=box(0,0,100,60,'root'),child=box(400,120,100,60,'child');
const directions={e:[1,0],w:[-1,0],s:[0,1],n:[0,-1]};
function pin(r,side){
  const [nx,ny]=directions[side];
  return {x:r.x+r.width/2+nx*(r.width/2+4),y:r.y+r.height/2+ny*(r.height/2+4),side,id:r.id};
}
const xy=({x,y})=>[x,y];
function terminal(endpoint,p,q){
  assert.deepEqual(p,xy(endpoint));
  if(!endpoint.side)return;
  const [nx,ny]=directions[endpoint.side],dx=q[0]-p[0],dy=q[1]-p[1];
  assert.equal(Math.abs(dx*ny-dy*nx),0,'departure tangent');
  assert.ok(dx*nx+dy*ny>0,'normal must point out of box');
}
function inside(r,[x,y]){
  return x>r.x+1e-7&&x<r.x+r.width-1e-7&&y>r.y+1e-7&&y<r.y+r.height-1e-7;
}
// Evaluate actual interpolating cubics at sub-intervals independently of
// the router's conservative bounds check.
function check(a,b,boxes,mode='square'){
  const p=routeLink(a,b,boxes,mode);
  terminal(a,p[0],p[1]);terminal(b,p.at(-1),p.at(-2));
  for(let i=1;i<p.length;i++){
    const from=p[i-1],to=p[i],prev=p[i-2]||from,next=p[i+1]||to;
    assert.ok(to.every(Number.isFinite));assert.notDeepEqual(from,to);
    if(mode==='square'){
      assert.ok(from[0]===to[0]||from[1]===to[1]);
      if(i>1)assert.notEqual(prev[0]===from[0],from[0]===to[0],'redundant collinear point');
      for(const r of boxes){
        const x=Math.max(from[0],to[0])>r.x&&Math.min(from[0],to[0])<r.x+r.width;
        const y=Math.max(from[1],to[1])>r.y&&Math.min(from[1],to[1])<r.y+r.height;
        assert.ok(!x||!y,'right-angle segment crosses a node');
      }
    }else{
      for(let step=0;step<=40;step++){
        const t=step/40,t2=t*t,t3=t*t*t;
        const point=from.map((x,j)=>{
          const y=to[j],u=prev[j],v=next[j];
          return .5*(2*x+(y-u)*t+(2*u-5*x+4*y-v)*t2+(-u+3*x-3*y+v)*t3);
        });
        assert.ok(!boxes.some(r=>inside(r,point)),'curve crosses a node at '+point);
      }
    }
  }
  return p;
}

test('direct links, elbow to free endpoint and degenerate links keep exact endpoints',()=>{
  const a=pin(root,'e'),r=box(150,0),b=pin(r,'w');
  for(const mode of ['square','smooth'])assert.deepEqual(check(a,b,[root,r],mode),[xy(a),xy(b)]);
  assert.deepEqual(check(a,{x:170,y:-1},[root]),[[104,30],[170,30],[170,-1]]);
  assert.deepEqual(routeLink(a,a,[root]),[xy(a),xy(a)]);
});

test('three aligned branches share a central spine and the middle one is straight',()=>{
  const children=[-140,0,140].map((y,i)=>box(400,y,100,60,String(i)));
  const [up,mid,down]=children.map(r=>check(pin(root,'e'),pin(r,'w'),[root,...children]));
  assert.equal(mid.length,2);assert.equal(up.length,4);assert.equal(down.length,4);
  assert.deepEqual(up[1],down[1]);
  assert.equal(up[1][0],(up[0][0]+up[3][0])/2);
  assert.ok(up[2][1]<up[1][1]&&down[2][1]>down[1][1]);
});

test('all sixteen side combinations satisfy tangents, avoid both boxes and leave inputs unchanged',()=>{
  for(const start of Object.keys(directions))for(const end of Object.keys(directions)){
    const a=Object.freeze(pin(root,start)),b=Object.freeze(pin(child,end));
    const obstacles=Object.freeze([Object.freeze(root),Object.freeze(child)]);
    for(const mode of ['square','smooth'])check(a,b,obstacles,mode);
  }
});

test('smooth facing links have S bends and flat tips in horizontal and vertical layouts',()=>{
  for(const [from,to] of [['e','w'],['s','n']]){
    const p=check(pin(root,from),pin(child,to),[root,child],'smooth');
    assert.ok(p.length>=6&&p.length<=10);
    assert.ok(p.slice(1).some(([x,y],i)=>x!==p[i][0]&&y!==p[i][1]));
  }
});

test('a central node forces a compact detour, with both short and very long approaches',()=>{
  for(const x of [400,4000]){
    const r=box(x,0),obstacle=box(180,-10,120,80);
    const a=pin(root,'e'),b=pin(r,'w');
    const boxes=[r,root,obstacle];
    const path=check(a,b,boxes);
    assert.equal(path.length,6);
    assert.ok(path.every(p=>p[1]>=-25&&p[1]<=85));
    check(a,b,boxes,'smooth');
  }
});

test('alternating walls and tight corridors route around every obstacle',()=>{
  const r=box(400,0),a=pin(root,'e'),b=pin(r,'w');
  const boxes=[root,r,box(150,-1000,20,1060),box(220,0,20,1100),box(290,-1000,20,1060)];
  for(const mode of ['square','smooth']){
    const path=check(a,b,boxes,mode);
    assert.ok(path.every(p=>Math.abs(p[1])<160),'avoid long outer loop');
    check(a,b,[root,r,box(111,-10,20,80),box(368,-10,20,80)],mode);
  }
});

test('slightly reduced clearance beats circling a very long wall',()=>{
  const r=box(400,0),a=pin(root,'e'),b=pin(r,'w');
  const boxes=[root,r,box(138,-1000,15,1060),box(169,0,15,1100),box(212,-1000,15,1060)];
  for(const mode of ['square','smooth']){
    const path=check(a,b,boxes,mode);
    assert.ok(path.every(p=>Math.abs(p[1])<160));
  }
});

test('large scenes use a bounded grid and distant nodes do not influence a short path',()=>{
  const r=box(400,0),a=pin(root,'e'),b=pin(r,'w');
  const nearby=[root,r,box(180,-10,120,80)];
  const many=Array.from({length:5000},(_,i)=>box(800+i*150,700+i%4*150));
  assert.deepEqual(check(a,b,[...many,...nearby]),check(a,b,nearby));
});
