import { test } from 'node:test';
import assert from 'node:assert/strict';
import { textPanelPosition, textRoom } from '../src/side-text-tools.position.mjs';

const room = { left:112, top:8, right:836, bottom:382 };
test('landscape: move to the far side if neither vertical gap fits the controls', () => {
  const editing = { left:160, top:195, right:340, bottom:231 };
  assert.deepEqual(textPanelPosition(room, editing, 252, 192), { x:584, y:8, overlap:0 });
});

test('short landscape: avoid the first line and stay inside the 240 px window', () => {
  const short = { left:90, top:8, right:612, bottom:232 };
  const editing = { left:160, top:52, right:340, bottom:88 };
  const { x, y, overlap } = textPanelPosition(short, editing, 252, 148);
  assert.equal(overlap, 0);
  assert.ok(x > editing.right && x + 252 <= short.right && y + 148 <= short.bottom);
});

test('prefer the dock side on portrait screens and mirror it for the right edge', () => {
  const editing = { left:124, top:52, right:224, bottom:78 };
  const phone = { left:65, right:382, top:8, bottom:836 };
  assert.deepEqual(textPanelPosition(phone, editing, 252, 192), { x:65, y:88, overlap:0 });
  assert.deepEqual(textPanelPosition(phone, editing, 252, 192, true), { x:130, y:88, overlap:0 });
});

test('intersect dock and keyboard insets and avoid the bottom toolbar', () => {
  const viewport = { offsetLeft:0, offsetTop:125, width:844, height:220 };
  const visible = textRoom(room, viewport);
  assert.deepEqual(visible, { left:112, top:133, right:836, bottom:337 });
  const aboveDock = textRoom({ ...room, bottom:265 }, viewport);
  assert.equal(aboveDock.bottom, 265);
  assert.deepEqual(textPanelPosition(aboveDock, null, 252, 111), { x:112, y:133, overlap:0 });
});

test('when the entire note fills the screen, minimize overlap without clipping', () => {
  const text = {left:0, top:0, right:780, bottom:391};
  const {x,y,overlap} = textPanelPosition(room, text, 252, 148);
  assert.equal(x, 584);
  assert.equal(y, 8);
  assert.ok(overlap > 0 && overlap < 252 * 148);
});

import { richEditorFrame, layoutNote } from '../src/rich-layout.mjs';

test('short centered labels retain their anchor and fit inside the original shape', () => {
  const label = { x:164, y:90, width:40, textAlign:'center' };
  for (const [type, width] of [['rectangle',158], ['ellipse',109], ['diamond',74]]) {
    const frame = richEditorFrame(label, {type, width:168});
    assert.equal(frame.width, width);
    assert.equal(frame.x + frame.width/2, 184);
    assert.equal(frame.y, label.y);
    assert.equal(layoutNote([], {width:frame.width, inline:true}).width, width);
    const saved = {...frame, customData:{richNote:{inline:true}}};
    assert.deepEqual(richEditorFrame(saved, null), frame);
  }
});

test('plain labels preserve the left or right anchor even when the editor widens', () => {
  const label = {x:100,y:60,width:40};
  const left = richEditorFrame(label, null);
  const right = richEditorFrame({...label,textAlign:'right'}, null);
  assert.equal(left.x, label.x);
  assert.equal(right.x + right.width, label.x + label.width);
});
