// Local entry point for the same core check run by the trusted CI stage.
import { join } from 'node:path';
import { checkAgainstBase, HISTORY_SKIPPED_NOTE, loadPublishedReferences, statsSummary } from './tile.mjs';

export async function runTemplateCheck({ text, itemId, root, publication = false }) {
  try {
    // Publication readback (the registry) never consults the published corpus.
    const published = publication ? undefined : await loadPublishedReferences({ requireHistory: false });
    if (published && !published.history) console.log(HISTORY_SKIPPED_NOTE);
    const { stats } = checkAgainstBase({
      text, itemId, existing: join(root, 'tiles'), specs: join(root, 'desk', 'items'), skipId: itemId, publication, published,
    });
    return { stage: 'tile', accepted: true, item_id: itemId, summary: statsSummary(itemId, stats) };
  } catch (error) {
    return { stage: 'tile', accepted: false, item_id: itemId, reason: error.message };
  }
}
