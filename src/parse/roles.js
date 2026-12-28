// People known by their clothes: jobs, sports and characters from stories.
import {list, rows} from './clothes.js';

// role | words | what to look for in the wardrobe | style | garments to make it up from | more.
// m/f after a word: the word itself says man or woman. In the garments, "m:" and "f:" are for
// him and for her, "burgundy+gold monk robe" gives two colours, and "crown!" is left out rather
// than replaced by something like it. A want of "-" keeps the word itself from being looked for.
// more: a colour for all clothes, "skin #rrggbb .4" to tint the skin, "barefoot", "does <movement>",
// "beard" for the men, "age 62-78", "weight 1.4".
const ROLES = `
surgeon      | surgeon | surgeon, scrubs | work | scrubs |
doctor       | doctor, physician, medic, dentist, vet, veterinarian, pharmacist, general practitioner, dr | doctor, surgeon, lab coat, scrubs | work | lab coat, shirt, trousers |
paramedic    | paramedic, ambulance driver, emt, first aid, rescue worker, first responder | paramedic, ambulance | work | blue shirt, navy trousers, black boots |
nurse        | nurse, midwife, caregiver, carer | nurse, scrubs, hospital | work | scrubs |
police       | police, police officer, policeman m, policewoman f, cop, sheriff, constable, patrol officer, law enforcement, traffic police | police, police officer, cop | work | navy shirt, black trousers, cap, black boots |
detective    | detective, investigator, inspector, private eye, sherlock holmes m | -, private eye | formal | trench coat!, brown suit, dress shoes, fedora |
firefighter  | firefighter, fire fighter, fireman m, firewoman f | firefighter, fireman | work | jacket, trousers, helmet, boots |
soldier      | soldier, army, military, marine, army officer, trooper, veteran, sergeant, colonel, lieutenant, commando, army man m, navy seal | soldier, army, military uniform, camouflage | work | olive jacket, cargo pants, black boots |
attendant    | flight attendant, stewardess f, air hostess f, steward m, cabin crew | - | formal | f:dark blue suit with skirt, m:dark blue suit, f:black flats, m:black shoes |
pilot        | pilot, aviator, airline pilot, captain | pilot, airline, captain | work | shirt, trousers, tie |
sailor       | sailor, seaman m, ship captain, sea captain, navy, navy officer, admiral | sailor, navy officer, ship captain | work | white shirt, navy trousers, black shoes |
security     | security, security guard, guard, bouncer, warden, prison guard | security guard, security, guard | work | black shirt, black trousers, black shoes |
agent        | bodyguard, secret agent, spy, secret service, agent, fbi agent, james bond m, men in black, hitman m, mafia boss, mafia, mobster m, gangster | bodyguard, gangster | formal | black suit, black shoes, sunglasses |
chef         | chef, cook, baker, head chef, butcher | chef, cook, kitchen | work | white shirt, black trousers |
waiter       | waiter m, waitress f, barista, bartender, barman m, barmaid f, server, butler m, maid f, housekeeper | -, barman, waistcoat | smart | white shirt, black dress pants, black shoes |
builder      | builder, construction worker, construction, worker, labourer, laborer, handyman m, plumber, electrician, carpenter, painter and decorator, roofer, welder, miner, factory worker, workman m, road worker | builder, construction worker, hard hat, high visibility vest, overalls | work | overalls, helmet, boots |
engineer     | engineer, architect, technician, mechanical engineer, civil engineer | engineer, hard hat | work | shirt, trousers, helmet |
mechanic     | mechanic, car mechanic, repairman m | mechanic, overalls, dungarees | work | overalls, boots |
cleaner      | cleaner, janitor, cleaning lady f, cleaning woman f, caretaker, sweeper, street sweeper, street cleaner | cleaner, janitor, overalls, dungarees | work | overalls, sneakers |
shop         | shopkeeper, shop owner, store owner, business owner, restaurant owner, shop assistant, seller, market seller, vendor, merchant, cashier, barber, hairdresser, stylist, fishmonger, grocer, greengrocer, receptionist, tailor | shopkeeper | smart | shirt, trousers |
prisoner     | prisoner, inmate, convict | prisoner, prison uniform | casual | orange t shirt, orange joggers, white sneakers |
thief        | thief, burglar, robber, bank robber, criminal, thug | burglar | casual | black turtleneck, black trousers, black sneakers, black beanie |
homeless     | homeless, beggar, poor, tramp | homeless | casual | grey sweater, ripped jeans, brown boots |
rabbi        | rabbi m | rabbi | formal | black suit, skullcap |
farmer       | farmer, peasant, rancher, beekeeper, shepherd | farmer, dungarees, gardener | work | overalls, boots, straw hat |
gardener     | gardener, landscaper, florist | gardener, farmer, dungarees | work | overalls, boots, straw hat |
hunter       | hunter, fisherman m, angler, forest ranger, ranger, zookeeper, zoo keeper, safari, scout, scout leader, boy scout leader, boy scout m, girl scout f | hunting vest, fishing vest | casual | olive vest, olive cargo pants, brown boots, bucket hat |
lumberjack   | lumberjack m, woodcutter, woodsman m, logger, forester | lumberjack, lumberjack shirt, flannel shirt | casual | flannel shirt, jeans, brown boots |
courier      | courier, delivery man m, delivery driver, delivery, deliveryman m, postman m, mailman m, mail carrier, delivery guy m, delivery person | delivery, courier, postman | casual | polo, trousers, cap |
driver       | driver, taxi driver, truck driver, trucker, bus driver | driver | casual | shirt, jeans |
conductor    | train conductor, bus conductor, ticket inspector, train driver, station master | - | work | suit vest, dark blue trousers, black shoes, black cap |
racer        | race driver, racing driver, racer, formula one driver, f1 driver | race driver, racing suit | fantasy | red jumpsuit |
business     | businessman m, business man m, businesswoman f, business woman f, business person, businessperson, business, manager, boss, ceo, executive, office worker, lawyer, attorney, banker, accountant, politician, president, prime minister, consultant, salesman m, saleswoman f, secretary, realtor, judge, diplomat, minister, entrepreneur, salaryman m, real estate agent, estate agent, travel agent, insurance agent, news anchor, news presenter, newsreader, news reader, presenter, tv presenter, tv host, talk show host, millionaire, billionaire | businessman, businesswoman, business suit, office suit | formal | suit, dress shoes |
teacher      | teacher, headteacher, headmaster m, headmistress f, school principal, schoolteacher, school teacher, kindergarten teacher, nursery teacher, primary school teacher, professor, librarian, lecturer, scholar | teacher, professor | smart | shirt, trousers, dress shoes |
student      | student, graduate, college student, university student, nerd, nerdy, geek, geeky | student | casual | hoodie, jeans, sneakers |
pupil        | school uniform, in school uniform, in a school uniform, school outfit | school uniform | smart | white shirt, dark blue trousers, black shoes |
scientist    | scientist, researcher, chemist, lab worker, lab technician, mad scientist | scientist, lab coat | work | lab coat, shirt, trousers |
programmer   | programmer, developer, coder, hacker, software engineer, gamer, streamer, youtuber | programmer | casual | hoodie, jeans, sneakers |
reporter     | reporter, journalist, writer, author, poet, philosopher | reporter | smart | blazer, trousers, dress shoes |
photographer | photographer, tourist, traveler, traveller, backpacker, hiker, sherpa, mountaineer, climber, trekker, explorer, camper, archaeologist, mountain climber, rock climber | hiking shoes | casual | shirt, cargo pants, hiking shoes |
crafter      | potter, weaver, craftsman m, craftswoman f, artisan | - | casual | shirt, jeans |
artist       | artist, painter, sculptor | artist, painter | casual | white shirt, jeans, beret |
musician     | musician, jazz musician, rock musician, street musician, dj, hipster, influencer, fashion blogger, tiktoker | hipster | casual | printed t shirt, black jeans, sneakers |
guitarist    | guitarist, bassist | hipster | casual | printed t shirt, black jeans, sneakers | does guitar
drummer      | drummer, percussionist | hipster | casual | printed t shirt, black jeans, sneakers | does drums
mariachi     | mariachi, mariachi singer, mariachi musician | - | formal | m:black suit, f:black skirt, f:white blouse, black shoes, cowboy hat! | does guitar
rapper       | rapper, gangster rapper, hip hop artist, hip hop singer, gangsta, hip hop, hiphop, hip hop style, hiphop style | rapper | casual | hoodie, baggy jeans, high tops, cap |
singer       | singer, pop star, popstar, opera singer, pop singer, jazz singer, vocalist | performer | smart | m:black blazer, f:party dress, m:black trousers, m:black shoes | does sing
performer    | kpop, k pop, kpop idol, idol, boy band m, girl group f, drag queen, actor m, actress f, pianist, violinist | performer | smart | m:black blazer, f:party dress, m:black trousers, m:black shoes |
athlete      | athlete, runner, jogger, sprinter, marathon runner, coach, football coach, soccer coach, basketball coach, tennis coach, swimming coach, gym teacher, personal trainer, gym trainer, gym coach, fitness coach, fitness instructor, fitness trainer, sportsman m, sportswoman f, sports man m, sports woman f | runner, running shirt, gym shirt | sport | sport tank top, sport shorts, running shoes |
footballer   | football player, footballer, soccer player, rugby player, goalkeeper, football fan, soccer fan, football supporter, sports fan | footballer, soccer player, football kit | sport | football shirt, football shorts, sneakers |
basketball   | basketball player, basket player, basket ball player, basketballer, nba player | basketball player | sport | gym shirt, basketball shorts, basketball shoes |
tennis       | tennis player, volleyball player, badminton player, squash player, table tennis player | tennis player | sport | white t shirt, white shorts, tennis shoes, headband |
gymnast      | gymnast, yoga teacher, yoga instructor, acrobat | gymnast | sport | fitted t shirt, leggings | barefoot
referee      | referee, umpire | referee | sport | black t shirt, black shorts, black sneakers |
fencer       | fencer | - | sport | white sweatshirt, white joggers, white sneakers |
rider        | horse rider, horseback rider, equestrian, jockey | riding | smart | black blazer, white trousers, black knee boots |
golfer       | golfer, golf player | golfer, golf shirt | casual | polo, chinos, white sneakers, cap |
cyclist      | cyclist, bike rider, biker boy | cyclist | sport | sports top, cycling shorts, sneakers |
skier        | skier, snowboarder, ski instructor, ski teacher | - | sport | field jacket, track pants, winter boots, beanie |
skater       | skater, skateboarder, skater boy m, skater girl f | skater | casual | hoodie, baggy jeans, skate shoes, beanie |
cheerleader  | cheerleader f | cheerleader | sport | red t shirt, white short skirt, white sneakers |
americanball | american football player, baseball player, hockey player, cricketer, cricket player | baseball player | sport | jersey, track pants, sneakers, cap |
boxer        | boxer, boxing coach, wrestler, fighter, mma fighter, kickboxer, bodybuilder type | boxer, fighter | sport | sport tank top, black gym shorts, black high tops |
martial      | martial artist, karate teacher, karate instructor, judo teacher, martial arts teacher, karate, judo, taekwondo, karate master, kung fu master, sensei, kungfu, karate fighter, judo fighter, taekwondo fighter, black belt | karate, judo, martial artist | sport | white sweatshirt, white joggers | barefoot
swimmer      | swimmer, lifeguard | swimmer | swim | sport tank top, swim shorts | barefoot
diver        | diver, scuba diver, surfer, surfer dude m, surfer girl f | diver, surfer, wetsuit | swim | wetsuit | barefoot
dancer       | dancer, dance teacher, dance instructor, samba dancer | dancer | casual | fitted t shirt, joggers, sneakers | does dance
hiphopdancer | hip hop dancer, break dancer, street dancer | dancer | casual | hoodie, joggers, high tops | does hiphop
flamenco     | flamenco dancer, salsa dancer, tango dancer, belly dancer f | flamenco | formal | f:red long dress, m:black dress shirt, m:black dress pants, m:black shoes | does dance
ballet       | ballerina f, ballet dancer, figure skater, ice skater, ice dancer | ballerina, ballet | casual | f:pink camisole, f:pink ruffle skirt, m:white fitted t shirt, m:black leggings, f:ballet flats, m:black sneakers | does dance
partygoer    | party, party girl f, partygoer, clubber, club, nightclub, night club, clubbing, birthday party, disco, bridesmaid f | party | formal | f:party dress, m:black shirt, m:black dress pants |
model        | fashion model, like a model, supermodel, celebrity, movie star, film star, miss universe f, beauty queen f, miss world f | evening gown, evening dress, tuxedo | formal | f:evening gown, m:tuxedo |
rich         | rich, wealthy | luxury | formal | f:evening gown, m:suit, dress shoes |
priest       | priest m, pastor, vicar, bishop m, monk m, friar m, pope m, archbishop m | priest, monk, monk robe | traditional | robe |
buddhist     | buddhist monk m, shaolin monk m, shaolin m, buddhist, tibetan monk m | - | traditional | orange+yellow monk robe, sandals |
nun          | nun f | nun, monk robe | modest | black long dress, black hijab, black shoes | black
sheikh       | sheikh m, sheik m, shaikh m, emir m, imam m | sheikh, thobe, dishdasha, kandura | traditional | white thobe, keffiyeh, sandals |
king         | king m, emperor m, pharaoh m, julius caesar m | king, royal | fantasy | burgundy+gold monk robe, black boots, crown!, cape! |
sultan       | sultan m, caliph m, aladdin m, maharaja m | sultan | fantasy | dark blue+gold monk robe, black boots, turban! |
prince       | prince m, prince charming m, duke m, nobleman m, lord m | prince | formal | tuxedo, dress shoes, crown! | age 19-36
queen        | queen f, empress f, cleopatra f, duchess f, noblewoman f, sultana f | queen, royal | formal | burgundy gown, crown! |
princess     | princess f, cinderella f, snow white f, elsa f, rapunzel f, barbie f, fairy princess f, disney princess f | princess, ball gown | formal | gown, crown! | age 19-32
knight       | knight, paladin, crusader, king arthur m | knight, armor, armour | fantasy | grey viking tunic, brown breeches, brown viking boots |
warrior      | warrior, barbarian, amazon f, conan m | warrior, barbarian, viking | fantasy | viking tunic, breeches, viking boots |
gladiator    | gladiator m, spartan m, roman soldier m, roman, greek god m, zeus m, caveman m, cavewoman f, tarzan m | gladiator, spartan, roman | fantasy | brown viking tunic, brown shorts, sandals |
goddess      | goddess f, greek goddess f, angel, saint | angel, goddess | fantasy | f:white long dress, m:white+gold monk robe | barefoot
samurai      | samurai, ronin m | samurai | traditional | navy+grey kimono, black sandals |
geisha       | geisha f | geisha, kimono | traditional | burgundy kimono, sandals |
ninja        | ninja, assassin | ninja, spy suit | fantasy | black turtleneck, black trousers, black flats, black balaclava |
viking       | viking, norseman m, thor m | viking, viking tunic | fantasy | viking tunic, viking trousers, viking boots |
pirate       | pirate, buccaneer, jack sparrow m, captain hook m | pirate, pirate coat, pirate shirt | fantasy | striped shirt, brown breeches, dark brown pirate boots, pirate hat!, bandana!, eye patch! |
wizard       | wizard m, sorcerer m, mage, warlock m, gandalf m, merlin m, dumbledore m, druid, alchemist | wizard, wizard robe, sorcerer, mage | fantasy | wizard robe, wizard hood, black boots | beard, age 50-78
magician     | magician, harry potter m, apprentice | wizard robe, sorcerer, mage | fantasy | wizard robe, black boots |
witch        | witch f, sorceress f, enchantress f, hermione f | witch, sorcerer, wizard robe | fantasy | black+purple wizard robe, witch hat!, wizard hood, black boots |
elf          | elf, fairy f, hobbit, peter pan m, legolas m, dwarf warrior | elf, medieval tunic | fantasy | green tunic, brown breeches, elf boots |
villager     | villager, medieval, medieval peasant, robin hood m, blacksmith m | medieval, medieval tunic | fantasy | brown viking tunic, brown breeches, brown viking boots |
superhero    | superhero, super hero, hero, superheroine f, heroine f, vigilante, avenger, marvel, spiderman m, spider man m, ironman m, iron man m, the flash m, deadpool m | superhero, hero suit, hero costume | fantasy | jumpsuit, superhero boots, cape! |
blue hero    | superman m, superwoman f, supergirl f, wonder woman f, captain america m | superhero, hero suit, hero costume | fantasy | blue hero suit, red superhero boots, red cape! |
dark hero    | batman m, batgirl f, catwoman f, black panther m, black widow f | superhero, hero suit, hero costume | fantasy | black hero suit, black superhero boots, black hero hood, black cape! |
villain      | villain, supervillain | villain | formal | black suit, black shoes |
vampire      | vampire, dracula m, count dracula m | vampire | formal | black suit, black cape!, black shoes | skin #e6e0de .55
joker        | joker m | joker, villain | formal | purple suit, dress shoes |
devil        | devil, demon, satan, evil spirit | devil, demon | fantasy | black turtleneck, black trousers, black boots, demon horns | skin #9c2c22 .5
zombie       | zombie, undead, frankenstein m | zombie | casual | grey shirt, ripped jeans, brown boots | skin #7d8c72 .5, does zombie
monster      | orc, goblin, troll, ogre, monster, beast, shrek m | monster, orc | fantasy | brown viking tunic, brown breeches, brown viking boots | skin #5f7f45 .7
ghost        | ghost, spirit | ghost | fantasy | white monk robe, white monk hood | skin #dfe4e6 .5
grimreaper   | grim reaper, death reaper, dark lord | reaper | fantasy | black monk robe, monk hood |
jedi         | jedi, jedi knight, sith, obi wan m | jedi | fantasy | brown monk robe, monk hood, brown boots |
astronaut    | astronaut, cosmonaut, spaceman m, space man m, spacewoman f | astronaut, space suit | fantasy | white jumpsuit, white combat boots, space helmet |
alien        | alien, martian, extraterrestrial | alien, galactic uniform | fantasy | jumpsuit, black boots | skin #7fae86 .75
robot        | robot, android, cyborg, terminator, bionic | robot, cyborg | fantasy | neon suit, robot visor | skin #a3a9ae .65
cyberpunk    | cyberpunk, sci fi, scifi, futuristic, from the future | cyberpunk, futuristic, sci fi | fantasy | jumpsuit, black boots, visor |
cowboy       | cowboy m, cowgirl f, gunslinger, western, wild west | cowboy, cowboy shirt, western shirt | casual | denim shirt, jeans, brown leather boots, cowboy hat |
biker        | biker, motorcyclist, motorcycle rider | biker, biker jacket, leather jacket | casual | black leather jacket, black jeans, black boots |
rocker       | rocker, punk, metalhead, heavy metal, heavy metal fan, metal fan, rock star, rockstar | rocker, punk | casual | black leather jacket, printed t shirt, ripped jeans, black boots |
rock singer  | rock singer, metal singer, punk singer | rocker, punk | casual | black leather jacket, printed t shirt, ripped jeans, black boots | does sing
goth         | goth, gothic, emo | goth | casual | f:black dress, m:black t shirt, m:black jeans, goth shoes | black
hippie       | hippie, hippy, rasta, rastaman m, reggae, bob marley m, bohemian | hippie | casual | green printed t shirt, harem pants, sandals |
mourner      | funeral, for a funeral, at a funeral, going to a funeral, in mourning, widow f, widower m | - | formal | f:black long dress, m:black suit, black shoes | black
flapper      | flapper f, 1920s flapper f, flapper girl f, 1920s flapper girl f, roaring twenties f | - | formal | f:party dress, f:heels |
gentleman    | dandy, aristocrat, 1920s, peaky blinders | pinstripe suit, three piece, suit | formal | pinstripe suit, dress shoes, fedora |
bride        | bride f | bride, wedding dress, bridal gown | formal | white wedding dress, flats | white
groom        | groom m, best man m, bridegroom m | groom, wedding suit, tuxedo | formal | tuxedo, black shoes |
santa        | santa m, santa claus m, father christmas m | santa, santa hat | fantasy | red field jacket, red t shirt, red trousers, santa hat, black boots | white beard, age 62-78, weight 1.4
clown        | clown, jester, harley quinn f | clown, jester | fantasy | yellow striped shirt, red baggy trousers, red sneakers |`;

