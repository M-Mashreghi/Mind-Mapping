import { useSyncExternalStore } from 'react';
import { Editor, View } from '../editor';

/** Redraw this component as the map is panned and zoomed. Everything else stays as it is. */
export function useView(editor: Editor): View {
  return useSyncExternalStore(editor.subscribeView, editor.getView);
}

/** Only the zoom, for parts that keep their size on screen but move with the map. */
export function useZoom(editor: Editor): number {
  return useSyncExternalStore(editor.subscribeView, () => editor.view.zoom);
}
