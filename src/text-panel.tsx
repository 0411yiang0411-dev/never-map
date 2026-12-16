import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FONT_FAMILY } from '@excalidraw/excalidraw';
import type { NoteStyle } from './rich-notes';
import { dockSpace } from './dock-space';
import { textPanelPosition, textRoom } from './side-text-tools.position.mjs';

const families = [
  [FONT_FAMILY.Excalifont, '手写'], [FONT_FAMILY.Nunito, '常规'],
  [FONT_FAMILY['Lilita One'], '标题'], [FONT_FAMILY['Comic Shanns'], '代码'],
] as const;
const colors = [
  ['墨黑', '#1e1e1e'], ['红色', '#e03131'], ['橙色', '#e8590c'], ['绿色', '#2f9e44'],
  ['蓝色', '#1971c2'], ['紫色', '#7048e8'], ['白色', '#ffffff'],
];
const alignment = [['left','左对齐'],['center','居中对齐'],['right','右对齐']] as const;
const actions = [
  ['highlight','高亮','M4 20h9 M7 16l-3-3 10-10 6 6-10 10-3-3Zm3-9 6 6'],
  ['bold','粗体','M6 4h7a4 4 0 0 1 0 8H6zm0 8h8a4 4 0 0 1 0 8H6z'],
  ['underline','下划线','M6 4v7a6 6 0 0 0 12 0V4M4 21h16'],
  ['rule','分割线','M3 12h18M6 6h12M6 18h12'],
  ['bullet','项目符号','M4 6h1M4 12h1M4 18h1M9 6h11M9 12h11M9 18h11'],
  ['number','数字编号','M3 5l2-1v6M3 10h4M3 15a2 2 0 1 1 3 1.5L3 20h4M11 7h10M11 17h10'],
  ['todo','待办勾选','M9 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-7M8 11l4 4L21 4'],
] as const;
const groups = ['字体', '排版', '格式'];
const Icon = ({d,weight=1.8}:{d:string;weight?:number}) =>
  <svg viewBox="0 0 24 24" width="19" height="19" strokeWidth={weight} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" fill="none" aria-hidden="true"><path d={d}/></svg>;

type Props = {
  style: NoteStyle;
  change: (style: Partial<NoteStyle>) => void;
  command: (action: string) => void;
  finish: () => void;
  active?: readonly string[];
};

