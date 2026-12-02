import { MapFile, MapNode, isGroup } from './types';

export const FILE_EXTENSION = 'amap';

export function serialize(file: MapFile): string {
  return JSON.stringify(file, null, 2);
}

/** Parse and validate an .amap file. Throws an Error with a readable message. */
export function parseMapFile(text: string): MapFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This file is not a valid argument map (it is not JSON).');
  }
  const f = data as Partial<MapFile>;
  if (!f || f.format !== 'argument-mapper' || !Array.isArray(f.nodes)) {
    throw new Error('This file is not an Argument Mapper map.');
  }
  if (typeof f.version !== 'number' || f.version > 1) {
    throw new Error('This map was saved by a newer version of Argument Mapper.');
  }
  const ids = new Set<string>();
  const nodes: MapNode[] = [];
  for (const raw of f.nodes as MapNode[]) {
    if (!raw || typeof raw.id !== 'string' || ids.has(raw.id)) continue;
    if (!['claim', 'reason', 'objection', 'sticky'].includes(raw.kind)) continue;
    ids.add(raw.id);
    nodes.push({ ...raw, text: typeof raw.text === 'string' ? raw.text : '', order: Number(raw.order) || 0 });
  }
  // Drop nodes whose parent is missing; turn orphaned claims into roots.
  for (const n of nodes) {
    if (n.parent !== null && !ids.has(n.parent)) {
      if (n.kind === 'claim' || n.kind === 'sticky') {
        n.parent = null;
        n.x = n.x ?? 0;
        n.y = n.y ?? 0;
      }
    }
  }
  return {
    format: 'argument-mapper',
    version: 1,
    title: typeof f.title === 'string' ? f.title : 'Untitled argument',
    // An unlinked group of co-premises is a root too, as long as it still holds a premise.
    nodes: nodes.filter((n) => n.parent === null
      ? n.kind === 'claim' || n.kind === 'sticky' || (isGroup(n) && nodes.some((c) => c.parent === n.id && c.kind === 'claim'))
      : ids.has(n.parent) && n.kind !== 'sticky'),
    connections: Array.isArray(f.connections)
      ? f.connections.filter((c) => c && typeof c.id === 'string' && ids.has(c.from) && ids.has(c.to))
      : [],
    theme: f.theme && typeof f.theme === 'object' ? f.theme : undefined,
    comments: Array.isArray(f.comments)
      ? f.comments.filter((c) => c && typeof c.id === 'string' && typeof c.text === 'string' && ids.has(c.node))
      : [],
    reactions: Array.isArray(f.reactions)
      ? f.reactions.filter((r) => r && typeof r.emoji === 'string' && typeof r.author === 'string' && ids.has(r.node))
      : [],
    history: Array.isArray(f.history)
      ? f.history.filter((h) => h && typeof h.savedAt === 'string' && Array.isArray(h.nodes)).slice(0, 50)
      : undefined,
    settings: f.settings,
  };
}
