// Who the boss is and how he looks, who may walk beside him, and what he calls the people he meets. Only words here.
import {CAST, LOOKS} from '../people/cast.js';
import {streetAt} from '../ui/map-view.js';

export const ID = 'saqr', WIFE = 'saqr-wife';
export const NAME = {en: 'Saqr', ar: 'صقر'}, TITLE = {en: 'Big boss of Anytown', ar: 'الزعيم الكبير في أيّ مدينة'};
/** What app/reader.js makes of these words is what he and his wife look like. */
export const LOOK = {text: 'middle eastern man, 45, bald, black beard, muscular, long black coat, black trousers, boots, sunglasses', seed: 21};
export const WIFE_LOOK = {text: 'middle eastern woman, 38, hijab, red long dress, flat shoes', seed: 8};
export const WIFE_NAME = {en: 'Layla', ar: 'ليلى'};

const MEN = [['Omar', 'عمر'], ['Yousef', 'يوسف'], ['Karim', 'كريم'], ['Tariq', 'طارق'], ['Hassan', 'حسن'], ['Leo', 'ليو'], ['Marco', 'ماركو'], ['Sami', 'سامي'], ['Daniel', 'دانيال'], ['Ivan', 'إيفان'], ['Bilal', 'بلال'], ['Peter', 'بيتر'], ['Adam', 'آدم'], ['Rashid', 'راشد'], ['Victor', 'فيكتور'], ['Nabil', 'نبيل'], ['Jamal', 'جمال'], ['Hugo', 'هوغو'], ['Faris', 'فارس'], ['Oscar', 'أوسكار'], ['Majed', 'ماجد'], ['Tom', 'توم'], ['Walid', 'وليد']];
const WOMEN = [['Sara', 'سارة'], ['Nora', 'نورة'], ['Mona', 'منى'], ['Huda', 'هدى'], ['Elena', 'إيلينا'], ['Rana', 'رنا'], ['Clara', 'كلارا'], ['Dina', 'دينا'], ['Lucia', 'لوسيا'], ['Amal', 'أمل'], ['Anna', 'آنا'], ['Salma', 'سلمى'], ['Maya', 'مايا'], ['Rosa', 'روزا'], ['Hala', 'هالة'], ['Grace', 'غريس'], ['Nadia', 'نادية'], ['Julia', 'جوليا'], ['Farah', 'فرح']];
/** The first word that fits says most about somebody. */
const WEAR = [['robe', 'in a long robe', 'بثوب طويل'], ['suit', 'in a suit', 'ببدلة رسمية'], ['work', 'in work clothes', 'بملابس العمل'], ['sport', 'in sports clothes', 'بملابس رياضية'], ['dress', 'in a dress', 'بفستان'], ['hijab', 'with a headscarf', 'بحجاب'], ['hoodie', 'in a hoodie', 'بسترة ذات قلنسوة'], ['coat', 'in a warm top', 'بكنزة'], ['shorts', 'in shorts', 'بسروال قصير'], ['skirt', 'in a skirt', 'بتنورة'], ['shirt', 'in a shirt', 'بقميص']];

/** A passer-by by name and clothes: {name: {en, ar}, what: {en, ar}}. The same one is always called the same. */
export function describe({id, number}) {
  const look = LOOKS[number] ?? {sex: 'male', words: new Set()}, woman = look.sex === 'female', list = woman ? WOMEN : MEN, [en, ar] = list[id * 7 % list.length], [, wears, arabic] = WEAR.find(([w]) => look.words.has(w)) ?? [null, 'in everyday clothes', 'بملابس عادية'];
  const old = Number(/\b([2-7]\d)\b/.exec(CAST[number]?.t ?? '')?.[1] ?? 30) >= 58;
  return {name: {en, ar}, what: {en: `${old ? 'an old ' : 'a '}${woman ? 'woman' : 'man'} ${wears}`, ar: `${woman ? (old ? 'امرأة مسنّة' : 'امرأة') : old ? 'رجل مسنّ' : 'رجل'} ${arabic}`}};
}
/** Coins in somebody's pocket: more in a suit. */
export const purse = ({id, number}) => Math.round((18 + id * 37 % 95) * (LOOKS[number]?.words.has('suit') ? 2.6 : LOOKS[number]?.words.has('robe') ? 1.6 : 1));

/** The place or street at (x, z): {en, ar}. */
export function placeAt({places, streets}, x, z) {
  const place = places.map(p => ({p, far: Math.hypot(p.at[0] - x, p.at[1] - z)})).sort((a, b) => a.far - b.far)[0], s = place.far < 34 ? place.p : streetAt(streets, x, z, 26) ?? (place.far < 90 ? place.p : null);
  return s ? {en: s.name, ar: s.arabic} : {en: 'a quiet corner', ar: 'زاوية هادئة'};
}
export const GOODS = [{en: 'oranges', ar: 'برتقال'}, {en: 'spices', ar: 'توابل'}, {en: 'bread', ar: 'خبز'}, {en: 'lamps', ar: 'مصابيح'}, {en: 'carpets', ar: 'سجاد'}, {en: 'fish', ar: 'سمك'}];
