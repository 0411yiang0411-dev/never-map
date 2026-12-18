import { CaptureUpdateAction, convertToExcalidrawElements } from '@excalidraw/excalidraw';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import type { ExcalidrawImageElement } from '@excalidraw/excalidraw/element/types';
import { fitRichFrame, layoutNote, noteFont } from './rich-layout.mjs';
import './rich-notes.css';
import {SideTextTools} from './side-text-tools';

type Run = { text: string; bold?: boolean; underline?: boolean; highlight?: boolean };
type Block = { type: 'paragraph'|'bullet'|'number'|'todo'|'rule'; runs?: Run[]; checked?: boolean; number?: number };
export function readHTML(html: string): Block[] {
  const root = new DOMParser().parseFromString(html, 'text/html').body;
  const blocks: Block[] = [];
  const runs = (node: Node, inherited: Omit<Run,'text'> = {}): Run[] => {
    if (node.nodeType === Node.TEXT_NODE) return [{ ...inherited, text: node.textContent || '' }];
    if (!(node instanceof HTMLElement) || ['SCRIPT','STYLE','IFRAME','IMG','SVG','OBJECT'].includes(node.tagName)) return [];
    if (node.tagName === 'INPUT') return [];
    if (node.tagName === 'BR') return [{ ...inherited, text: '\n' }];
    const style = { ...inherited,
      bold: inherited.bold || ['B','STRONG'].includes(node.tagName) || /bold|[6-9]00/.test(node.style.fontWeight),
      underline: inherited.underline || node.tagName === 'U' || node.style.textDecoration.includes('underline'),
      highlight: inherited.highlight || node.tagName === 'MARK' || (!!node.style.backgroundColor && !['transparent','rgba(0, 0, 0, 0)'].includes(node.style.backgroundColor)) };
    return [...node.childNodes].flatMap(child => runs(child, style));
  };
  const walk = (node: Node) => {
    if (node instanceof HTMLElement && ['SCRIPT','STYLE','IFRAME','SVG','IMG','OBJECT'].includes(node.tagName)) return;
    if (node instanceof HTMLElement && node.tagName === 'HR') { blocks.push({ type: 'rule' }); return; }
    if (node instanceof HTMLElement && ['UL','OL'].includes(node.tagName)) {
      let index = Number(node.getAttribute('start')) || 1;
      for (const child of [...node.children]) {
        if (child.tagName !== 'LI') continue;
        blocks.push({ type: node.tagName === 'OL' ? 'number' : 'bullet', number: index++, runs: runs(child) });
      }
      return;
    }
    if (node instanceof HTMLElement && node.querySelector(':scope > div,:scope > p,:scope > ul,:scope > ol,:scope > hr')) {
      for (const child of [...node.childNodes]) walk(child); return;
    }
    const checkbox = node instanceof HTMLElement ? node.querySelector('input[type=checkbox]') : null;
    // A lone BR is the browser's caret placeholder in an empty paragraph.
    // Persisting it as a newline would double blank lines on every edit.
    const content = node instanceof HTMLElement && node.childNodes.length === 1 && node.firstChild?.nodeName === 'BR'
      ? [{ text: '' }] : runs(node);
    if(checkbox && content[0]?.text.trim()==='')content.shift();
    blocks.push({ type: checkbox ? 'todo' : 'paragraph', checked: checkbox ? (checkbox as HTMLInputElement).checked : undefined, runs: content });
  };
  for (const node of [...root.childNodes]) walk(node);
  return blocks.length ? blocks : [{ type: 'paragraph', runs: [{ text: '' }] }];
}

export const sourceModel = (source: any): Block[] => source?.customData?.richNote?.blocks ||
  String(source?.originalText || source?.text || '').split('\n').map(text => ({ type: 'paragraph', runs: [{ text }] }));

export type NoteStyle = { color: string; textAlign: 'left' | 'center' | 'right'; fontFamily: number; fontSize: number };
export function noteStyle(source: any): NoteStyle {
  const note = source?.customData?.richNote;
  const align = note?.textAlign || source?.textAlign;
  const color = note?.color || source?.strokeColor;
  return {
    color: typeof color === 'string' && /^#[0-9a-f]{3,8}$/i.test(color) ? color : '#1e1e1e',
    textAlign: align === 'center' || align === 'right' ? align : 'left',
    fontFamily: note?.fontFamily || source?.fontFamily || 2,
    fontSize: note?.fontSize || source?.fontSize || 22,
  };
}

type NoteBox = { x: number; y: number; width: number; height: number };

export async function resizeRichNote(api: ExcalidrawImperativeAPI, source: ExcalidrawImageElement, box: NoteBox, edge: string) {
  const note = source.customData?.richNote;
  if (!Array.isArray(note?.blocks) || source.isDeleted || source.locked || !/^(?:[ns][ew]?|[ew])$/.test(edge)
    || ![box.x,box.y,box.width,box.height].every(Number.isFinite) || box.width <= 0 || box.height <= 0)
    throw new Error('无法调整此文字框');
  return writeNote(api, source, note.blocks, box.width, note.fontSize, !!note.inline, noteStyle(source), {...box, edge});
}

