export const escapeHTML = text => String(text).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function modelHTML(blocks) {
  const inline = runs => (runs || []).map(run => {
    let text = escapeHTML(run.text || '').replace(/\n/g, '<br>');
    if (run.bold) text = `<strong>${text}</strong>`;
    if (run.underline) text = `<u>${text}</u>`;
    if (run.highlight) text = `<span style="background-color:#ffe58f">${text}</span>`;
    return text;
  }).join('') || '<br>';
  // Match layoutNote: a contiguous ordered list counts from one even when
  // imported blocks omit (or duplicate) the legacy per-item number.
  let number = 0;
  return blocks.map(block => {
    number = block.type === 'number' ? number + 1 : 0;
    if (block.type === 'rule') return '<hr>';
    const text = inline(block.runs);
    if (block.type === 'bullet') return `<ul><li>${text}</li></ul>`;
    if (block.type === 'number') return `<ol start="${number}"><li>${text}</li></ol>`;
    if (block.type === 'todo') return `<div data-todo="true"><input type="checkbox" contenteditable="false" ${block.checked ? 'checked' : ''}> <span>${text}</span></div>`;
    return `<div>${text}</div>`;
  }).join('');
}

// Numeric Excalidraw family ids are persisted, never arbitrary CSS from a
// shared document. Standalone SVGs can fall back to the system's own fonts.
export function noteFont(family) {
  switch (family) {
    case 1: case 5: return 'Excalifont,Xiaolai,KaiTi,cursive';
    case 6: return 'Nunito,Arial,Microsoft YaHei,sans-serif';
    case 7: return 'Lilita One,Impact,Arial Black,serif';
    case 3: case 8: return 'Comic Shanns,Consolas,monospace';
    default: return 'Arial,Microsoft YaHei,sans-serif';
  }
}

// Preserve the anchor when a short label becomes an editable SVG. Excalidraw
// aligns bound text inside the rectangle or the inscribed ellipse/diamond.
export function richEditorFrame(source, container) {
  const inline = source?.customData?.richNote?.inline;
  const original = Number(source?.width) || 0;
  let width = Math.max(inline ? 32 : 180, Math.min(4096, original || 440));
  if (container && ['rectangle', 'ellipse', 'diamond'].includes(container.type)) {
    const factor = container.type === 'ellipse' ? Math.SQRT1_2 : container.type === 'diamond' ? 0.5 : 1;
    const inner = Math.round(container.width * factor) - 10;
    width = Math.max(32, Math.min(width, inner));
  }
  const ratio = source?.textAlign === 'center' ? 0.5 : source?.textAlign === 'right' ? 1 : 0;
  return { width, x: source.x + (original - width) * ratio, y: source.y, angle: source.angle || 0 };
}

/** @param {Array<any>} blocks
 * @param {{width?:number,inline?:boolean,fontSize?:number,fontFamily?:number,textAlign?:string,color?:string,padding?:number,minHeight?:number,measure?:(char:string,bold:boolean,size:number)=>number}} options */