export function TextPanel({ style, change, command, finish, active }: Props) {
  const [collapsed, setCollapsed] = useState(false);
  const [group, setGroup] = useState(active === undefined ? 0 : 2);
  const ref = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const panel = ref.current!;
    const viewport = window.visualViewport;
    const editor = document.querySelector('.inline-rich-editor,textarea.excalidraw-wysiwyg');
    const position = () => {
      const room = textRoom(dockSpace(), viewport);
      const height = room.bottom - room.top;
      const width = room.right - room.left;
      const right = document.querySelector('.nm-notebook')?.getAttribute('data-dock-side') === 'right';
      const text = editor?.getBoundingClientRect();
      // Measure the expanded layout even while folded. This keeps the Aa
      // target in the same spot for a second tap and leaves Done available.
      panel.dataset.measuring = 'true';
      panel.dataset.compact = String(height < 490 || width < 490);
      panel.dataset.short = String(height < 244);
      panel.dataset.tight = String(height < 150);
      panel.style.maxWidth = Math.max(0, width) + 'px';
      const place = () => textPanelPosition(room, text, panel.offsetWidth, panel.offsetHeight, right);
      let point = place();
      if (point.overlap && panel.dataset.compact !== 'true') {
        panel.dataset.compact = 'true';
        point = place();
      }
      if (point.overlap && panel.dataset.short !== 'true') {
        panel.dataset.short = 'true';
        point = place();
      }
      panel.style.left = Math.round(point.x) + 'px';
      panel.style.top = Math.round(point.y) + 'px';
      delete panel.dataset.measuring;
    };
    position();
    const frame = requestAnimationFrame(position);
    const resize = new ResizeObserver(position);
    if (editor) resize.observe(editor);
    window.addEventListener('resize', position);
    window.addEventListener('nm-dock-positioned', position);
    viewport?.addEventListener('resize', position);
    viewport?.addEventListener('scroll', position);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      window.removeEventListener('resize', position);
      window.removeEventListener('nm-dock-positioned', position);
      viewport?.removeEventListener('resize', position);
      viewport?.removeEventListener('scroll', position);
    };
  }, []);

  return createPortal(<section ref={ref} className="nm-format" aria-label="文字格式" data-group={group} data-collapsed={collapsed}
    onPointerDown={e=>e.preventDefault()} onMouseDown={e=>e.preventDefault()} onKeyDown={e=>e.stopPropagation()}>
      <div className="nm-type-title">
        <button className="nm-type-open" aria-label={collapsed?'展开文字工具':'收起文字工具'} aria-expanded={!collapsed}
          title={collapsed?'展开文字工具':'收起文字工具'} onClick={()=>setCollapsed(value=>!value)}>
          Aa<Icon d={collapsed?'m5 9 7 7 7-7':'m5 15 7-7 7 7'} weight={2.4}/>
        </button>
        <strong>文字</strong>
        <button className="nm-text-finish" aria-label="完成文字编辑" title="完成文字编辑" onClick={finish}>完成</button>
      </div>
      <div className="nm-type-switch" role="group" aria-label="文字工具分组">
        {groups.map((label,i)=><button key={label} aria-pressed={i===group} onClick={()=>setGroup(i)}>{label}</button>)}
      </div>
      <div className="nm-type-group nm-type-font" role="group" aria-label="字体和字号">
        <div className="nm-type-row">{families.map(([id,label])=>
          <button key={id} title={label+'字体'} aria-pressed={style.fontFamily===id} onClick={()=>change({fontFamily:id})}>{label}</button>)}</div>
        <div className="nm-type-row nm-type-size">
          <button aria-label="减小字号" title="减小字号" disabled={style.fontSize<=12} onClick={()=>change({fontSize:Math.max(12,Math.floor(style.fontSize)-1)})}><Icon d="M6 12h12"/></button>
          <output aria-label="当前字号">{Math.round(style.fontSize)}</output>
          <button aria-label="增大字号" title="增大字号" disabled={style.fontSize>=64} onClick={()=>change({fontSize:Math.min(64,Math.ceil(style.fontSize)+1)})}><Icon d="M6 12h12M12 6v12"/></button>
          {[16,20,28,36].map(n=><button key={n} aria-label={n+' 号字'} title={n+' 号字'} aria-pressed={style.fontSize===n} onClick={()=>change({fontSize:n})}>{n}</button>)}
        </div>
      </div>
      <div className="nm-type-group nm-type-paragraph" role="group" aria-label="文字颜色和对齐">
        <div className="nm-type-row nm-type-colors">{colors.map(([label,value])=>
          <button key={value} aria-label={label} title={label} aria-pressed={style.color.toLowerCase()===value} onClick={()=>change({color:value})}><span style={{backgroundColor:value}}/></button>)}</div>
        <div className="nm-type-row">{alignment.map(([align,label])=>
          <button key={align} title={label} aria-label={label} aria-pressed={style.textAlign===align} onClick={()=>change({textAlign:align})}>
            <Icon d={'M3 5h18M3 14h18'+(align==='left'?'M3 9.5h11M3 18.5h12':align==='center'?'M6 9.5h12M6 18.5h12':'M10 9.5h11M9 18.5h12')}/>
          </button>)}</div>
      </div>
      <div className="nm-type-group nm-type-rich" role="group" aria-label="选区格式">
        <div className="nm-type-row">{actions.slice(0,4).map(([key,label,d])=>
          <button key={key} title={label} aria-label={label} aria-pressed={key==='rule'?undefined:(active?.includes(key) ?? false)} onClick={()=>command(key)}><Icon d={d} weight={key==='bold'?2.8:1.8}/></button>)}</div>
        <div className="nm-type-row">{actions.slice(4).map(([key,label,d])=>
          <button key={key} title={label} aria-label={label} aria-pressed={key==='todo'?undefined:(active?.includes(key) ?? false)} onClick={()=>command(key)}><Icon d={d}/>{key==='bullet'?'列表':key==='number'?'编号':'待办'}</button>)}</div>
      </div>
  </section>, document.body);
}
