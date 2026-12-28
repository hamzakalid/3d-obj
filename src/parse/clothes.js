// Words for garments, styles and patterns.

// garment | where it may sit (docs/DATA.md) | names for it / special kinds of it | what else
// to look for when the wardrobe has no such garment
const GARMENTS = `
t shirt      | top          | t shirt, tshirt, tee, tee shirt / graphic tee | shirt, top
shirt        | top          | shirt, dress shirt, button up, button down, button up shirt, button down shirt, buttoned shirt, collared shirt, oxford shirt / flannel shirt, denim shirt, flannel, hawaiian shirt, aloha shirt | blouse, polo, t shirt
polo         | top          | polo, polo shirt | shirt, t shirt
blouse       | top          | blouse | shirt, top
leotard      | top          | leotard, leotards, unitard, bodysuit | tank top, camisole, t shirt
tank top     | top          | tank top, tank, vest top, singlet, sleeveless top, sleeveless shirt, undershirt / camisole, cami, crop top, sports bra, halter top, bodice | t shirt, top
top          | top          | top, tops | t shirt, blouse, shirt
sweater      | top outer    | sweater, jumper, pullover, pull, knitwear, wool sweater / turtleneck, turtle neck, roll neck, christmas sweater | hoodie, sweatshirt, cardigan, shirt
hoodie       | top outer    | hoodie, hoody, hooded sweatshirt / zip hoodie, zip up hoodie | sweatshirt, sweater, jacket
sweatshirt   | top outer    | sweatshirt, sweat shirt | hoodie, sweater
tunic        | top dress    | tunic / kameez, viking tunic | shirt, robe, blouse
cardigan     | outer top    | cardigan | sweater, jacket
vest         | outer top    | vest, gilet / waistcoat, safety vest, hi vis vest | jacket, tank top
sweater vest | top          | sweater vest, knitted vest, knit vest, slipover | waistcoat, sweater
jacket       | outer        | jacket / bomber, bomber jacket, leather jacket, denim jacket, jean jacket, jeans jacket, windbreaker, puffer, puffer jacket, biker jacket, motorcycle jacket, anorak, parka, varsity jacket, track jacket, field jacket, winter jacket, fleece | coat, blazer, hoodie
blazer       | outer        | blazer, suit jacket, sport coat, sports jacket / dinner jacket | jacket, suit
coat         | outer        | coat, overcoat, winter coat, long coat / trench coat, trenchcoat, trench, raincoat, rain coat, fur coat | jacket
lab coat     | outer        | lab coat, labcoat, white coat, doctor coat | coat, medical, doctor
cape         | outer        | cape, cloak / poncho, superhero cape |
bisht        | outer        | bisht | cloak, coat
trousers     | bottom       | trousers, pants, slacks, dress pants, suit pants, bottoms / chinos, khakis, cargo pants, cargos, cargo trousers, corduroys, leather pants, leather trousers, breeches | jeans, joggers
jeans        | bottom       | jeans, denim pants, denim trousers / skinny jeans, baggy jeans | trousers
joggers      | bottom       | joggers, sweatpants, sweat pants, track pants, jogging pants, jogging bottoms, jogging trousers, tracksuit bottoms, in jogging, in a jogging | trousers, leggings
leggings     | bottom       | leggings, yoga pants | joggers, trousers
harem        | bottom       | harem pants, harem trousers, sirwal, shalwar, baggy pants | trousers
shorts       | bottom       | shorts, short pants, bermudas / denim shorts, jean shorts, cargo shorts, gym shorts, sport shorts, basketball shorts, football shorts | trousers
skirt        | bottom       | skirt / mini skirt, miniskirt, long skirt, maxi skirt, midi skirt, pencil skirt, pleated skirt, kilt, tutu | dress
dress        | dress        | dress, frock / gown, sundress, sun dress, summer dress, evening gown, evening dress, cocktail dress, mini dress, minidress, midi dress, maxi dress, ball gown, party dress, prom dress, shift dress, halter dress, wedding dress, nightgown, night gown, nightie, night dress, nightdress | skirt, blouse
overalls     | suit full    | overalls, overall, dungarees, boiler suit, coveralls / jumpsuit, jump suit, romper, playsuit | trousers
suit         | suit full    | suit, business suit, three piece suit, dinner suit, formal suit, pantsuit,  costume and tie, in smoking, in a smoking, black smoking, smoking jacket, smoking suit / suit and tie, tuxedo, tux, skirt suit, trouser suit | blazer
tracksuit    | suit full    | tracksuit, track suit, jogging suit | sport
uniform      | full suit    | uniform | work
scrubs       | full suit    | scrubs, medical scrubs | medical, doctor, nurse
swim shorts  | bottom       | swim shorts, swimming shorts, swim short, swimming short, swimming trunks, swim trunks, board shorts | shorts
swimsuit     | suit full    | swimsuit, swimming suit, swim suit, swimwear, bathing suit, burkini, swimming costume / bikini | swim, sport
pyjamas      | suit         | pyjamas, pajamas, pyjama, pajama, pjs, nightwear, sleepwear | sleep
kimono       | dress suit   | kimono, yukata / hanfu, hanbok, hakama | robe
sari         | dress suit   | sari, saree / lehenga, ao dai, qipao, cheongsam, tang suit | long dress, dress
salwar       | suit dress   | salwar, salwar kameez, shalwar kameez, punjabi suit / kurta | tunic, long dress
abaya        | dress outer  | abaya, abayah, abaaya, jilbab, chador, burqa, burka / kaftan, caftan | long dress, robe, modest, dress
thobe        | dress suit   | thobe, thawb, thaub, thoub, dishdasha, dishdash, kandura, kandoura, jalabiya, jalabiyya, jellabiya, galabiya, galabeya, djellaba, jubba, qamis, dashiki, agbada | robe, abaya
robe         | dress outer  | robe, robes / monk robe | cloak, coat, dress
bathrobe     | dress outer  | bathrobe, bath robe, dressing gown | robe, kimono, coat
armor        | full suit    | armor, armour, plate armor / chain mail, chainmail | knight, warrior
costume      | full suit    | costume | fantasy
hijab        | scarf head   | hijab, hejab, head scarf, headscarf, veil, shayla, shaila, khimar / niqab | shawl
keffiyeh     | head scarf   | keffiyeh, keffiya, kufiya, kuffiyeh, kuffiya, kaffiyeh, ghutra, gutra, ghutrah, shemagh, shmagh, shumagh, agal, igal | arab headdress
turban       | head scarf   | turban, imama, dastar, headwrap, head wrap, gele | keffiyeh
skullcap     | head         | skullcap, skull cap, prayer cap, taqiyah, kufi, topi, kippah, yarmulke | beanie
hat          | head         | hat / fedora, cowboy hat, top hat, bowler hat, panama hat, sun hat, sunhat, straw hat, cloche, bucket hat, sombrero, fez, tarboosh, fur hat, ushanka, pirate hat, big hat, party hat, birthday hat, pakol | cap
beret        | head         | beret | hat
cap          | head         | cap, baseball cap, snapback / flat cap | hat
beanie       | head         | beanie, winter hat, wool hat, woolly hat, knit cap, knitted hat, bobble hat | cap, hat
bandana      | head         | bandana, bandanna, durag, kerchief, head kerchief | beanie, cap
helmet       | head         | helmet / hard hat, hardhat, motorcycle helmet, bike helmet | cap
santa hat    | head         | santa hat, christmas hat, xmas hat |
wizard hat   | head         | wizard hat, witch hat, pointy hat | wizard hood
crown        | head         | crown, tiara, diadem |
hood         | head         | hood |
balaclava    | head         | balaclava, ski mask | mask
horns        | head         | horns |
glasses      | face         | glasses, eyeglasses, spectacles, specs, reading glasses, eyewear, spectacle, eye glasses / round glasses, nerd glasses | sunglasses
sunglasses   | face         | sunglasses, sun glasses, shades, dark glasses, sunnies / aviators | glasses
mask         | face head    | mask, face mask / surgical mask, domino mask, eye mask |
visor        | face         | visor |
scarf        | neck         | scarf, neck scarf, foulard |
shawl        | scarf neck   | shawl, pashmina | hijab
tie          | neck         | tie, necktie / bow tie |
necklace     | neck         | necklace, chain, pendant |
gloves       | hands        | gloves, mittens |
socks        | socks under  | socks / stockings, tights, pantyhose, knee socks, nylons |
sneakers     | shoes        | sneakers, trainers, running shoes, sport shoes, sports shoes, tennis shoes, gym shoes, converse, basket shoes, jordans, air max, air force ones, football boots, football shoes | shoes
boots        | shoes        | boots / ankle boots, combat boots, knee boots, knee high boots, cowboy boots, leather boots, work boots, thigh boots | shoes
heels        | shoes        | heels, high heels, pumps, stilettos, high heel shoes, heeled shoes | court shoes, flats, ballet flats, flat shoes, dress shoes, shoes
sandals      | shoes        | sandals, flip flops, flipflops, slippers, slides | shoes
shoes        | shoes        | shoes, footwear / dress shoes, loafers, oxfords, flats, ballet flats, brogues, leather shoes, moccasins, clogs, hiking shoes, goth shoes | sneakers, boots`;

