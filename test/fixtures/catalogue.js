// A catalogue in the format of docs/DATA.md for tests that run without the built data: a
// selection of the real wardrobe, hair and clips.

const rows = text => text.trim().split('\n').map(line => line.split('|').map(s => s.trim()));
const list = text => text.split(',').map(s => s.trim()).filter(Boolean);
const origin = {source: 'test', author: 'test', license: 'CC0-1.0', url: ''};

// id | name | slot | layer | gender | style | regions | keywords
export const wear = rows(`
boxers | Boxer shorts | under | 0 | any | casual sleep swim | shorts #3b4048 | boxers, boxer shorts, underwear, briefs, trunks, pants, swimming trunks
leggings | Leggings | under | 0 | any | sport casual | leggings #1f2126 | leggings, yoga pants, running tights, long johns, thermal pants
tights | Tights | under | 0 | any | casual formal modest | tights #2a2626 | tights, stockings, pantyhose, hosiery, opaque tights
socks | Socks | socks | 0.25 | any | casual sport | socks #eeeeec | socks, ankle socks, crew socks, white socks, sport socks
gloves | Gloves | hands | 4 | any | casual formal work | gloves #2b2320 | gloves, leather gloves, winter gloves, mittens
beanie | Beanie | head | 8 | any | casual sport | beanie #8a3b32 | beanie, wool hat, knit cap, bobble hat, winter hat, watch cap, toque
skullcap | Skullcap | head | 8 | any | modest traditional | cap #f1efe9 | skullcap, taqiyah, kufi, prayer cap, topi, kippah, yarmulke
tshirt | T-shirt | top | 2.5 | any | casual sport | shirt #888888 | t-shirt, tee, tshirt, white t-shirt, plain t-shirt, crew neck, short sleeves
tshirt_ringer | Ringer T-shirt | top | 2.5 | any | casual sport | shirt #888888, trim #888888 | ringer t-shirt, blue t-shirt, two-tone t-shirt, retro t-shirt, t-shirt with stripes, football shirt
long_sleeve_shirt | Long-sleeved T-shirt | top | 2.5 | any | casual sport modest | shirt #888888, trim #888888 | long sleeve shirt, long sleeve t-shirt, long-sleeved top, jersey, sports top, track top
shirt_striped | Striped shirt | top | 2.5 | any | casual work | shirt #888888 | striped shirt, button-up, pinstripe shirt, untucked shirt, stripes
blouse_striped | Striped blouse | top | 2.5 | female | work formal casual | blouse #888888 | blouse, striped blouse, fitted shirt, office blouse
sweater | Ribbed sweater | top | 4 | any | casual work modest | sweater #888888 | sweater, jumper, pullover, knitwear, fisherman sweater, red sweater, wool sweater, knit
roll_neck | Roll-neck top | top | 1 | any | casual formal modest | top #26272c | roll neck, turtleneck, polo neck, high neck top, black turtleneck, mock neck
tank_top | Patterned tank top | top | 2.5 | female | casual | top #888888 | tank top, animal print top, leopard top, giraffe print, sleeveless top
tunic_viking | Viking tunic | top | 2.5 | any | fantasy traditional |  | viking tunic, chain mail, chainmail, warrior tunic, medieval tunic, knight, barbarian, viking
jacket_field | Field jacket | outer | 5 | any | casual work | jacket #888888 | jacket, field jacket, coat, utility jacket, green jacket, military jacket, parka, winter coat, hooded jacket
blazer | Blazer | outer | 5 | any | formal work casual | jacket #888888 | blazer, sport coat, suit jacket, smart jacket, navy blazer, dinner jacket
suit_black | Black suit and tie | suit | 5 | any | formal work | suit #1d1d20, shirt #1d1d20, tie #1d1d20 | suit, black suit, business suit, suit and tie, funeral suit, smart suit, elegant, tie
suit_navy | Navy suit and tie | suit | 5 | any | formal work | suit #1f2a44, shirt #1f2a44, tie #1f2a44 | suit, navy suit, business suit, blue suit, suit and tie, red tie, businessman, office suit
suit_skirt | Skirt suit | suit | 5 | female | formal work | suit #888888, blouse #888888 | skirt suit, office suit, secretary, business skirt, women's suit, suit with skirt, librarian
suit_trouser | Trouser suit | suit | 5 | any | formal work | suit #888888, shirt #888888 | trouser suit, pantsuit, pink suit, power suit, women's suit, suit
tuxedo | Dinner jacket and bow tie | suit | 5 | any | formal work | jacket #888888, trousers #888888, shirt #888888 | tuxedo, dinner jacket, white tuxedo, bow tie, black tie, wedding suit, groom, waiter, smoking
dungarees | Dungarees and T-shirt | suit | 2.5 | any | work casual | dungarees #888888, shirt #888888 | dungarees, overalls, bib overalls, farmer, mechanic, workwear, coveralls, painter
jeans | Blue jeans | bottom | 2 | any | casual | jeans #3d5a80 | jeans, blue jeans, denim, denim trousers, faded jeans, pants, trousers
jeans_slim | Slim jeans | bottom | 2 | any | casual | jeans #2f4564 | slim jeans, skinny jeans, tight jeans, women's jeans, denim
shorts_denim | Denim shorts | bottom | 2 | any | casual swim | shorts #888888 | denim shorts, jean shorts, shorts, cut-offs, bermuda shorts, jorts
shorts | Shorts | bottom | 2 | any | casual sport swim | shorts #888888 | shorts, bermudas, chino shorts, summer shorts, swim shorts, football shorts, basketball shorts
trousers_suit | Suit trousers | bottom | 2 | any | formal work | trousers #888888 | suit trousers, dress pants, smart trousers, black trousers, slacks, formal trousers
trousers_wool | Wool trousers | bottom | 2 | any | casual work formal | trousers #888888 | trousers, pants, grey trousers, wool trousers, chinos, sweatpants, joggers
trousers_cargo | Cargo trousers | bottom | 2 | any | casual work | trousers #888888 | cargo pants, cargo trousers, combat trousers, army pants, work trousers, tactical pants
trousers_track | Track trousers | bottom | 2 | any | sport casual | trousers #888888, stripe #888888 | track pants, track trousers, joggers, sweatpants, tracksuit bottoms, training pants, sporty
trousers_harem | Harem trousers | bottom | 2 | any | casual traditional modest | trousers #888888 | harem pants, baggy trousers, floral trousers, sarouel, genie pants, hippie, pyjama bottoms
trousers_viking | Leather breeches | bottom | 2 | any | fantasy traditional | trousers #888888 | viking trousers, breeches, leather trousers, brown trousers, medieval trousers, leather pants
skirt_long | Long full skirt | bottom | 2 | female | casual modest traditional | skirt #888888 | long skirt, maxi skirt, full skirt, floral skirt, peasant skirt, boho skirt
skirt_ruffle | Skirt with lace ruffle | bottom | 2 | female | casual | skirt #888888 | skirt, short skirt, ruffle skirt, skater skirt, summer skirt, mini skirt
skirt_pencil | Pencil skirt | bottom | 2 | female | work formal | skirt #888888 | pencil skirt, office skirt, straight skirt, green skirt, business skirt
dress_plain | Plain dress | dress | 2.5 | female | casual work | dress #3f5e8c | dress, simple dress, plain dress, blue dress, a-line dress, knee-length dress, day dress
dress_maxi | Long dress with sleeves | dress | 2.5 | female | casual modest formal | dress #b85c4a | maxi dress, long dress, modest dress, long sleeve dress, full length dress
gown | Satin ball gown | dress | 2.5 | female | formal fantasy | gown #c9c2d6 | gown, ball gown, evening gown, evening dress, princess dress, prom dress, wedding dress, bridal gown, satin dress, princess
dress_midi | Halter midi dress | dress | 2.5 | female | formal casual | dress #888888 | halter dress, midi dress, red dress, burgundy dress, halter neck dress, party dress
dress_floral | Floral summer dress | dress | 2.5 | female | casual | dress #888888 | summer dress, floral dress, sundress, purple dress, flower dress, fifties dress, garden party
abaya | Abaya | dress | 6 | female | modest traditional | abaya #17171a | abaya, black abaya, modest dress, islamic dress, burqa, long robe, khimar
jalabiya | Jalabiya | dress | 6 | any | modest traditional | robe #e8e4da | jalabiya, thobe, thawb, dishdasha, kandura, djellaba, kaftan, caftan, galabeya, white robe, arab robe, galabiyya
hijab | Hijab | scarf | 7 | female | modest traditional | hijab #3a3c42 | hijab, headscarf, head scarf, veil, islamic scarf, khimar, nun, shayla
hijab_short | Amira hijab | scarf | 7 | female | modest traditional | hijab #e9e2d6 | amira, short hijab, white hijab, al-amira, headscarf, sports hijab, undercap
kimono | Kimono | dress | 6 | any | traditional modest sleep | robe #888888, trim #888888 | kimono, yukata, japanese robe, dressing gown, bathrobe, robe, silk robe, geisha
robe_monk | Monk's robe | dress | 6 | any | traditional fantasy modest | robe #888888, rope #888888 | monk robe, monk, friar, habit, brown robe, cassock, priest, robe, medieval robe
robe_wizard | Wizard's robe | dress | 6 | any | fantasy | robe #888888, stars #888888 | wizard robe, wizard, sorcerer, witch, magician, mage, warlock, star robe, merlin
hood_wizard | Wizard's hood | head | 7 | any | fantasy | hood #888888, stars #888888 | wizard hood, magic hood, starry hood, sorcerer hood
wetsuit | Black bodysuit | full | 2.5 | any | sport fantasy swim | suit #888888 | bodysuit, wetsuit, diver, surfer, catsuit, spy suit, ninja, speed suit
space_suit | Space suit | full | 2.5 | any | fantasy | suit #888888, panels #888888, stripes #888888 | space suit, astronaut, cosmonaut, pilot suit, racing suit, race driver, sci-fi suit
robot_suit | Robot suit | full | 2.5 | any | fantasy | armour #888888 | robot, cyborg, android, mech, armour, metal suit
hero_suit | Hero suit | suit | 2.5 | any | fantasy | suit #888888 | superhero, hero suit, super hero, hero costume, comic hero, red suit, spandex
shoes_leather | Brown leather shoes | shoes | 1.5 | any | formal work casual | shoes #5a3a28 | leather shoes, brown shoes, dress shoes, oxfords, brogues, smart shoes, lace-up shoes
shoes_black | Black leather shoes | shoes | 1.5 | any | formal work | shoes #1c1b1c | black shoes, dress shoes, formal shoes, oxfords, smart shoes
sneakers_white | White sneakers | shoes | 1.5 | any | casual sport | shoes #888888 | sneakers, trainers, running shoes, white sneakers, gym shoes, sports shoes, tennis shoes
boots_ankle | Ankle boots | shoes | 1.5 | any | casual work | boots #888888 | ankle boots, boots, chelsea boots, brown boots, desert boots
boots_white | White heeled boots | shoes | 1.5 | any | casual formal | boots #888888 | heeled boots, white boots, heels, high heels, go-go boots, ankle boots
boots_knee | Knee boots | shoes | 3 | any | casual fantasy work | boots #888888 | knee boots, tall boots, long boots, wellies, rubber boots, rain boots, blue boots, riding boots
boots_viking | Viking boots | shoes | 3 | any | fantasy traditional | boots #888888 | viking boots, fur boots, leather boots, medieval boots, cowboy boots, winter boots
boots_folded | Folded-top boots | shoes | 3 | any | fantasy | boots #888888 | pirate boots, hero boots, red boots, folded boots, superhero boots, santa boots
shoes_flat | Strap flats | shoes | 1.5 | any | casual modest traditional | shoes #888888 | flats, mary janes, ballet flats, cloth shoes, slippers, kung fu shoes, black flats
fedora | Fedora | head | 8 | any | casual formal | hat #888888 | fedora, hat, trilby, felt hat, detective hat, gangster hat, grey hat
santa_hat | Santa hat | head | 8 | any | fantasy | hat #888888, trim #888888 | santa hat, christmas hat, santa, xmas, father christmas, elf hat
helmet_motorcycle | Motorcycle helmet | head | 8 | any | sport work | shell #888888, visor #888888 | motorcycle helmet, helmet, biker helmet, crash helmet, racing helmet, biker
glasses_black | Black-framed glasses | face | 8 | any | casual work | frame #888888 | glasses, black glasses, spectacles, thick glasses, nerd glasses, reading glasses, geek, hipster
sunglasses | Sunglasses | face | 8 | any | casual swim | frame #888888, arms #888888, lenses #888888 | sunglasses, shades, dark glasses, black sunglasses, cool, aviators, bodyguard
glasses_rimless | Rimless glasses | face | 8 | any | casual work | arms #888888, bridge #888888 | rimless glasses, frameless glasses, thin glasses, professor, doctor glasses
mask_eyes | Eye mask | face | 8 | any | fantasy | mask #888888 | domino mask, eye mask, masquerade mask, carnival mask, burglar, masked
rb_shirt_tie | Shirt and striped tie | top | 1 | any | work formal | shirt #888888, tie #888888 | shirt and tie, office shirt, tie, necktie, teacher, office worker
rb_hoodie | Brown hoodie | top | 4 | any | casual sport | hoodie #888888 | hoodie, hooded sweatshirt, sweatshirt, pullover, brown hoodie
rb_waistcoat_women | Waistcoat over a T-shirt | top | 2.5 | female | casual work | waistcoat #888888, shirt #888888 | waistcoat, vest, grey waistcoat, smart casual
rb_jacket_leather | Brown leather jacket | outer | 5 | female | casual | jacket #888888, top #888888 | leather jacket, brown jacket, biker jacket, hooded jacket, jacket
rb_jacket_denim | Denim jacket | outer | 5 | any | casual | jacket #888888, shirt #888888 | denim jacket, jean jacket, blue jacket, jacket, trucker jacket
rb_cardigan_argyle | Argyle zip cardigan | top | 4 | any | casual | cardigan #888888 | cardigan, argyle, zip cardigan, golf sweater, sweater, knit, grandfather
rb_thobe | White thobe | dress | 6 | male | traditional modest formal | thobe #f0eee8 | thobe, dishdasha, kandura, thawb, arab robe, white robe, emirati, saudi
rb_ghutra | Red ghutra with agal | scarf | 7 | male | traditional modest | checks #888888, cloth #888888 | ghutra, keffiyeh, shemagh, kufiya, headscarf, arab headdress, agal
rb_sandals | Leather sandals | shoes | 1.5 | any | casual traditional | sandals #888888 | sandals, leather sandals, open shoes, slippers
rb_shalwar_kameez | Shalwar kameez | suit | 2.5 | male | traditional modest | tunic #888888, trousers #888888 | shalwar kameez, salwar kameez, kurta, pakistani, afghan, indian, tunic
rb_tunic_long | Long tunic and trousers | suit | 2.5 | female | modest traditional casual | tunic #888888 | long tunic, modest dress, tunic, salwar kameez, jilbab
rb_football_kit | Football kit | full | 2.5 | any | sport | stripes #888888, kit #888888, trim #888888 | football kit, soccer kit, football shirt, soccer player, footballer, jersey
rb_chef | Chef's whites and apron | full | 2.5 | any | work | jacket #888888, apron #888888, trousers #888888 | chef, cook, chef jacket, apron, kitchen, baker
rb_hat_chef | Chef's hat | head | 8 | any | work | hat #888888 | chef hat, cook hat, toque, kitchen
rb_overalls_blue | Blue work clothes | full | 2.5 | any | work | overalls #888888, boots #888888 | overalls, coveralls, boiler suit, work clothes, mechanic, plumber, electrician, construction worker, builder
rb_helmet_orange | Orange hard hat | head | 8 | any | work | helmet #888888 | hard hat, safety helmet, helmet, construction helmet, builder
rb_firefighter | Firefighter's turnout gear | full | 5 | any | work | suit #888888, reflectors #888888 | firefighter, fireman, turnout gear, fire suit, bunker gear
rb_helmet_fire | Fire helmet | head | 8 | any | work | helmet #888888 | fire helmet, firefighter helmet, fireman helmet
rb_nurse | Nurse's uniform | full | 2.5 | female | work | uniform #888888, top #888888, shoes #888888 | nurse, nurse uniform, carer, caregiver, dentist, hospital
rb_coat_doctor | Doctor's coat, shirt and tie | outer | 5 | any | work | coat #888888, shirt #888888 | doctor, lab coat, white coat, scientist, physician, professor, surgeon
rb_scrubs | Green scrubs and clogs | full | 2.5 | any | work | scrubs #888888, clogs #888888 | scrubs, surgeon, nurse, doctor, hospital, surgical, vet
rb_army | Camouflage uniform | full | 2.5 | any | work | boots #888888 | soldier, army, camouflage, military uniform, combat uniform, fatigues, veteran
rb_cap_army | Camouflage cap | head | 8 | any | work casual |  | army cap, patrol cap, camouflage cap, military cap, soldier
rb_pilot | Airline captain's uniform | full | 2.5 | any | work formal | uniform #888888, shirt #888888 | pilot, airline pilot, captain, flight crew, uniform, airline
rb_police | Police uniform | full | 2.5 | any | work | uniform #888888 | police, police officer, policeman, cop, police uniform, law enforcement
rb_cap_police | Police cap | head | 8 | any | work | cap #888888 | police cap, police hat, officer cap, peaked cap
rb_cap | Beige baseball cap | head | 8 | any | casual sport work | cap #888888 | baseball cap, cap, beige cap, trucker cap, hat`).map(([id, name, slot, layer, gender, style, regions, keywords]) => ({
  id, name, slot, layer: Number(layer), gender, style: style.split(' '), keywords: list(keywords),
  regions: list(regions).map(r => ({name: r.slice(0, r.lastIndexOf(' ')), color: r.slice(r.lastIndexOf(' ') + 1)})), ...origin
}));

