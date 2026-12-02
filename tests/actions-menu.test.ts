// @vitest-environment jsdom
import {expect,it} from 'vitest';
import {Editor} from '../src/editor';
import {approxMeasure} from '../src/layout/measure';
import {cmd,nodeContextMenu,stickyContextMenu} from '../src/commands';

it('words the Actions menu with verbs and keeps the shortcuts',()=>{
  expect(nodeContextMenu.slice(0,5)).toEqual(['insert.reason','insert.objection','insert.child','insert.sibling','insert.parent']);
  expect(cmd('insert.reason')).toMatchObject({action:'Add reason',shortcut:'Alt+S'});
  expect(cmd('edit.detach')?.shortcut).toBe('D');
  expect(stickyContextMenu).not.toContain('insert.reason');
});
it('draws an arrow from the selected box to the next box chosen, and can be cancelled',()=>{
  const e=new Editor(approxMeasure),a=e.doc.addRoot('A'),b=e.doc.addRoot('B',300,0);
  e.select([a]);e.startConnecting();expect(e.connecting).toBe(true);
  e.stopConnecting();expect(e.connecting).toBe(false);
  e.startConnecting();e.stopConnecting();e.connectTo(b);
  expect(e.doc.allConnections()).toMatchObject([{from:a,to:b}]);
});

it('drops a box on the edge of a premise to make it a co-premise beside it',()=>{
  const e=new Editor(approxMeasure),root=e.doc.addRoot('Claim');
  const {groupId,premiseId}=e.doc.addGroup(root,'reason','A')!;
  const b=e.doc.addPremise(groupId,undefined,'B')!;
  const loose=e.doc.addRoot('Loose',400,300);
  expect(e.besideSide([loose],premiseId,0.5)).toBeUndefined();
  expect(e.besideSide([loose],premiseId,0.1)).toBe('before');
  expect(e.besideSide([loose],root,0.9)).toBeUndefined();
  e.placeBeside([loose],premiseId,'after');
  expect(e.doc.children(groupId).map(n=>n.id)).toEqual([premiseId,loose,b]);
  e.placeBeside([b],premiseId,'before');
  expect(e.doc.children(groupId).map(n=>n.id)).toEqual([b,premiseId,loose]);
  e.undo();expect(e.doc.children(groupId).map(n=>n.id)).toEqual([premiseId,loose,b]);
});

it('resizes a claim box and fits it to its text again',()=>{
  const e=new Editor(approxMeasure),root=e.doc.addRoot('A claim with a few words in it');
  const before=e.layout.boxes.get(root)!;
  e.resizeClaim(root,{w:400,h:90});
  expect(e.layout.boxes.get(root)).toMatchObject({w:400,h:90});
  e.resizeClaim(root,{w:10,h:10});
  expect(e.doc.get(root)).toMatchObject({w:80,h:36});
  e.select([root]);e.resetSize();
  expect(e.layout.boxes.get(root)!.w).toBe(before.w);
  e.undo();expect(e.doc.get(root)?.w).toBe(80);
});
