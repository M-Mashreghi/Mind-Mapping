// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { connectorStroke } from '../src/model/connector';
import { MapDoc } from '../src/model/doc';

import { buildSvg, readColors } from '../src/export/svg';
import { layoutMap } from '../src/layout/layout';

describe('individual connector styling', () => {
  it('inherits unset attributes and bounds styles from imported maps', () => {
    expect(connectorStroke().strokeWidth).toBeUndefined();
    expect(connectorStroke({width:70,opacity:-1,color:'red'})).toMatchObject({strokeWidth:12,opacity:0.1,stroke:undefined});
    expect(connectorStroke({pattern:'solid'}).strokeDasharray).toBe('none');
    expect(connectorStroke({pattern:'dashed'}).strokeDasharray).toBe('7 5');
    expect(connectorStroke({width:5,pattern:'dotted'})).toMatchObject({strokeLinecap:'round',strokeDasharray:'0.1 10'});
  });
  it('exports the chosen stroke only on its stem, bracket and explicitly styled link', async () => {
    const doc = new MapDoc();
    const root = doc.addRoot('Conclusion');
    const reason = doc.addGroup(root,'reason','First')!;
    const objection = doc.addGroup(root,'objection','Second')!;
    const style = {color:'#345678',width:4,opacity:0.6,pattern:'dotted' as const};
    doc.update(reason.groupId,{connector:style});
    doc.addConnection(reason.premiseId,objection.premiseId,style);
    const nodes = doc.all();
    const {svg} = await buildSvg({nodes,layout:layoutMap(nodes,()=>({w:150,h:60})),theme:doc.theme,
      connections:doc.allConnections(),title:'Style',labels:new Map(),colors:readColors(document.body)});
    const xml = new DOMParser().parseFromString(svg,'image/svg+xml');
    expect(xml.querySelectorAll('path[stroke="#345678"][stroke-width="4"][opacity="0.6"][stroke-dasharray="0.1 8"]')).toHaveLength(3);
  });
  it('round trips styled relationships and preserves them when duplicating a subtree', () => {
    const doc = new MapDoc();
    const root = doc.addRoot('Conclusion',0,0);
    const g = doc.addGroup(root,'reason','First')!;
    const second = doc.addPremise(g.groupId,undefined,'Second')!;
    const style = {color:'#345678',width:4,opacity:0.6,pattern:'dotted' as const};
    doc.update(g.groupId,{connector:style});
    doc.addConnection(g.premiseId,second,style);
    const restored = new MapDoc();
    restored.restore(doc.toFile());
    expect(restored.get(g.groupId)?.connector).toEqual(style);
    expect(restored.allConnections()[0].connector).toEqual(style);
    const [copy] = restored.paste(restored.copy([root]),null);
    expect(restored.children(copy)[0].connector).toEqual(style);
    expect(restored.allConnections().map(c=>c.connector)).toEqual([style,style]);
    restored.update(g.groupId,{connector:undefined});
    restored.undo.undo();
    expect(restored.get(g.groupId)?.connector).toEqual(style);
  });
});

describe('line and label toolbar settings', () => {
  it('falls back to each line kind default arrow and bounds label text settings', async () => {
    const { arrowOf, labelLook } = await import('../src/model/connector');
    expect(arrowOf(undefined, 'none')).toBe('none');
    expect(arrowOf({arrow: 'both'}, 'none')).toBe('both');
    expect(arrowOf({arrow: 'sideways' as never}, 'end')).toBe('end');
    expect(labelLook()).toMatchObject({fontSize: 14, fontWeight: 400, fontStyle: 'normal', color: undefined});
    expect(labelLook({label: {size: 500, weight: 900 as never, color: 'blue', italic: true, font: 'serif'}}))
      .toMatchObject({fontSize: 48, fontWeight: 400, fontStyle: 'italic', color: undefined, fontFamily: expect.stringContaining('Merriweather')});
  });
  it('exports arrowheads and styled words on a line', async () => {
    const doc = new MapDoc();
    const root = doc.addRoot('Conclusion');
    const reason = doc.addGroup(root, 'reason', 'First')!;
    doc.setText(reason.groupId, 'Because');
    doc.update(reason.groupId, {connector: {arrow: 'end', color: '#2f9e44', label: {size: 21, weight: 700, color: '#1c7ed6', italic: true}}});
    const nodes = doc.all();
    const {svg} = await buildSvg({nodes, layout: layoutMap(nodes, () => ({w: 150, h: 60})), theme: doc.theme,
      connections: doc.allConnections(), title: 'Arrows', labels: new Map(), colors: readColors(document.body)});
    const xml = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const line = xml.querySelector('path[stroke="#2f9e44"][marker-end]');
    expect(line).not.toBeNull();
    expect(xml.querySelector(`marker${line!.getAttribute('marker-end')!.slice(4, -1)} path`)?.getAttribute('fill')).toBe('#2f9e44');
    const text = [...xml.querySelectorAll('text')].find(t => t.textContent === 'Because')!;
    expect(text.getAttribute('font-size')).toBe('21');
    expect(text.getAttribute('font-weight')).toBe('700');
    expect(text.getAttribute('font-style')).toBe('italic');
    expect(text.getAttribute('fill')).toBe('#1c7ed6');
  });
});
