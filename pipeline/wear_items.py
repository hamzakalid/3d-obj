"""The wardrobe that s20_wear_makehuman.py builds.

src      avatar:<id> (vrm-avatar-maker), forge:<id> (HumanForge) or body:<cut> (carved from the body)
layer    drawing order, inside to outside. Halves say what goes over what: low shoes 1.5 are under
         trousers (2), shirts worn loose 2.5 are over them, tucked shirts (1) are under them; boots
         (3) go over trousers, skirts (3.1) hang over boots.
parts    connected pieces to keep, largest first; islands: count uv islands as separate pieces
fit      tight | loose | skirt | drape (hijabs, hoods) | shoe | hat | glasses
above    height at which to cut: what is lower goes (trousers to shorts)
erase    boxes of the texture (x0, y0, x1, y1, brightness) where dark brand marks are painted over
light    exponent below 1 that brightens a texture that is too dark to recolour
dye      {region: colour} it gets instead of its own; no two regions the same
zip      width of slits below the neck that are closed
collar   (its piece, the pieces of the tie, metres) by which it is drawn up the throat
hem      (height, top[, turn]): the hem is made level at `height`, by drawing out the cloth below `top`; turn: only
         so many degrees to each side of the front
short    metres that come off the hem of a drape over the arms
cuffs    metres down the forearm where sleeves end
mirror   the right half goes on both sides, for things that hang askew
back     (z, share): by how much the front of a hood is drawn back towards z, off the eyes
iron     (low corner, high corner) of a place whose creases and bumps are smoothed
straight height below which a jacket hangs straight down instead of following the waist
over     connected pieces that lie on the others (belts, buckles) and are lifted clear of them
tuck     metres by which the hem of a tucked-in top runs on, unseen, below the waistband
regions  recolourable parts, chosen by mesh piece (parts) and/or by colour (like); keep_colors
         are colours that belong to no region (prints, buttons, soles)
"""
TOIGO, CULTURA = 'Margaret Toigo', 'culturalibre'
LABEL = .5127, .436, .5342, .4449, 256
JEANS = dict(slot='bottom', layer=2, fabric='denim', style=['casual'])
LOW = dict(slot='shoes', layer=1.5, fit='shoe', sides=2, fabric='leather', rigid=True, gap=.003, px=768)
HIGH = dict(slot='shoes', layer=3, fit='shoe', sides=2, fabric='leather', rigid=True, gap=.004, px=512, author=CULTURA)
HAT = dict(slot='head', layer=8, fit='hat', hair='cap', rigid=True, px=768, gap=.004)
SPECS = dict(slot='face', layer=6.5, fit='glasses', rigid=True, fabric='plastic', author='spamrakuen',
             style=['casual', 'work'], opacity=.09)
COSTUME = dict(slot='full', layer=2.5, style=['fantasy'], fabric='rubber')
HIJAB = dict(fit='drape', fabric='cotton', weave='jersey', triangles=7000, sides=2, author='HumanForge')
UNDER = dict(fit='body', layer=0, fabric='cotton', weave='jersey', author='HumanForge')

