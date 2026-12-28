// Words that carry no wish about the person. SKIP is passed over in silence; ORDINARY are
// everyday words and names (picked from SCOWL's common English words) that are close to a word
// we use. Knowing them keeps them from being "corrected" into something else.
export const SKIP = `lesson lessons الدرس درس of to at on by for from as than then also just only that this these those it its they them their there here who whom whose which what where
when while i me my mine we us our you your yours be been am will would can could should shall may might must do does did done make makes
making made create creates creating created generate generates generating build draw design render show shows give gives giving get gets
want wants wanted like likes need needs please pls plz thanks thank hello hi hey ok okay yes let lets add adds adding put puts type types
image picture photo portrait صوره الصوره model avatar figure 3 d 3d scene style sort type color colour colored coloured colors colours tone body
head one some any each both other another same around about up down out off over under into onto their beautifully slowly quickly nicely
softly gently early mid late age aged years year realistic real nice good great best better well maybe perhaps etc called named
name version random shape shaped skin-colored full-body front side back view current now today again least many
few lot lots every something anything nothing if because since until during through between against within along
doing see seeing shortly largely strongly widely looks look height weight world universe earth ever thing things person's school university college chief camera change changed changing turn switch hand hands arm arms leg legs foot feet neck finger fingers belly kitchen hospital
emergency size going goes go taking holds holding held ready cool funny outdoors tools player chess poker birthday dont know anyone away loud loudly always often still usually
sometimes tucked number waisted low high circus market store quick fast bring brings part-time favourite favorite way night nights evening tonight weekend food showing notes field next door hotel neighbour neighbor neighbours neighbors park hill sauna fan after shift grass goal catch exit order`;

/** The same for phrases. "He works as a chef" is a chef and no movement. */
export const SKIP_PHRASES = `to the crowd, to a crowd, at the crowd, in the crowd, in a crowd, for the crowd, from the police, from police, by the police, by police, works as, working as, work as, works in, working in, work in, works at, working at, work at, works for, working for, work for, high waisted, high waist, low waist,
in front of, next to, a pair of, pair of, piece of, some kind of, kind of person, right now, at the moment, night shift, day shift, on the way, on her way, on his way, on my way, how are you, good morning, good evening, can you, i want, feel free, my game, video game, for a game, on the floor, on floor, on the ground, a character, spick and span, wiping his hands, wiping her hands, lost weight, who lost, lost her, lost his`;

/** Left out, whatever else is said: words that hurt people. */
export const SLURS = `nigger, niggers, nigga, niggas, niga, nigro, negro, negroes, negress, darkie, darky, coon, sambo, jigaboo, chink, chinks, chinky, ching chong, gook, gooks, jap, japs, slant eyed, zipperhead, spic, spics,
wetback, wetbacks, beaner, beaners, kike, kikes, heeb, paki, pakis, curry muncher, raghead, ragheads, towelhead, towelheads, towel head, rag head, sand nigger, camel jockey, camel fucker, sandnigger, goatfucker, redskin, redskins,
squaw, half breed, halfbreed, gyppo, pikey, honky, retard, retards, retarded, tard, faggot, faggots, fag, fags, dyke, tranny, trannies, shemale, cripple, midget, midgets, slut, slutty, whore, bitch, cunt, thot,
زنجي, زنجيه, زنوج, عبيد, عبد اسود, عبده سودا, خول, شرموطه, شراميط, قحبه, متخلف, متخلفه, zinji, zenji, 3abeed, 3abed, abeed, sharmouta, sharmuta, 2a7ba`;

