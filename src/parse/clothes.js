// Words for garments and for people known by their clothes.

// garment | where it may sit (docs/DATA.md) | names for it / special kinds of it | what else
// to look for when the wardrobe has no such garment
const GARMENTS = `
t shirt      | top          | t shirt, tshirt, tee, tee shirt / graphic tee | shirt, top
shirt        | top          | shirt, dress shirt, button up, button down, button up shirt, button down shirt, buttoned shirt, collared shirt, oxford shirt / flannel shirt, denim shirt, flannel | blouse, polo, t shirt
polo         | top          | polo, polo shirt | shirt, t shirt
blouse       | top          | blouse | shirt, top
tank top     | top          | tank top, tank, vest top, singlet, sleeveless top, sleeveless shirt, undershirt / camisole, cami, crop top, halter top, bodice | t shirt, top
top          | top          | top, tops | t shirt, blouse, shirt
sweater      | top outer    | sweater, jumper, pullover, knitwear, wool sweater / turtleneck, turtle neck, roll neck, christmas sweater | hoodie, sweatshirt, cardigan, shirt
hoodie       | top outer    | hoodie, hoody, sweatshirt, hooded sweatshirt, sweat shirt | sweater, jacket
tunic        | top dress    | tunic / kurta, kameez, viking tunic | shirt, robe, blouse
cardigan     | outer top    | cardigan | sweater, jacket
vest         | outer top    | vest, waistcoat, gilet / safety vest, hi vis vest | jacket, tank top
jacket       | outer        | jacket / bomber, bomber jacket, leather jacket, denim jacket, jean jacket, jeans jacket, windbreaker, puffer, puffer jacket, biker jacket, motorcycle jacket, anorak, parka, varsity jacket, track jacket, fleece | coat, blazer, hoodie
blazer       | outer        | blazer, suit jacket, sport coat, sports jacket / dinner jacket | jacket, suit
coat         | outer        | coat, overcoat, winter coat, long coat / trench coat, trenchcoat, trench, raincoat, rain coat, fur coat | jacket
lab coat     | outer        | lab coat, labcoat, white coat, doctor coat | coat, medical, doctor
cape         | outer        | cape, cloak / poncho |
bisht        | outer        | bisht | cloak, coat
trousers     | bottom       | trousers, pants, slacks, dress pants, suit pants, bottoms / chinos, khakis, cargo pants, cargos, cargo trousers, corduroys | jeans, joggers
jeans        | bottom       | jeans, denim pants, denim trousers / skinny jeans, baggy jeans | trousers
joggers      | bottom       | joggers, sweatpants, sweat pants, track pants, jogging pants, jogging bottoms | trousers, leggings
leggings     | bottom       | leggings, yoga pants | joggers, trousers
harem        | bottom       | harem pants, harem trousers, sirwal, shalwar, baggy pants | trousers
shorts       | bottom       | shorts, short pants, bermudas / denim shorts, jean shorts, cargo shorts | trousers
skirt        | bottom       | skirt / mini skirt, miniskirt, long skirt, maxi skirt, midi skirt, pencil skirt, pleated skirt, kilt, tutu | dress
dress        | dress        | dress, frock / gown, sundress, sun dress, summer dress, evening gown, evening dress, cocktail dress, mini dress, minidress, midi dress, maxi dress, ball gown, party dress, prom dress, shift dress, halter dress, wedding dress | skirt, blouse
jumpsuit     | suit dress   | jumpsuit, overalls, dungarees, boiler suit, coveralls / romper, playsuit, bodysuit | trousers
suit         | suit full    | suit, business suit, suit and tie, three piece suit, dinner suit, formal suit, pantsuit / tuxedo, tux | blazer
tracksuit    | suit full    | tracksuit, track suit, jogging suit | sport
uniform      | full suit    | uniform | work
scrubs       | full suit    | scrubs, medical scrubs | medical, doctor, nurse
swimsuit     | suit full    | swimsuit, swimwear, bathing suit, burkini / bikini, swim shorts, swimming trunks, swim trunks | swim, sport
pyjamas      | suit         | pyjamas, pajamas, pyjama, pajama, pjs, nightwear, sleepwear / nightgown, nightie | sleep
kimono       | dress suit   | kimono, yukata / hanfu, hanbok | robe
sari         | dress suit   | sari, saree / lehenga, ao dai, qipao, cheongsam | long dress, dress
salwar       | suit dress   | salwar, salwar kameez, shalwar kameez | tunic, long dress
abaya        | dress outer  | abaya, abayah, abaaya, jilbab, chador, burqa, burka / kaftan, caftan | long dress, robe, modest, dress
thobe        | dress suit   | thobe, thawb, thaub, thoub, dishdasha, dishdash, kandura, kandoura, jalabiya, jalabiyya, jellabiya, galabiya, galabeya, djellaba, jubba | robe, abaya
robe         | dress outer  | robe, robes / bathrobe, monk robe | cloak, coat, dress
armor        | full suit    | armor, armour, plate armor / chain mail, chainmail | knight, warrior
costume      | full suit    | costume | fantasy
hijab        | scarf head   | hijab, hejab, head scarf, headscarf, veil, shayla, shaila, khimar / niqab | shawl
keffiyeh     | head scarf   | keffiyeh, keffiya, kufiya, kuffiyeh, kuffiya, kaffiyeh, ghutra, gutra, ghutrah, shemagh, shmagh, shumagh, agal, igal | arab headdress
turban       | head scarf   | turban, imama, dastar | keffiyeh
skullcap     | head         | skullcap, skull cap, prayer cap, taqiyah, kufi, topi, kippah, yarmulke | beanie
hat          | head         | hat / fedora, cowboy hat, top hat, bowler hat, panama hat, sun hat, sunhat, straw hat, cloche, bucket hat, beret | cap
cap          | head         | cap, baseball cap, snapback / flat cap | hat
beanie       | head         | beanie, winter hat, wool hat, woolly hat, knit cap, knitted hat, bobble hat | cap, hat
helmet       | head         | helmet / hard hat, hardhat, motorcycle helmet, bike helmet | cap
santa hat    | head         | santa hat, christmas hat, xmas hat |
wizard hat   | head         | wizard hat, witch hat, pointy hat | wizard hood
crown        | head         | crown, tiara, diadem |
hood         | head         | hood |
horns        | head         | horns |
glasses      | face         | glasses, eyeglasses, spectacles, specs, reading glasses, eyewear, spectacle / round glasses, nerd glasses | sunglasses
sunglasses   | face         | sunglasses, sun glasses, shades, dark glasses, sunnies / aviators | glasses
mask         | face head    | mask, face mask / surgical mask, domino mask, eye mask |
visor        | face         | visor |
scarf        | neck         | scarf, neck scarf |
shawl        | scarf neck   | shawl, pashmina | hijab
tie          | neck         | tie, necktie, bow tie, bowtie |
necklace     | neck         | necklace, chain, pendant |
gloves       | hands        | gloves, mittens |
socks        | socks under  | socks / stockings, tights, pantyhose, knee socks, nylons |
sneakers     | shoes        | sneakers, trainers, running shoes, sport shoes, sports shoes, tennis shoes, gym shoes, converse | shoes
boots        | shoes        | boots / ankle boots, combat boots, knee boots, knee high boots, cowboy boots, leather boots, work boots, thigh boots | shoes
heels        | shoes        | heels, high heels, pumps, stilettos, high heel shoes, heeled shoes | court shoes, flats, ballet flats, flat shoes, dress shoes, shoes
sandals      | shoes        | sandals, flip flops, flipflops, slippers, slides | shoes
shoes        | shoes        | shoes, footwear / dress shoes, loafers, oxfords, flats, ballet flats, brogues, leather shoes, moccasins, clogs | sneakers, boots`;

