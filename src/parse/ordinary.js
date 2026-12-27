// Words that carry no wish about the person. SKIP is passed over in silence; ORDINARY are
// everyday words and names (picked from SCOWL's common English words) that are close to a word
// we use. Knowing them keeps them from being "corrected" into something else.
export const SKIP = `of to at on by for from as than then also just only that this these those it its they them their there here who whom whose which what where
when while i me my mine we us our you your yours be been am will would can could should shall may might must do does did done make makes
making made create creates creating created generate generates generating build draw design render show shows give gives giving get gets
want wants wanted like likes need needs please pls plz thanks thank hello hi hey ok okay yes let lets add adds adding put puts type types
image picture photo portrait model avatar figure 3 d 3d scene style sort type color colour colored coloured colors colours tone body face
head one some any each both other another same around about up down out off over under into onto their beautifully slowly quickly nicely
softly gently early mid late age aged years year realistic real nice good great best better well maybe perhaps etc called named
name version random shape shaped skin-colored full-body front side back view current now today again more most less least many
few lot lots every everything something anything nothing if because since until during through between against within along
doing see seeing shortly largely strongly widely looks look`;

export const ORDINARY = `aaron abdullah abyss account addressed addressing adulthood aerobic ahmad ahmed aisha alex ali alive allen amanda amassed amaze amina amy
andrew andy angela anna anomaly anthony apparent appearing appointing area armory arrange arresting ashley atheism awaiting ayesha babe
badly baffled bait bakery ballad ballot banning barbara barber bard barred barring barrow basil bass batsman batter battled bead beak
bearing beat beech ben benjamin bent betty bilal bill billy birdie bite bitter bland bleeding blend blind bloc block blowing board boat
bobby bohemian bold bolt bone bong boob boom boon booty bore borrow boulder bounced bout brad brake branded brandon brass brave bray bread
bred breed brenda brew brian bring brood brothel brought brownie browny brushing budge buffer buggy bulk bullet bump bunch bunk bunny burrow
burying bush businessmen busy butt butter byte cabling cage came cameo canoe caption care carl carlo carmen casually cater causal cello cent
certain chanting char charging charle charting cheap cheat cheddar cheeky chief childhood chili chilli chilly chip chloe choir choking
choral chris christine chuck chute cider cite clam class clay clicked cling clip clot clue clutter clyde coal cock collate command commend
commute completion concerted cone confessed confuse consent contend contest context convent converge cooky cool coop cope copy core costing
couch coup coveted craze creamy creation creep crime cringe crotch crumbling crusade crushing cube culturally curiously curry curve cynthia
cypress cyrus dan daniel dank danny dare dash date david deal debbie deck deed defective deliver dennis dense dent denying deploy depress
derive determine developed diana diane dine ding diploma dipping dire directive dirk disk distress ditch doggy donna draining drank dried
drilling dripping drove drugged dry dune dusk earning edward elizabeth embarrass emily emma empire engaged entirety equator eric ethan
excerpt excite executed explore express failing farther fate fatigue fatima feat feather feeling fell ferry fest fiat file filling fine
flagging flap flashed flea flee fleet fling float flush focuse folly fooling foreman forestry formally former forming formula framing
francis frank frankie freely freeman frighten frying fury gala gale gall gallant gary gear gentlemen george gibbon gimme glaze globe gloom
goal goat goon gordon gotta grace grain granted grassy grave grease greed grieving griffin grinding gripping grit groin grove growing habit
hairy hall hammer hamza hana hannah hardening harriet harry hart hash hassan hate hath hay haze heal hear heat heather hell herman heroe
heroin herring hill hind hire hitter hive homeless hooker hooking horde horny horrify hose hugo humane humming hungry hussein ibrahim
illegal impress incredible individually influence injure insured irene iron irregular irritate jacob jade jame jane jasmine jason jennifer
jenny jerry jim jimmy joan joe joey john johnny jolly joseph journalism juan julia justin karen karim katherine kathleen ken kenny kevin
khaled khalid kickoff kill kink kurt lacy ladder lager lagging lake lame lamp landscape larry lattice laura layla lead leaking leap learning
leash leasing leaving lecture leigh leila lemme leo leonard leonardo letter liam lice licking lien lily limo linda lionel lisa listing
litter lively load loan lobby lobe logging looming looting lose loss louise luca luck lung lush luther madame magically mahmoud main mainly
maintain mall malt mamma mammalian manage managed mane manic manner manor mar marco mare maria marie marina mario married mary maryam mason
mass massage master mastery matching matter matthew maurice max mayo meant mechanism mediation medication melissa menu mess message mice
michael michelle mile mill mind ministry mire miserably moan modesty mohamed mohammed molly monastery mood moron moss moth muddy muhammad
mule mummy musically musk mustafa mystery nagging nancy nanny nicole nighttime nina noah node noise nolan none noon noor normally note noun
nour offer oliver olivia omar orthodoxy ottoman ovarian overall paddle paint pair palette pamela panther papa parish parity park parrot
parry parse parson partially passed passing passion pasture patty paul paula pausing paving peacefully pearl peat peep perched persona pete
peter phasing phony photographed pike pile pinch pint pissing placing plan pleaded pleasant plot plume plush pointed pointer poised pole
policemen policy polio poorest pope port posh possess posting pounding pour precedent presented pretending preventing prey pride processor
prod professionally programme protein provisional puff pulled punishing punt pursue putt puzzle quartet quiet quit quote raffle raiding
rally rang raped rapping rare rate reacting reactor readiness ready reaper rebecca redo redskin reed refer related relax religion rending
rent reported repressed research researched resetting residing rest retire richard ridding ride rigging rioting ripper ripping rise road
roam roasting robbie robbing robert rocket roger rogue rolling ronald rope ross rotting rough rover royalty rubbing ruby ruin rule rung
rusty ruth ryan sack sacred saga said sailing sally salma sam sample samuel sandra sandy sane sang sara sarah saved scandal scanned scanner
scare scatter scent score scott scout sculpture seam seat secured sedan seeing selling send sent setting shack shaded share sharon shed
sheer shell shin shit shopping shoved sick sign simon simone simply sin sinking sipping site situating skilled skipped skipper slam slander
slap slave slime slip slippery slum smell smith smoothie smuggling sneaky soaring sofia soil song sonny soon sophisticate sore spamming span
spat specy spicy spike spilled spin spit spooky spout spring squad stable stacking stain stall stare stead steal steamer steel steering
stella steven sticky stiff stile sting stock stoned store straining strapped streamed stress strike string strip struggling strung studded
stuff stumble sturgeon suck sudden suing suite summing summit sung supper support supportive suppressed surrender susan suspended suspicion
swam swear sweeping sweeter swum tacking tale tally taping tapping tara tariq teach tease teddy tell tent terrify terry testing thee theo
thine thoma thorn threw thriving tick tile till tim tip tire toby todd toll tom tommy tong tonic tony total tourism traditionally trailer
trailing trainee trapping traveled travelled tread trick tried triggered trimming trunk tumor tuned turbine turn twain tying tyre
unbelievable undergo undergoe vale vary vast vent veto victor vigilant vile village vine violate violent voicing wade waffle waive walter
wander ware wary wash wasting water watt way wayne weave weed week weir weld wendy went whale whine whore wick wicket wield william wilt win
wind wiping wire  wive wondering wording worry wrestle yousef yusuf zainab zayd zomby zone`;

/** Slips that spelling rules alone get wrong. */
export const TYPOS = {
  agli: 'ugly', ugli: 'ugly', uggly: 'ugly', agly: 'ugly', uqly: 'ugly', ogly: 'ugly', oogly: 'ugly', beared: 'beard', goti: 'goatee', gotee: 'goatee',
  wich: 'which', whit: 'with', wiht: 'with', wth: 'with', adn: 'and', nad: 'and', anf: 'and', waring: 'wearing', wering: 'wearing',
  whearing: 'wearing', wearin: 'wearing', blck: 'black', blk: 'black', blu: 'blue', gry: 'grey', wht: 'white', hir: 'hair', hiar: 'hair',
  eys: 'eyes', eyez: 'eyes', dres: 'dress', drees: 'dress', sweter: 'sweater', swetar: 'sweater', wmn: 'woman', wman: 'woman',
  womn: 'woman', u: 'you', r: 'are', n: 'and', w: 'with', fatt: 'fat', tal: 'tall', shrt: 'short', yung: 'young', azian: 'asian', arabe: 'arab', fet: 'fat', wite: 'white', purpul: 'purple', kng: 'king'
};
