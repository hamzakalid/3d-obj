// Everything the game says, in English and in Arabic. No DOM here.
export const LANGS = {en: 'English', ar: 'العربية'};

/** The language somebody reads, from what their browser asks for. */
export function guessLang(wanted = globalThis.navigator?.languages ?? []) {
  for (const l of wanted) { const short = String(l).toLowerCase().split('-')[0]; if (Object.hasOwn(LANGS, short)) return short; }
  return 'en';
}

const people = n => (n === 1 ? 'شخص واحد' : n === 2 ? 'شخصان' : n <= 10 ? `${n} أشخاص` : `${n} شخصًا`);

const WORDS = {
  town: ['Anytown', 'أيّ مدينة'],
  // The first screen
  about: ['An open city by the sea. Walk, drive, sit down, and talk to whoever is here.', 'مدينة مفتوحة على البحر. امشِ وقُد واجلس وتحدث مع كل من فيها.'],
  who: ['Who are you today?', 'من تكون اليوم؟'], back: ['Welcome back', 'أهلًا بعودتك'], else: ['Somebody else', 'شخص آخر'], change: ['Change who you are', 'غيّر شخصيتك'],
  ready: ['People to pick from', 'أشخاص تختار منهم'], describe: ['Or describe somebody', 'أو صف شخصًا'], hint: ['tall man, white beard, blue coat', 'امرأة طويلة، حجاب أزرق، معطف'],
  show: ['Show', 'أظهره'], again: ['Another version of the same words', 'نسخة أخرى للكلمات نفسها'],
  chance: ['Somebody by chance', 'شخص بالصدفة'],
  chanceShort: ['Chance', 'صدفة'], bringShort: ['Anybody', 'من Anybody'],
  bring: ['I have a person from Anybody', 'لديّ شخص من Anybody'], code: ['Their code or link', 'الرمز أو الرابط'], use: ['Bring them in', 'أحضره'], kept: ['Kept in Anybody', 'محفوظون في Anybody'],
  codeHelp: ['In Anybody, press the link button and copy the code.', 'في Anybody اضغط زر الرابط وانسخ الرمز.'],
  codeBad: ['This code is damaged or incomplete. Copy it once more, all of it.', 'هذا الرمز تالف أو ناقص. انسخه كاملًا مرة أخرى.'], codeMissing: ['There is no code in this. It starts with “p-”.', 'لا رمز في هذا النص. يبدأ الرمز بـ «p-».'],
  wearBad: ['This person could not be made. Pick somebody else, or try again.', 'تعذّر تجهيز هذا الشخص. اختر غيره أو حاول مرة أخرى.'],
  name: ['Your name', 'اسمك'], other: ['Another name', 'اسم آخر'], enter: ['Enter the city', 'ادخل المدينة'], soon: ['You go in as soon as the square is there', 'ستدخل فور أن تجهز الساحة'], dressing: ['Dressing them', 'جارٍ تجهيز الشخص'],
  done: ['Back to the city', 'عُد إلى المدينة'],
  // While it loads
  graphics: ['Unfolding the map', 'نفتح الخريطة'], catalogues: ['Looking for people', 'نبحث عن الناس'], pictures: ['Mixing the colours', 'نمزج الألوان'], streets: ['Laying the streets', 'نرصف الشوارع'], here: ['Putting up the houses', 'نبني البيوت'], life: ['Calling the people out', 'ننادي الناس'],
  // When something is wrong
  noGraphics: ['This browser cannot draw the city', 'هذا المتصفح لا يستطيع رسم المدينة'],
  noGraphicsHelp: ['Anytown needs WebGL 2. Turn on hardware acceleration in the settings of your browser, update it, or open the page in a current Chrome, Edge, Firefox or Safari.', 'تحتاج المدينة إلى WebGL 2. شغّل تسريع العتاد في إعدادات المتصفح أو حدّثه، أو افتح الصفحة في إصدار حديث من Chrome أو Edge أو Firefox أو Safari.'],
  noTown: ['The city did not load', 'لم يكتمل تحميل المدينة'], noTownHelp: ['Something was lost on the way. Loading again usually helps.', 'ضاع شيء في الطريق. إعادة التحميل تحل ذلك غالبًا.'],
  lost: ['The picture has stopped', 'توقفت الصورة'], lostHelp: ['The graphics card stopped answering. Loading again brings you back.', 'توقفت بطاقة الرسوم عن الرد. أعد التحميل لتعود.'], reload: ['Load again', 'أعد التحميل'],
  brokenTraffic: ['No cars today: they could not be loaded. Everything else works.', 'لا سيارات اليوم: تعذّر تحميلها. كل شيء آخر يعمل.'], brokenSound: ['The sound could not be loaded. Everything else works.', 'تعذّر تحميل الصوت. كل شيء آخر يعمل.'],
  brokenParty: ['Other players cannot be reached. You can go on alone.', 'لا يمكن الوصول إلى اللاعبين الآخرين. يمكنك المتابعة وحدك.'], brokenPart: ['A part of the city is missing. Everything else works.', 'جزء من المدينة غير موجود. كل شيء آخر يعمل.'], tryAgain: ['Try again', 'حاول مرة أخرى'],
  // In the city
  city: ['The city. Arrow keys or W A S D to walk.', 'المدينة. امشِ بالأسهم أو بالمفاتيح W A S D.'], menu: ['Menu', 'القائمة'], map: ['Map', 'الخريطة'], chat: ['Say something', 'قل شيئًا'], gestures: ['Gestures', 'حركات'], photo: ['Take a photo', 'التقط صورة'], view: ['Change the view', 'غيّر المشهد'],
  close: ['Close', 'إغلاق'], act: ['Do it', 'نفّذ'], jump: ['Jump', 'اقفز'], horn: ['Horn', 'بوق'], handbrake: ['Handbrake', 'فرملة اليد'], speed: ['Speed', 'السرعة'], kmh: ['km/h', 'كم/س'],
  alone: ['Only you online', 'لا لاعبين غيرك'], others: [n => (n === 1 ? '1 other here' : `${n} others here`), n => `معك ${people(n)}`],
  lineAlone: ['No other players are here right now', 'لا يوجد لاعبون آخرون الآن'],
  joined: [name => `${name} is here`, name => `${name} هنا`], left: [name => `${name} has left`, name => `${name} غادر`], goThere: ['Go there', 'اذهب إلى هناك'], goTo: [name => `Go to ${name}`, name => `اذهب إلى ${name}`],
  mute: [name => `Hide what ${name} says`, name => `أخفِ كلام ${name}`], unmute: [name => `Show what ${name} says`, name => `أظهر كلام ${name}`], hide: [name => `Do not see ${name} at all`, name => `أخفِ ${name} تمامًا`], unhide: [name => `See ${name} again`, name => `أظهر ${name} مجددًا`], away: [m => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`), m => (m < 1000 ? `${m} م` : `${(m / 1000).toFixed(1)} كم`)],
  whoHere: ['Who is here', 'من هنا'], say: ['Say something to everybody', 'قل شيئًا للجميع'], send: ['Say it', 'قلها'], sayWho: ['Everybody in the city can read this, also people you do not know. Keep your address and phone number to yourself. If somebody bothers you, open “Who is here” and hide them.', 'كل من في المدينة يقرأ هذا، حتى من لا تعرفهم. لا تذكر عنوانك ولا رقم هاتفك. وإن أزعجك أحد فافتح «من هنا» وأخفِه.'], quietNow: ['Nobody hears you yet, but your words show over your head.', 'لا أحد يسمعك بعد، لكن كلماتك تظهر فوق رأسك.'],
  // Hints
  toWalk: ['Walk', 'امشِ'], toLook: ['Look around', 'انظر حولك'], mouse: ['Mouse', 'الفأرة'], toRun: ['Run', 'اركض'], shift: ['Shift', 'Shift'], space: ['Space', 'مسافة'], toMap: ['Map', 'الخريطة'], toWave: ['Wave', 'لوّح'], toTalk: ['Talk', 'تحدث'], toHit: ['Punch, kick', 'لكمة، ركلة'], toArm: ['Pistol out or away', 'أخرج المسدس أو أعده'],
  touchWalk: ['Walk with your left thumb, look around with your right one', 'امشِ بإبهامك الأيسر وانظر حولك بالأيمن'],
  // Map
  places: ['Places', 'الأماكن'], found: [(n, of) => `${n} of ${of} found`, (n, of) => `وجدت ${n} من ${of}`], findFirst: ['Walk there once, then you can come back at any time', 'اذهب إليه مرة، ثم عد متى شئت'], you: ['You', 'أنت'], markHere: ['Mark', 'علامة'],
  dropMark: ['Take the mark away', 'أزل العلامة'], showMe: ['Show where I am', 'أظهر موقعي'], closer: ['Closer', 'أقرب'], further: ['Further away', 'أبعد'], mapHelp: ['Map of the town. Arrow keys move it, plus and minus zoom.', 'خريطة المدينة. حرّكها بالأسهم وكبّرها بالزائد والناقص.'],
  travelling: ['On the way', 'في الطريق'], youFound: ['You found it', 'وجدته'],
  // Suggestions for whoever is new
  aimSit: ['Take a seat', 'اجلس قليلًا'], aimSitHow: ['Benches and chairs are for everybody. Walk up to one.', 'المقاعد والكراسي للجميع. اقترب من واحد منها.'],
  aimDrive: ['Take a car', 'قُد سيارة'], aimDriveHow: ['Every parked car may be driven. Walk up to its door.', 'يمكنك قيادة أي سيارة متوقفة. اقترب من بابها.'],
  aimWheel: ['Ride the Big Wheel', 'اركب العجلة الكبيرة'], aimWheelHow: ['It stands by the sea. Drive there, or walk.', 'تقف عند البحر. اذهب إليها بالسيارة أو مشيًا.'],
  aimCoffee: ['Carry some coffee', 'أوصل القهوة'], aimCoffeeHow: ['The kiosk needs somebody for three cups. Step into its ring.', 'يحتاج الكشك إلى من يوصل ثلاثة أكواب. قف في الدائرة أمامه.'],
  aimCards: ['Collect postcards', 'اجمع بطاقات بريدية'], aimCardsHow: ['Take a photo at five places of the town. Begin in the ring.', 'التقط صورة في خمسة أماكن من المدينة. ابدأ من الدائرة.'], stopAims: ['No more suggestions', 'لا مزيد من الاقتراحات'],
  // Things to do
  todo: ['Things to do', 'أشياء تفعلها'], start: ['Start', 'ابدأ'], stop: ['Stop', 'توقف'], best: [v => `Best: ${v}`, v => `الأفضل: ${v}`], won: ['Done', 'أحسنت'], notWon: ['Not this time', 'ليس هذه المرة'], record: ['A new best', 'رقم جديد'],
  // Photo
  shoot: ['Take the photo', 'التقط الصورة'], lens: ['Zoom', 'التقريب'], face: ['Look at me', 'انظر إليّ'], pose: ['Pose', 'الوقفة'], noPose: ['No pose', 'بلا وقفة'], hour: ['Hour', 'الساعة'], yourPhoto: ['Your photo', 'صورتك'], savePhoto: ['Save the photo', 'احفظ الصورة'], again2: ['Take another', 'التقط أخرى'],
  savedPhoto: ['Saved', 'حُفظت'], savedGallery: ['Saved in your gallery, in the album Anytown', 'حُفظت في معرض الصور، في ألبوم Anytown'], savedNowhere: ['The phone did not keep the photo. Is there room left on it?', 'لم يحفظ الهاتف الصورة. هل بقيت فيه مساحة؟'], savePress: ['Press and hold the photo, or click it with the right button, to keep it.', 'اضغط مطولًا على الصورة، أو انقر عليها بالزر الأيمن، لتحتفظ بها.'], saveNot: ['Nothing was saved. Press the button again if you change your mind.', 'لم يُحفظ شيء. اضغط الزر مرة أخرى إن غيّرت رأيك.'], photoOf: [where => `Photo from ${where}`, where => `صورة من ${where}`],
  // Bringing others along
  invite: ['Invite somebody', 'ادعُ أحدًا'], inviteHow: ['Whoever opens this page comes into the same city. You see and hear each other there.', 'كل من يفتح هذه الصفحة يدخل المدينة نفسها، فترون بعضكم وتتحدثون.'],
  inviteAlone: ['Whoever opens this page gets a city of their own: there is no line to other players here now.', 'كل من يفتح هذه الصفحة يحصل على مدينته الخاصة: لا اتصال هنا الآن بلاعبين آخرين.'],
  inviteFramed: ['Send them the address at the top of your browser, or use Share above the page.', 'أرسل العنوان الظاهر أعلى متصفحك، أو استعمل زر المشاركة فوق الصفحة.'], shareHere: ['Share this city', 'شارك هذه المدينة'],
  theAddress: ['Address of this city', 'عنوان هذه المدينة'], copy: ['Copy', 'انسخ'], copied: ['Copied. Paste it into a message.', 'نُسخ. الصقه في رسالة.'], copyByHand: ['The address is marked: copy it with Ctrl+C, or press and hold it.', 'العنوان محدد: انسخه بـ Ctrl+C أو اضغط عليه مطولًا.'],
  // Menu
  goOn: ['Back to the city', 'عُد إلى المدينة'], settings: ['Settings', 'الإعدادات'], controls: ['Controls', 'التحكم'], credits: ['Credits and licences', 'الشكر والتراخيص'], stuck: ['I am stuck', 'أنا عالق'], source: ['Source code', 'الشيفرة المصدرية'], backTo: ['Back', 'رجوع'],
  quality: ['Picture', 'الصورة'], auto: ['Automatic', 'تلقائي'], low: ['Low', 'منخفضة'], middle: ['Medium', 'متوسطة'], high: ['High', 'عالية'], autoNow: [q => `Now: ${q}. It goes lower by itself when pictures come too slowly.`, q => `الآن: ${q}. تنخفض من نفسها إذا أبطأت الصورة.`],
  qualityLater: ['Some of it shows only after the page is loaded again.', 'يظهر بعضها بعد إعادة تحميل الصفحة فقط.'],
  weather: ['Weather', 'الطقس'], fair: ['Fair', 'صحو'], drizzle: ['Drizzle', 'رذاذ'], rain: ['Rain', 'مطر'],
  time: ['Time of day', 'وقت اليوم'], clockRuns: ['Runs, the same for everybody', 'يمضي، وهو نفسه للجميع'], clockStays: ['Stays at', 'يبقى عند'], volume: ['Sound', 'الصوت'], off: ['Off', 'مغلق'], turn: ['How fast the view turns', 'سرعة دوران المشهد'],
  invert: ['Up is down when looking around', 'اعكس الأعلى والأسفل عند النظر'], language: ['Language', 'اللغة'], calm: ['Less movement on the screen', 'حركة أقل على الشاشة'], deaf: ['Hide what other players write', 'أخفِ ما يكتبه اللاعبون الآخرون'],
  onFoot: ['On foot', 'مشيًا'], inCar: ['In a car', 'في السيارة'], everywhere: ['Everywhere', 'في كل مكان'], onTouch: ['With your fingers', 'بالأصابع'], withPad: ['With a gamepad', 'بيد التحكم'],
  loading: ['Loading', 'جارٍ التحميل'], creditsBad: ['The credits could not be loaded.', 'تعذّر تحميل الشكر والتراخيص.'],
  thanks: ['Everything here is open source or free to use. Thank you to the people and teams who shared it.', 'كل ما هنا مفتوح المصدر أو حر الاستعمال. شكرًا لمن شاركه.'],
  by: [author => `by ${author}`, author => `من ${author}`], theCity: ['The city', 'المدينة'], thePeople: ['The people', 'الناس'], thePage: ['The page', 'الصفحة'], licences: ['Licence texts', 'نصوص التراخيص'], works: [n => (n === 1 ? '1 thing' : `${n} things`), n => `العدد ${n}`]
};

/** What a key does, for the list of controls. [keys as printed on them, English, Arabic] */
export const CONTROLS = {
  onFoot: [[['W', 'A', 'S', 'D'], 'Walk', 'امشِ'], [['Shift'], 'Hold to run, tap to jog', 'اضغط للركض، والمس للهرولة'], [['Space'], 'Jump, climb on something low', 'اقفز، أو اصعد على شيء منخفض'], [['Z'], 'Sneak', 'تسلّل'], [['N'], 'Look over the other shoulder', 'انظر من فوق الكتف الآخر'], [['E'], 'Sit down, get in, talk, pick up', 'اجلس، اركب، تحدث، خذ'], [['Q'], 'Gestures', 'حركات'], [['1', '9'], 'One gesture at once', 'حركة مباشرة'], [['J'], 'Punch, or click; with the pistol: shoot', 'لكمة، أو انقر؛ وبالمسدس: أطلق النار'], [['L'], 'Kick', 'ركلة'], [['K'], 'Block, or the right button; with the pistol: aim', 'صدّ، أو الزر الأيمن؛ وبالمسدس: صوّب'], [['V'], 'Roll out of the way', 'تدحرج'], [['X'], 'Pistol out or away', 'أخرج المسدس أو أعده'], [['R'], 'Reload', 'لقّم المسدس']],
  inCar: [[['W', 'S'], 'Faster, slower and back', 'أسرع، أبطأ وإلى الخلف'], [['A', 'D'], 'Steer', 'وجّه'], [['Space'], 'Handbrake', 'فرملة اليد'], [['H'], 'Horn', 'بوق'], [['C'], 'From behind, over the bonnet, from the seat', 'من الخلف، فوق غطاء المحرك، من المقعد'], [['R'], 'Repair the car when it stands', 'أصلح السيارة وهي واقفة'], [['E'], 'Get out', 'انزل']],
  everywhere: [[['Mouse'], 'Look around, wheel for nearer and further', 'انظر حولك، والعجلة للأقرب والأبعد'], [['C'], 'Change the view', 'غيّر المشهد'], [['M'], 'Map', 'الخريطة'], [['G'], 'Places and things to do', 'الأماكن وأشياء تفعلها'], [['B'], 'The boss: call him, see what he does', 'الزعيم: اتصل به وانظر ماذا يفعل'], [['Enter'], 'Say something', 'قل شيئًا'], [['P'], 'Take a photo', 'التقط صورة'], [['Esc'], 'Menu', 'القائمة']]
};
export const TOUCH = [['Left thumb', 'الإبهام الأيسر', 'Walk or drive; push further to run', 'امشِ أو قُد، وادفع أبعد لتركض'], ['Right thumb', 'الإبهام الأيمن', 'Look around', 'انظر حولك'], ['Round buttons', 'الأزرار المستديرة', 'Jump, and whatever can be done where you stand', 'اقفز، وافعل ما يمكن حيث تقف']];
export const PAD = [['A', 'Jump, handbrake', 'اقفز، فرملة اليد'], ['X', 'Sit down, get in, talk', 'اجلس، اركب، تحدث'], ['Y', 'Gestures', 'حركات'], ['+ ↑', 'The other shoulder', 'الكتف الآخر'], ['LT RT', 'Brake and gas', 'فرملة ووقود'], ['Start', 'Menu', 'القائمة'], ['+ A B', 'In a window: move, press, go back', 'في النوافذ: تنقّل، اضغط، ارجع'], ['RT LT', 'On foot: punch and block', 'على القدمين: لكمة وصدّ'], ['Right stick, pressed', 'On foot: kick', 'على القدمين: ركلة']];

let now = 'en';
export const lang = () => now;
export const rtl = () => now === 'ar';
export function setLang(id) { now = Object.hasOwn(LANGS, id) ? id : 'en'; }

/** t('enter'), t('others', 3) */
export function t(key, ...args) {
  const word = WORDS[key]?.[now === 'ar' ? 1 : 0];
  if (word === undefined) throw new Error(`No words for ${key}`);
  return typeof word === 'function' ? word(...args) : word;
}
/** The text of something that came with both languages: {en, ar} or {name, arabic}. */
export const said = both => (typeof both === 'string' ? both : both ? (now === 'ar' ? both.ar ?? both.arabic : both.en ?? both.name) ?? '' : '');
export const ALL = WORDS;

const FIRST = {en: ['Quiet', 'Sunny', 'Salty', 'Golden', 'Early', 'Merry', 'Paper', 'Lucky', 'Wandering', 'Blue'], ar: ['هادئ', 'مشمس', 'ذهبي', 'مبكر', 'مرح', 'محظوظ', 'جوّال', 'أزرق', 'لطيف', 'صيفي']};
const LAST = {en: ['Lantern', 'Pelican', 'Kite', 'Harbour', 'Almond', 'Breeze', 'Sparrow', 'Walnut', 'Tram', 'Anchor'], ar: ['فانوس', 'مركب', 'نسيم', 'قمر', 'زورق', 'عصفور', 'بستان', 'بلبل', 'نورس', 'ميناء']};
/** A friendly name for somebody who has none yet. */
export function madeUpName(id = now, random = Math.random) {
  const pick = list => list[Math.min(list.length - 1, Math.floor(random() * list.length))], a = pick(FIRST[id]), b = pick(LAST[id]);
  return id === 'ar' ? `${b} ${a}` : `${a} ${b}`; // nouns come first in Arabic; all of these are masculine
}

/** 14.5 -> 14:30 */
export const clockText = hour => { const m = Math.round((hour % 24) * 60) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
/** 75 -> 1:15 */
export const spanText = seconds => { const s = Math.max(0, Math.round(seconds)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
