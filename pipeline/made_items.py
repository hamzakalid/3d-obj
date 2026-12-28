"""The clothes that s27_wear_made.py makes.

cut      a function there ("shape") and its measures in metres
regions  up to three recolourable parts; the first is the cloth itself
trims    (edge, width, region): bands of another region along the neckline, sleeves, hem, belt or trouser seam
weave    jersey, cotton, crepe, satin (HumanForge), rib, knit, felt or metal; weaves and fabrics: one per region
print    (stripes | stars, ...) in the colour of region `print_region`; tile: metres until the cloth repeats
gap      least distance from the skin
opacity  of the regions made of glass
"""
ITEMS = []


def add(id, name, slot, layer, words, style, regions, cut, weave='jersey', fabric='cotton', tile=.05, **more):
    ITEMS.append(dict(id=id, name=name, slot=slot, layer=layer, words=[w.strip() for w in words.split(',')], style=style.split(),
                      regions=list(regions.items()), cut=cut, weave=weave, fabric=fabric, tile=tile, **more))


# --- tops ---
add('tshirt', 'T-shirt', 'top', 2.5, 't-shirt, tee, tshirt, white t-shirt, plain t-shirt, crew neck, short sleeves', 'casual sport',
    {'shirt': '#f0efec'}, dict(shape='tee'))
add('tshirt_fitted', 'Fitted T-shirt', 'top', 2.5, "fitted t-shirt, slim t-shirt, women's t-shirt, tee, baby tee, scoop neck", 'casual sport',
    {'shirt': '#b9626e'}, dict(shape='tee', neck='scoop', deep=.05, wide=.085, sleeve=.11, hem=.875, ease=.005, taper=.8, cuff=.004, close=.0045),
    gender='female')
add('tshirt_tucked', 'Tucked-in T-shirt', 'top', 1, 'tucked t-shirt, tucked in shirt, grey t-shirt, plain tee', 'casual',
    {'shirt': '#838383'}, dict(shape='tee', ease=.007, taper=.7, hem=.84))
add('tshirt_ringer', 'Ringer T-shirt', 'top', 2.5, 'ringer t-shirt, blue t-shirt, two-tone t-shirt, retro t-shirt, football shirt', 'casual sport',
    {'shirt': '#2c548b', 'trim': '#e88130'}, dict(shape='tee', sleeve=.15), trims=[('neck', .014, 1), ('sleeve', .018, 1)])
add('long_sleeve_shirt', 'Long-sleeved T-shirt', 'top', 2.5,
    'long sleeve shirt, long sleeve t-shirt, long-sleeved top, jersey, sports top, track top', 'casual sport modest',
    {'shirt': '#2d558b', 'trim': '#ea812e'}, dict(shape='tee', sleeve=.515, cuff=.006), trims=[('neck', .014, 1), ('sleeve', .022, 1)])
add('shirt_striped', 'Striped top', 'top', 2.5, 'striped shirt, striped top, breton top, stripes, sailor shirt, striped t-shirt, pirate shirt',
    'casual', {'shirt': '#f1efe8', 'stripes': '#26385c'}, dict(shape='tee', neck='boat', sleeve=.42, hem=.83, cuff=.006),
    print=('stripes', 4, .4), print_region=1, tile=.128)
add('sweatshirt', 'Sweatshirt', 'top', 4, 'sweatshirt, jumper, crew neck sweater, pullover, fleece, long sleeve top, plain sweater', 'casual sport modest',
    {'sweatshirt': '#7d8288', 'ribbing': '#6f747a'},
    dict(shape='tee', sleeve=.535, hem=.83, ease=.022, taper=.1, cuff=.012, cuff_width=.2, tight=.012, close=.012), weaves=['cotton', 'rib'],
    trims=[('neck', .022, 1), ('sleeve', .05, 1), ('hem', .05, 1)], fabric='knit')

# --- dresses, robes ---
add('dress_shift', 'Shift dress', 'dress', 3.1, 'shift dress, little black dress, black dress, cocktail dress, sleeveless dress, sheath dress, short dress, mini dress',
    'formal work casual', {'dress': '#26262a'}, dict(shape='dress', neck='scoop', deep=.055, wide=.095, hem=.56, flare=.0, taper=.2,
                                                 ease=.008, shoulder=.142),
    'crepe', 'crepe', gender='female')
add('dress_plain', 'Plain dress', 'dress', 3.1, 'dress, simple dress, plain dress, blue dress, a-line dress, knee-length dress, day dress',
    'casual work', {'dress': '#3f5e8c'}, dict(shape='dress', neck='scoop', deep=.075, wide=.085, sleeve=.15, hem=.46, flare=.2, fold=(7, .02)),
    'cotton', gender='female')
