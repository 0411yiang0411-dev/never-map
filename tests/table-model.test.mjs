import {test} from 'node:test';import assert from 'node:assert/strict';import {normalizeTable,parseTSV,toTSV,changeAxis,insertAtSelection,tableSVG,tableLayout,mergeSelection,selectionBounds,cellOwner} from '../src/table-model.mjs';
test('Excel TSV preserves Chinese, quoted tabs/newlines, empty cells and CRLF',()=>{const value='名称\t说明\t价格\r\n纸张\t"第一行\n第二行\t内容"\t\r\n';const table=parseTSV(value);assert.deepEqual(table.cells,[['名称','说明','价格'],['纸张','第一行\n第二行\t内容','']]);assert.deepEqual(parseTSV(toTSV(table)).cells,table.cells);});
test('ordinary prose is not converted to a table',()=>{assert.equal(parseTSV('普通文本\n第二行'),null);});
test('adding and deleting axes preserves cell values and relocates cell styles',()=>{const table=normalizeTable({cells:[['a','b'],['c','d']],styles:{'1:1':{bold:true}}});const row=changeAxis(table,'row',0);assert.equal(row.cells[2][1],'d');assert.equal(row.styles['2:1'].bold,true);const col=changeAxis(row,'column',0);assert.equal(col.cells[2][2],'d');assert.deepEqual(changeAxis(col,'column',1,true).cells,row.cells);});
test('SVG escapes text, renders grid/header and supports wrapping',()=>{const table=normalizeTable({cells:[['<script>&','标题'],['很长的内容'.repeat(6),'=SUM(A1:A2)']],header:true});const result=tableSVG(table);assert.ok(!result.svg.includes('<script>'));assert.ok(result.svg.includes('&lt;script&gt;&amp;'));assert.ok(result.svg.replace(/<[^>]+>/g,'').includes('=SUM(A1:A2)'));assert.ok(result.height>80);assert.ok(result.svg.includes('fill="#eeeafd"'));});
test('oversized tables fail rather than silently truncating pasted data',()=>{assert.throws(()=>normalizeTable({cells:Array.from({length:101},()=>['x'])}),/100/);assert.throws(()=>normalizeTable({cells:[Array(31).fill('x')]}),/30/);assert.throws(()=>normalizeTable({cells:[['x'.repeat(50001)]]}),/文字/);});
test('table styles reject external CSS and allow an explicit normal-weight header',()=>{const table=normalizeTable({cells:[['title']],header:true,styles:{'0:0':{bold:false,fill:'url(https://example.invalid)',align:'evil'}}});assert.deepEqual(table.styles['0:0'],{bold:false});assert.ok(tableSVG(table).svg.includes('font-weight="400"'));});
test('merge and unmerge preserve hidden cell values and draw one spanned rectangle',()=>{const table=normalizeTable({cells:[['a','b'],['c','d']]});const range={r:0,c:0,endR:1,endC:1};const merged=mergeSelection(table,range);assert.equal(tableLayout(merged).cells.length,1);assert.deepEqual(merged.cells,table.cells);assert.deepEqual(mergeSelection(merged,range,true).cells,table.cells);assert.deepEqual(cellOwner(merged,1,1),{r:0,c:0,rows:2,columns:2});});
test('selection expands to full merged regions and overlapping merges are rejected',()=>{const table=normalizeTable({cells:[['a','b'],['c','d']],merges:[{r:0,c:0,rows:2,columns:2}]});assert.deepEqual(selectionBounds(table,[1,1]),{r:0,c:0,endR:1,endC:1});assert.throws(()=>normalizeTable({...table,merges:[...table.merges,{r:0,c:0,rows:1,columns:2}]}),/重叠/);});
test('individual widths and heights survive row/column insertion and deletion',()=>{const table=normalizeTable({cells:[['a','b'],['c','d']],columnWidths:[100,200],rowHeights:[80,120]});const layout=tableLayout(table);assert.equal(layout.width,300);assert.equal(layout.height,200);assert.deepEqual(changeAxis(table,'column',0).columnWidths,[100,100,200]);assert.deepEqual(changeAxis(table,'row',0,true).rowHeights,[120]);});
test('insertion through a merged span expands it without losing underlying data',()=>{const table=normalizeTable({cells:[['a','b'],['c','d']],merges:[{r:0,c:0,rows:2,columns:2}]});const next=changeAxis(table,'row',0);assert.equal(next.merges[0].rows,3);assert.equal(next.cells[2][1],'d');});

test('four insertions bracket the whole selection including row/column zero',()=>{
  const table=normalizeTable({cells:[['A','B','C'],['D','E','F'],['G','H','I']],
    merges:[{r:0,c:0,rows:2,columns:2}],styles:{'0:0':{bold:true}},rowHeights:[70,40,53],columnWidths:[91,122,150]});
  const range=selectionBounds(table,[1,1]);
  for(const [side,r,c] of [['top',0,0],['bottom',2,0],['left',0,0],['right',0,2]]){
    const {next,cell}=insertAtSelection(table,range,side);
    assert.deepEqual(cell,[r,c]);
    assert.equal(next.cells[r][c],'');
    const owner=next.merges[0];
    assert.equal(owner.r,Number(side==='top'));
    assert.equal(owner.c,Number(side==='left'));
    assert.equal(next.styles[owner.r+':'+owner.c].bold,true);
    assert.equal(next.cells[owner.r][owner.c],'A');
    const rows=side==='top'||side==='bottom';
    assert.deepEqual(changeAxis(next,rows?'row':'column',rows?r:c,true),table);
  }
});
test('axis insertion obeys table limits before replacing user content',()=>{
  const table=normalizeTable({cells:[Array(30).fill('a')]});
  assert.throws(()=>insertAtSelection(table,selectionBounds(table,[0,0]),'left'),/30/);
  assert.equal(table.cells[0].length,30);
});
