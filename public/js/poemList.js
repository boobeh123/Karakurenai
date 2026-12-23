import { createInsertShots } from './celArt.js';
import { createChihayaburu } from './chihayaburu.js';
import { getTorifudaText, loadCardFont } from './materials.js';
import { POEMS, READING_LINES } from './poems.js';
import { createSeWoHayami } from './seWoHayami.js';

// The poems in playing order. Each release adds one: write its module, add its card to
// poems.js, list it here, and give it a poemCard, a poemButton and a creditPoem in index.html.
const CREATORS = [createChihayaburu, createSeWoHayami];

// Every character painted on a card
function getCardText() {
  const lowerVerses = POEMS.map((poem) => getTorifudaText(poem.lower));
  return [...lowerVerses, ...Object.values(READING_LINES).flat()].join('');
}

export async function createPoems({ maxAnisotropy }) {
  await loadCardFont(getCardText());
  const inserts = createInsertShots({ maxAnisotropy });
  return CREATORS.map((createPoem) => createPoem({ maxAnisotropy, inserts }));
}
