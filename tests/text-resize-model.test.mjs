import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resizableText,textEdges,textScreenBox,textHandleAt,textResizeCursor,textResizeBox} from '../src/text-resize-model.mjs';

const source=Object.freeze({id:'note',x:13,y:-27,width:180,height:60,fontSize:20,lineHeight:1.25,type:'text',angle:0});
const app={offsetLeft:47,offsetTop:23,scrollX:141,scrollY:37,zoom:{value:1.4},activeTool:{type:'selection'},selectedElementIds:{note:true}};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' != '+b);
const signs=edge=>[edge.includes('e')?1:edge.includes('w')?-1:0,edge.includes('s')?1:edge.includes('n')?-1:0];
const rotate=(x,y,a)=>[x*Math.cos(a)-y*Math.sin(a),y*Math.cos(a)+x*Math.sin(a)];
function opposite(box,edge,angle){
  const [sx,sy]=signs(edge),[x,y]=rotate(-sx*box.width/2,-sy*box.height/2,angle);
  return [box.x+box.width/2+x,box.y+box.height/2+y];
}

test('single free text and formatted notes qualify, pins, groups and editing states do not',()=>{
  assert.equal(resizableText([source],app),source);
  const rich={...source,type:'image',customData:{richNote:{}}};
  assert.equal(resizableText([rich],app),rich);
  for(const patch of [{locked:true},{isDeleted:true},{containerId:'rect'},{customData:{nmPin:{}}},{type:'image',customData:{richTable:{}}},{type:'rectangle'},{width:0},{x:NaN}]){
    assert.equal(resizableText([{...source,...patch}],app),null);
  }
  for(const patch of [{selectedElementIds:{}},{selectedGroupIds:{group:true}},{selectedElementIds:{note:true,other:true}},{activeTool:{type:'freedraw'}},{editingTextElement:{}},{viewModeEnabled:true},{croppingElementId:'note'},{selectedElementsAreBeingDragged:true},{openDialog:{}}]){
    assert.equal(resizableText([source],{...app,...patch}),null);
  }
});

test('all eight resize directions retain the opposite anchor even after rotation',()=>{
  for(const angle of [0,.28,Math.PI/2,-Math.PI/2,Math.PI+.47]){
    for(const edge of textEdges){
      const [sx,sy]=signs(edge);
      const [dx,dy]=rotate(sx?36*sx:42,sy?12*sy:34,angle);
      const next=textResizeBox({...source,angle},edge,dx,dy);
      near(next.width,sx?216:180);
      near(next.height,sy?72:60);
      const a=opposite(source,edge,angle),b=opposite(next,edge,angle);
      near(a[0],b[0]);near(a[1],b[1]);
      assert.deepEqual(Object.keys(next).sort(),['height','width','x','y']);
    }
  }
});

test('diagonal drags are proportional; side drags change exactly one axis and never flip',()=>{
  for(const edge of textEdges){
    const [sx,sy]=signs(edge);
    for(const magnitude of [40,-20,-10000]){
      const result=textResizeBox(source,edge,sx*magnitude,sy*magnitude*.8);
      assert.ok(result.width>0&&result.height>0);
      if(sx&&sy)near(result.width/result.height,3);
      if(!sx)near(result.width,source.width);
      if(!sy)near(result.height,source.height);
    }
  }
  const row={...source,height:25};
  const shrunken=textResizeBox(row,'se',-35,-5);
  assert.ok(shrunken.width<180);
  near(shrunken.width/shrunken.height,180/25);
  assert.equal(source.width,180);
});

test('corner and edge centres remain distinct for very flat elements on all pointer types',()=>{
  for(const angle of [0,Math.PI/2,.7,-.2])for(const zoom of [.13,.75,1,3]){
    const screen=textScreenBox({...source,height:12},angle,{...app,zoom:{value:zoom}});
    for(const type of ['mouse','pen','touch']){
      assert.equal(textHandleAt(screen,screen.cx,screen.cy,type),null);
      const [rx,ry]=rotate(0,-screen.h/2-22,angle);
      assert.equal(textHandleAt(screen,screen.cx+rx,screen.cy+ry,type),null);
      for(const y of [-5,5]){
        const [x1,y1]=rotate(screen.hx,y,angle);
        assert.equal(textHandleAt(screen,screen.cx+x1,screen.cy+y1,type),'e');
      }
      for(const edge of textEdges){
        const [sx,sy]=signs(edge),[dx,dy]=rotate(sx*screen.hx,sy*screen.hy,angle);
        assert.equal(textHandleAt(screen,screen.cx+dx,screen.cy+dy,type),edge);
      }
    }
  }
});

test('entire side can be grabbed while text interior and rotation handle stay free',()=>{
  const screen=textScreenBox(source,0,app);
  for(const type of ['mouse','touch','pen']){
    assert.equal(textHandleAt(screen,screen.cx+screen.hx*.65,screen.cy-screen.h/2,type),'n');
    assert.equal(textHandleAt(screen,screen.cx+screen.w/2,screen.cy+screen.hy*.4,type),'e');
    assert.equal(textHandleAt(screen,screen.cx+screen.w/2-6,screen.cy,type),null);
    assert.equal(textHandleAt(screen,screen.cx,screen.cy-screen.hy-16,type),null);
  }
  assert.equal(textResizeCursor('e',Math.PI/2),'s-resize');
  assert.equal(textResizeCursor('se',-Math.PI/4),'e-resize');
});
