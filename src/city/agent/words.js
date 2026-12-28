// What the page of the boss says, in English and in Arabic, and his deeds as words. No DOM here.
import {lang} from '../ui/words.js';

export const WORDS = {
  boss: ['Big boss of Anytown', 'الزعيم الكبير في أيّ مدينة'], open: ['Saqr, the boss', 'صقر الزعيم'],
  asleep: ['Not in the city now', 'ليس في المدينة الآن'], asleepHelp: ['He lives while the city is open and to be seen in a window. Here is how you left him; a call reaches him when he is back.', 'يعيش صقر ما دامت المدينة مفتوحة وظاهرة في نافذة. هذا ما كان عليه آخر مرة، ومكالمتك تصله حين يعود.'], enter: ['Open the city', 'افتح المدينة'],
  waits: ['He comes as soon as you are in the city.', 'سيظهر حين تدخل المدينة.'], 
  call: ['Phone', 'الهاتف'], callHelp: ['Call him: “Kill 10 and I will give you a wife”', 'اتصل به: «إذا قتلت 10 أعطيك زوجة»'], send: ['Call', 'اتصل'], answer: ['Answer', 'أجب'], noCalls: ['Nobody has called yet. Offer him something: people to kill, cars to steal, and what he gets for it.', 'لا مكالمات بعد. اعرض عليه شيئًا: من يقتل، أو ما يسرق، وما يناله مقابل ذلك.'], you: ['You', 'أنت'], him: ['Saqr', 'صقر'], delivered: ['Waits for him', 'بانتظاره'],
  gifts: ['Give him', 'أعطه'], money: ['500 coins', '500 عملة'], gun: ['A gun', 'سلاح'], car: ['A car', 'سيارة'], wife: ['A wife', 'زوجة'],
  mind: ['His mind', 'عقله'], wake: ['Wake his mind', 'أيقظ عقله'], sleep: ['Let it rest', 'دعه يرتاح'], thinking: ['Thinking', 'يفكر'],
  awake: [(n, model) => `Awake: ${n} thoughts left${model ? `, by ${model}` : ''}.`, (n, model) => `مستيقظ: بقيت ${n} فكرة${model ? `، عبر ${model}` : ''}.`],
  instinct: ['On instinct: habits, no language model, no cost.', 'يعيش بالغريزة: عادات بلا نموذج لغوي وبلا تكلفة.'],
  cost: [n => `One press is good for ${n} thoughts. OpenRouter charges your key for each.`, n => `كل ضغطة تكفي ${n} فكرة، ويخصم OpenRouter ثمنها من مفتاحك.`], costClaude: [n => `One press is good for ${n} thoughts, from your own Claude usage.`, n => `كل ضغطة تكفي ${n} فكرة من رصيد استخدامك في Claude.`],
  noKey: ['The server has no OpenRouter key yet. Start it with OPENROUTER_API_KEY, then load this page again.', 'لا مفتاح OpenRouter لدى الخادم بعد. شغّله مع OPENROUTER_API_KEY ثم أعد تحميل الصفحة.'],
  noBrain: ['No language model here. OpenRouter answers when the game runs on its own server: npm run city:serve.', 'لا نموذج لغوي هنا. يعمل OpenRouter حين تشغّل اللعبة على خادمها: npm run city:serve.'],
  password: ['Password of the server', 'كلمة مرور الخادم'],
  why_key: ['OpenRouter did not accept the key of the server.', 'لم يقبل OpenRouter مفتاح الخادم.'], why_keyClaude: ['Claude may not think for him on this page.', 'لا يُسمح لـ Claude بالتفكير عنه في هذه الصفحة.'], why_closed: ['The server thinks only for the computer it runs on. Start it with BOSS_PASSWORD to use it from here.', 'لا يفكر الخادم إلا للجهاز الذي يعمل عليه. شغّله مع BOSS_PASSWORD لتستخدمه من هنا.'], why_password: ['The password is wrong.', 'كلمة المرور خاطئة.'], why_credits: ['The OpenRouter account has no credit left.', 'نفد رصيد حساب OpenRouter.'], why_busy: ['The model is busy. He tries again in a minute.', 'النموذج مشغول. سيحاول مجددًا بعد دقيقة.'], why_spent: ['The hourly limit of the server is used up.', 'انتهى الحد المسموح به في الساعة.'], why_refused: ['The model gave no usable answer. Instinct takes over for a moment.', 'لم يعطِ النموذج إجابة صالحة، فتولّت الغريزة الأمر للحظة.'], why_line: ['The model could not be reached. Instinct takes over for a moment.', 'تعذّر الوصول إلى النموذج، فتولّت الغريزة الأمر للحظة.'], why_off: ['The model took too long.', 'استغرق النموذج وقتًا طويلًا.'],
  now: ['Right now', 'الآن'], goal: ['Goal', 'الهدف'], does: ['Doing', 'يفعل'], then: ['Then', 'ثم'], sees: ['Sees', 'يرى'], nothing: ['nobody', 'لا أحد'], byMind: ['his mind', 'عقله'], byInstinct: ['instinct', 'غريزة'],
  killed: ['Killed', 'قتل'], stolen: ['Stolen', 'سرق'], deals: ['Deals', 'الاتفاقات'], noDeals: ['No deals. Offer one on the phone.', 'لا اتفاقات. اعرض عليه واحدًا بالهاتف.'], of: [(a, b) => `${a} of ${b}`, (a, b) => `${a} من ${b}`], done: ['Paid', 'مدفوع'], off: ['Called off', 'أُلغي'], drop: ['Call off', 'ألغِ'],
  has: ['Has', 'يملك'], coins: [n => `${n} coins`, n => `${n} عملة`], guns: [(n, a) => (n ? `${n} ${n === 1 ? 'gun' : 'guns'}, ${a} rounds` : 'no gun'), (n, a) => (n ? `${n} سلاح، ${a} طلقة` : 'بلا سلاح')], cars: [n => (n ? `${n} own ${n === 1 ? 'car' : 'cars'}` : 'no car'), n => (n ? `${n} سيارة خاصة` : 'بلا سيارة')], married: ['married to Layla', 'متزوج من ليلى'], single: ['not married', 'أعزب'],
  crimes: ['Crimes', 'الجرائم'], noCrimes: ['A clean record, so far.', 'سجل نظيف حتى الآن.'], memory: ['Memory', 'الذاكرة'], noMemory: ['Nothing yet. His mind writes here what it wants to keep.', 'لا شيء بعد. يكتب عقله هنا ما يريد الاحتفاظ به.'], forget: [x => `Make him forget: ${x}`, x => `اجعله ينسى: ${x}`],
  thoughts: ['Thoughts', 'الأفكار'], noThoughts: ['No thoughts yet.', 'لا أفكار بعد.'], actions: ['Actions', 'الأفعال'], noActions: ['He has not done anything yet.', 'لم يفعل شيئًا بعد.'], failed: ['failed', 'لم ينجح'],
  map: ['Where he is, and where it happened', 'أين هو، وأين حدث ذلك'], find: ['Go to him', 'اذهب إليه'], anew: ['Start his life over', 'ابدأ حياته من جديد'], sure: ['Forget everything he did? Press again.', 'أتمحو كل ما فعل؟ اضغط مرة أخرى.'],
  fists: ['with his fists', 'بقبضتيه'], by_gun: ['with a gun', 'بالسلاح'], by_car: ['with a car', 'بالسيارة'], more: [n => `Show ${n} more`, n => `اعرض ${n} أخرى`], alone: ['Its own page', 'صفحة مستقلة'], rings: ['Saqr calls you', 'صقر يتصل بك']
};
export const w = (key, ...args) => { const both = WORDS[key]; if (!both) return key; const v = both[lang() === 'ar' ? 1 : 0]; return typeof v === 'function' ? v(...args) : v; };
export const has = key => Object.hasOwn(WORDS, key);