// id | name | kind | length | texture | gender | bangs, tied | keywords
export const hair = rows(`
short-swept | Short, swept up | hair | short | wavy | male |  | 
short-fringe | Short with side fringe | hair | short | straight | any | bangs | 
cropped | Cropped | hair | short | straight | male |  | 
layered | Short layers | hair | short | straight | any |  | 
messy | Short and messy | hair | short | wavy | any |  | 
afro | Afro | hair | short | coily | any |  | 
curls | Shoulder curls | hair | medium | curly | female |  | 
shaggy | Shaggy | hair | medium | straight | any |  | 
bob | Bob | hair | medium | straight | female |  | 
bob-swept | Swept bob | hair | medium | straight | female |  | 
blunt-bob | Blunt bob | hair | medium | straight | female |  | 
blunt-bob-bangs | Blunt bob with bangs | hair | medium | straight | female | bangs | 
curled-bob | Curled bob | hair | medium | straight | female |  | 
curled-bob-bangs | Curled bob with bangs | hair | medium | straight | female | bangs | 
inverted-bob | Inverted bob | hair | medium | straight | female |  | 
inverted-bob-bangs | Inverted bob with bangs | hair | medium | straight | female | bangs | 
straight-bangs | Straight with bangs | hair | medium | straight | female | bangs | 
long | Very long | hair | long | straight | female |  | 
ponytail | Ponytail | hair | long | straight | any | tied | 
braid | Long braid | hair | long | straight | female | tied | 
bun | Bun | hair | medium | straight | any | tied | 
long-waves | Long waves | hair | long | wavy | any | bangs | 
brows-natural | Natural brows | brows | short | straight | any |  | natural, medium
brows-thick | Thick brows | brows | short | straight | any |  | thick, bushy
brows-thin | Thin brows | brows | short | straight | any |  | thin
lashes-natural | Natural lashes | lashes | short | straight | any |  | natural
lashes-long | Long lashes | lashes | short | straight | any |  | long
beard-full | Full beard | beard | short | straight | male |  | full beard, beard
beard-short | Short beard | beard | short | straight | male |  | short beard, trimmed beard
goatee | Goatee | beard | short | straight | male |  | goatee
moustache | Moustache | moustache | short | straight | male |  | moustache, mustache`).map(([id, name, kind, length, texture, gender, flags, keywords]) => ({
  id, name, kind, length, texture, gender, bangs: flags.includes('bangs'), tied: flags.includes('tied'), keywords: list(keywords), ...origin
}));

