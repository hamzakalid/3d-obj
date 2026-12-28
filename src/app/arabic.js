// The words panel in Arabic, for people who write in Arabic. What the reader found out is named in English
// ("Hair: black"); here the first part of that gets its Arabic name, and the word itself stands beside it.
export const ENGLISH = {
  ask: 'Describe a person', go: 'Show me six', read: 'How your words were read', six: 'Same words, six people', more: 'Six more', person: 'Person', photo: 'Use a photo', outfits: 'Same person, six outfits',
  drop: word => `Leave out “${word}”`, use: word => `Use “${word}” again`, off: 'Left out', means: word => `What “${word}” means`, hint: 'tall old man, white beard'
};
export const ARABIC = {
  ask: 'صف شخصًا', go: 'أرني ستة أشخاص', read: 'كيف فهمنا كلماتك', six: 'الكلمات نفسها، ستة أشخاص', more: 'ستة آخرون', person: 'الشخص', photo: 'من صورة', outfits: 'الشخص نفسه، ستة أزياء',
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
  [/^Only the first (\d+) characters.*/, 'قرأنا أول $1 حرف فقط.'], [/^There are no words.*/, 'لا كلمات هنا، فقد يكون أي شخص.'], [/^Nothing here says.*/, 'لا شيء هنا يصف الشكل، فقد يكون أي شخص.'],
  [/^A word here can hurt.*/, 'في الوصف كلمة قد تجرح الناس، فتركناها. صف الشكل بدلًا منها.'], [/^Everyone here is made up.*/, 'كل الناس هنا من الخيال، فتركنا الاسم. صف الشكل بدلًا منه.'],
  [/^Clothes here have no brand names, so (.*) was.*/, 'الملابس هنا بلا أسماء ماركات، فتركنا $1.'], [/^(“.*”): that cannot be seen.*/, '$1: هذا لا يُرى، فلم يتغير شيء.'],
  [/^(“.*”) says nothing about looks.*/, '$1: هذا لا يصف الشكل. اذكر الملابس بدلًا منه، مثل حجاب أو عمامة أو ثوب أو بدلة.'],
  [/^People here always wear clothes.*/, 'الناس هنا يلبسون ثيابًا دائمًا.'], [/^One person at a time, so.*/, 'شخص واحد في كل مرة.'], [/^One person at a time: (.*) disagree, so (.*) was.*/, 'شخص واحد في كل مرة: $1 لا تجتمع، فأخذنا $2.'],
  [/^(“.*”) do not go together.*/, '$1 لا تجتمع، فأخذنا الأخيرة.'],
  [/^Everyone here is an adult.*/, 'كل الناس هنا بالغون (18 سنة فأكثر).'], [/^The oldest age.*/, 'أكبر عمر هو 90.'], [/^Heights go.*/, 'الطول من 140 إلى 210 سم.'], [/^At (\d+) cm, weights go from (\d+) to (\d+) kg\.$/, 'مع طول $1 سم يكون الوزن من $2 إلى $3 كغ.'],
  [/^(“.*”) people have many origins.*/, '$1: الأصول هناك كثيرة، فاخترنا واحدًا. أضف كلمة مثل «أسود» أو «آسيوي» لتختار.'], [/^(“.*”) faces are blended.*/, 'وجوه $1 مزيج من مجموعات أخرى، فهذا الوجه تقريبي.'],
  [/^Both eyes have the same colour, so (.*) was.*/, 'للعينين لون واحد، فأخذنا $1.'], [/^Eyes can be .*/, 'العيون هنا بنية أو عسلية أو كهرمانية أو خضراء أو زرقاء أو رمادية فقط.'],
  [/^There is no (“.*”) hairstyle yet, so this is the nearest: (.*)\.$/, 'لا توجد تسريحة $1 بعد، وهذه أقرب واحدة: $2.'], [/^There is no beard.*/, 'لا توجد لحية هنا بعد.'], [/^There is no moustache.*/, 'لا يوجد شارب هنا بعد.'],
  [/^(“.*”) is not in the wardrobe yet, so this is the nearest: (.*)\.$/, 'لا يوجد $1 في الخزانة بعد، وهذا أقرب شيء: $2.'], [/^(“.*”) is not in the wardrobe yet\.$/, 'لا يوجد $1 في الخزانة بعد.'],
  [/^Something this person wore.*/, 'شيء مما كان يلبسه هذا الشخص لم يعد في الخزانة.'], [/^There are no traditional (.*) clothes.*/, 'لا توجد ملابس تقليدية في الخزانة بعد لهذا: $1.'], [/^There is no (.*) outfit in.*/, 'لا يوجد لباس «$1» كامل في الخزانة بعد، فجمعناه من ملابس أخرى.'],
  [/^Only one thing fits on the head, so (.*) was.*/, 'لا يتسع الرأس إلا لشيء واحد، فتركنا $1.'], [/^(“.*”) was left out: it cannot be worn.*/, 'تركنا $1: لا يمكن لبسه مع الباقي.'], [/^One outfit at a time: this is the one for (.*)\.$/, 'لباس واحد في كل مرة: هذا لباس $1.'],
  [/^The colour of (“.*”) cannot be changed\.$/, 'لا يمكن تغيير لون $1.'], [/^One movement at a time: this is (.*)\.$/, 'حركة واحدة في كل مرة: هذه $1.'], [/^There is no (“.*”) movement yet.*/, 'لا توجد حركة $1 بعد، فالشخص واقف.']
];
/** A remark of the reader (src/parse) in Arabic, or null when there is none for it. */
export function noteInArabic(text) {
  const [from, to] = NOTES.find(([pattern]) => pattern.test(text)) ?? [];
  if (!from) return null;
  return text.replace(from, to).replace(/” and (\d+) more/, '” و$1 غيرها').replaceAll('” and “', '” و“').replaceAll('”, “', '”، “').replaceAll('“', '«').replaceAll('”', '»');
}