export const list = text => text.split(',').map(s => s.trim()).filter(Boolean);
export const rows = text => text.trim().split('\n').map(line => line.split('|').map(s => s.trim()));

export const GARMENT = Object.fromEntries(rows(GARMENTS).map(([id, slots, words, near]) =>
  [id, {id, slots: slots.split(' '), words: list(words.split('/')[0]), kinds: list(words.split('/')[1] ?? ''), near: list(near)}]));
/** Which shape in the wardrobe comes closest to a special one. */
export const LIKE = {
  'cowboy hat': 'fedora', 'pirate hat': 'fedora', 'panama hat': 'fedora', 'top hat': 'fedora', 'bowler hat': 'fedora', 'big hat': 'fedora', sombrero: 'cowboy hat', 'mariachi hat': 'cowboy hat', 'flat cap': 'beret',
  'hawaiian shirt': 'dress shirt', 'aloha shirt': 'dress shirt', 'sun hat': 'bucket hat', sunhat: 'bucket hat', 'straw hat': 'bucket hat', bandana: 'beanie', durag: 'beanie', bandanna: 'beanie',
  loafers: 'leather shoes', moccasins: 'leather shoes', clogs: 'flats', 'cowboy boots': 'leather boots', 'thigh boots': 'knee boots', 'ankle boots': 'desert boots',
  'puffer jacket': 'winter coat', puffer: 'winter coat', anorak: 'winter coat', parka: 'winter coat', 'warm jacket': 'winter jacket', 'thick jacket': 'winter jacket', 'ski jacket': 'winter jacket', 'snow jacket': 'winter jacket', windbreaker: 'track jacket', fleece: 'track jacket', 'varsity jacket': 'bomber jacket',
  'trench coat': 'winter coat', trench: 'winter coat', trenchcoat: 'winter coat', raincoat: 'winter coat', 'fur coat': 'winter coat', poncho: 'cape', camisole: 'strappy top', 'crop top': 'strappy top', 'sports bra': 'strappy top',
  fez: 'beanie', tarboosh: 'beanie', 'fur hat': 'beanie', ushanka: 'beanie', pakol: 'beret', bikini: 'swim shorts', tutu: 'ruffle skirt', kilt: 'pleated skirt', 'pleated skirt': 'school skirt', 'leather pants': 'leather trousers', sari: 'long dress', qipao: 'kimono', 'tang suit': 'kimono', hanbok: 'kimono', hanfu: 'kimono', hakama: 'kimono',
  'waiter vest': 'waistcoat', 'business vest': 'waistcoat', 'viking helmet': 'viking horns', 'soldier helmet': 'army cap', 'knight armor': 'chainmail', 'warrior armor': 'chainmail', 'gladiator armor': 'chainmail', chinos: 'khakis', khakis: 'chinos', kurta: 'tunic', burqa: 'chador',
  nightgown: 'long dress', 'night gown': 'long dress', nightie: 'long dress', 'night dress': 'long dress', nightdress: 'long dress'
};

