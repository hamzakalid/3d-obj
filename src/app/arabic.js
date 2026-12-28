// The words panel in Arabic, for people who write in Arabic. What the reader found out is named in English
// ("Hair: black"); here the first part of that gets its Arabic name, and the word itself stands beside it.
export const ENGLISH = {
  ask: 'Describe a person', go: 'Show me six', read: 'How your words were read', six: 'Same words, six people', more: 'Six more', person: 'Person',
  drop: word => `Leave out “${word}”`, use: word => `Use “${word}” again`, off: 'Left out', means: word => `What “${word}” means`, hint: 'tall old man, white beard'
};
export const ARABIC = {
  ask: 'صف شخصًا', go: 'أرني ستة أشخاص', read: 'كيف فهمنا كلماتك', six: 'الكلمات نفسها، ستة أشخاص', more: 'ستة آخرون', person: 'الشخص',
  drop: word => `اترك «${word}»`, use: word => `استعمل «${word}» من جديد`, off: 'متروكة', means: word => `معنى «${word}»`, hint: 'رجل عجوز، لحية بيضاء'
};

const TITLES = {
  Ancestry: 'الأصل', Skin: 'البشرة', Hair: 'الشعر', Eyes: 'العيون', Clothes: 'الملابس', Height: 'الطول', Age: 'العمر', Gender: 'الجنس', Person: 'الشخص', Build: 'البنية', Weight: 'الوزن',
  Looks: 'المظهر', Beard: 'اللحية', Moustache: 'الشارب', 'Facial hair': 'شعر الوجه', Eyebrows: 'الحواجب', Eyelashes: 'الرموش', Lips: 'الشفاه', 'Make-up': 'المكياج', Mood: 'المزاج', Action: 'الحركة',
  Outfit: 'اللباس', Style: 'الأسلوب', Wearing: 'يلبس', Shoes: 'الأحذية'
};
const KINDS = {
  ancestry: 'الأصل', skin: 'البشرة', hair: 'الشعر', eyes: 'العيون', clothes: 'الملابس', height: 'الطول', age: 'العمر', gender: 'الجنس', build: 'البنية', looks: 'المظهر', beard: 'اللحية', brows: 'الحواجب',
  makeup: 'المكياج', mood: 'المزاج', action: 'الحركة', role: 'اللباس', style: 'الأسلوب'
};
/** The Arabic name of a reading {label, kind}. */
export const titleOf = ({label, kind}) => TITLES[label.split(': ')[0]] ?? KINDS[kind] ?? label;

const NOTES = [
  [/^Not understood: (.*)\.$/, 'لم نفهم: $1.'], [/^Not possible yet: (.*)\.$/, 'غير متاح بعد: $1.'], [/^Read (.*)\.$/, (_, list) => `قرأنا ${list.replaceAll(' as ', ' على أنها ')}.`],
  [/^People here always wear clothes/, 'الناس هنا يلبسون ثيابًا دائمًا.'], [/^One person at a time, so/, 'شخص واحد في كل مرة.'], [/^Everyone here is an adult/, 'كل الناس هنا بالغون (18 سنة فأكثر).'],
  [/^The oldest age/, 'أكبر عمر هو 90.'], [/^Heights go/, 'الطول من 140 إلى 210 سم.'], [/^There are no words/, 'لا كلمات هنا، فقد يكون أي شخص.'], [/^Everyone here is made up/, 'كل الناس هنا من الخيال، فتركنا الاسم. صف الشكل بدلًا منه.']
];
/** A remark of the reader in Arabic, or null when there is none for it. */
export function noteInArabic(text) {
  const [from, to] = NOTES.find(([pattern]) => pattern.test(text)) ?? [];
  return from ? text.match(from)[0].replace(from, to).replaceAll('“', '«').replaceAll('”', '»') + '' : null;
}
