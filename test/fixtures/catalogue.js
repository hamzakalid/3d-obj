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
tshirt | T-shirt | top | 2.5 | any | casual sport | shirt #f0efec | t-shirt, tee, tshirt, white t-shirt, plain t-shirt, crew neck, short sleeves, polo shirt
tshirt_ringer | Ringer T-shirt | top | 2.5 | any | casual sport | shirt #2c548b, trim #e88130 | ringer t-shirt, blue t-shirt, two-tone t-shirt, retro t-shirt, t-shirt with stripes, football shirt
long_sleeve_shirt | Long-sleeved T-shirt | top | 2.5 | any | casual sport modest | shirt #2d558b, trim #ea812e | long sleeve shirt, long sleeve t-shirt, long-sleeved top, jersey, sports top, track top
shirt_striped | Striped shirt | top | 2.5 | any | casual work | shirt #53353a | striped shirt, button-up, pinstripe shirt, untucked shirt, stripes
blouse_striped | Striped blouse | top | 2.5 | female | work formal casual | blouse #53363a | blouse, striped blouse, fitted shirt, office blouse
sweater | Ribbed sweater | top | 4 | any | casual work modest | sweater #903031 | sweater, jumper, knitwear, fisherman sweater, red sweater, wool sweater, knit
roll_neck | Roll-neck top | top | 1 | any | casual formal modest | top #26272c | roll neck, turtleneck, polo neck, high neck top, black turtleneck, mock neck
camisole | Floral camisole | top | 2.5 | female | casual | top #8f4e74 | camisole, floral top, paisley top, summer top, strappy top
tunic_viking | Viking tunic | top | 2.5 | any | fantasy traditional |  | viking tunic, chain mail, chainmail, warrior tunic, medieval tunic, knight, barbarian, viking
jacket_field | Field jacket | outer | 5 | any | casual work | jacket #3d423c | jacket, field jacket, coat, utility jacket, green jacket, military jacket, parka, winter coat, hooded jacket
blazer | Blazer | outer | 5 | any | formal work casual | jacket #1b2237 | blazer, sport coat, suit jacket, smart jacket, navy blazer, dinner jacket
suit_black | Black suit and tie | suit | 5 | any | formal work | suit #272727, shirt #bcbcbc, tie #727077 | suit, black suit, business suit, suit and tie, funeral suit, smart suit, elegant, tie
suit_navy | Navy suit and tie | suit | 5 | any | formal work | suit #1b2237, shirt #bfd8e4, tie #ce4f54 | suit, navy suit, business suit, blue suit, suit and tie, red tie, businessman, office suit
suit_skirt | Skirt suit | suit | 5 | female | formal work | suit #333333, blouse #f1eff0 | skirt suit, office suit, secretary, business skirt, women's suit, suit with skirt, librarian
suit_trouser | Trouser suit | suit | 5 | any | formal work | suit #ce53c3, shirt #e8e5e5 | trouser suit, pantsuit, pink suit, power suit, women's suit, suit
tuxedo | Dinner jacket and bow tie | suit | 5 | any | formal work | jacket #e3e2e0, trousers #262729, shirt #eef0f0 | tuxedo, dinner jacket, white tuxedo, bow tie, black tie, wedding suit, groom, waiter, smoking
dungarees | Dungarees and T-shirt | suit | 2.5 | any | work casual | dungarees #6590cf, shirt #ffffff | dungarees, overalls, bib overalls, farmer, mechanic, workwear, coveralls, painter
jeans | Blue jeans | bottom | 2 | any | casual | jeans #4b6680 | jeans, blue jeans, denim, denim trousers, faded jeans, slim jeans, skinny jeans, pants, trousers
jeans_grey | Grey jeans | bottom | 2 | any | casual | jeans #474d58 | grey jeans, black jeans, baggy jeans, dark jeans, loose jeans
shorts_denim | Denim shorts | bottom | 2 | any | casual swim | shorts #4f6981 | denim shorts, jean shorts, shorts, cut-offs, bermuda shorts, jorts
shorts | Shorts | bottom | 2 | any | casual sport swim | shorts #3f4042 | shorts, bermudas, chino shorts, summer shorts, smart shorts, golf shorts
shorts_gym | Gym shorts | bottom | 2 | any | sport casual swim sleep | shorts #23355a | gym shorts, running shorts, football shorts, basketball shorts, swim shorts, sports shorts, shorts
joggers | Joggers | bottom | 2 | any | casual sport sleep | trousers #4a4e55 | joggers, sweatpants, jogging bottoms, lounge pants, pyjama bottoms, tracksuit bottoms
trousers_suit | Suit trousers | bottom | 2 | any | formal work | trousers #1b2237 | suit trousers, dress pants, smart trousers, navy trousers, slacks, formal trousers
trousers_wool | Wool trousers | bottom | 2 | any | casual work formal | trousers #3f4042 | trousers, pants, grey trousers, wool trousers, chinos, khakis
trousers_cargo | Cargo trousers | bottom | 2 | any | casual work | trousers #202019 | cargo pants, cargo trousers, combat trousers, army pants, work trousers, tactical pants
trousers_track | Track trousers | bottom | 2 | any | sport casual | trousers #333333, stripe #f7f7f7 | track pants, track trousers, tracksuit, training pants, sporty
trousers_harem | Harem trousers | bottom | 2 | any | casual traditional modest | trousers #637475 | harem pants, baggy trousers, floral trousers, sarouel, genie pants, hippie, pyjama bottoms
trousers_viking | Leather breeches | bottom | 2 | any | fantasy traditional | trousers #533a28 | viking trousers, breeches, leather trousers, brown trousers, medieval trousers, leather pants
skirt_long | Long full skirt | bottom | 3.1 | female | casual modest traditional | skirt #555b5c | long skirt, maxi skirt, full skirt, floral skirt, peasant skirt, boho skirt
skirt_ruffle | Skirt with lace ruffle | bottom | 3.1 | female | casual | skirt #675b75 | skirt, short skirt, ruffle skirt, skater skirt, summer skirt, mini skirt
skirt_pencil | Pencil skirt | bottom | 3.1 | female | work formal | skirt #434842 | pencil skirt, office skirt, straight skirt, green skirt, business skirt
dress_plain | Plain dress | dress | 3.1 | female | casual work | dress #3f5e8c | dress, simple dress, plain dress, blue dress, a-line dress, knee-length dress, day dress
dress_maxi | Long dress with sleeves | dress | 3.1 | female | casual modest formal | dress #b85c4a | maxi dress, long dress, modest dress, long sleeve dress, full length dress
gown | Satin ball gown | dress | 3.1 | female | formal fantasy | gown #1f3a5f | gown, ball gown, evening gown, evening dress, princess dress, prom dress, wedding dress, bridal gown, satin dress, princess
dress_shift | Black shift dress | dress | 3.1 | female | formal work casual | dress #2b2b2b | shift dress, little black dress, black dress, cocktail dress, sleeveless dress, sheath dress
dress_floral | Floral summer dress | dress | 3.1 | female | casual | dress #82729b | summer dress, floral dress, sundress, purple dress, flower dress, fifties dress, garden party
abaya | Abaya | dress | 6 | female | modest traditional | abaya #1b1b1f | abaya, black abaya, modest dress, islamic dress, burqa, long robe, khimar
jalabiya | Jalabiya | dress | 6 | any | modest traditional | robe #e8e4da | jalabiya, thobe, thawb, dishdasha, kandura, djellaba, kaftan, caftan, galabeya, white robe, arab robe, galabiyya
hijab | Hijab | scarf | 7 | female | modest traditional | hijab #3a3c42 | hijab, headscarf, head scarf, veil, islamic scarf, khimar, nun, shayla
hijab_short | Amira hijab | scarf | 7 | female | modest traditional | hijab #e9e2d6 | amira, short hijab, white hijab, al-amira, headscarf, sports hijab, undercap
kimono | Kimono | dress | 6 | any | traditional modest sleep | robe #d59387, trim #e3b8b1 | kimono, yukata, japanese robe, dressing gown, bathrobe, robe, silk robe, geisha
robe_monk | Monk's robe | dress | 6 | any | traditional fantasy modest | robe #3a2b28, rope #ae9674 | monk robe, monk, friar, habit, brown robe, cassock, priest, robe, medieval robe
robe_wizard | Wizard's robe | dress | 6 | any | fantasy | robe #100e31, stars #995d1a | wizard robe, wizard, sorcerer, witch, magician, mage, warlock, star robe, merlin
hood_monk | Monk's hood | head | 7 | any | traditional fantasy | hood #382926 | hood, monk hood, cowl, hooded, cloak hood
hood_wizard | Wizard's hood | head | 7 | any | fantasy | hood #08092d, stars #b28033 | wizard hood, magic hood, starry hood, sorcerer hood
wetsuit | Black bodysuit | full | 2.5 | any | sport fantasy swim | suit #232323 | bodysuit, wetsuit, diver, surfer, catsuit, spy suit, ninja, speed suit
space_suit | Space suit | full | 2.5 | any | fantasy | suit #c2c2b9, panels #444a54, stripes #c12e0e | space suit, astronaut, cosmonaut, pilot suit, racing suit, race driver, sci-fi suit
neon_suit | Neon bodysuit | full | 2.5 | any | fantasy | suit #020507, light #0a8498 | neon suit, cyber suit, cyberpunk, futuristic, rave, glowing suit, hacker
hero_suit | Hero suit | suit | 2.5 | any | fantasy | suit #970d0c | superhero, hero suit, super hero, hero costume, comic hero, red suit, spandex
hero_hood | Hero hood | head | 7 | any | fantasy | hood #420000 | hero hood, balaclava, superhero hood, racing hood, cowl
shoes_leather | Brown leather shoes | shoes | 1.5 | any | formal work casual | shoes #89492f | leather shoes, brown shoes, dress shoes, oxfords, brogues, smart shoes, lace-up shoes
shoes_black | Black leather shoes | shoes | 1.5 | any | formal work | shoes #242424 | black shoes, dress shoes, formal shoes, oxfords, smart shoes
sneakers_white | White sneakers | shoes | 1.5 | any | casual sport | shoes #aaa5a3 | sneakers, trainers, running shoes, white sneakers, gym shoes, sports shoes, tennis shoes
sneakers_trail | Trail shoes | shoes | 1.5 | any | casual sport | shoes #67655e | trail shoes, hiking shoes, sneakers, trainers, walking shoes
boots_ankle | Ankle boots | shoes | 1.5 | any | casual work | boots #3a2a1a | ankle boots, boots, chelsea boots, brown boots, desert boots
boots_knee | Knee boots | shoes | 3 | any | casual fantasy work | boots #0a69ab | knee boots, tall boots, long boots, wellies, rubber boots, rain boots, blue boots, riding boots
boots_viking | Viking boots | shoes | 3 | any | fantasy traditional | boots #6b4c36 | viking boots, fur boots, leather boots, medieval boots, cowboy boots, winter boots
boots_folded | Folded-top boots | shoes | 3 | any | fantasy | boots #c50f0e | pirate boots, hero boots, red boots, folded boots, superhero boots, santa boots
shoes_flat | Strap flats | shoes | 1.5 | any | casual modest traditional | shoes #434040 | flats, mary janes, ballet flats, cloth shoes, slippers, kung fu shoes, black flats
fedora | Fedora | head | 8 | any | casual formal | hat #777070 | fedora, hat, trilby, felt hat, detective hat, gangster hat, grey hat
bucket_hat | Bucket hat | head | 8 | any | casual | hat #55795b, band #1e2c20 | bucket hat, cloche, sun hat, fishing hat, camouflage hat, camo hat, summer hat
santa_hat | Santa hat | head | 8 | any | fantasy | hat #db204b, trim #fefefe | santa hat, christmas hat, santa, xmas, father christmas, elf hat
helmet_motorcycle | Motorcycle helmet | head | 8 | any | sport work | shell #282725, visor #010101 | motorcycle helmet, helmet, biker helmet, crash helmet, racing helmet, biker
horns_bull | Bull horns | head | 8 | any | fantasy | horns #cbd0d3 | horns, bull horns, demon horns, devil horns, minotaur, viking horns
mask_cat | Cat mask | face | 6.5 | any | fantasy | mask #000000 | cat mask, cat, bat mask, cat ears, halloween mask, black cat
glasses_black | Black-framed glasses | face | 6.5 | any | casual work | frame #17181f | glasses, black glasses, spectacles, thick glasses, nerd glasses, reading glasses, geek, hipster
sunglasses | Sunglasses | face | 6.5 | any | casual swim | frame #121214, arms #121214, lenses #0b0c0e | sunglasses, shades, dark glasses, black sunglasses, cool, aviators, bodyguard
glasses_rimless | Rimless glasses | face | 6.5 | any | casual work | arms #0f1322, bridge #6a6a70 | rimless glasses, frameless glasses, thin glasses, professor, doctor glasses
visor | Glowing visor | face | 6.5 | any | fantasy |  | visor, cyber visor, futuristic glasses, vr headset, cyberpunk glasses, robot visor
rb_shirt_white | White dress shirt | top | 1 | any | formal work | shirt #d8d8d8 | shirt, dress shirt, white shirt, button-up shirt, office shirt, formal shirt
rb_shirt_tie | Shirt and striped tie | top | 1 | any | work formal | shirt #c9cbd3, tie #948f92 | shirt and tie, office shirt, tie, necktie, teacher, office worker
rb_shirt_flannel | Red flannel shirt | top | 1 | any | casual work | shirt #812424 | flannel shirt, checked shirt, plaid shirt, lumberjack shirt, red shirt
rb_tshirt_print | Black T-shirt with print | top | 2.5 | any | casual | shirt #232228 | t-shirt, tee, black t-shirt, printed t-shirt, graphic tee
rb_hoodie | Brown hoodie | top | 4 | any | casual sport | hoodie #37261e | hoodie, hooded sweatshirt, sweatshirt, pullover, brown hoodie
rb_waistcoat_women | Waistcoat over a T-shirt | top | 2.5 | female | casual work | waistcoat #4f4d47, shirt #191919 | waistcoat, vest, grey waistcoat, smart casual
rb_jacket_leather | Brown leather jacket | outer | 5 | female | casual | jacket #432b22, top #120e0a | leather jacket, brown jacket, biker jacket, hooded jacket, jacket
rb_jacket_denim | Denim jacket | outer | 5 | any | casual | jacket #3b434a, shirt #c8c8c8 | denim jacket, jean jacket, blue jacket, jacket, trucker jacket
rb_cardigan_argyle | Argyle zip cardigan | top | 4 | any | casual | cardigan #5b5b5b | cardigan, argyle, zip cardigan, golf sweater, sweater, knit, grandfather
rb_chinos | Beige chinos with belt | bottom | 2 | any | casual work | trousers #938062, belt #432b1d | chinos, khakis, beige trousers, trousers, belt, pants
rb_jeans_blue | Classic blue jeans | bottom | 2 | any | casual | jeans #546770 | jeans, denim, blue jeans, classic jeans, straight jeans
rb_boots_white | White knee boots | shoes | 3 | female | casual | boots #c7c4ba | boots, white boots, knee boots, tall boots, party boots
rb_thobe | White thobe | dress | 6 | male | traditional modest formal | thobe #d7d5d3 | thobe, dishdasha, kandura, thawb, arab robe, white robe, emirati, saudi
rb_ghutra | Red ghutra with agal | scarf | 7 | male | traditional modest | checks #c78177, cloth #d9b6b0 | ghutra, keffiyeh, shemagh, kufiya, headscarf, arab headdress, agal
rb_sandals | Leather sandals | shoes | 1.5 | any | casual traditional | sandals #43372d | sandals, leather sandals, open shoes, slippers
rb_shalwar_kameez | Shalwar kameez | suit | 2.5 | male | traditional modest | tunic #d3cbbe, trousers #b7b0a3 | shalwar kameez, salwar kameez, kurta, pakistani, afghan, indian, tunic
rb_tunic_hijab | Long tunic, trousers and hijab | suit | 2.5 | female | modest traditional casual | tunic #695934, hijab #ccc9c6 | long tunic, modest dress, tunic, salwar kameez, jilbab, hijab, muslim dress
rb_football_kit | Football kit | full | 2.5 | any | sport | stripes #b4b3b3, kit #2d2d2d, trim #b53119 | football kit, soccer kit, football shirt, soccer player, footballer, jersey
rb_tank_sport | Sport tank top | top | 2.5 | any | sport | top #183662 | tank top, sleeveless shirt, running shirt, gym shirt, singlet, runner
rb_shorts_sport | White sport shorts | bottom | 2 | any | sport | shorts #b7b7b7 | sport shorts, running shorts, gym shorts, shorts, white shorts
rb_shoes_running | Grey running shoes | shoes | 1.5 | any | sport | shoes #b0afa9, trim #393432 | running shoes, trainers, sneakers, sport shoes, jogging shoes
rb_chef | Chef's whites and apron | full | 2.5 | any | work | jacket #d5d5d7, apron #c6c7c9, trousers #171717 | chef, cook, chef jacket, apron, kitchen, baker
rb_hat_chef | Chef's hat | head | 8 | any | work | hat #ccced1 | chef hat, cook hat, toque, kitchen
rb_overalls_blue | Blue work clothes | full | 2.5 | any | work | overalls #194074, boots #95764f | overalls, coveralls, boiler suit, work clothes, mechanic, plumber, electrician, construction worker, builder
rb_high_visibility | High-visibility work clothes | full | 2.5 | any | work | vest #f3713f, work clothes #1a5181 | high-visibility vest, safety vest, hi-vis, construction worker, builder, road worker, engineer
rb_helmet_orange | Orange hard hat | head | 8 | any | work | helmet #db622b | hard hat, safety helmet, helmet, construction helmet, builder
rb_firefighter | Firefighter's turnout gear | full | 5 | any | work | suit #7f6040, reflectors #abae40 | firefighter, fireman, turnout gear, fire suit, bunker gear
rb_helmet_fire | Fire helmet | head | 8 | any | work | helmet #857445 | fire helmet, firefighter helmet, fireman helmet
rb_nurse | Nurse's uniform | full | 2.5 | female | work | uniform #cfcbc5, top #59636c, shoes #cdcccb | nurse, nurse uniform, carer, caregiver, dentist, hospital
rb_coat_doctor | Doctor's coat, shirt and tie | outer | 5 | any | work | coat #c5c5bf, shirt #91a9bc, tie #6f7277 | doctor, lab coat, white coat, scientist, physician, professor, surgeon
rb_scrubs | Green scrubs and clogs | full | 2.5 | any | work | scrubs #136e55, clogs #c7c7c6 | scrubs, surgeon, nurse, doctor, hospital, surgical, vet
rb_army | Camouflage uniform | full | 2.5 | any | work | boots #93846e | soldier, army, camouflage, military uniform, combat uniform, fatigues, veteran
rb_cap_army | Camouflage cap | head | 8 | any | work casual |  | army cap, patrol cap, camouflage cap, military cap, soldier
rb_pilot | Airline captain's uniform | full | 2.5 | any | work formal | uniform #151613, shirt #bdbebe, tie #1c1b13 | pilot, airline pilot, captain, flight crew, uniform, airline
rb_police | Police uniform | full | 2.5 | any | work | uniform #222224 | police, police officer, policeman, cop, police uniform, law enforcement
rb_cap_police | Police cap | head | 8 | any | work | cap #161616 | police cap, police hat, officer cap, peaked cap
rb_cap | Beige baseball cap | head | 8 | any | casual sport work | cap #9c8971 | baseball cap, cap, beige cap, trucker cap, hat`).map(([id, name, slot, layer, gender, style, regions, keywords]) => ({
  id, name, slot, layer: Number(layer), gender, style: style.split(' '), keywords: list(keywords),
  regions: list(regions).map(r => ({name: r.slice(0, r.lastIndexOf(' ')), color: r.slice(r.lastIndexOf(' ') + 1)})), ...origin
}));