ITEMS = [
    # --- underwear and other skin-tight basics ---
    dict(id='vest', name='Vest', src='body:vest', slot='under', color='#f2f1ee', region='vest', style=['casual', 'sleep'],
         carve=dict(tile=.05, offset=.0022, relax=30),
         words=['vest', 'undershirt', 'singlet', 'tank top', 'sleeveless top', 'underwear', 'sleeveless shirt'],
         **{**UNDER, 'layer': .5}),
    dict(id='boxers', name='Boxer shorts', src='body:boxers', slot='under', color='#3b4048', region='shorts',
         carve=dict(tile=.05, offset=.002, relax=30), style=['casual', 'sleep', 'swim'],
         words=['boxers', 'boxer shorts', 'underwear', 'briefs', 'trunks', 'pants', 'swimming trunks'], **UNDER),
    dict(id='cycling_shorts', name='Cycling shorts', src='body:cycling', slot='under', color='#22252b', region='shorts',
         carve=dict(tile=.05, offset=.002, relax=20), style=['sport'],
         words=['cycling shorts', 'bike shorts', 'gym shorts', 'running shorts', 'sport shorts', 'compression shorts'],
         **UNDER),
    dict(id='leggings', name='Leggings', src='body:leggings', slot='under', color='#1f2126', region='leggings',
         carve=dict(tile=.05, offset=.0018, relax=12), style=['sport', 'casual'],
         words=['leggings', 'yoga pants', 'running tights', 'long johns', 'thermal pants'], **UNDER),
    dict(id='tights', name='Tights', src='body:tights', slot='under', color='#2a2626', region='tights',
         carve=dict(tile=.04, offset=.0012), style=['casual', 'formal', 'modest'],
         words=['tights', 'stockings', 'pantyhose', 'hosiery', 'opaque tights'], **UNDER),
    dict(id='long_sleeves', name='Long-sleeved base layer', src='body:long_sleeves', slot='under', color='#e9e7e2',
         region='shirt', carve=dict(tile=.05, offset=.0022, relax=20), style=['sport', 'casual', 'modest'],
         words=['base layer', 'thermal top', 'undershirt with sleeves', 'rash guard', 'long sleeve undershirt'],
         **{**UNDER, 'layer': .5}),
    dict(id='roll_neck', name='Roll-neck top', src='body:roll_neck', slot='top', color='#26272c', region='top',
         carve=dict(tile=.05, offset=.0042, relax=90), style=['casual', 'formal', 'modest'],
         words=['roll neck', 'turtleneck', 'polo neck', 'high neck top', 'black turtleneck', 'mock neck'],
         **{**UNDER, 'layer': 1, 'fabric': 'knit'}, sides=2),
    dict(id='socks', name='Socks', src='body:socks', slot='socks', color='#eeeeec', region='socks',
         carve=dict(tile=.05, offset=.0018, relax=6), style=['casual', 'sport'],
         words=['socks', 'ankle socks', 'crew socks', 'white socks', 'sport socks'],
         **{**UNDER, 'layer': .25, 'fabric': 'knit'}),
    dict(id='knee_socks', name='Knee socks', src='body:knee_socks', slot='socks', color='#3a4256', region='socks',
         carve=dict(tile=.05, offset=.0018, relax=6), style=['casual', 'sport'],
         words=['knee socks', 'long socks', 'football socks', 'knee-high socks'],
         **{**UNDER, 'layer': .25, 'fabric': 'knit'}),
    dict(id='gloves', name='Gloves', src='body:gloves', slot='hands', color='#2b2320', region='gloves',
         carve=dict(tile=.05, offset=.0014, relax=2), style=['casual', 'formal', 'work'],
         words=['gloves', 'leather gloves', 'winter gloves', 'mittens'], **{**UNDER, 'layer': 3.5, 'fabric': 'leather'}),
    dict(id='skullcap', name='Skullcap', src='body:skullcap', slot='head', color='#f1efe9', region='cap', hair='cap',
         carve=dict(tile=.03, offset=.006, relax=20, rim=.001, flare=(-.005, .012)), style=['modest', 'traditional'],
         words=['skullcap', 'taqiyah', 'kufi', 'prayer cap', 'topi', 'kippah', 'yarmulke'], **{**UNDER, 'layer': 8}),
    dict(id='headband', name='Headband', src='body:headband', slot='head', color='#c43b3b', region='headband',
         carve=dict(tile=.04, offset=.006, relax=10, rim=.002, flare=(-.005, .01)), style=['sport', 'casual'],
         words=['headband', 'sweatband', 'hairband', 'tennis headband'], **{**UNDER, 'layer': 8, 'fabric': 'knit'}, hair='cap'),

    # --- tops ---
    dict(id='shirt_denim', name='Denim shirt', src='avatar:male_casualsuit01', islands=True, parts=[1, 3, 4, 5], tuck=.12, sides=2,
         slot='top', layer=1, fabric='denim', regions=[dict(name='shirt')], style=['casual', 'work'],
         words=['denim shirt', 'button-up', 'button down shirt', 'blue shirt', 'work shirt', 'tucked shirt', 'dress shirt',
                'shirt']),
    dict(id='sweater', name='Ribbed sweater', src='avatar:toigo_fisherman_sweater', slot='top', layer=4, fabric='knit',
         regions=[dict(name='sweater')], relief=9, gap=.006, sides=2, hem=(.845, 1.15), cuffs=.232, iron=((-.3, .8, -.3), (.3, .9, .3)),
         style=['casual', 'work', 'modest'], author=TOIGO,
         words=['sweater', 'jumper', 'knitwear', 'fisherman sweater', 'red sweater', 'wool sweater', 'knit']),
    dict(id='camisole', name='Floral camisole', src='avatar:toigo_camisole_top', slot='top', layer=2.5, fabric='cotton',
         gender='female', author=TOIGO, style=['casual'], cut=True, regions=[dict(name='top')], sides=2, hem=(.85, 1.2),
         iron=((-.3, .8, -.3), (.3, 1.15, .3)),
         words=['camisole', 'floral top', 'paisley top', 'summer top', 'strappy top']),
    dict(id='tunic_viking', name='Viking tunic', src='avatar:rehmanpolanski_viking_tunic', slot='top', layer=2.5,
         fabric='canvas', author='Rehman Polanski', style=['fantasy', 'traditional'], fit='loose', over=[1, 2], front=[1, 2], sides=2,
         words=['viking tunic', 'chain mail', 'chainmail', 'warrior tunic', 'medieval tunic', 'knight', 'barbarian', 'viking']),

    # --- jackets and suits ---
    dict(id='jacket_field', name='Field jacket', src='avatar:male_casualsuit05', parts=[0, 3], slot='outer', layer=5,
         fabric='canvas', regions=[dict(name='jacket')], gap=.012, sides=2, style=['casual', 'work'],
         straight=1.28, light=.8, relief=5, px=1536,
         words=['jacket', 'field jacket', 'utility jacket', 'green jacket', 'military jacket', 'parka', 'winter jacket']),
    dict(id='tuxedo', name='Dinner jacket and bow tie', src='forge:toigo_suit_with_dinner_jacket', dye={'jacket': '#26272d'},
         regions=[dict(name='jacket', like=[(234, 234, 232)], parts=[0]), dict(name='trousers', parts=[1]),
                  dict(name='shirt', parts=[4, 15])], collar=(4, [2, 3, 5], .032), sides=2,
         words=['tuxedo', 'dinner jacket', 'white tuxedo', 'bow tie', 'black tie', 'wedding suit', 'groom', 'waiter',
                'smoking'], slot='suit', layer=4.5, fabric='wool', style=['formal', 'work'], author=TOIGO, triangles=9500, gap=.006),
    dict(id='dungarees', name='Dungarees and T-shirt', src='avatar:male_worksuit01', slot='suit', layer=2.5,
         fabric='denim', style=['work', 'casual'], fit='loose', triangles=7000, sides=2, over=[0], lift=[(.008, .96, 1.0), (.013, 1.14, 1.22)],
         regions=[dict(name='dungarees', parts=[0], like=[(97, 137, 202), (70, 100, 175)]), dict(name='shirt', parts=[1])],
         keep_colors=[(20, 20, 22), (225, 232, 240)],
         words=['dungarees', 'overalls', 'bib overalls', 'farmer', 'mechanic', 'workwear', 'coveralls', 'painter']),

    # --- trousers and skirts ---
    dict(id='jeans', name='Blue jeans', src='avatar:male_casualsuit04', parts=[0], regions=[dict(name='jeans')], erase=[LABEL],
         words=['jeans', 'blue jeans', 'denim', 'denim trousers', 'faded jeans', 'slim jeans', 'skinny jeans', 'pants', 'trousers'], **JEANS),
    dict(id='jeans_grey', name='Grey jeans', src='avatar:male_casualsuit01', islands=True, parts=[0, 2],
         regions=[dict(name='jeans')], words=['grey jeans', 'black jeans', 'baggy jeans', 'dark jeans', 'loose jeans'],
         **JEANS),
    dict(id='shorts_denim', name='Denim shorts', src='avatar:male_casualsuit04', parts=[0], above=.53, erase=[LABEL],
         regions=[dict(name='shorts')], sides=2, **{**JEANS, 'style': ['casual', 'swim']},
         words=['denim shorts', 'jean shorts', 'shorts', 'cut-offs', 'bermuda shorts', 'jorts']),
    dict(id='shorts', name='Shorts', src='avatar:toigo_wool_pants', slot='bottom', layer=2, fabric='cotton', above=.52,
         regions=[dict(name='shorts')], style=['casual', 'sport', 'swim'], author=TOIGO, sides=2,
         words=['shorts', 'bermudas', 'chino shorts', 'summer shorts', 'smart shorts', 'golf shorts']),
    dict(id='trousers_cargo', name='Cargo trousers', src='avatar:cortu_cargo_pants', slot='bottom', layer=2,
         fabric='canvas', regions=[dict(name='trousers')], style=['casual', 'work'], author='Cortu Johnstone', gap=.006, light=.62,
         words=['cargo pants', 'cargo trousers', 'combat trousers', 'army pants', 'work trousers', 'tactical pants']),
    dict(id='trousers_harem', name='Harem trousers', src='avatar:toigo_harem_pants', slot='bottom', layer=2, fit='loose',
         fabric='cotton', regions=[dict(name='trousers')], style=['casual', 'traditional', 'modest'], author=TOIGO,
         words=['harem pants', 'baggy trousers', 'floral trousers', 'sarouel', 'genie pants', 'hippie', 'pyjama bottoms']),
    dict(id='trousers_viking', name='Leather breeches', src='avatar:rehmanpolanski_viking_pants', slot='bottom', layer=2,
         fabric='leather', regions=[dict(name='trousers')], style=['fantasy', 'traditional'], author='Rehman Polanski',
         words=['viking trousers', 'breeches', 'leather trousers', 'brown trousers', 'medieval trousers', 'leather pants']),
    dict(id='skirt_ruffle', name='Skirt with lace ruffle', src='avatar:toigo_skirt_with_lace_ruffle',
         regions=[dict(name='skirt', parts=[0])], style=['casual'],
         words=['skirt', 'short skirt', 'ruffle skirt', 'skater skirt', 'summer skirt', 'mini skirt'],
         slot='bottom', layer=3.1, gender='female', author=TOIGO, fit='skirt', fabric='cotton'),

    # --- modest and traditional wear, robes ---
    dict(id='hijab', name='Hijab', src='forge:hijab01', slot='scarf', layer=7, color='#3a3c42', region='hijab',
         hair='hide', gender='female', style=['modest', 'traditional'], gap=.004, zip=.012, short=.065,
         words=['hijab', 'headscarf', 'head scarf', 'veil', 'islamic scarf', 'khimar', 'nun', 'shayla'],
         **HIJAB),
    dict(id='hijab_short', name='Amira hijab', src='forge:amira01', slot='scarf', layer=7, color='#8fa3a8',
         region='hijab', hair='hide', gender='female', style=['modest', 'traditional'], gap=.004, zip=.012, hem=(1.185, 1.42, 80),
         words=['amira', 'short hijab', 'white hijab', 'al-amira', 'headscarf', 'sports hijab', 'undercap'],
         **HIJAB),
    dict(id='hood_monk', name='Monk\'s hood', src='avatar:donitz_monk_robe_hood', slot='head', layer=7, fit='drape',
         hair='hide', fabric='wool', author='Donitz', style=['traditional', 'fantasy'], regions=[dict(name='hood')], sides=2,
         iron=((-.2, 1.44, -.3), (.2, 1.63, .0)), mirror=True, back=(.03, .3), px=768, words=['hood', 'monk hood', 'cowl', 'hooded', 'cloak hood']),
    # --- costumes ---
    dict(id='wetsuit', name='Black bodysuit', src='avatar:matcreator_mc-skinsuit_2022', regions=[dict(name='suit')],
         author='MatCreator', words=['bodysuit', 'wetsuit', 'diver', 'surfer', 'catsuit', 'spy suit', 'ninja', 'speed suit'],
         **{**COSTUME, 'style': ['sport', 'fantasy', 'swim']}),
    # --- shoes ---
    dict(id='shoes_leather', name='Brown leather shoes', src='avatar:shoes01', parts=[0, 1], style=['formal', 'work', 'casual'],
         regions=[dict(name='shoes', like=[(140, 65, 30), (100, 45, 20), (165, 85, 45)])], keep_colors=[(150, 105, 60), (70, 50, 35)],
         words=['leather shoes', 'brown shoes', 'dress shoes', 'oxfords', 'brogues', 'smart shoes', 'lace-up shoes'], **LOW),
    dict(id='shoes_black', name='Black leather shoes', src='avatar:shoes04', parts=[0, 1], regions=[dict(name='shoes')],
         style=['formal', 'work'], words=['black shoes', 'dress shoes', 'formal shoes', 'oxfords', 'smart shoes'], **LOW),
    dict(id='shoes_chunky', name='Chunky black shoes', src='avatar:shoes03', parts=[0, 1, 4, 5, 6, 7, 8, 9, 10, 11],
         regions=[dict(name='shoes')], style=['casual', 'work'],
         words=['platform shoes', 'chunky shoes', 'work shoes', 'safety shoes', 'goth shoes', 'school shoes'], **LOW),
    dict(id='sneakers_white', name='White sneakers', src='avatar:shoes05', parts=[0, 1],
         erase=[(.2, .53, .385, .72, 150), (.605, .54, .785, .7, 150), (.25, .14, .34, .23, 256)], style=['casual', 'sport'],
         regions=[dict(name='shoes', like=[(200, 200, 198), (165, 163, 165)])], keep_colors=[(60, 55, 65), (25, 25, 30), (90, 200, 80)],
         words=['sneakers', 'trainers', 'running shoes', 'white sneakers', 'gym shoes', 'sports shoes', 'tennis shoes'],
         **{**LOW, 'fabric': 'cotton'}),
    dict(id='sneakers_trail', name='Trail shoes', src='avatar:shoes02', parts=[0, 1], style=['casual', 'sport'],
         regions=[dict(name='shoes')], words=['trail shoes', 'hiking shoes', 'sneakers', 'trainers', 'walking shoes'],
         **{**LOW, 'fabric': 'cotton'}),
    dict(id='boots_ankle', name='Ankle boots', src='avatar:toigo_ankle_boots_male', style=['casual', 'work'], author=TOIGO,
         regions=[dict(name='boots', like=[(52, 38, 22)])], keep_colors=[(200, 130, 95), (135, 95, 55), (45, 45, 48)],
         words=['ankle boots', 'boots', 'leather boots', 'work boots', 'chelsea boots', 'brown boots', 'desert boots'], **{**LOW, 'triangles': 5000}),
    dict(id='shoes_flat', name='Strap flats', src='avatar:toigo_mj_cloth_shoes', style=['casual', 'modest', 'traditional'],
         author=TOIGO, regions=[dict(name='shoes')], erase=[(.385, .8, .48, .915, 256)],
         words=['flats', 'mary janes', 'ballet flats', 'cloth shoes', 'slippers', 'kung fu shoes', 'black flats'],
         **{**LOW, 'fabric': 'cotton'}),
    dict(id='boots_knee', name='Knee boots', src='avatar:culturalibre_hero_boots_2', regions=[dict(name='boots')],
         style=['casual', 'fantasy', 'work'],
         words=['knee boots', 'tall boots', 'long boots', 'wellies', 'rubber boots', 'rain boots', 'blue boots', 'riding boots'],
         **HIGH),
    dict(id='boots_folded', name='Folded-top boots', src='avatar:culturalibre_hero_boots_1', regions=[dict(name='boots')],
         style=['fantasy'], words=['pirate boots', 'hero boots', 'red boots', 'folded boots', 'superhero boots', 'santa boots'],
         **HIGH),
    dict(id='boots_cuffed', name='Cuffed boots', src='avatar:culturalibre_heroine_boots_2', regions=[dict(name='boots')],
         style=['fantasy'], words=['cuffed boots', 'elf boots', 'musketeer boots', 'green boots', 'bucket boots'], **HIGH),
    dict(id='boots_viking', name='Viking boots', src='avatar:rehmanpolanski_viking_boots', px=768,
         regions=[dict(name='boots')], style=['fantasy', 'traditional'],
         words=['viking boots', 'fur boots', 'leather boots', 'medieval boots', 'cowboy boots', 'winter boots'],
         **{**{k: v for k, v in HIGH.items() if k not in ('px', 'author')}, 'author': 'Rehman Polanski'}),

    # --- hats, masks and glasses ---
    dict(id='fedora', name='Fedora', src='avatar:fedora01', regions=[dict(name='hat')], fabric='wool', sides=2,
         style=['casual', 'formal'], words=['fedora', 'hat', 'trilby', 'felt hat', 'detective hat', 'gangster hat', 'grey hat'],
         **HAT),
    dict(id='helmet_motorcycle', name='Motorcycle helmet', src='avatar:culturalibre_motorcycle_helmet', fabric='plastic',
         regions=[dict(name='shell', parts=[0]), dict(name='visor', parts=[1])], author=CULTURA, style=['sport', 'work'],
         words=['motorcycle helmet', 'helmet', 'biker helmet', 'crash helmet', 'racing helmet', 'biker'],
         **{**HAT, 'hair': 'hide', 'px': 512}),
    dict(id='horns_bull', name='Bull horns', src='avatar:culturalibre_minotaur_horns', fabric='plastic',
         regions=[dict(name='horns')], author=CULTURA, style=['fantasy'],
         words=['horns', 'bull horns', 'demon horns', 'devil horns', 'minotaur', 'viking horns'],
         **{**HAT, 'hair': 'keep', 'px': 256}),
    dict(id='horns_ram', name='Ram horns', src='avatar:culturalibre_faun_horns', fabric='plastic',
         regions=[dict(name='horns')], author=CULTURA, style=['fantasy'],
         words=['ram horns', 'faun', 'faun horns', 'satyr', 'curled horns'], **{**HAT, 'hair': 'keep', 'px': 512}),
    dict(id='glasses_black', name='Black-framed glasses', src='avatar:spamrakuen_tbm_glasses_frames_01',
         swatches=[('frame', '#17181f', [0, 1, 2])],
         words=['glasses', 'black glasses', 'spectacles', 'thick glasses', 'nerd glasses', 'reading glasses', 'geek', 'hipster'],
         **SPECS),
    dict(id='glasses_square', name='Square glasses', src='avatar:spamrakuen_sagerfrogs_glasses_01', lens=[3, 4],
         swatches=[('frame', '#4d0a12', [0]), ('arms', '#0f1322', [1, 2]), (None, '#87959f', [3, 4]), (None, '#c9b45c', [5, 6])],
         words=['square glasses', 'red glasses', 'glasses', 'spectacles', 'teacher'], **SPECS),
    dict(id='sunglasses', name='Sunglasses', src='avatar:spamrakuen_sagerfrogs_glasses_01', lens=[3, 4],
         swatches=[('frame', '#121214', [0]), ('arms', '#121214', [1, 2]), ('lenses', '#0b0c0e', [3, 4]), (None, '#a9a9ad', [5, 6])],
         words=['sunglasses', 'shades', 'dark glasses', 'black sunglasses', 'cool', 'aviators', 'bodyguard'],
         **{**SPECS, 'opacity': .9, 'style': ['casual', 'swim']}),
    dict(id='glasses_narrow', name='Narrow glasses', src='avatar:spamrakuen_sagerfrogs_glasses_02', lens=[3, 4],
         swatches=[('frame', '#4d0a12', [2]), ('arms', '#0f1322', [0, 1]), (None, '#87959f', [3, 4]),
                   (None, '#c9b45c', list(range(5, 15)))],
         words=['narrow glasses', 'small glasses', 'reading glasses', 'librarian glasses', 'secretary glasses'], **SPECS),
    dict(id='glasses_rimless', name='Rimless glasses', src='avatar:spamrakuen_sagerfrogs_glasses_04', lens=[2, 3],
         swatches=[('arms', '#0f1322', [0, 1]), (None, '#87959f', [2, 3]), ('bridge', '#6a6a70', [4]), (None, '#c9b45c', [5, 6])],
         words=['rimless glasses', 'frameless glasses', 'thin glasses', 'professor', 'doctor glasses'], **SPECS),
]