// id | name | category | gender | ground | seconds | loop | keywords
export const anim = rows(`
idle-female | Standing | idle | female | stand | 15.54 | loop | standing, stand, idle, waiting, still, neutral, breathing, default, natural
idle-male | Standing | idle | male | stand | 11.67 | loop | standing, stand, idle, waiting, still, neutral, breathing, default, natural
arms-crossed | Arms crossed | idle | any | stand | 2.46 | loop | arms crossed, crossed arms, folded arms, arms folded, waiting, impatient, sceptical, bouncer, serious
hand-on-hip | Hand on hip | idle | any | stand | 1.62 | loop | hand on hip, hands on hips, sassy, attitude, posing, pose, model pose, confident
crouch | Crouching | idle | any | stand | 3.62 | loop | crouching, crouch, squatting, squat, squat down, hiding, hide, low
walk-female | Walking | walk | female | stand | 1.21 | loop | walking, walk, on foot, going, moving, pedestrian
walk-male | Walking | walk | male | stand | 1.21 | loop | walking, walk, on foot, going, moving, pedestrian
walk-formal | Upright walk | walk | any | stand | 1.67 | loop | formal walk, upright walk, proud walk, marching, march, businesslike, purposeful, walking tall
zombie-walk | Zombie walk | walk | any | stand | 2.08 | loop | zombie, zombie walk, undead, living dead, monster walk, halloween, shambling
jog | Jogging | walk | any | stand | 0.83 | loop | jogging, jog, run, running, runner, light run, easy run
run | Running | walk | any | stand | 1.17 | loop | running, run, runner, fast run, race, hurry, in a hurry
sprint | Sprinting | walk | any | stand | 0.83 | loop | sprinting, sprint, running fast, dash, dashing, race, full speed, fleeing, escape
explain | Explaining | talk | any | stand | 3.62 | loop | explaining, explain, talking with hands, presenting, presentation, teaching, teacher, chatting, conversation, discussing
sing | Singing | talk | any | stand | 3.96 | loop | singing, sing, singer, karaoke, microphone, performing, concert, on stage
talk-female | Talking | talk | female | stand | 19.92 | loop | talking, talk, speaking, speak, chatting, conversation, telling a story, speech
talk-male | Talking | talk | male | stand | 18.88 | loop | talking, talk, speaking, speak, chatting, conversation, telling a story, speech
wave-female | Waving | gesture | female | stand | 5.54 | loop | waving, wave, hello, hi, greeting, bye, goodbye, hey
wave-male | Waving | gesture | male | stand | 2.83 | loop | waving, wave, hello, hi, greeting, bye, goodbye, hey
wave-friendly | Friendly wave | gesture | any | stand | 4.92 | loop | wave, waving, hello, hi, greeting, bye, goodbye, welcome, greet
clap | Clapping | emotion | any | stand | 1.54 | loop | clapping, clap, applause, applauding, bravo, audience, well done
cheer | Cheering | emotion | any | stand | 1.62 | loop | cheering, cheer, hooray, celebrate, celebrating, party, fan, excited, yay, happy
bow | Bowing | gesture | any | stand | 3.67 | loop | bow, bowing, respect, martial arts bow, fist and palm, thank you, greeting, kung fu greeting
nod | Nodding | gesture | any | stand | 0.79 | loop | nodding, nod, yes, agree, agreeing, head nod, understood
dance | Dancing | dance | any | stand | 2.04 | loop | dancing, dance, dancer, disco, party, club, night out
dance-disco | Disco reach | dance | any | stand | 2.83 | loop | disco, disco dance, seventies, 1970s, dancing, dance, funk, saturday night
sit-female | Sitting | sit | female | chair | 18.75 | loop | sitting, sit, seated, chair, on a chair, waiting room, resting
sit-male | Sitting | sit | male | chair | 16.58 | loop | sitting, sit, seated, chair, on a chair, waiting room, resting
sit-floor | Sitting on the floor | sit | any | floor | 2.96 | loop | sitting on the floor, sit on the ground, sitting on the ground, floor, picnic, beach, lounging
sit-talk | Sitting and talking | sit | any | chair | 3.62 | loop | sitting and talking, sit, sitting, chatting, interview, conversation, chair, meeting
yawn-female | Yawning | emotion | female | stand | 6.46 | loop | yawning, yawn, tired, sleepy, bored, boring, morning
yawn-male | Yawning | emotion | male | stand | 9.25 | loop | yawning, yawn, tired, sleepy, bored, boring, morning
angry | Tantrum | emotion | any | stand | 0.75 | loop | angry, furious, rage, tantrum, mad, raging, annoyed, upset, shaking
cry | Crying on the floor | emotion | any | floor | 2.46 | loop | crying, cry, sad, weeping, sobbing, depressed, grief, heartbroken, lonely, tears
push-ups | Push-ups | sport | any | floor | 1.54 | loop | push ups, push-ups, pushups, pushup, press ups, exercise, workout, gym, fitness, training
jumping-jacks | Jumping jacks | sport | any | air | 1.25 | loop | jumping jacks, star jumps, exercise, exercising, workout, gym, fitness, warm up, aerobics
swim-crawl | Swimming | sport | any | air | 2.04 | loop | swimming, swim, swimmer, front crawl, freestyle, pool, sea
golf | Golf swing | sport | any | stand | 4.42 | loop | golf, golfing, golfer, golf swing, playing golf, tee off
fishing | Casting a fishing line | sport | any | stand | 4.75 | loop | fishing, fish, fisherman, angler, casting, fishing rod, rod
climb | Climbing | sport | any | air | 2.08 | loop | climbing, climb, climber, rock climbing, bouldering, mountaineer, wall
punch | Punching | action | any | stand | 1.67 | loop | punching, punch, boxing, boxer, jab, fight, fighting, sparring
kick-front | Front kick | action | any | stand | 1.33 | loop | kick, kicking, front kick, karate, kung fu, martial arts, taekwondo, fight
sword-stance | Sword stance | action | any | stand | 2.04 | loop | sword stance, swordsman, knight, samurai, holding a sword, en garde, fencing, warrior
jump | Jumping | sport | any | air | 2.0 | loop | jumping, jump, hop, hopping, leap, leaping
phone-call-female | On the phone | talk | female | stand | 17.12 | loop | on the phone, phone, phone call, calling, call, telephone, mobile, cell phone, talking on the phone
phone-call-male | On the phone | talk | male | stand | 15.92 | loop | on the phone, phone, phone call, calling, call, telephone, mobile, cell phone, talking on the phone
drink-female | Drinking | gesture | female | stand | 11.83 | loop | drinking, drink, coffee, tea, beer, water, cup, glass, sip, thirsty, bar
drink-male | Drinking | gesture | male | stand | 12.08 | loop | drinking, drink, coffee, tea, beer, water, cup, glass, sip, thirsty, bar
work-table-female | Working at a table | work | female | stand | 9.62 | loop | working, work, workbench, table, cooking, cook, chef, crafting, preparing food, packing, sorting, lab
work-table-male | Working at a table | work | male | stand | 8.29 | loop | working, work, workbench, table, cooking, cook, chef, crafting, preparing food, packing, sorting, lab
walk-carry | Carrying a box | work | any | stand | 2.0 | loop | carrying, carry, carrying a box, holding a box, delivery, moving house, lifting
chop-wood | Chopping wood | work | any | stand | 1.67 | loop | chopping wood, chop wood, axe, lumberjack, firewood, woodcutter
guitar | Playing the guitar | work | any | stand | 4.0 | loop | guitar, playing guitar, guitarist, band, music, musician, rock, strumming
cast-spell | Casting a spell | action | any | stand | 2.75 | loop | casting a spell, cast, spell, magic, wizard, witch, sorcerer, mage, fireball, force
archery | Archery | action | any | stand | 3.33 | loop | archery, archer, bow and arrow, shooting an arrow, elf, robin hood, hunter, aim
sleep | Sleeping | sit | any | floor | 1.58 | loop | sleeping, sleep, asleep, lying down, lie down, lying, nap, resting, rest, bed, dreaming
pray | Praying | gesture | any | floor | 3.96 | loop | praying, pray, prayer, hands together, worship, hoping, please, begging
fly | Flying | action | any | air | 0.42 | loop | flying, fly, superhero, superhuman flight, soaring, cape
backflip | Backflip | sport | any | air | 2.92 | loop | backflip, back flip, flip, somersault, salto, acrobat, gymnast, gymnastics, parkour, stunt`).map(([id, name, category, gender, ground, seconds, loop, keywords]) => ({
  id, name, category, gender, ground, seconds: Number(seconds), loop: loop === 'loop', keywords: list(keywords), ...origin
}));