// id | name | kind | length | texture | gender | bangs, tied | keywords
export const hair = rows(`
buzz | Buzz cut | hair | buzz | straight | any |  | buzz cut, buzzcut, buzz, crew cut, shaved, very short, military cut
coily-short | Short coils | hair | short | coily | any |  | short coils, short afro, coily, kinky, twa, teeny weeny afro, natural hair, curly crop
cropped | Cropped | hair | short | straight | male |  | cropped, crop, caesar cut, short, neat
short-side-part | Short side part | hair | short | straight | any |  | side part, side parting, short, neat, classic, business cut, gentleman cut
short-swept | Short, swept up | hair | short | wavy | male |  | swept up, quiff, tousled, short, textured crop, brushed up, messy, spiky
short-fringe | Short with side fringe | hair | short | straight | any | bangs | side fringe, pixie, pixie cut, short, side bangs
layered | Short layers | hair | short | straight | any |  | short layers, layered, layers, short, feathered, messy, choppy, shaggy, tousled
afro | Afro | hair | medium | coily | any |  | afro, fro, natural hair, round afro, picked out
afro-big | Big afro | hair | medium | coily | any |  | big afro, huge afro, afro, fro, big hair, seventies, disco
high-top | High-top fade | hair | short | coily | any |  | high top, high-top fade, flat top, flattop, fade, box fade
box-braids-bob | Short box braids | hair | short | coily | any |  | short box braids, box braids, braids, braided bob, chin length, knotless braids, african braids, braided hair
box-braids | Box braids | hair | medium | coily | any |  | box braids, braids, knotless braids, african braids, braided hair, shoulder length, protective style
box-braids-long | Long box braids | hair | long | coily | any |  | long box braids, box braids, braids, knotless braids, african braids, braided hair, waist length, protective style
twists-short | Short twists | hair | short | coily | any |  | short twists, twists, two-strand twists, mini twists, hair twists, twisted hair, sponge twists
twists | Two-strand twists | hair | medium | coily | any |  | two-strand twists, twists, hair twists, twisted hair, senegalese twists, marley twists, shoulder length, protective style
twists-long | Long twists | hair | long | coily | any |  | long twists, twists, two-strand twists, senegalese twists, marley twists, rope twists, twisted hair, protective style
locs-short | Short locs | hair | short | coily | any |  | short locs, locs, dreadlocks, dreads, short dreads, starter locs, rasta hair
locs | Locs | hair | medium | coily | any |  | locs, dreadlocks, dreads, dreadlock, rasta hair, shoulder length
locs-long | Long locs | hair | long | coily | any |  | long locs, locs, dreadlocks, dreads, long dreads, rasta hair
locs-thick | Thick locs | hair | medium | coily | any |  | thick locs, chunky locs, chunky twists, jumbo twists, freeform locs, thick dreadlocks, dreads, jumbo braids
cornrows | Cornrows | hair | short | coily | any |  | cornrows, cornrow, canerows, straight back braids, braided back, cane rows
cornrows-long | Cornrows with long ends | hair | long | coily | any |  | long cornrows, cornrows, cornrow, canerows, straight back braids, feed-in braids, cornrows with braids
curls-short | Short curls | hair | short | curly | any |  | short curls, curls, curly, curly hair, curly bob, ringlets, corkscrew curls, loose curls
curls | Shoulder curls | hair | medium | curly | any |  | curls, curly, curly hair, ringlets, corkscrew curls, spiral curls, shoulder length, big curls
curls-long | Long curls | hair | long | curly | any |  | long curls, curls, curly, curly hair, ringlets, corkscrew curls, spiral curls, big hair
bob | Bob | hair | medium | straight | female |  | bob, bob cut, chin length, side swept, side swept bangs
bob-swept | Swept bob | hair | medium | straight | female |  | swept bob, bob, bob cut, side part bob
blunt-bob | Blunt bob | hair | medium | straight | female |  | blunt bob, bob, bob cut, lob, long bob, sleek
blunt-bob-bangs | Blunt bob with bangs | hair | medium | straight | female | bangs | blunt bob with bangs, bob, bangs, fringe, bob with fringe
curled-bob | Curled bob | hair | medium | straight | female |  | curled bob, curled under, bob, bob cut, retro, pageboy
curled-bob-bangs | Curled bob with bangs | hair | medium | straight | female | bangs | curled bob with bangs, bob, bangs, fringe, pageboy, retro
inverted-bob | Inverted bob | hair | medium | straight | female |  | inverted bob, a-line bob, angled bob, bob, bob cut
inverted-bob-bangs | Inverted bob with bangs | hair | medium | straight | female | bangs | inverted bob with bangs, bob, bangs, fringe, angled bob
straight-bangs | Straight with bangs | hair | medium | straight | female | bangs | straight with bangs, bangs, fringe, hime cut, shoulder length, straight
long-straight | Long and straight | hair | long | straight | female |  | long, long straight, straight, sleek, loose, flowing, hair down
long | Very long | hair | long | straight | female |  | very long, waist length, long, straight, flowing, loose
long-waves | Long waves | hair | long | wavy | any | bangs | long waves, waves, wavy, long, beach waves, shoulder length, loose
ponytail | Ponytail | hair | long | straight | any | tied | ponytail, pony tail, tied back, pulled back, tied up
short-ponytail | Short ponytail | hair | medium | straight | any | tied | short ponytail, ponytail, tied back, sporty, pulled back
braid | Long braid | hair | long | straight | female | tied | braid, plait, long braid, braided, french braid
bun | Bun | hair | medium | straight | any | tied | bun, man bun, top knot, topknot, updo, hair up, ballet bun
brows-natural | Natural brows | brows |  |  | any |  | natural, medium
brows-arched | Arched brows | brows |  |  | female |  | arched, high
brows-angled | Angled brows | brows |  |  | any |  | angled, sharp
brows-straight | Straight brows | brows |  |  | any |  | straight
brows-flat | Flat square brows | brows |  |  | male |  | flat, square
brows-pencil | Pencil-thin brows | brows |  |  | female |  | pencil thin, very thin
brows-thin | Thin straight brows | brows |  |  | female |  | thin, straight
brows-soft | Soft thick brows | brows |  |  | any |  | soft, thick
brows-bushy | Bushy brows | brows |  |  | male |  | bushy, heavy, thick
brows-feathered | Feathered brows | brows |  |  | any |  | feathered, brushed up
brows-fine | Fine curved brows | brows |  |  | female |  | fine, curved, thin
brows-thick | Thick brows | brows |  |  | any |  | thick, full
brows-joined | Joined brows | brows |  |  | any |  | joined, monobrow, unibrow
lashes-short | Short lashes | lashes |  |  | any |  | short
lashes-natural | Natural lashes | lashes |  |  | any |  | natural, medium
lashes-full | Full lashes | lashes |  |  | female |  | full, thick
lashes-dramatic | Long dramatic lashes | lashes |  |  | female |  | long, dramatic, false lashes, glamorous
stubble | Stubble | beard |  |  | male |  | stubble, five o'clock shadow, unshaven, light beard, scruff
short-beard | Short beard | beard |  |  | male |  | short beard, beard, trimmed beard, neat beard, boxed beard
full-beard | Full beard | beard |  |  | male |  | full beard, beard, thick beard, big beard, bushy beard
long-beard | Long beard | beard |  |  | male |  | long beard, viking beard, wizard beard, very long beard
goatee | Goatee | beard |  |  | male |  | goatee, chin beard
circle-beard | Goatee with moustache | beard |  |  | male |  | circle beard, goatee with moustache, van dyke, goatee and moustache
moustache | Moustache | moustache |  |  | male |  | moustache, mustache, tache
long-moustache | Long moustache | moustache |  |  | male |  | long moustache, handlebar moustache, viking moustache, walrus moustache`).map(([id, name, kind, length, texture, gender, flags, keywords]) => ({
  id, name, kind, gender, keywords: list(keywords), ...(kind === 'hair' && {length, texture, bangs: flags.includes('bangs'), tied: flags.includes('tied')}), ...origin
}));