export const ORDINARY = `checking cracker bent waking paying ants pin petty cue ace oat cot seater solder raids boost prate kin orang pats lasses koran quran bots skit abyss account addressed addressing adulthood aerobic alive amassed amaze anomaly apparent appearing appointing area armory arrange
arresting atheism awaiting babe badly baffled bait bakery ballad ballot banning barber bard barred barring barrow basil bass batsman batter battled bead beak
bearing beat beech bill birdie bite bitter bland bleeding blend blind bloc block blowing boat bohemian bold bolt bone bong boob boom boon booty
bore borrow boulder bounced bout brake branded brass brave bray bread bred breed brew bring brood brothel brought brownie browny brushing budge buffer buggy
bulk bullet bump bunch bunk bunny burrow burying bush businessmen busy butt butter byte cabling cage came cameo canoe caption care casually cater causal cello
cent certain chanting char charging charle charting cheap cheat cheddar cheeky chief childhood chili chilli chilly chip choir choking choral chris chuck chute
cider cite clam class clay clicked cling clip clot clue clutter coal cock collate command commend commute completion concerted cone confessed confuse consent
contend contest context convent converge cooky cool coop cope copy core costing couch coup coveted craze creamy creation creep crime cringe crotch crumbling
crusade crushing cube culturally curiously curry curve cypress cyrus dank dare dash date deal deck deed defective deliver dense dent denying deploy depress
derive determine developed dine ding diploma dipping dire directive dirk disk distress ditch doggy draining drank dried drilling dripping drove drugged dry
dune dusk earning embarrass empire engaged entirety equator excerpt excite executed explore express failing farther fate fatigue feat feather feeling fell
ferry fest fiat file filling fine flagging flap flashed flea flee fleet fling float flush focuse folly fooling foreman forestry formally former forming
formula framing freely freeman frighten frying fury gala gale gall gallant gear gentlemen gibbon gimme glaze globe gloom goal goon gordon gotta grace
grain granted grassy grave grease greed grieving griffin grinding gripping grit groin grove growing habit hairy hall hammer hardening hart hash hate hath hay
haze heal hear heat heather hell heroe heroin herring hill hind hire hitter hive homeless hooker hooking horde horny horrify hose humane humming hungry
illegal impress incredible individually influence injure insured iron irregular irritate jade jame jasmine jolly journalism kickoff kill kink lacy ladder
lager lagging lake lame lamp landscape lattice lead leaking leap learning leash leasing leaving lecture leigh lemme letter liam lice licking lien lily limo
lionel listing litter lively load loan lobby lobe logging looming looting lose loss luck lung lush madame magically main mainly maintain mall malt mamma
mammalian manage managed mane manic manner manor mar mare marina mario married mass massage master mastery matching matter maurice max mayo meant mechanism
mediation medication menu mess message mice mile mill mind ministry mire miserably moan modesty monastery mood moron moss moth muddy mule mummy musically musk
mystery nagging nanny nighttime node noise nolan none noon normally note noun offer orthodoxy ottoman ovarian paddle paint pair palette panther papa
parish parity park parrot parry parse parson partially passed passing passion pasture patty pausing paving peacefully pearl peat peep perched persona phasing
phony photographed pike pile pinch pint pissing placing plan pleaded pleasant plot plume plush pointed pointer poised pole policemen policy polio poorest pope
port posh possess posting pounding pour precedent presented pretending preventing prey pride processor prod professionally programme protein provisional puff
pulled punishing punt pursue putt puzzle quartet quiet quit quote raffle raiding rally rang raped rapping rare rate reacting reactor readiness ready reaper
redo reed refer related relax religion rending rent reported repressed research researched resetting residing rest retire ridding ride rigging rioting
ripper ripping rise road roam roasting robbing rocket rogue rolling rope rotting rough rover royalty rubbing ruby ruin rule rung rusty ruth sack sacred saga
said sailing sample sandy sane sang saved scandal scanned scanner scare scatter scent score scout sculpture seam seat secured sedan seeing selling send sent
setting shack shaded share shed sheer shell shin shit shopping shoved sick sign simone simply sin sinking sipping site situating skilled skipped skipper slam
slander slap slave slime slip slippery slum smell smith smoothie smuggling sneaky soaring soil song sonny soon sophisticate sore spamming span spat specy
spicy spike spilled spin spit spooky spout spring squad stable stacking stain stall stare stead steal steamer steel steering sticky stiff stile sting stock
stoned store straining strapped streamed stress strike string strip struggling strung studded stuff stumble sturgeon suck sudden suing summing summit sung
supper support supportive suppressed surrender suspended suspicion swam swear sweeping sweeter swum tacking tale tally taping tapping tara teach tease teddy
tell tent terrify terry testing thee theo thine thoma thorn threw thriving tick tile till tip tire toll tong tonic total tourism traditionally trailer
trailing trainee trapping traveled travelled tread trick tried triggered trimming trunk tumor tuned turbine twain tying tyre unbelievable undergo
undergoe vale vary vast vent veto vigilant vile village vine violate violent voicing wade waffle waive wander ware wary wash wasting water watt way weave weed
week weir weld went whale whine wick wicket wield wilt win wind wiping wire wive wondering wording worry wrestle zomby zone alex`;

