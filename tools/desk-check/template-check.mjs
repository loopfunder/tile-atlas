// Local entry point for the same core check run by the trusted CI stage.
import { join } from 'node:path';
import { checkAgainstBase, statsSummary } from './tile.mjs';

export function runTemplateCheck({ text, itemId, root, publication = false }) {
  try {
    const { stats } = checkAgainstBase({
      text, itemId, existing: join(root, 'tiles'), specs: join(root, 'desk', 'items'), skipId: itemId, publication,
    });
    return { stage: 'tile', accepted: true, item_id: itemId, summary: statsSummary(itemId, stats) };
  } catch (error) {
    return { stage: 'tile', accepted: false, item_id: itemId, reason: error.message };
  }
}