// id | name | category | gender | ground | seconds | loop | keywords
export const anim = rows(`
idle-female | Standing | idle | female | stand | 15.54 | loop | standing, stand, idle, waiting, still, neutral, breathing, default, natural
idle-male | Standing | idle | male | stand | 11.67 | loop | standing, stand, idle, waiting, still, neutral, breathing, default, natural
arms-crossed | Arms crossed | idle | any | stand | 2.46 | loop | arms crossed, crossed arms, folded arms, arms folded, waiting, impatient, sceptical, bouncer, serious
hand-on-hip | Hand on hip | idle | any | stand | 1.62 | loop | hand on hip, hands on hips, sassy, attitude, posing, pose, model pose, confident
relaxed-stand | Relaxed stance | idle | any | stand | 2.46 | loop | relaxed, loosening up, stretching, neck roll, shake off, warm up, ready
crouch | Crouching | idle | any | stand | 3.62 | loop | crouching, crouch, squatting, squat, squat down, hiding, hide, low
walk-female | Walking | walk | female | stand | 1.21 | loop | walking, walk, on foot, going, moving, pedestrian
walk-male | Walking | walk | male | stand | 1.21 | loop | walking, walk, on foot, going, moving, pedestrian
walk-formal | Upright walk | walk | any | stand | 1.67 | loop | formal walk, upright walk, proud walk, marching, march, businesslike, purposeful, walking tall
walk-limp | Limping | walk | any | stand | 1.67 | loop | limping, limp, injured walk, hurt leg, hobbling, wounded
zombie-walk | Zombie walk | walk | any | stand | 2.08 | loop | zombie, zombie walk, undead, living dead, monster walk, halloween, shambling
jog | Jogging | walk | any | stand | 0.83 | loop | jogging, jog, run, running, runner, light run, easy run
run | Running | walk | any | stand | 1.17 | loop | running, run, runner, fast run, race, hurry, in a hurry
sprint | Sprinting | walk | any | stand | 0.83 | loop | sprinting, sprint, running fast, dash, dashing, race, full speed, fleeing, escape
explain | Explaining | talk | any | stand | 3.62 | loop | explaining, explain, talking with hands, presenting, presentation, teaching, teacher, chatting, conversation, discussing
sing | Singing | talk | any | stand | 3.96 | loop | singing, sing, singer, karaoke, microphone, performing, concert, on stage
talk-female | Talking | talk | female | stand | 19.92 | loop | talking, talk, speaking, speak, chatting, conversation, telling a story, speech
talk-male | Talking | talk | male | stand | 18.88 | loop | talking, talk, speaking, speak, chatting, conversation, telling a story, speech
wave-female | Waving | gesture | female | stand | 5.67 | loop | waving, wave, hello, hi, greeting, bye, goodbye, hey
wave-male | Waving | gesture | male | stand | 2.83 | loop | waving, wave, hello, hi, greeting, bye, goodbye, hey
wave-friendly | Friendly wave | gesture | any | stand | 4.92 | loop | wave, waving, hello, hi, greeting, bye, goodbye, welcome, greet
clap | Clapping | emotion | any | stand | 1.54 | loop | clapping, clap, applause, applauding, bravo, audience, well done
cheer | Cheering | emotion | any | stand | 1.62 | loop | cheering, cheer, hooray, celebrate, celebrating, party, fan, excited, yay, happy
bow | Bowing | gesture | any | stand | 3.67 | loop | bow, bowing, respect, martial arts bow, fist and palm, thank you, greeting, kung fu greeting
nod | Nodding | gesture | any | stand | 0.79 | loop | nodding, nod, yes, agree, agreeing, head nod, understood
dance | Dancing | dance | any | stand | 2.04 | loop | dancing, dance, dancer, disco, party, club, night out
dance-disco | Disco reach | dance | any | stand | 2.83 | loop | disco, disco dance, seventies, 1970s, dancing, dance, funk, saturday night
dance-street | Street dance | dance | any | stand | 6.42 | loop | street dance, hip hop, hiphop, breakdance, dancing, dance, rap, locking, popping
moonwalk | Moonwalk | dance | any | stand | 1.0 | loop | moonwalk, moonwalking, sliding backwards, pop star, eighties, 1980s, dance, dancing
sit-female | Sitting | sit | female | chair | 18.75 | loop | sitting, sit, seated, chair, on a chair, waiting room, resting
sit-male | Sitting | sit | male | chair | 16.21 | loop | sitting, sit, seated, chair, on a chair, waiting room, resting
sit-floor | Sitting on the floor | sit | any | floor | 2.96 | loop | sitting on the floor, sit on the ground, sitting on the ground, floor, picnic, beach, lounging
sit-talk | Sitting and talking | sit | any | chair | 3.62 | loop | sitting and talking, talking, chatting, interview, conversation, meeting
sit-write | Writing at a desk | sit | any | chair | 3.96 | loop | writing, write, homework, studying, study, student, exam, desk, author, office
yawn-female | Yawning | emotion | female | stand | 6.46 | loop | yawning, yawn, tired, sleepy, bored, boring, morning
yawn-male | Yawning | emotion | male | stand | 9.25 | loop | yawning, yawn, tired, sleepy, bored, boring, morning
angry | Tantrum | emotion | any | stand | 0.75 | loop | angry, furious, rage, tantrum, mad, raging, annoyed, upset, shaking
cry | Crying on the floor | emotion | any | floor | 2.46 | loop | crying, cry, sad, weeping, sobbing, depressed, grief, heartbroken, lonely, tears
exhausted | Out of breath | emotion | any | floor | 0.96 | loop | exhausted, out of breath, tired, on hands and knees, panting, worn out, collapsed
push-ups | Push-ups | sport | any | floor | 1.54 | loop | push ups, push-ups, pushups, pushup, press ups, exercise, workout, gym, fitness, training
jumping-jacks | Jumping jacks | sport | any | air | 1.25 | loop | jumping jacks, star jumps, exercise, exercising, workout, gym, fitness, warm up, aerobics
swim-crawl | Swimming | sport | any | air | 2.04 | loop | swimming, swim, swimmer, front crawl, freestyle, pool, sea
golf | Golf swing | sport | any | stand | 4.42 | loop | golf, golfing, golfer, golf swing, playing golf, tee off
fishing | Casting a fishing line | sport | any | stand | 4.75 | loop | fishing, fish, fisherman, angler, casting, fishing rod, rod
climb | Climbing | sport | any | air | 2.08 | loop | climbing, climb, climber, rock climbing, bouldering, mountaineer, wall
punch | Punching | action | any | stand | 1.67 | loop | punching, punch, boxing, boxer, jab, fight, fighting, sparring
kick-front | Front kick | action | any | stand | 1.33 | loop | kick, kicking, front kick, karate, kung fu, martial arts, taekwondo, fight
sword-swing | Sword swing | action | any | stand | 1.88 | loop | sword, sword swing, slash, swordfight, knight, samurai, warrior, viking, attack
jump | Jumping | sport | any | air | 2.0 | loop | jumping, jump, hop, hopping, leap, leaping
stroll-female | Strolling | walk | female | stand | 1.42 | loop | strolling, stroll, slow walk, walking slowly, wandering, walk, walking, leisurely
stroll-male | Strolling | walk | male | stand | 1.58 | loop | strolling, stroll, slow walk, walking slowly, wandering, walk, walking, leisurely
read-female | Reading a book | idle | female | stand | 10.0 | loop | reading, read, book, reading a book, novel, magazine, bookworm, reader, studying, library, poetry
read-male | Reading a book | idle | male | stand | 10.96 | loop | reading, read, book, reading a book, novel, magazine, bookworm, reader, studying, library, poetry
sword-stance | Sword stance | action | any | stand | 2.04 | loop | sword stance, swordsman, knight, samurai, holding a sword, en garde, fencing, warrior
shield | Holding a shield | action | any | stand | 2.46 | loop | shield, shield up, defend, defending, guard, knight, roman, protect, block
phone-call-female | On the phone | talk | female | stand | 17.12 | loop | on the phone, phone, phone call, calling, call, telephone, mobile, cell phone, talking on the phone
phone-call-male | On the phone | talk | male | stand | 15.92 | loop | on the phone, phone, phone call, calling, call, telephone, mobile, cell phone, talking on the phone
phone-text-female | Texting | talk | female | stand | 10.0 | loop | texting, text, phone, smartphone, typing, scrolling, reading a message, selfie, social media, mobile
phone-text-male | Texting | talk | male | stand | 10.96 | loop | texting, text, phone, smartphone, typing, scrolling, reading a message, selfie, social media, mobile
drink-female | Drinking | gesture | female | stand | 11.83 | loop | drinking, drink, coffee, tea, beer, water, cup, glass, sip, thirsty, bar
drink-male | Drinking | gesture | male | stand | 12.08 | loop | drinking, drink, coffee, tea, beer, water, cup, glass, sip, thirsty, bar
eat | Eating | gesture | any | stand | 1.58 | loop | eating, eat, snack, bite, food, taste, hungry, swallow, take a pill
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
superhero | Superhero landing | action | any | floor | 1.04 | once | superhero landing, superhero, landing, three point landing, hero pose, hero
backflip | Backflip | sport | any | air | 2.92 | loop | backflip, back flip, flip, somersault, salto, acrobat, gymnast, gymnastics, parkour, stunt`).map(([id, name, category, gender, ground, seconds, loop, keywords]) => ({
  id, name, category, gender, ground, seconds: Number(seconds), loop: loop === 'loop', keywords: list(keywords), ...origin
}));
