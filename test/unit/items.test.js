import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import test from 'node:test';
import {SHAPES} from '../../src/engine/prop-shapes.js';

const read = path => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'));
const verdicts = readdirSync(new URL('../../docs/items/', import.meta.url)).filter(f => f.endsWith('.json')).flatMap(file => read(`docs/items/${file}`).map(v => ({...v, file})));
const built = {object: Object.keys(SHAPES), ...Object.fromEntries(['wear', 'hair', 'anim'].map(kind => [kind, read(`public/data/${kind}/index.json`).map(i => i.id)]))};
const line = ({kind, id, file}) => `${kind} ${id} (${file})`;

test('every item that can be chosen was looked at and has exactly one verdict', () => {
  for (const [kind, ids] of Object.entries(built)) {
    const count = Map.groupBy(verdicts.filter(v => v.kind === kind), v => v.id);
    assert.deepEqual(ids.filter(id => !count.has(id)), [], `${kind} without a verdict`);
    assert.deepEqual([...count].filter(([, list]) => list.length > 1).map(([, list]) => list.map(line).join(', ')), [], `${kind} with several verdicts`);
  }
});

test('a verdict is one of four words with a sentence, about something that exists unless it was removed', () => {
  for (const v of verdicts) {
    assert.ok(built[v.kind], line(v));
    assert.ok(['passed', 'fixed', 'removed', 'flaw'].includes(v.verdict), `${line(v)}: ${v.verdict}`);
    assert.ok(v.seen?.length > 10, `${line(v)} says nothing`);
    assert.equal(built[v.kind].includes(v.id), v.verdict !== 'removed', `${line(v)}: ${v.verdict}`);
  }
});
