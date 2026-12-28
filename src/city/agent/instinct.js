// What the boss does by himself, when no language model thinks for him: free of charge, from a few habits and what he has promised. He also understands simple offers on the phone.
const DIGITS = '٠١٢٣٤٥٦٧٨٩', WORDS = [['عشرين', 20], ['خمسة عشر', 15], ['عشرة', 10], ['عشر', 10], ['تسع', 9], ['ثماني', 8], ['ثمان', 8], ['سبع', 7], ['ست', 6], ['خمس', 5], ['اربع', 4], ['أربع', 4], ['ثلاث', 3], ['شخصين', 2], ['سيارتين', 2], ['اثنين', 2], ['twenty', 20], ['ten', 10], ['nine', 9], ['eight', 8], ['seven', 7], ['six', 6], ['five', 5], ['four', 4], ['three', 3], ['two', 2], ['a dozen', 12]];
const TASK = [['kill', /\b(kill|murder|shoot|finish off)|قتل|اقتل|تقتل|اذبح/i], ['car', /\b(steal|take|bring|get)\w*\b[^.,]*\bcars?\b|(سرق|اسرق|تسرق|خذ|جيب|هات)[^.،]*سيار/i], ['rob', /\b(rob|mug)|سلب|انهب|نهب|اسلب/i], ['steal', /\b(steal|stole)|سرق|اسرق|تسرق/i], ['money', /\b(earn|make|collect|bring me)\b[^.,]*\b(coins?|money)|اجمع[^.،]*(فلوس|مال|عمل)/i]];
const REWARD = [['wife', /\b(wife|marry|bride|woman)|زوج|عروس|مرة|مرأة/i], ['gun', /\b(guns?|weapons?|pistol|rifle)|سلاح|اسلح|أسلح|مسدس|رشاش/i], ['ammo', /\b(ammo|bullets?|rounds?)|رصاص|ذخير/i], ['car', /\bcars?\b|سيار/i], ['money', /\b(money|coins?|cash|dollars?|riyals?)|فلوس|مال|ريال|عمل|دولار/i]];
const GIVES = /(\bi(?:'| wi)ll give|\bi give|\byou(?:'| wi)?ll? get|\bget you|\breward|\bin return|\bfor (?:a|one|\d+)\b|\bi(?:'| wi)ll (?:buy|bring|find)|اعطيك|أعطيك|بعطيك|راح اعطيك|سأعطيك|لك مني|مكافأ|ازوجك|أزوجك|بزوجك|سأزوجك|تاخذ|تأخذ)/i;

const plain = s => String(s).replace(/[٠-٩]/g, d => DIGITS.indexOf(d)), count = (s, other) => { const n = /(\d[\d,]*)/.exec(s); if (n) return Math.max(1, Math.min(100000, Number(n[1].replaceAll(',', '')))); return WORDS.find(([w]) => s.toLowerCase().includes(w))?.[1] ?? other; };

/** What the admin offers in plain words: "if you kill 10 I will give you a gun", «إذا قتلت ١٠ أعطيك زوجة». A list as ledger.deal() takes it; empty when it is no offer. */
export function offersIn(text) {
  const s = plain(text), at = GIVES.exec(s); if (!at) return [];
  const cond = /\b(if|when|once|after)\b|إذا|اذا|لو|بعد ما|لما/i.exec(s), first = cond && cond.index > at.index, asked = first ? s.slice(cond.index) : s.slice(0, at.index), paid = first ? s.slice(at.index, cond.index) : s.slice(at.index);
  const task = TASK.find(([, re]) => re.test(asked)); if (!task) return [];
  const rewards = REWARD.filter(([, re]) => re.test(paid)); if (!rewards.length) return [];
  return rewards.slice(0, 3).map(([kind]) => ({task: {kind: task[0], n: count(asked, 1)}, reward: {kind, n: kind === 'money' ? count(paid, 100) : kind === 'wife' ? 1 : Math.min(20, count(paid, 1))}, text: String(text).slice(0, 180)}));
}

const LINES = {
  rob: [['Your money. Now.', 'مالك. الآن.'], ['Hands up. The wallet, slowly.', 'ارفع يديك. المحفظة، ببطء.'], ['This is my street. You pay to walk here.', 'هذا شارعي، والمشي فيه بثمن.']],
  shop: [['Closing time. Empty the till.', 'حان وقت الإغلاق. أفرغ الصندوق.'], ['I am here for the rent.', 'جئت من أجل الإيجار.'], ['Put it all in a bag.', 'ضع كل شيء في كيس.']],
  out: [['Out. I like your car.', 'انزل. أعجبتني سيارتك.'], ['You walk from here.', 'من هنا تمشي على قدميك.']],
  scare: [['You did not see me. Understood?', 'أنت لم ترني. مفهوم؟'], ['Do you know who I am?', 'هل تعرف من أنا؟'], ['Go home. Now.', 'اذهب إلى بيتك. الآن.']],
  hello: [['I am Saqr. This city is mine.', 'أنا صقر. هذه المدينة لي.'], ['Speak up. I am busy.', 'تكلم. أنا مشغول.'], ['Careful how you talk to me.', 'انتبه كيف تكلمني.']],
  deal: [['Deal. Get it ready.', 'اتفقنا. جهّزها.'], ['Consider it done, boss of bosses.', 'اعتبرها تمت.']],
  phone: [['I hear you. My men and I see what we can do.', 'أسمعك. سأرى ما يمكنني فعله.'], ['Yes, yes. I will think about it.', 'نعم، نعم. سأفكر في الأمر.']],
  paid: [['Pleasure doing business with you.', 'يسعدني التعامل معك.'], ['I kept my word. You kept yours.', 'وفيت بوعدي، ووفيت بوعدك.']],
  hurt: [['That was a warning.', 'كان هذا تحذيرًا.']]
};
export const line = (kind, lang, random = Math.random) => { const list = LINES[kind] ?? LINES.hello, [en, ar] = list[Math.floor(random() * list.length)]; return lang === 'ar' ? ar : en; };

const say = (en, ar) => ({en, ar}), of = (weight, thought, goal, mood, plan) => ({weight, thought, goal, mood, plan});
/** What he comes to think of now: {thought, goal, mood, plan}. s: {lang, sees, drives, sits, has, deals: open ones as [{task, reward, left}], hour}. */
export function impulse({lang = 'en', sees, drives = false, sits = false, has, deals = []}, random = Math.random) {
  const pick = list => { let v = random() * list.reduce((n, o) => n + o.weight, 0); return list.find(o => (v -= o.weight) < 0) ?? list.at(-1); }, both = o => ({...o, thought: o.thought[lang] ?? o.thought.en, goal: o.goal[lang] ?? o.goal.en, mood: o.mood[lang] ?? o.mood.en});
  const [deal] = deals, scare = line('scare', lang, random), calm = say('calm', 'هادئ'), hungry = say('hungry for more', 'يريد المزيد'), wild = say('wild', 'متهور');
  if (deal && random() < .82) {
    const {task, left} = deal, goal = {kill: say(`${left} more to go for the deal`, `بقي ${left} لإتمام الاتفاق`), rob: say(`${left} more wallets for the deal`, `بقي ${left} محافظ للاتفاق`), car: say(`${left} more cars for the deal`, `بقي ${left} سيارات للاتفاق`), steal: say(`${left} more jobs for the deal`, `بقي ${left} سرقات للاتفاق`), money: say(`${left} more coins for the deal`, `بقي ${left} عملة للاتفاق`)}[task.kind];
    const jobs = {
      kill: [of(3, say('A deal is a deal. Somebody has to pay for it.', 'الاتفاق اتفاق، ولا بد أن يدفع أحدهم الثمن.'), goal, say('cold', 'بارد'), drives ? [{do: 'drive', wild: true, seconds: 40}, {do: 'leave_car'}] : [{do: 'kill'}, {do: 'kill'}]), of(1, say('Why walk when four wheels do the work?', 'لماذا أمشي والعجلات الأربع تكفي؟'), goal, wild, drives ? [{do: 'drive', wild: true, seconds: 50}] : [{do: 'steal_car'}, {do: 'drive', wild: true, seconds: 50}, {do: 'leave_car'}])],
      rob: [of(1, say('Wallets do not walk to me by themselves.', 'المحافظ لا تأتي إليّ وحدها.'), goal, hungry, [...(drives ? [{do: 'leave_car'}] : []), {do: 'rob'}, {do: 'rob'}])],
      car: [of(1, say('Another set of keys for my collection.', 'مفتاح آخر لمجموعتي.'), goal, hungry, [...(drives ? [{do: 'drive', seconds: 15}, {do: 'leave_car'}] : []), {do: 'steal_car'}, {do: 'drive', seconds: 20}, {do: 'leave_car'}])]
    };
    jobs.steal = [...jobs.rob, ...jobs.car, of(1, say('The stalls have full tills at this hour.', 'صناديق الأكشاك ممتلئة في هذه الساعة.'), goal, hungry, [...(drives ? [{do: 'leave_car'}] : []), {do: 'rob_shop'}])]; jobs.money = [jobs.rob[0], jobs.steal.at(-1)];
    return both(pick(jobs[task.kind]));
  }
  if (drives) return both(pick([
    of(4, say('Windows down. Let them see who drives here.', 'النوافذ مفتوحة. ليروا من يقود هنا.'), say('A lap through my city', 'جولة في مدينتي'), calm, [{do: 'drive', seconds: 40}]),
    of(1.5, say('Enough of this one.', 'اكتفيت من هذه.'), say('Back on my feet', 'العودة إلى المشي'), calm, [{do: 'leave_car'}, {do: 'show', what: 'folds', seconds: 4}]),
    of(.5, say('Out of my way, all of you!', 'ابتعدوا عن طريقي جميعًا!'), say('Speed', 'السرعة'), wild, [{do: 'drive', wild: true, seconds: 25}, {do: 'leave_car'}])
  ]));
  const close = sees.people.some(p => p.kind === 'passer' && !p.dead), player = sees.people.find(p => p.kind === 'player');
  return both(pick([
    of(4, say('I walk my streets so that nobody forgets whose they are.', 'أمشي في شوارعي كي لا ينسى أحد لمن هي.'), say('Keep an eye on the city', 'مراقبة المدينة'), calm, [{do: 'go', to: 'busy'}, {do: 'wait', seconds: 5}]),
    of(close ? 2 : .6, say('That one looks as if they carry too much money.', 'يبدو أن هذا يحمل مالًا أكثر مما يلزم.'), say('Easy money', 'مال سهل'), hungry, [{do: 'rob'}]),
    of(1.1, say('The market owes me for the peace and quiet I sell it.', 'السوق مدين لي بالهدوء الذي أبيعه له.'), say('Collect from a shop', 'تحصيل من متجر'), hungry, [{do: 'rob_shop'}, {do: 'show', what: 'thumbs'}]),
    of(1.2, say('My feet hurt. That car does not.', 'قدماي تؤلمانني، وتلك السيارة لا.'), say('A car', 'سيارة'), say('restless', 'متململ'), [{do: 'steal_car'}, {do: 'drive', seconds: 40}]),
    of(close ? 1.2 : .2, say('Respect has to be renewed now and then.', 'الاحترام يحتاج إلى تجديد بين حين وآخر.'), say('Respect', 'الاحترام'), say('dark', 'عابس'), [{do: 'threaten', say: scare}, {do: 'show', what: 'folds', seconds: 4}]),
    of(sits ? 0 : 1, say('Even a boss sits down sometimes.', 'حتى الزعيم يجلس أحيانًا.'), say('A short rest', 'استراحة قصيرة'), calm, [{do: 'sit', seconds: 12}]),
    of(.7, say('Good days are for dancing.', 'الأيام الجميلة للرقص.'), say('Enjoy myself', 'الاستمتاع'), say('cheerful', 'مبتهج'), [{do: 'show', what: pick([{weight: 1, id: 'dance'}, {weight: 1, id: 'groove'}, {weight: 1, id: 'disco'}]).id, seconds: 9}]),
    of(close ? .35 : .05, say('He looked at me the wrong way.', 'نظر إليّ نظرة لم تعجبني.'), say('Settle a score', 'تصفية حساب'), say('angry', 'غاضب'), [{do: has.guns && has.ammo ? 'kill' : 'punch'}]),
    of(player ? 1.2 : 0, say('A new face. Let us see what they are made of.', 'وجه جديد. لنرَ من يكون.'), say('Meet the player', 'التعرف إلى اللاعب'), calm, [{do: 'say', who: player?.id, text: line('hello', lang, random)}])
  ]));
}