const COLOR = '#[0-9a-f]{6}';
/** What else the last column asks for. */
function further(text) {
  const [, skin, by] = text.match(RegExp(`skin (${COLOR}) ([.\\d]+)`)) ?? [], does = text.match(/does (\w+)/)?.[1], weight = Number(text.match(/weight ([.\d]+)/)?.[1]) || undefined;
  return {skin: skin && {color: skin, by: Number(by)}, does, weight, barefoot: /barefoot/.test(text), beard: text.match(/(white )?beard/)?.[0], age: text.match(/age (\d+)-(\d+)/)?.slice(1).map(Number), color: ['black', 'white', 'red'].find(c => c === text)};
}

/** "Works in a bank": which job that is. */
export const WORKPLACES = [['bank, office, company, law firm', 'office worker'], ['hospital, clinic', 'nurse'], ['restaurant', 'waiter'], ['cafe, coffee shop, bar, pub', 'barista'], ['kitchen, bakery', 'cook'],
  ['shop, store, supermarket, market, mall', 'shopkeeper'], ['factory, construction, construction site', 'factory worker'], ['school, university', 'teacher'], ['farm', 'farmer'], ['garage, workshop', 'mechanic'],
  ['lab, laboratory', 'scientist'], ['garden', 'gardener'], ['hotel, reception', 'receptionist'], ['salon, barbershop', 'hairdresser'], ['library', 'librarian'], ['it, tech', 'programmer']];
export const SELLING = 'sells, selling, sold';

export const ROLE = {};
/** [{word, role, gender}] */
export const ROLE_WORDS = [];
for (const [id, words, want, style, parts, more = ''] of rows(ROLES)) {
  ROLE[id] = {id, want: list(want), style, parts: list(parts), ...further(more)};
  for (const entry of list(words)) {
    const [, word, sex] = entry.match(/^(.*?)(?: ([mf]))?$/);
    ROLE_WORDS.push({word, role: id, gender: sex && (sex === 'm' ? 1 : 0)});
  }
}