const list = text => text.split(',').map(s => s.trim()).filter(Boolean);
const rows = text => text.trim().split('\n').map(line => line.split('|').map(s => s.trim()));

export const GARMENT = Object.fromEntries(rows(GARMENTS).map(([id, slots, words, near]) =>
  [id, {id, slots: slots.split(' '), words: list(words.split('/')[0]), kinds: list(words.split('/')[1] ?? ''), near: list(near)}]));
/** What to put together when the wardrobe has the parts of an outfit but not the whole. */
export const PARTS = {tracksuit: ['track jacket', 'track pants'], pyjamas: ['t shirt', 'pyjama bottoms'], salwar: ['tunic', 'trousers']};

// role | words | what to look for in the wardrobe | style | garments to fall back on | usual colour.
// m/f at the start: the word itself says man or woman.
const ROLES = `
doctor       | doctor, physician, medic, surgeon, dentist, vet, veterinarian, paramedic, pharmacist, dr | doctor, surgeon, lab coat, scrubs | work | lab coat, shirt, trousers
nurse        | nurse, midwife, caregiver | nurse, scrubs, hospital | work | scrubs
police       | police, police officer, policeman m, policewoman f, cop, sheriff, constable, patrol officer, detective | police, police officer, cop | work | shirt, trousers, cap
firefighter  | firefighter, fire fighter, fireman m, firewoman f | firefighter, fireman | work | jacket, trousers, helmet, boots
soldier      | soldier, army, military, marine, army officer, trooper, veteran, sergeant, commando, army man m, navy seal | soldier, army, military uniform, camouflage | work | jacket, trousers, boots
pilot        | pilot, aviator, airline pilot, captain, flight attendant, stewardess f, air hostess f, steward m, cabin crew | pilot, airline, captain | work | shirt, trousers, tie
security     | security, security guard, guard, bodyguard, bouncer, secret agent, spy | security guard, security, guard, bodyguard, business suit | work | suit
chef         | chef, cook, baker, head chef, butcher | chef, cook, kitchen | work | shirt, trousers
waiter       | waiter m, waitress f, barista, bartender, barman m, barmaid f, server, butler m, maid f, housekeeper | waiter, waitress, bartender, waistcoat | work | shirt, vest, trousers
builder      | builder, construction worker, construction, worker, labourer, laborer, handyman m, plumber, electrician, carpenter, painter and decorator, roofer, welder, miner, factory worker, workman m | builder, construction worker, hard hat, high visibility vest, overalls | work | overalls, helmet, boots
engineer     | engineer, architect, technician | engineer, hard hat, construction worker | work | shirt, trousers, helmet
mechanic     | mechanic, car mechanic, repairman m | mechanic, overalls, dungarees | work | overalls, boots
cleaner      | cleaner, janitor, cleaning lady f, caretaker | cleaner, janitor, overalls, dungarees | work | overalls, sneakers
shop         | shopkeeper, shop assistant, salesman m, saleswoman f, seller, cashier, barber, hairdresser, stylist, receptionist | waistcoat, polo | casual | shirt, trousers
prisoner     | prisoner, inmate, convict | prisoner, prison uniform | casual | orange t shirt, orange trousers, white sneakers
thief        | thief, burglar, robber, bank robber, criminal | burglar | casual | black turtleneck, black trousers, sneakers, beanie
homeless     | homeless, beggar | homeless | casual | hoodie, ripped jeans, boots, beanie
rabbi        | rabbi m | rabbi, skullcap | formal | black suit, skullcap
farmer       | farmer, peasant, rancher | farmer, dungarees, gardener | work | overalls, boots, hat
gardener     | gardener, landscaper, florist | gardener, farmer, dungarees | work | overalls, boots, hat
lumberjack   | lumberjack m, woodcutter, woodsman m, logger, forester | lumberjack, lumberjack shirt, flannel shirt | work | shirt, jeans, boots
courier      | courier, delivery man m, delivery driver, delivery, deliveryman m, postman m, mailman m, mail carrier, delivery guy m, delivery person | delivery, courier, postman | work | polo, trousers, cap
driver       | driver, taxi driver, truck driver, trucker, bus driver | driver | casual | jacket, jeans, cap
business     | businessman m, business man m, businesswoman f, business woman f, business person, businessperson, business, manager, boss, ceo, executive, office worker, lawyer, attorney, banker, accountant, politician, president, consultant, salesman m, saleswoman f, secretary, realtor, judge, diplomat, minister, entrepreneur | businessman, businesswoman, business suit, office suit | formal | suit
teacher      | teacher, professor, librarian, lecturer | teacher, professor | formal | shirt, trousers, shoes
student      | student, college student, university student, nerd, geek | student | casual | hoodie, jeans, sneakers
scientist    | scientist, researcher, chemist, lab worker, lab technician | scientist, lab coat | work | lab coat, shirt, trousers
programmer   | programmer, developer, coder, hacker, software engineer, gamer, streamer, youtuber, influencer | hoodie | casual | hoodie, jeans, sneakers
reporter     | reporter, journalist, news anchor, presenter, tv host, writer, author, poet, philosopher | blazer, business suit | formal | blazer, trousers
photographer | photographer, tourist, traveler, traveller, backpacker, hiker, explorer | fishing vest, outdoors, hiking shoes | casual | t shirt, vest, cargo pants, boots
artist       | artist, painter, sculptor, musician, guitarist, drummer, actor m, actress f, singer, pop star, popstar, rapper, dj, hipster, hippie | artist, painter | casual | shirt, jeans
athlete      | athlete, football player, american football player, footballer, soccer player, basketball player, tennis player, runner, jogger, gymnast, coach, personal trainer, sportsman m, sportswoman f, cyclist, golfer, volleyball player, skater | athlete, sport shirt, gym shirt, football kit | sport | t shirt, shorts, sneakers
fighter      | boxer, wrestler, fighter, mma fighter, martial artist, karate, judo, kickboxer | boxer, fighter | sport | tank top, shorts
swimmer      | swimmer, surfer, diver, scuba diver, lifeguard | swimmer, wetsuit, surfer, diver | swim | tank top, shorts
dancer       | dancer, break dancer, hip hop dancer | dancer | casual | top, leggings, sneakers
ballet       | ballerina f, ballet dancer | ballerina, ballet | formal | camisole, tutu, ballet flats
partygoer    | party, party girl f, partygoer, clubber, club | party dress, party suit | formal | dress, heels
model        | fashion model, supermodel, celebrity, movie star, film star | evening gown, evening dress, tuxedo | formal | dress, heels
priest       | priest m, pastor, vicar, bishop m, monk m, friar m | monk, priest, monk robe | traditional | robe
nun          | nun f | nun, monk robe | modest | long dress, hijab | black
sheikh       | sheikh m, sheik m, shaikh m, emir m, imam m | sheikh, thobe, dishdasha, kandura | traditional | thobe, keffiyeh, sandals | white
king         | king m, emperor m, sultan m, pharaoh m, prince m, duke m, nobleman m, lord m | king, royal, prince | fantasy | burgundy robe, boots
queen        | queen f, empress f, princess f, duchess f, noblewoman f, sultana f, cinderella f | queen, princess, ball gown | formal | gown
knight       | knight, paladin, crusader | knight, armor, armour, warrior | fantasy | armor, knight helmet, boots
warrior      | warrior, gladiator m, barbarian, amazon f, spartan m | warrior, barbarian, viking | fantasy | tunic, trousers, boots
samurai      | samurai, ronin m | samurai, kimono | traditional | navy kimono, sandals
ninja        | ninja, assassin | ninja, spy suit | fantasy | black turtleneck, black trousers, black shoes, hero hood
viking       | viking, norseman m, dwarf warrior | viking, viking tunic | fantasy | viking tunic, viking trousers, viking boots
pirate       | pirate, sailor, seaman m, buccaneer | pirate, pirate boots | fantasy | shirt, trousers, boots
wizard       | wizard m, sorcerer m, mage, magician, warlock m, gandalf m, druid, alchemist | wizard, wizard robe, sorcerer, mage | fantasy | wizard robe, wizard hood, boots
witch        | witch f, sorceress f, enchantress f | witch, sorcerer, wizard robe | fantasy | wizard robe, wizard hood, boots
elf          | elf, fairy f, hobbit, villager, medieval | elf, medieval tunic, medieval trousers, elf boots | fantasy | tunic, trousers, boots
superhero    | superhero, super hero, hero, superwoman f, superman m, superheroine f, heroine f, vigilante, batman m | superhero, hero suit, hero costume | fantasy | bodysuit, boots, eye mask
villain      | villain, supervillain, vampire, dracula m, devil, demon | villain, devil, demon, vampire | formal | black suit, cape
zombie       | zombie, monster | zombie, monster | casual | shirt, ripped jeans, boots
astronaut    | astronaut, cosmonaut, spaceman m, space man m, spacewoman f | astronaut, space suit | fantasy | jumpsuit, boots, helmet
cyborg       | cyborg, robot, android, cyberpunk, alien, sci fi, scifi, futuristic | cyborg, robot, sci fi, cyberpunk, futuristic | fantasy | jumpsuit, boots, visor
cowboy       | cowboy m, cowgirl f, gunslinger, western | cowboy, cowboy shirt, western shirt, cowboy hat, cowboy boots | casual | shirt, jeans, boots, cowboy hat
biker        | biker, motorcyclist, motorcycle rider | biker, biker jacket, leather jacket | casual | leather jacket, jeans, boots
rocker       | rocker, punk, metalhead, rock star, rockstar | rocker, punk | casual | leather jacket, t shirt, ripped jeans, boots
goth         | goth, gothic, emo | goth, goth shoes | casual | black jacket, black trousers, black boots | black
gentleman    | dandy, aristocrat, gangster, mafia, mobster, private eye | gangster suit, pinstripe suit, three piece, suit | formal | suit, fedora
bride        | bride f | bride, wedding dress, bridal gown | formal | wedding dress, heels | white
groom        | groom m, best man m | groom, wedding suit, tuxedo | formal | suit
santa        | santa m, santa claus m, father christmas m | santa, santa hat, santa boots | fantasy | red jacket, red trousers, santa hat, boots | red
clown        | clown, jester, joker | clown, jester | fantasy | shirt, trousers`;