/** What to put together when the wardrobe has the parts of an outfit but not the whole. */
export const PARTS = {tracksuit: ['track jacket', 'track pants'], pyjamas: ['t shirt', 'pyjama bottoms'], salwar: ['tunic', 'trousers']};

/** The style these garments bring with them. */
export const GARMENT_STYLE = {swimsuit: 'swim', 'swim shorts': 'swim', pyjamas: 'sleep', bathrobe: 'sleep', armor: 'fantasy', costume: 'fantasy', uniform: 'work', scrubs: 'work', tracksuit: 'sport'};

/** What colour these are when none is given. */
export const USUAL = {pakol: 'brown', 'wedding dress': 'white', 'hawaiian shirt': 'turquoise', 'aloha shirt': 'turquoise', 'straw hat': 'sand', sombrero: 'sand', niqab: 'black', nightgown: 'white', 'night gown': 'white', nightie: 'white', 'night dress': 'white', nightdress: 'white'};

export const STYLES = {
  casual: 'casual, everyday, streetwear, street style, street, laid back, simple, basic, comfy, comfortable, swag, drip, regular clothes, normal clothes, ordinary clothes',
  smart: 'smart casual, classic, stylish, trendy, fashionable, fashion, vintage, retro, old school, old fashioned, office, office clothes, professional, preppy, business casual, smart clothes',
  formal: 'formal, elegant, fancy, classy, smart, dressy, chic, sophisticated, well dressed, luxury, luxurious, evening wear, wedding, for a wedding, at a wedding, going to a wedding, wedding guest',
  sport: 'sporty, sport, sports, gym, sportive, sportif, athleisure, gym clothes, gym wear, jogging clothes, jogging outfit, in jogging clothes, running clothes, sportswear, sports wear, workout clothes, sports clothes, activewear',
  modest: 'modest, conservative, covered, modestly dressed',
  traditional: 'traditional, folk, cultural, ethnic, national dress, national clothes',
  fantasy: 'fantasy, halloween, halloween costume, magical, cosplay, fairytale, mythical',
  sleep: 'bedtime, sleep clothes', swim: 'swimming pool', work: 'work clothes, workwear',
  winter: 'winter clothes, warm clothes, winter outfit, winter, for winter, warm', summer: 'summer clothes, summer outfit, summer, for summer, beach, beachwear, at the beach, on the beach'
};

