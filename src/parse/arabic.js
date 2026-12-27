// Everyday Arabic words, listed under the English phrase each one stands for.
// Arabic adjectives show the sex of the person they describe: - masculine, + feminine.
const TABLE = `
man: رجل, رجال, ذكر, راجل, زلمه
woman: امراه, مراه, نساء, انثي, بنت, ست, سيده, حرمه
boy: ولد, صبي
girl: فتاه
person: شخص, انسان
grandfather: جد, رجل عجوز, رجل كبير, رجل مسن
grandmother: جده, امراه عجوز, امراه كبيره, امراه مسنه
old: عجوز, كبير-, كبيره+, مسن-, مسنه+, كبير السن-, كبيره السن+, كبير بالسن-, كبيره بالسن+, عجوزه+
young: شاب-, شابه+, صغير-, صغيره+, صغير السن-, صغيره السن+
teenager: مراهق-, مراهقه+
child: طفل-, طفله+, اطفال
years: سنه, سنوات, عام, سنين
black: اسود, سوداء, سودا
white: ابيض, بيضاء, بيضا
red: احمر, حمراء, حمرا
blue: ازرق, زرقاء, زرقا
green: اخضر, خضراء, خضرا
yellow: اصفر, صفراء, صفرا
brown: بني, بنيه
grey: رمادي, رماديه, رصاصي
orange: برتقالي, برتقاليه
pink: وردي, ورديه, زهري
purple: بنفسجي, بنفسجيه
beige: بيج
gold: ذهبي, ذهبيه
silver: فضي, فضيه
navy: كحلي
honey: عسلي, عسليه
blonde: اشقر, شقراء, شقرا
turquoise: فيروزي
dark: غامق, غامقه, داكن, داكنه
light: فاتح, فاتحه
swarthy: اسمر-, سمراء+, سمرا+, اسمراني-
wheat: حنطي, حنطيه, قمحي, قمحيه
skin: بشره, جلد
hair: شعر
eyes: عيون, عين, عينين, عينان
eyebrows: حواجب
beard: لحيه, ذقن, دقن, ملتحي-
moustache: شارب, شنب, شوارب
clothes: ملابس, ثياب, لبس, هدوم
lipstick: روج, احمر شفاه
make up: مكياج, ميك اب
freckles: نمش
wrinkles: تجاعيد
tall: طويل-, طويله+
short: قصير-, قصيره+
fat: سمين-, سمينه+, بدين-, بدينه+, تخين-, تخينه+
thin: نحيف-, نحيفه+, نحيل-, نحيله+, رفيع-, رفيعه+, ضعيف-, ضعيفه+
slim: رشيق-, رشيقه+
muscular: عضلي-, مفتول العضلات-, قوي-, قويه+
ugly: قبيح-, قبيحه+, بشع-, بشعه+, وحش-, وحشه+
beautiful: جميل-, جميله+, وسيم-, وسيمه+, حلو-, حلوه+, حسناء+
curly: مجعد, مجعده, كيرلي
wavy: مموج, مموجه
straight: ناعم, ناعمه, املس
bald: اصلع-, صلعاء+, اقرع-
braids: ضفاير
ponytail: ذيل حصان
thobe: ثوب, دشداشه, جلابيه, كندوره, جلباب
abaya: عبايه, عباءه, عبايا
hijab: حجاب, طرحه, شيله, محجبه+
niqab: نقاب
keffiyeh: غتره, شماغ, كوفيه, عقال
turban: عمامه
bisht: بشت
shirt: قميص
t shirt: تيشيرت, تي شيرت, بلوزه, فانيله
trousers: بنطلون, بنطال, سروال
jeans: جينز
shorts: شورت
dress: فستان
skirt: تنوره, جيبه
jacket: جاكيت, جاكيته, ستره
coat: معطف, بالطو
suit: بدله, طقم
shoes: حذاء, جزمه, احذيه, كندره
sneakers: كوتش, سنيكرز
boots: بوت
sandals: صندل, نعال, شبشب
glasses: نظاره, نظارات
sunglasses: نظاره شمسيه, نظارات شمسيه
hat: قبعه, برنيطه
cap: كاب, طاقيه
scarf: وشاح, سكارف
tie: ربطه عنق, كرافته
doctor: طبيب-, دكتور-, طبيبه+, دكتوره+
nurse: ممرض-, ممرضه+
police officer: شرطي-, شرطه, شرطيه+
soldier: جندي-, عسكري-
chef: طباخ-, شيف, طباخه+
engineer: مهندس-, مهندسه+
teacher: معلم-, مدرس-, استاذ-, معلمه+, مدرسه+
businessman: رجل اعمال
king: ملك
queen: ملكه
sheikh: شيخ
farmer: فلاح-, مزارع-
asian: اسيا, اسيوي-, اسيويه+
african: افريقيا, افريقي-, افريقيه+
european: اوروبا, اوروبي-, اوروبيه+, اوربي-, اوربيه+
arab: عرب, عربي-, عربيه+
middle eastern: الشرق الاوسط, شرق اوسطي-
south asian: جنوب اسيا
american: امريكا, امريكي-, امريكيه+
egyptian: مصر, مصري-, مصريه+
saudi: سعودي-, سعوديه+, السعوديه
iraqi: العراق, عراقي-, عراقيه+
syrian: سوريا, سوري-, سوريه+
lebanese: لبنان, لبناني-, لبنانيه+
moroccan: المغرب, مغربي-, مغربيه+
sudanese: السودان, سوداني-, سودانيه+
emirati: الامارات, اماراتي-, اماراتيه+
kuwaiti: الكويت, كويتي-, كويتيه+
yemeni: اليمن, يمني-, يمنيه+
palestinian: فلسطين, فلسطيني-, فلسطينيه+
jordanian: الاردن, اردني-, اردنيه+
turkish: تركيا, تركي-, تركيه+
iranian: ايران, ايراني-, ايرانيه+
indian: الهند, هندي-, هنديه+
pakistani: باكستان, باكستاني-, باكستانيه+
chinese: الصين, صيني-, صينيه+
japanese: اليابان, ياباني-, يابانيه+
korean: كوريا, كوري-, كوريه+
happy: سعيد-, سعيده+, فرحان-, فرحانه+, مبسوط-, مبسوطه+
smiling: مبتسم-, مبتسمه+
sad: حزين-, حزينه+, زعلان-, زعلانه+
angry: غاضب-, غاضبه+, معصب-, معصبه+, عصبي-, عصبيه+
surprised: متفاجي-, متفاجيه+, مندهش-, مندهشه+
scared: خايف-, خايفه+
tired: تعبان-, تعبانه+, متعب-, متعبه+
walking: يمشي-, تمشي+, ماشي-
running: يركض-, يجري-, تركض+, تجري+
dancing: يرقص-, ترقص+, رقص
sitting: جالس-, جالسه+, يجلس-, تجلس+, قاعد-, قاعده+
standing: واقف-, واقفه+
waving: يلوح-, تلوح+
talking: يتكلم-, تتكلم+, يتحدث-, تتحدث+
sleeping: نايم-, نايمه+
laughing: يضحك-, تضحك+
very: جدا, كثير, اوي
a bit: قليلا, شويه, شوي
not: ليس, ليست, غير, مش, مو
without: بدون, بلا, من غير
with: مع, لديه, لديها, عنده, عندها, ذو, ذات, له, لها
wearing: يرتدي-, ترتدي+, يلبس-, تلبس+, لابس-, لابسه+, مرتدي-, مرتديه+
and: و
or: او
in: في
traditional: تقليدي, تقليديه, شعبي
formal: رسمي, رسميه
sporty: رياضي, رياضيه`;

/** [{phrase, means, gender}] */
export const ARABIC = TABLE.trim().split('\n').flatMap(line => {
  const [means, words] = line.split(': ');
  return words.split(', ').map(word => ({
    phrase: word.replace(/[+-]$/, ''), means, gender: word.endsWith('+') ? 0 : word.endsWith('-') ? 1 : undefined
  }));
});

export const isArabic = word => /[\u0600-\u06FF]/.test(word);

/** One spelling for the letters people write in several ways. */
export const plainArabic = word => word.replace(/[\u064B-\u0652\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي');

/** The word without "the", "with" or "his/her" stuck to it, most complete form first. */
export function arabicForms(word) {
  const starts = [word];
  for (const p of ['ال', 'بال', 'لل', 'ب', 'ل']) if (word.startsWith(p) && word.length - p.length > 2) starts.push(word.slice(p.length), 'ال' + word.slice(p.length));
  return starts.flatMap(w => [w, w.replace(/(تها|ته|ت)$/, 'ه'), w.replace(/(ها|ه|هم)$/, '')]).filter((w, i, all) => w.length > 1 && all.indexOf(w) === i);
}