/** The style these garments bring with them. */
export const GARMENT_STYLE = {swimsuit: 'swim', pyjamas: 'sleep', armor: 'fantasy', costume: 'fantasy', uniform: 'work', scrubs: 'work', tracksuit: 'sport'};

/** What colour these are when none is given. */
export const USUAL = {'wedding dress': 'white'};

export const ROLE = {};
/** [{words, role, gender}] */
export const ROLE_WORDS = [];
for (const [id, words, want, style, parts, color] of rows(ROLES)) {
  ROLE[id] = {id, want: list(want), style, parts: list(parts), color};
  for (const entry of list(words)) {
    const [, word, sex] = entry.match(/^(.*?)(?: ([mf]))?$/);
    ROLE_WORDS.push({word, role: id, gender: sex && (sex === 'm' ? 1 : 0)});
  }
}

export const STYLES = {
  casual: 'casual, everyday, streetwear, street style, street, laid back, simple',
  formal: 'formal, elegant, fancy, classy, smart, dressy, chic, professional, office, sophisticated, black tie, well dressed',
  sport: 'sporty, sport, sports, gym, sportive, athleisure, gym clothes, gym wear, sportswear, sports wear, workout clothes, sports clothes, activewear',
  modest: 'modest, conservative, covered, modestly dressed',
  traditional: 'traditional, folk, cultural, ethnic, national dress',
  fantasy: 'fantasy, magical, cosplay, fairytale, mythical',
  sleep: 'bedtime', swim: 'beach, swimming pool', work: 'work clothes, workwear'
};

