// @vitest-environment jsdom
import {expect,it} from 'vitest';
import * as Y from 'yjs';
import {Editor} from '../src/editor';
import {approxMeasure} from '../src/layout/measure';
import {MapDoc} from '../src/model/doc';
import {layoutMap} from '../src/layout/layout';

/** A desktop editor and a phone's copy of the map, kept in step as collaboration does. */
function pair(){
  const e=new Editor(approxMeasure),phone=new MapDoc();
  Y.applyUpdate(phone.ydoc,Y.encodeStateAsUpdate(e.doc.ydoc));
  e.doc.ydoc.on('update',(u:Uint8Array,origin:unknown)=>{if(origin!=='remote')Y.applyUpdate(phone.ydoc,u,'remote');});
  phone.ydoc.on('update',(u:Uint8Array,origin:unknown)=>{if(origin!=='remote')Y.applyUpdate(e.doc.ydoc,u,'remote');});
  return {e,phone};
}
const kids=(d:MapDoc,id:string)=>d.children(id).map(n=>n.id);

it('keeps unlinked co-premise groups, resized boxes and side drops in sync both ways',()=>{
  const {e,phone}=pair();
  const root=e.doc.addRoot('Claim');
  const {groupId,premiseId}=e.doc.addGroup(root,'reason','A')!;
  const b=e.doc.addPremise(groupId,undefined,'B')!,c=e.doc.addPremise(groupId,undefined,'C')!;
  e.drop([premiseId,b],null,0,200,true);
  const floating=e.doc.get(premiseId)!.parent!;
  expect(phone.get(floating)).toMatchObject({parent:null,kind:'reason'});
  expect(kids(phone,floating)).toEqual([premiseId,b]);
  expect(layoutMap(phone.all(),approxMeasure).boxes.has(floating)).toBe(true);

  e.resizeClaim(c,{w:300,h:80});
  expect(phone.get(c)).toMatchObject({w:300,h:80});
  expect(layoutMap(phone.all(),approxMeasure).boxes.get(c)).toMatchObject({w:300,h:80});

  e.placeBeside([premiseId],c,'before');
  expect(kids(phone,groupId)).toEqual([premiseId,c]);

  // And the phone's edits reach the desktop.
  phone.resizeClaim(premiseId,{w:200,h:60});
  phone.move(b,root);
  expect(e.doc.get(premiseId)).toMatchObject({w:200,h:60});
  expect(e.layout.boxes.get(premiseId)).toMatchObject({w:200,h:60});
  expect(e.doc.get(e.doc.get(b)!.parent!)?.parent).toBe(root);
  expect(e.doc.has(floating)).toBe(false);
});
