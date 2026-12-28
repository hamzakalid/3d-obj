// The page of the boss by itself: city.html#boss. It draws no city; it listens to the one that is open in another window of this browser.
import '../ui/css/base.css';
import '../ui/css/panels.css';
import {makePlan} from '../plan/plan.js';
import {MapPaper} from '../ui/map-paint.js';
import {h} from '../ui/parts.js';
import {Settings} from '../ui/settings.js';
import {guessLang, setLang} from '../ui/words.js';
import {Desk} from './keep.js';
import {deskView} from './view.js';
import {w} from './words.js';

export function bossPage() {
  const root = document.documentElement, id = new Settings().lang ?? guessLang(), dark = matchMedia('(prefers-color-scheme: dark)'), hour = () => { root.dataset.hour = dark.matches ? 'night' : 'day'; };
  setLang(id); root.lang = id; root.dir = id === 'ar' ? 'rtl' : 'ltr'; hour(); dark.addEventListener('change', () => { hour(); boss.tell('change'); });
  const boss = new Desk(), view = deskView(boss, {paper: new MapPaper(makePlan(1)), night: () => dark.matches, alone: true, enter: () => { location.hash = ''; }});
  document.querySelector('.waiting')?.remove(); document.getElementById('city').remove(); document.title = `${w('open')} · Anytown`;
  document.body.append(h('main.boss-page', view.node)); view.ready(); addEventListener('resize', () => boss.tell('change'));
  setInterval(view.update, 200);
}
