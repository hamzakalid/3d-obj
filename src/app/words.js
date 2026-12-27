// The description box, and what was understood from it.
import {h, icon} from './dom.js';

export const EXAMPLES = [
  'Asia, black, ugly',
  'tall old man, white beard, angry',
  'muscular woman, red hair, dancing',
  'heavy man in a suit, laughing',
  'woman in a hijab, waving',
  'short, freckles, green coat, walking'
];

export function wordsView({create, vary, choose, examples = EXAMPLES}) {
  const input = h('textarea', {
    id: 'description', rows: 1, dir: 'auto', maxLength: 400, spellcheck: false, autocapitalize: 'off', enterKeyHint: 'go', 'aria-describedby': 'description-hint',
    oninput: () => grow(),
    ontransitionend: () => grow(), // the letters change width with the person
    onkeydown: e => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); create(input.value); }
    }
  });
  const grow = () => {
    input.classList.toggle('long', input.value.length > 48);
    input.style.height = 'auto';
    input.style.height = `${input.scrollHeight}px`;
  };
  const make = h('button.button.primary', {type: 'submit'}, 'Create');
  const again = h('button.button', {type: 'button', onclick: () => vary()}, icon('dice'), 'Make a variation');
  const form = h('form.prompt', {onsubmit: e => { e.preventDefault(); create(input.value); }},
    h('label', {htmlFor: 'description'}, 'Describe a person'),
    h('div.box', input),
    h('p.hint', {id: 'description-hint'}, 'A few words are enough: looks, age, build, clothes, mood, what they are doing.'),
    h('div.row', make, again));

  const gloss = h('ul.gloss'), notes = h('div.notes', {role: 'status'});
  const understood = h('section.understood', {hidden: true, 'aria-labelledby': 'understood-title'},
    h('h2', {id: 'understood-title'}, 'What your words mean here'), gloss, notes);
  const ideas = h('details.ideas', {open: true}, h('summary', 'Try one of these'),
    h('ul', examples.map(text => h('li', h('button', {type: 'button', onclick: () => { fill(text); create(text); }}, text)))));

  function fill(text) {
    if (input.value !== text) input.value = text;
    grow();
  }

  function row(chip) {
    const off = chip.chosen === 'off', title = chip.text;
    const drop = h('button.icon-button', {
      type: 'button', title: off ? `Use “${title}” again` : `Ignore “${title}”`, 'aria-label': off ? `Use “${title}” again` : `Ignore “${title}”`,
      onclick: () => choose(chip.id, off ? null : 'off')
    }, icon(off ? 'undo' : 'close'));
    let meaning;
    if (chip.options.length > 1 && !off) {
      meaning = h('fieldset.readings', h('legend.sr', `What “${title}” means`), chip.options.map((option, i) =>
        h('label.choice', h('input', {type: 'radio', name: `chip-${chip.id}`, checked: i === chip.chosen, onchange: () => choose(chip.id, i)}), h('span', option.label))));
    } else meaning = h('span.meaning', off ? 'Not used' : chip.label);
    return h(off ? 'li.off' : 'li', {'data-chip': chip.id}, h('span.word', {dir: 'auto'}, title), meaning, drop);
  }

  const node = h('div.words', form, understood, ideas);
  return {
    node, input, fill, grow,
    sync({text, chips, notes: list}) {
      fill(text);
      // Rebuilding the rows must not drop the keyboard focus of the one just used.
      const at = document.activeElement?.closest?.('[data-chip]')?.dataset.chip;
      const kind = document.activeElement?.type;
      gloss.replaceChildren(...chips.map(row));
      if (at) {
        const li = [...gloss.children].find(c => c.dataset.chip === at);
        (li?.querySelector(kind === 'radio' ? 'input:checked' : 'button') ?? li?.querySelector('button'))?.focus();
      }
      notes.replaceChildren(...list.map(n => h('p', {'data-level': n.level}, n.text)));
      understood.hidden = !chips.length && !list.length;
      node.classList.toggle('known', !understood.hidden);
      gloss.hidden = !chips.length;
      ideas.open = !text.trim();
    }
  };
}
