// Dresses the person, does the hair and gives them something to do, all from the catalogues.
import {groom} from './groom.js';
import {move} from './moves.js';
import {dress} from './outfit.js';
import {paint} from './paint.js';

/** {hair, strands, stubble, wear, animation} for the person `who` (from compose.js). */
export function cast(shelf, facts, who, draw, notes) {
  return {
    ...groom(shelf, facts, who, draw, notes), wear: paint(shelf, dress(shelf, facts, who, draw, notes), draw, notes), animation: move(shelf, facts, who, draw, notes)
  };
}