export function layoutNote(blocks, {width = 440, inline = false, fontSize = 22, fontFamily = 2, textAlign = 'left', color = '#1e1e1e', padding:requestedPadding=12, minHeight=0, measure} = {}) {
  fontSize = Math.max(12, Math.min(64, Number(fontSize) || 22));
  color = /^#[0-9a-f]{3,8}$/i.test(color) ? color : '#1e1e1e';
  const lineHeight = fontSize * 1.55, padding = Math.max(0,Math.min(24,requestedPadding));
  // The display frame constrains wrapping, never the font size. Reserve a
  // marker and one full glyph even when a list is dragged down to one column.
  const hasMarker = blocks.some(b => ['number','todo','bullet'].includes(b.type));
  const minWidth = 2 * padding + Math.ceil(fontSize * (hasMarker ? 2.6 : 1));
  width = Math.max(inline ? 32 : 180, minWidth, Math.min(4096, Number(width) || 440));
  let y = padding + fontSize;
  const shapes = [], texts = [];
  let number = 0;
  for (const block of blocks) {
    if (block.type === 'rule') {
      shapes.push(`<line x1="${padding}" y1="${y - fontSize / 3}" x2="${width - padding}" y2="${y - fontSize / 3}" stroke="${color}" stroke-width="1.5"/>`);
      y += lineHeight * .7; number = 0; continue;
    }
    if (block.type === 'number') number++; else number = 0;
    const prefix = block.type === 'bullet' ? '•' : block.type === 'number' ? `${number}.` : '';
    const indent = ['bullet', 'number', 'todo'].includes(block.type) ? fontSize * 1.6 : 0;
    let x = padding + indent;
    let textStart = texts.length, shapeStart = shapes.length;
    const endLine = () => {
      const spare = Math.max(0, width - padding - x);
      const shift = textAlign === 'center' ? spare / 2 : textAlign === 'right' ? spare : 0;
      if (shift) {
        const move = items => `<g transform="translate(${shift} 0)">${items.join('')}</g>`;
        if (shapes.length > shapeStart) shapes.push(move(shapes.splice(shapeStart)));
        if (texts.length > textStart) texts.push(move(texts.splice(textStart)));
      }
      textStart = texts.length;
      shapeStart = shapes.length;
      x = padding + indent;
      y += lineHeight;
    };
    if (prefix) texts.push(`<text x="${padding}" y="${y}" fill="${color}">${prefix}</text>`);
    if (block.type === 'todo') {
      const size = fontSize * .75, top = y - fontSize * .8;
      shapes.push(`<rect x="${padding}" y="${top}" width="${size}" height="${size}" rx="3" fill="${block.checked ? '#6965db' : 'none'}" stroke="${block.checked ? '#6965db' : color}" stroke-width="1.5"/>`);
      if (block.checked) shapes.push(`<path d="M ${padding+size*.2} ${top+size*.5} l ${size*.22} ${size*.22} l ${size*.4} ${-size*.46}" fill="none" stroke="white" stroke-width="2"/>`);
    }
    for (const run of block.runs || []) {
      for (const char of [...String(run.text || '')]) {
        if (char === '\n') { endLine(); continue; }
        const w = Math.max(1, measure ? measure(char, !!run.bold, fontSize) : fontSize * .65);
        if (x + w > width - padding && x > padding + indent) endLine();
        if (run.highlight) shapes.push(`<rect x="${x}" y="${y-fontSize}" width="${w+.5}" height="${fontSize*1.25}" rx="1" fill="#ffe58f"/>`);
        const ink = run.highlight ? '#262626' : color;
        texts.push(`<text x="${x}" y="${y}" fill="${ink}" font-weight="${run.bold ? 700 : 400}"${block.checked ? ' opacity="0.6"' : ''}>${escapeHTML(char)}</text>`);
        if (run.underline) shapes.push(`<line x1="${x}" y1="${y+3}" x2="${x+w}" y2="${y+3}" stroke="${ink}" stroke-width="1.2"/>`);
        x += w;
      }
    }
    endLine();
  }
  // A full line box for each line, including empty paragraphs and the final
  // descenders. "minHeight" is the user's frame, not a clip rectangle.
  const height = Math.max(Math.min(65536, Number(minHeight) || 0), lineHeight + padding * 2, y - fontSize + padding);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><g font-family="${noteFont(fontFamily)}" font-size="${fontSize}">${shapes.join('')}${texts.join('')}</g></svg>`;
  return { svg, width, height };
}

// A drag may request a smaller rectangle than the text needs. Keep the
// opposite handle anchored in canvas space, including on rotated notes.
export function fitRichFrame(box, edge, angle, draw, maxWidth=4096) {
  const west = edge.includes('w'), north = edge.includes('n');
  const corner = (west || edge.includes('e')) && (north || edge.includes('s'));
  const ratio = box.width / box.height;
  let layout = draw(box.width, box.height);
  if (corner && Number.isFinite(ratio) && ratio > 0 &&
    (layout.width > box.width || layout.height > box.height)) {
    // A wide paragraph may need five lines at the requested width but only
    // two at the final width. A single ratio adjustment would overshoot.
    let low = layout.width;
    let high = Math.min(maxWidth, Math.max(low, layout.height * ratio));
    while (high - low > .5) {
      const mid = (low + high) / 2;
      if (draw(mid, 0).height > mid / ratio) low = mid;
      else high = mid;
    }
    layout = draw(high, high / ratio);
  }
  const dx = (layout.width - box.width) / 2, dy = (layout.height - box.height) / 2;
  const shiftX = west ? -dx : dx, shiftY = north ? -dy : dy;
  const sin = Math.sin(angle || 0), cos = Math.cos(angle || 0);
  return {
    x: box.x - dx + shiftX * cos - shiftY * sin,
    y: box.y - dy + shiftX * sin + shiftY * cos,
    layout,
  };
}
