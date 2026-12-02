// One honest count line. Built tiles split into founding tiles (in the atlas but never a desk slot)
// and contributors' tiles (slots the desk board marks merged). Open and slot totals come only from the
// board read; without it the line states the built tiles alone.
export function readBoard(reply) {
  const slug = typeof reply?.project === 'string' ? reply.project : reply?.project?.slug;
  if (slug !== undefined && slug !== 'tile-atlas') return null;
  if (!Array.isArray(reply?.items)) return null;
  const items = reply.items.filter(item => typeof item?.item_id === 'string' && typeof item.state === 'string');
  if (!items.length) return null;
  const ids = new Set(items.map(item => item.item_id));
  const merged = items.filter(item => item.state === 'merged').length;
  const open = new Set(items.filter(item => item.state === 'open').map(item => item.item_id));
  const done = new Set(items.filter(item => item.state === 'merged').map(item => item.item_id));
  return {ids, merged, open, done, total: items.length};
}

export function countParts(tiles, board) {
  const built = tiles.length;
  if (!board) return {built, founding: null, contributed: null, open: null, total: null};
  const founding = tiles.filter(tile => !board.ids.has(tile.id)).length;
  return {built: founding + board.merged, founding, contributed: board.merged, open: board.open.size, total: board.total};
}

export function countLine(tiles, board) {
  const parts = countParts(tiles, board);
  const noun = n => n === 1 ? ' tile built' : ' tiles built';
  if (parts.founding === null) return parts.built + noun(parts.built);
  return parts.built + noun(parts.built) + ': ' + parts.founding + ' founding, ' + parts.contributed +
    ' by contributors · ' + parts.open + ' open of ' + parts.total + (parts.total === 1 ? ' slot' : ' slots');
}
