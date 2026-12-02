// @vitest-environment jsdom
import {expect,it} from 'vitest';
import {Editor} from '../src/editor';
import {approxMeasure} from '../src/layout/measure';

it('finds a co-premise spot in the empty space just beside a premise',()=>{
  const e=new Editor(approxMeasure),root=e.doc.addRoot('Claim');
  const {groupId,premiseId}=e.doc.addGroup(root,'reason','A')!;
  const loose=e.doc.addRoot('Loose',600,400);
  const b=e.layout.boxes.get(premiseId)!,none=new Set<string>([loose]);
  expect(e.besideTarget([loose],b.x+b.w+40,b.y+b.h/2,none)).toEqual({id:premiseId,side:'after'});
  expect(e.besideTarget([loose],b.x-40,b.y+b.h/2,none)).toEqual({id:premiseId,side:'before'});
  expect(e.besideTarget([loose],b.x+b.w/2,b.y+b.h/2,none)).toBeUndefined();
  expect(e.besideTarget([loose],b.x+b.w+40,b.y+b.h+200,none)).toBeUndefined();
  e.placeBeside([loose],premiseId,'after');
  expect(e.doc.children(groupId).map(n=>n.id)).toEqual([premiseId,loose]);
});
