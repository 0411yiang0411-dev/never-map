import test from 'node:test';
import assert from 'node:assert/strict';
import {insidePolygon,enclosedBounds} from '../src/selection-geometry.mjs';
test('lasso selects only fully enclosed bounds, including concave paths',()=>{
  const polygon=[[0,0],[100,0],[100,100],[50,50],[0,100]];
  assert.equal(insidePolygon([20,20],polygon),true);
  assert.equal(enclosedBounds([10,10,30,30],polygon),true);
  assert.equal(enclosedBounds([90,90,110,110],polygon),false);
  assert.equal(insidePolygon([50,90],polygon),false);
});