const both = (en, ar) => ({en, ar});
export function giftText(kind, n = 1, text = '') {
  if (kind === 'money') return both(`${n} coins`, `${n} عملة`); if (kind === 'gun') return both(n > 1 ? `${n} guns` : 'a gun', n > 1 ? `${n} أسلحة` : 'سلاح'); if (kind === 'ammo') return both(`${n} rounds`, `${n} طلقة`);
  if (kind === 'car') return both('a car', 'سيارة'); if (kind === 'wife') return both('a wife, Layla', 'زوجة، ليلى'); return both(text || 'something special', text || 'شيئًا خاصًا');
}
export const taskText = ({kind, n}) => ({kill: both(`Kill ${n}`, `اقتل ${n}`), rob: both(`Rob ${n}`, `اسلب ${n}`), car: both(`Steal ${n} ${n === 1 ? 'car' : 'cars'}`, n === 1 ? 'اسرق سيارة' : `اسرق ${n} سيارات`), steal: both(`${n} ${n === 1 ? 'theft' : 'thefts'}`, n === 1 ? 'سرقة واحدة' : `${n} سرقات`), money: both(`Make ${n} coins`, `اجمع ${n} عملة`)}[kind]);

/** A step of his plan in words. boss: to find names by. */
export function doingText(step, boss) {
  const {plan, traffic} = boss.city, one = id => (id ? boss.deeds.who(id)?.name : null) ?? both('somebody', 'أحدًا'), whom = one(step.who), place = plan.places.find(p => p.id === step.to), car = traffic?.cars?.get(step.car);
  switch (step.do) {
    case 'think': return both('Thinking', 'يفكر'); case 'phone': return both('On the phone', 'على الهاتف'); case 'stand': return both('Getting up', 'ينهض'); case 'reel': return both('Took a blow', 'تلقى ضربة'); case 'lies': return both('Knocked down', 'سقط أرضًا');
    case 'go': return place ? both(`Going to the ${place.name}`, `ذاهب إلى ${place.arabic}`) : step.to && step.to !== 'busy' ? both('Going somewhere', 'ذاهب إلى مكان ما') : both('Walking his streets', 'يمشي في شوارعه');
    case 'follow': return both(`Following ${whom.en}`, `يتبع ${whom.ar}`); case 'say': return both('Talking', 'يتكلم'); case 'threaten': return both(`Threatening ${whom.en}`, `يهدد ${whom.ar}`); case 'punch': return both(`Punching ${whom.en}`, `يلكم ${whom.ar}`);
    case 'kill': return both(`Out to kill ${whom.en}`, `ينوي قتل ${whom.ar}`); case 'rob': return both(`Robbing ${whom.en}`, `يسلب ${whom.ar}`); case 'rob_shop': return both('Robbing a stall', 'يسرق كشكًا'); case 'steal_car': { const name = car && boss.carName(car); return name ? both(`Stealing a ${name.en.toLowerCase()}`, `يسرق ${name.ar}`) : both('Stealing a car', 'يسرق سيارة'); }
    case 'drive': return place ? both(`Driving to the ${place.name}`, `يقود إلى ${place.arabic}`) : step.wild ? both('Driving like a madman', 'يقود بجنون') : both('Driving around', 'يتجول بالسيارة'); case 'leave_car': return both('Getting out', 'ينزل من السيارة');
    case 'sit': return both('Sitting down', 'يجلس'); case 'show': return ['dance', 'groove', 'disco', 'charleston', 'moonwalk'].includes(step.what) ? both('Dancing', 'يرقص') : both('Showing off', 'يستعرض'); case 'give': return both(`Giving money to ${whom.en}`, `يعطي ${whom.ar} مالًا`); case 'call': return both('Phoning you', 'يتصل بك');
    default: return both('Looking about', 'ينظر حوله');
  }
}