add('dress_sun', 'Sundress', 'dress', 3.1, 'sundress, summer dress, sleeveless summer dress, midi dress, yellow dress, beach dress, light dress',
    'casual swim', {'dress': '#d9a441'}, dict(shape='dress', neck='v', deep=.10, wide=.055, hem=.34, flare=.26, fold=(9, .035), shoulder=.132),
    'cotton', gender='female')
add('dress_floral', 'Floral summer dress', 'dress', 3.1,
    'floral dress, flower dress, summer dress, sundress, printed dress, purple dress, fifties dress, garden party', 'casual',
    {'dress': '#5b4a86', 'flowers': '#e9dff0'}, dict(shape='dress', neck='scoop', deep=.085, wide=.08, hem=.45, flare=.3, fold=(10, .03),
                                                     shoulder=.14), 'cotton', tile=.32, print=('flowers', 34, 3), print_region=1, gender='female')
add('dress_maxi', 'Long dress with sleeves', 'dress', 3.1, 'maxi dress, long dress, modest dress, long sleeve dress, full length dress',
    'casual modest formal', {'dress': '#b85c4a'}, dict(shape='dress', sleeve=.51, hem=.09, flare=.17, fold=(8, .04)), 'cotton', gender='female')
add('gown', 'Satin ball gown', 'dress', 3.1,
    'gown, ball gown, evening gown, evening dress, princess dress, prom dress, wedding dress, bridal gown, satin dress, princess, queen',
    'formal fantasy', {'gown': '#1f3a5f'}, dict(shape='dress', neck='v', deep=.09, wide=.052, hem=.02, flare=.42, fold=(11, .06), shoulder=.135),
    'satin', 'silk', gender='female')
add('abaya', 'Abaya', 'dress', 3.1, 'abaya, black abaya, modest dress, islamic dress, burqa, long robe, khimar', 'modest traditional',
    {'abaya': '#1b1b1f'}, dict(shape='robe', sleeve=.535, hem=.05, flare=.12, fold=(8, .04), cuff=.045), 'crepe', 'crepe', gender='female')
add('jalabiya', 'Jalabiya', 'dress', 3.1, 'jalabiya, djellaba, kaftan, caftan, galabeya, white robe, galabiyya', 'modest traditional',
    {'robe': '#e8e4da'}, dict(shape='robe', neck='v', deep=.09, wide=.035, sleeve=.53, cuff=.035), 'crepe', 'crepe')
add('kimono', 'Kimono', 'dress', 3.1, 'kimono, yukata, japanese robe, dressing gown, bathrobe, robe, silk robe, geisha', 'traditional modest sleep',
    {'robe': '#a8484f', 'trim': '#efe3d0', 'sash': '#2e3350'},
    dict(shape='robe', neck='v', deep=.13, wide=.055, sleeve=.45, hem=.1, cuff=.06, droop=2.2, flare=.07, fold=(5, .012), ease=.016,
         belt=(.985, 1.105, .006)), 'satin', 'silk', trims=[('neck', .035, 1), ('belt', .0605, 2)])
add('robe_monk', "Monk's robe", 'dress', 3.1, 'monk robe, monk, friar, habit, brown robe, cassock, priest, robe, medieval robe',
    'traditional fantasy modest', {'robe': '#4a352a', 'rope': '#ae9674'},
    dict(shape='robe', sleeve=.52, hem=.06, cuff=.055, flare=.1, fold=(9, .035), belt=(1.02, 1.045, .007)), 'felt', 'wool', tile=.12,
    weaves=['felt', 'rib'], trims=[('belt', .013, 1)])
add('robe_wizard', "Wizard's robe", 'dress', 3.1, 'wizard robe, wizard, sorcerer, witch, magician, mage, warlock, star robe, merlin', 'fantasy',
    {'robe': '#1a1850', 'stars': '#d8a93c'}, dict(shape='robe', sleeve=.52, hem=.05, cuff=.08, droop=1.8, flare=.14, fold=(9, .045),
                                                  belt=(1.0, 1.045, .006)),
    'satin', 'silk', tile=.5, print=('stars', 9, 5), print_region=1,
    trims=[('neck', .016, 1), ('sleeve', .02, 1), ('hem', .03, 1), ('belt', .023, 1)])

# --- skirts, trousers ---
add('skirt_plain', 'A-line skirt', 'bottom', 3.1, 'skirt, a-line skirt, plain skirt, knee-length skirt, midi skirt, blue skirt', 'casual work',
    {'skirt': '#35506b'}, dict(shape='skirt', hem=.45, fold=(7, .02)), 'cotton', gender='female')
add('skirt_maxi', 'Plain long skirt', 'bottom', 3.1, 'maxi skirt, long skirt, plain long skirt, modest skirt, black skirt, ankle-length skirt, full skirt',
    'casual modest traditional formal', {'skirt': '#2e2f38'}, dict(shape='skirt', hem=.1, flare=.17, fold=(9, .035)), 'crepe', 'crepe', gender='female')