export async function writeNote(api: ExcalidrawImperativeAPI, source: any, blocks: Block[], width: number, fontSize: number, inline=false, style=noteStyle(source), origin?: {x:number;y:number} | (NoteBox & {edge:string})) {
  const elements = api.getSceneElementsIncludingDeleted();
  const current = source && elements.find(e => e.id === source.id && !e.isDeleted);
  if (source && !current) throw new Error('这段文本已被删除，请重新选择');
  const container: any = source?.containerId ? elements.find(e => e.id === source.containerId && !e.isDeleted) : null;
  const { color, fontFamily, textAlign } = style;
  const context = document.createElement('canvas').getContext('2d')!;
  // Cache glyph widths across wraps and the corner-aspect search.
  const widths = new Map<string,number>();
  const measure = (char:string, bold:boolean, size:number) => {
    const key = (bold ? 'b' : 'r') + char;
    if (!widths.has(key)) {
      context.font = `${bold ? 700 : 400} ${size}px ${noteFont(fontFamily)}`;
      widths.set(key,context.measureText(char).width);
    }
    return widths.get(key)!;
  };
  const draw = (width:number, minHeight:number) => layoutNote(blocks, {
    width, inline, minHeight, fontSize, fontFamily, textAlign, color, padding:inline?0:12, measure,
  });
  const resized = origin && 'edge' in origin ? fitRichFrame(origin, origin.edge, source.angle, draw) : null;
  const minHeight = resized?.layout.height ?? source?.customData?.richNote?.minHeight ?? 0;
  const rendered = resized?.layout ?? draw(width, minHeight);
  const raw = new TextEncoder().encode(rendered.svg);
  if (raw.byteLength > 1_900_000) throw new Error('格式文本过大，请拆分为多段');
  const fileId = [...new Uint8Array(await crypto.subtle.digest('SHA-256', raw))].map(x => x.toString(16).padStart(2,'0')).join('');
  const dataURL = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(reader.result as string); reader.onerror = reject;
    reader.readAsDataURL(new Blob([rendered.svg], { type: 'image/svg+xml' }));
  });
  const liveElements = api.getSceneElementsIncludingDeleted();
  const liveSource = source && liveElements.find(e => e.id === source.id && !e.isDeleted);
  if (source && (!liveSource || liveSource.version !== source.version)) throw new Error('这段文本已更新，请重新选择后编辑，避免覆盖其他修改');
  api.addFiles([{ id: fileId as any, dataURL: dataURL as any, mimeType: 'image/svg+xml', created: Date.now() }]);
  const app = api.getAppState();
  const x = inline && source?.type === 'text' && origin ? origin.x :
    source ? container && !inline ? container.x + 16 : source.x : origin?.x ?? (window.innerWidth / 2 - app.offsetLeft) / app.zoom.value - app.scrollX - width / 2;
  const y = source ? container && !inline ? container.y + 16 : source.y : origin?.y ?? (window.innerHeight / 2 - app.offsetTop) / app.zoom.value - app.scrollY - rendered.height / 2;
  const richNote = { blocks, width: rendered.width, fontSize, fontFamily, textAlign, color, formatVersion: 1, inline, ...(minHeight ? {minHeight} : {}) };
  const [fresh] = convertToExcalidrawElements([{ type: 'image', x, y, width: rendered.width, height: rendered.height, fileId, status: 'saved', scale: [1,1], customData: { richNote } } as any]);
  const image: any = source?.type === 'image' ? { ...liveSource, ...(resized ? {x:resized.x,y:resized.y} : {}), width: rendered.width, height: rendered.height, fileId, customData: { ...current?.customData, richNote }, version: current!.version + 1, versionNonce: Math.floor(Math.random()*2147483647), updated: Date.now() } : { ...fresh, angle: source?.angle || 0, groupIds: source?.groupIds || [] };
  // A simple standalone shape loses its native text binding when the content
  // becomes an SVG. A normal Excalidraw group keeps the two parts movable.
  // Do not change frames, existing groups, linked nodes or task cards.
  const pair = container && ['rectangle','ellipse','diamond'].includes(container.type)
    && !container.customData && !container.locked && !container.frameId && !container.groupIds?.length
    && !source.frameId && !source.groupIds?.length && container.boundElements?.length===1
    && container.boundElements[0].id===source.id;
  if (pair) image.groupIds = [crypto.randomUUID()];
  const next = liveElements.map((e: any) => {
    if (source?.type === 'image' && e.id === source.id) return image;
    if (source?.type === 'text' && e.id === source.id) return { ...e, isDeleted: true, version: e.version + 1, versionNonce: Math.floor(Math.random()*2147483647), updated: Date.now() };
    if (container && e.id === container.id) return { ...e, ...(pair ? {groupIds: image.groupIds} : {}), height: Math.max(e.height, rendered.height + 32), boundElements: e.boundElements?.filter((bound: any) => bound.id !== source.id), version: e.version + 1, versionNonce: Math.floor(Math.random()*2147483647), updated: Date.now() };
    return e;
  });
  if (source?.type !== 'image') next.push(image);
  const selectedElementIds: Record<string,true> = pair ? { [image.id]: true, [container.id]: true } : { [image.id]: true };
  api.updateScene({ elements: next, appState: { selectedElementIds,
    selectedGroupIds: pair ? { [image.groupIds[0]]: true } : {} }, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
  return image;
}

export function RichNotes({ api, selection, onStatus }: { api: ExcalidrawImperativeAPI|null; selection: {id: string; version: number}|null; onStatus: (text:string)=>void }) {
  return <SideTextTools api={api} selection={selection} onStatus={onStatus}/>;
}