// Words that pick one garment over another of the same kind.
export const PATTERNS = {
  striped: 'striped, stripes, stripe, stripy, pinstripe', checked: 'checked, checkered, chequered, plaid, tartan, check',
  dotted: 'polka dot, polka dots, dotted, spotted', floral: 'floral, flowery, flowered, flower pattern',
  camouflage: 'camouflage, camo', leopard: 'leopard, leopard print, animal print, zebra print',
  leather: 'leather', denim: 'denim', lace: 'lace', wool: 'wool, woolen, woollen, knitted, knit', silk: 'silk, satin, silky',
  velvet: 'velvet', cotton: 'cotton', linen: 'linen', fur: 'fur, furry', ripped: 'ripped, torn, distressed', baggy: 'baggy, loose, oversized, wide',
  tight: 'tight, fitted, skinny, slim fit, tight fitting', sleeveless: 'sleeveless, strapless, off shoulder', 'long sleeve': 'long sleeve, long sleeved, long sleeves',
  'short sleeve': 'short sleeve, short sleeved, short sleeves', hooded: 'hooded', pleated: 'pleated', ruffled: 'ruffled, ruffle, frilly', tiered: 'tiered',
  round: 'round', plain: 'plain', patterned: 'patterned, printed, graphic, colorful, colourful'
};