add('skirt_long', 'Long floral skirt', 'bottom', 3.1, 'long skirt, maxi skirt, full skirt, floral skirt, flower skirt, peasant skirt, boho skirt',
    'casual modest traditional', {'skirt': '#27433f', 'flowers': '#e3a27c'}, dict(shape='skirt', hem=.16, flare=.3, fold=(10, .035)), 'cotton', tile=.32,
    print=('flowers', 34, 8), print_region=1, gender='female')
add('skirt_pencil', 'Pencil skirt', 'bottom', 3.1, 'pencil skirt, office skirt, straight skirt, green skirt, business skirt', 'work formal',
    {'skirt': '#434842'}, dict(shape='skirt', hem=.47, flare=0, taper=.13, ease=.007), 'crepe', 'crepe', gender='female')
add('skirt_pleated', 'Pleated skirt', 'bottom', 3.1, 'pleated skirt, tennis skirt, school skirt, short skirt, skater skirt, mini skirt', 'casual sport',
    {'skirt': '#6b2c37'}, dict(shape='skirt', hem=.56, flare=.22, pleats=(24, .02)), 'cotton', gender='female')
add('trousers_wool', 'Wool trousers', 'bottom', 2, 'trousers, pants, grey trousers, wool trousers, suit trousers, dress pants, smart trousers, slacks, formal trousers',
    'casual work formal', {'trousers': '#3f4042', 'belt': '#221d1b'}, dict(shape='trousers'), 'felt', 'wool', tile=.1, weaves=['felt', 'cotton'],
    fabrics=['wool', 'leather'], trims=[('waist', .034, 1)])
add('joggers', 'Joggers', 'bottom', 2, 'joggers, sweatpants, jogging bottoms, lounge pants, pyjama bottoms, tracksuit bottoms', 'casual sport sleep',
    {'trousers': '#4a4e55', 'ribbing': '#40444b'}, dict(shape='trousers', ease=.02, taper=.1, hem=.1, seat=.014, gather=.03), 'cotton', 'knit',
    weaves=['cotton', 'rib'], trims=[('hem', .05, 1), ('waist', .04, 1)])
add('trousers_track', 'Track trousers', 'bottom', 2, 'track pants, track trousers, tracksuit, training pants, sporty', 'sport casual',
    {'trousers': '#26282d', 'stripe': '#f2f2f2'}, dict(shape='trousers', ease=.014, taper=.1), 'jersey', 'crepe', trims=[('seam', .013, 1)])
add('shorts_gym', 'Gym shorts', 'bottom', 2, 'gym shorts, running shorts, football shorts, basketball shorts, swim shorts, sports shorts, shorts',
    'sport casual swim sleep', {'shorts': '#23355a', 'trim': '#e9e9ea'}, dict(shape='trousers', ease=.014, taper=.05, hem=.5, seat=.012),
    'jersey', 'crepe', trims=[('seam', .016, 1)])

# --- capes, costumes, hats ---
add('hero_suit', 'Hero suit', 'suit', 1.3, 'superhero, hero suit, super hero, hero costume, comic hero, spandex', 'fantasy',
    {'suit': '#a81c22', 'trim': '#1d2c5c', 'belt': '#d3a436'}, dict(shape='bodysuit', hem=.035), 'jersey', 'spandex',
    trims=[('sleeve', .13, 1), ('briefs', 0, 1), ('belt', .018, 2)], gap=.002)
add('cape', 'Cape', 'outer', 6, 'cape, cloak, red cape, hero cape, royal cape, king cape, vampire cape', 'fantasy',
    {'cape': '#8c1c24', 'clasp': '#c9a24b'}, dict(shape='cape'), weaves=['satin', 'metal'], fabrics=['silk', 'metal'], trims=[('gold', 0, 1)], swing=.25)
add('hat_cowboy', 'Cowboy hat', 'head', 8, 'cowboy hat, stetson, western hat, ranch hat, cowgirl hat', 'casual fantasy',
    {'hat': '#7a5638', 'band': '#2f2018'}, dict(shape='cowboy_hat'), 'felt', 'wool', tile=.12, weaves=['felt', 'rib'], fabrics=['wool', 'leather'],
    trims=[('band', .02, 1)], hair='cap', rigid=True)
add('beanie', 'Beanie', 'head', 8, 'beanie, wool hat, knit cap, bobble hat, winter hat, watch cap, toque', 'casual sport',
    {'beanie': '#8a3b32'}, dict(shape='beanie'), 'rib', 'knit', tile=.075, hair='cap', rigid=True)