// Words that pick one garment over another of the same kind.
export const PATTERNS = {
  striped: 'striped, stripes, stripe, stripy, pinstripe', checked: 'checked, checkered, chequered, plaid, tartan, check',
  dotted: 'polka dot, polka dots, dots, dotted, spotted', floral: 'floral, flowery, flowered, flower pattern, flower print, floral print',
  camouflage: 'camouflage, camo', leopard: 'leopard, leopard print, animal print, zebra print',
  leather: 'leather', denim: 'denim', lace: 'lace', wool: 'wool, woolen, woollen, knitted, knit', silk: 'silk, satin, silky',
  velvet: 'velvet', cotton: 'cotton', linen: 'linen', fur: 'fur, furry', ripped: 'ripped, torn, distressed, holes', baggy: 'baggy, loose, oversized, wide',
  tight: 'tight, fitted, skinny, slim fit, tight fitting', sleeveless: 'sleeveless, strapless, off shoulder', 'long sleeve': 'long sleeve, long sleeved, long sleeves',
  'short sleeve': 'short sleeve, short sleeved, short sleeves', hooded: 'hooded', pleated: 'pleated', ruffled: 'ruffled, ruffle, frilly', tiered: 'tiered', 'knee length': 'knee length',
  round: 'round', plain: 'plain', patterned: 'patterned, printed, graphic',
  colourful: 'colorful, colourful, rainbow, multicolored, multicoloured'
};