/** First names say man or woman and nothing else. */
export const MENS_NAMES = `aaron abdullah adam ahmad ahmed ali allen andrew andy anthony arthur ben benjamin bilal billy bobby brad brandon brian bruce carl
carlo clyde dan daniel danny dave david dennis derek edward eric ethan francis frank frankie fred gary george hamza harry hassan henry herman hugo hussein
ibrahim jack jacob jake james jason jeff jerry jim jimmy joe joey john johnny joseph juan justin karim ken kenny kevin khaled khalid kurt larry leo leonard
leonardo luca luther mahmoud marco mario martin mason matthew michael mike mohamed mohammed muhammad mustafa nick noah oliver omar oscar patrick paul pete
peter phil philip richard rick robbie robert roger ronald ross ryan sam samuel scott sean simon steve steven stuart tariq thomas tim toby todd tom tommy tony
victor walter wayne william yousef yusuf zayd diego miguel
pedro pablo jose hiroshi ivan igor sergei vladimir lars hans klaus pierre raj arjun kwame kofi liam mateo rafael fernando santiago antonio giovanni marcus nathan samir mehmet
emre amir reza felix otto boris dmitri nikolai stefan kenji takeshi tyrone jamal malik darius dylan logan connor aidan craig keith gavin duncan angus graham neil barry stanley
albert ernest harold vincent`;
export const WOMENS_NAMES = `aisha alice amanda amina amy angela anna ashley barbara betty brenda carmen chloe christine cynthia debbie diana diane donna
elizabeth emily emma eva fatima hana hannah harriet helen irene jane jennifer jenny jessica joan julia karen kate katherine kathleen laura layla leila linda
lisa louise maria marie mary maryam melissa michelle mina molly mona nancy nicole nina noor olivia pamela paula rachel rebecca sally salma sandra sara sarah
sharon sofia stella sue susan wendy yasmin zainab zoe ayesha nour victoria sophie lucy alexandra natalia natasha olga ingrid greta mei yuki priya amara isabella valentina
camila gabriela marta charlotte svetlana leah abigail hilda astrid freya sakura rosa ana anita elena irina tatiana nadia samira farah zahra miriam ruth martha margaret dorothy
joyce judy kelly heather holly claire clara julie vera nora ella mia ava aaliyah keisha latoya`;

/** Known so that they can be left out with a word about why. */
export const BRANDS = 'nike, adidas, puma, reebok, gucci, prada, chanel, dior, versace, louis vuitton, lv, balenciaga, zara, supreme, levis, lacoste, hugo boss, armani, burberry, fila, new balance';
export const FAMOUS = `messi, lionel messi, ronaldo, cristiano ronaldo, cristiano, neymar, mbappe, salah, mo salah, mohamed salah, zidane, haaland, lebron, lebron james, michael jordan,
mike tyson, muhammad ali, michael jackson, beyonce, rihanna, drake, eminem, kanye, kanye west, travis scott, taylor swift, ariana grande, billie eilish, bts, blackpink, shakira,
kim kardashian, elon musk, trump, donald trump, obama, barack obama, biden, putin, brad pitt, angelina jolie, tom cruise, will smith, the rock, dwayne johnson, johnny depp,
leonardo dicaprio, cardi b, nicki minaj, snoop dogg, tupac, bob marley, elvis, elvis presley, marilyn monroe, albert einstein, einstein, jackie chan, bruce lee, mr beast, mr bean`;

/** What people type most, the likelier word first: one slip in these is always mended. */
export const COMMON = `man woman girl boy guy lady old young tall short fat thin skinny big black white brown blue red green yellow pink purple grey orange blonde hair beard
moustache bald long curly straight eyes face skin ugly beautiful pretty handsome cute strong muscular dress shirt jeans shoes jacket hat glasses boots skirt hoodie suit
trousers pants shorts sweater coat scarf hijab sneakers sunglasses clothes african asian arab indian chinese japanese korean mexican american european turkish russian
french german italian egyptian spanish british brazilian doctor nurse soldier police teacher king queen princess wizard pirate happy sad angry smiling laughing
crying walking running sitting standing dancing sleeping eating reading talking singing playing with wearing holding person people wedding business worker frecklesponytail braids tattoo
رجل امراه بنت ولد شاب عجوز كبير صغير طويل قصير سمين نحيف تخين ضعيف اسود ابيض اسمر احمر ازرق اخضر اصفر اشقر بني وردي رمادي شعر عيون لحيه شارب شنب اصلع
جميل جميله حلو حلوه بشع قبيح فستان قميص بنطلون جاكيت جينز بدله حذاء جزمه نظاره نظارات قبعه حجاب محجبه عبايه ثوب شماغ سعودي سعوديه مصري مصريه خليجي هندي
صيني ياباني افريقي عربي تركي طبيب دكتور شرطي معلم مدرس مهندس جندي ملك حزين سعيد مبسوط غاضب زعلان يمشي يركض يرقص جالس نايم لابس لابسه يلبس تلبس`;

/** Slips that spelling rules alone get wrong. */
export const TYPOS = {__proto__: null,
  earing: 'earring', earings: 'earrings', agli: 'ugly', ugli: 'ugly', agly: 'ugly', uqly: 'ugly', ogly: 'ugly', oogly: 'ugly', beared: 'beard',
  goti: 'goatee', gotee: 'goatee', whit: 'with', adn: 'and', nad: 'and', anf: 'and', whearing: 'wearing', blk: 'black', wht: 'white', eyez: 'eyes',
  drees: 'dress', swetar: 'sweater', wmn: 'woman', u: 'you', r: 'are', w: 'with', azian: 'asian', arabe: 'arab', fet: 'fat', purpul: 'purple',
  jeens: 'jeans', haire: 'hair', hells: 'heels', siiting: 'sitting', bowtie: 'bow tie', suite: 'suit', sutie: 'suit', mustash: 'moustache', mustach: 'moustache',
  musle: 'muscle', sandles: 'sandals', closes: 'clothes', whyte: 'white', blonda: 'blonde', wuman: 'woman'
};