add('hat_wizard', 'Pointed hat', 'head', 8, 'wizard hat, witch hat, pointy hat, pointed hat, magic hat, sorcerer hat, wizard hood', 'fantasy',
    {'hat': '#1d2258', 'stars': '#d9a53a', 'band': '#8a6a2a'}, dict(shape='pointed_hat'), 'felt', 'wool', tile=.26, print=('stars', 7, 4), print_region=1,
    trims=[('band', .024, 2)], hair='cap', rigid=True)
add('hat_pirate', 'Pirate hat', 'head', 8, 'pirate hat, tricorn, three-cornered hat, pirate, captain hat, buccaneer', 'fantasy',
    {'hat': '#231d1a', 'trim': '#b8923f'}, dict(shape='tricorn'), 'felt', 'wool', tile=.12, trims=[('edge', .009, 1)], hair='cap', rigid=True)
add('crown', 'Crown', 'head', 8, 'crown, king, queen, gold crown, royal, tiara, king crown', 'fantasy formal', {'crown': '#d9aa3c', 'jewels': '#9c1530'},
    dict(shape='crown'), 'metal', 'metal', tile=.2, fabrics=['metal', 'plastic'], trims=[('gem', 0, 1)], hair='cap', rigid=True, hides=False)
add('bandana', 'Bandana', 'head', 8, 'bandana, pirate, pirate bandana, head kerchief, kerchief, biker bandana, do-rag', 'casual fantasy',
    {'bandana': '#a3252c'}, dict(shape='bandana'), 'cotton', hair='cap', rigid=True)
add('turban', 'Turban', 'head', 8, 'turban, dastar, pagri, sikh turban, wrapped turban', 'traditional modest', {'turban': '#d2762c'},
    dict(shape='turban'), 'cotton', hair='cap', rigid=True)
add('bucket_hat', 'Bucket hat', 'head', 8, 'bucket hat, sun hat, fishing hat, summer hat, festival hat, fisherman hat', 'casual sport swim',
    {'hat': '#6d7450', 'band': '#4d5339'}, dict(shape='bucket_hat'), 'cotton', 'canvas', trims=[('band', .02, 1)], hair='cap', rigid=True)
add('santa_hat', 'Santa hat', 'head', 8, 'santa hat, christmas hat, santa, xmas, father christmas, elf hat', 'fantasy casual',
    {'hat': '#b3161f', 'trim': '#f4f1ea'}, dict(shape='santa_hat'), 'felt', 'wool', tile=.1, trims=[('white', 0, 1)], hair='cap', rigid=True)
add('visor', 'Glowing visor', 'face', 6.5, 'visor, cyber visor, futuristic glasses, vr headset, cyberpunk glasses, robot visor', 'fantasy',
    {'visor': '#101318', 'light': '#35e0f2'}, dict(shape='visor'), 'metal', 'plastic', trims=[('light', 0, 1)], rigid=True)
add('hero_hood', 'Hero hood', 'head', 7, 'hero hood, balaclava, superhero hood, racing hood, cowl', 'fantasy',
    {'hood': '#7a1015'}, dict(shape='hood'), fabric='spandex', tile=.03, hair='hide')
add('mask_devil', 'Devil mask', 'head', 8, 'devil mask, devil, demon mask, masked hero, masked, horned mask', 'fantasy',
    {'mask': '#b5100f', 'horns': '#3b0808'}, dict(shape='devil'), fabric='spandex', tile=.03, trims=[('horns', 0, 1)], hair='hide')
add('mask_cat', 'Cat mask', 'face', 6.5, 'cat mask, cat, bat mask, cat ears, halloween mask, black cat', 'fantasy',
    {'mask': '#17171b'}, dict(shape='cat'), 'felt', 'spandex', tile=.1)
add('space_suit', 'Space suit', 'suit', 2.5, 'space suit, astronaut, cosmonaut, pilot suit, racing suit, race driver, sci-fi suit, space uniform, space officer, galactic uniform, starship',
    'fantasy', {'suit': '#dcdcd6', 'panels': '#4a5362', 'stripes': '#c8441a'}, dict(shape='spacesuit'), 'cotton', 'canvas', tile=.08,
    trims=[('trim', 0, 1), ('band', 0, 2)])
add('neon_suit', 'Neon bodysuit', 'suit', 1.3, 'neon suit, cyber suit, cyberpunk, futuristic, rave, glowing suit, hacker, sci-fi', 'fantasy',
    {'suit': '#14161c', 'light': '#22d3ee'}, dict(shape='neon', hem=.035), fabrics=['spandex', 'plastic'], trims=[('light', 0, 1)], tile=.03)
add('sunglasses_round', 'Round sunglasses', 'face', 6.5, 'round glasses, round sunglasses, hippie glasses, gold glasses, tinted glasses', 'casual',
    {'frame': '#c9a24b', 'lenses': '#3b2a12'}, dict(shape='round_glasses'), 'metal', fabrics=['metal', 'glass'], opacity=.3, trims=[('lenses', 0, 1)], rigid=True)
