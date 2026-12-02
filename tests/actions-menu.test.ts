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
