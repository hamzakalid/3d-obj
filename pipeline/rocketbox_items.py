"""Which garments s25_wear_rocketbox.py takes from which Rocketbox avatar.

take     parts of the body mesh: top bottom shoes
parts    extra meshes of the avatar and their islands (empty: all); hat: islands of the head's texture (True: all above the brow)
kind     how it hangs: close loose coat skirt shoe hat
reach    height (share of the body) down to which a top, or up to which a very low waist, is continued along the body
strip    island of the body's texture from which the cloth for that is cut
drop     islands of the body's texture to leave out
borrow   (avatar, low corner, high corner) of a piece of another top that fills a hole
cape     part that spans from the arms to the legs and keeps the weights its maker gave it
front    metres by which the cape is shorter in front, or it lies like a board over the lap of somebody who sits
twin     take only the side of the body with x above (1) or below (-1) zero, and mirror it
soft     texels over which cut edges are rounded
lap      metres by which a shawl lies further from the body than the clothes below it, so they do not come through
flare    metres by which the hem of a tunic stands further from the legs, in front and behind
rim      metres of skin that stay under the edge of the cloth, where one can look in
tilt     degrees by which a hat is tipped forwards
rise     metres by which a hat sits higher
heel     metres by which a shoe comes closer to the heel
snug     cloth that stands off the skin (made for a big belly) comes this much closer, 0 to 1
grey     islands of the body's texture that lose their colour (straps that would look like skin)
even     the cloth is plain: remove painted-in shadows
shadows  brighten where long hair shaded the first region
regions  (name, colours, parts): recolourable areas, told apart by colour; no name = leave alone,
         no colours = everything else, no parts = anywhere; parts can also be islands of the body's texture,
         which then belong to no other region
within   {region: (low corner, high corner)} of the body, x from the middle: nowhere else is this region looked for
blot     texels; spots and lines of a region that are thinner disappear
names    (left, top, right, bottom, far of 255) in the finished picture: letters there are painted over, see without_print()
marks    the same for coloured marks between black and white lines
patch    (left, top, right, bottom, dx, dy) in the finished picture: gets what lies dx, dy further
longer   metres by which a short top is drawn out below the waist
higher   metres by which a very low waist is drawn up
calm     metres; points that end up further out of line with the cloth around them are put back, see without_spikes()
straps   metres above the floor; from there up the cloth lies flat on the skin
fine     longest edge of a triangle, metres
sides    1: the inside is not drawn (thin straps)
hood     metres above the floor; from there up a hood lies in folds, and no cloth is left out for being hidden
seams    texels over which the colours of two regions have run into each other, see clear_seams()
fill     texels; dark lines that are thinner disappear from the cloth itself
dye      {region: colour} it gets instead of its own
own      regions (None: whatever belongs to none) of the shirt that a jacket brings along; it goes when a real one is worn below
low      True: that shirt leaves the chest bare, so somebody dressed properly wears another one
open     True: a top that leaves the chest bare, so something goes below it
"""
from rocketbox import ARM, HAND

SLEEVES = {'skin': (HAND, ARM)}  # avatars with cloth or leather the colour of skin

# Corrections to what Outfit guesses about an avatar's body mesh.
AVATARS = {
    'Male_Adult_03': SLEEVES, 'Male_Adult_07': SLEEVES, 'Male_Adult_13': SLEEVES,
    'Construction_Male_03': SLEEVES, 'Construction_Male_04': SLEEVES,
    'Delivery_Male_01': SLEEVES | {'labels': {'shoes': (7, 13)}},  # pull tabs of the boots
    'Medical_Male_03': SLEEVES, 'Wood_Male_01': SLEEVES, 'Fire_Male_06': {'skin': ()},
    'Female_Party_01': {'mixed': (0,)},
    'Business_Female_03': {'labels': {'skin': (46, 47)}, 'least': 40}, 'Female_Adult_11': {'labels': {'skin': (1,)}},
}

HIPS = .46
BELT = {'belt': ((0, .88, -1), (1, 1.2, 1))}
ITEMS = []


def add(id, name, src, words, style, regions, **more):
    ITEMS.append({'id': 'rb_' + id, 'name': name, 'src': src, 'keywords': [w.strip() for w in words.split(',')],
                  'style': style.split(), 'regions': regions, 'fabric': 'cotton', 'kind': 'close', **more})


def whole(name, more=()):
    return [(name, None, None), *more]


def shirt(id, name, src, words, style, regions, **more):
    """Worn loose over the trousers."""
    add(id, name, src, words, style, regions, **{'take': 'top', 'slot': 'top', 'layer': 2.5, **more})


def tucked(id, name, src, words, style, regions, **more):
    add(id, name, src, words, style, regions, **{'take': 'top', 'slot': 'top', 'layer': 1, 'reach': HIPS, **more})


def jacket(id, name, src, words, style, regions, **more):
    own = [name for name, _, _ in regions if name in ('shirt', 'top', 'sweater', 'tie')]
    add(id, name, src, words, style, regions, **{'take': 'top', 'slot': 'outer', 'layer': 5, 'fabric': 'wool', 'own': own, **more})


def trousers(id, name, src, words, style, regions, **more):
    add(id, name, src, words, style, regions, **{'take': 'bottom', 'slot': 'bottom', 'layer': 2, **more})


def jeans(id, name, src, words, regions=(('jeans', None, None),), **more):
    trousers(id, name, src, 'jeans, denim, ' + words, 'casual', list(regions), **{'fabric': 'denim', **more})


def shoes(id, name, src, words, style, regions, **more):
    add(id, name, src, words, style, regions,
        **{'take': 'shoes', 'slot': 'shoes', 'layer': 1.5, 'kind': 'shoe', 'fabric': 'leather', 'px': 640, **more})


def boots(id, name, src, words, style, regions, **more):
    shoes(id, name, src, 'boots, ' + words, style, regions, **{'layer': 3, **more})


def hat(id, name, src, words, style, regions, **more):
    add(id, name, src, words, style, regions,
        **{'slot': 'head', 'layer': 8, 'kind': 'hat', 'hair': 'cap', 'px': 640, **more})


def uniform(id, name, src, words, style, regions, **more):
    add(id, name, src, words, style, regions,
        **{'take': 'top bottom shoes', 'slot': 'full', 'layer': 2.5, 'fabric': {'': 'cotton', 'shoes': 'leather'}, **more})


# --- business and office ---
SUIT = dict(slot='suit', layer=2.5, take='top bottom', fabric='wool')
add('suit_red_tie', 'Black suit with red tie', 'Business_Male_01',
    'suit, business suit, black suit, suit and tie, businessman, office, formal wear, funeral suit, smart suit, elegant, tie, red tie, office suit',
    'formal work',
    [('suit', '#10110c #040401', None), ('shirt', '#bcb9b2 #6c665c', 'top'), ('tie', '#a02020 #7a1c1a', 'top')], **SUIT)
add('suit_navy_tie', 'Navy business suit', 'Business_Male_02',
    'suit, business suit, navy suit, blue suit, suit and tie, lawyer, banker, formal wear', 'formal work',
    [('suit', None, None), ('shirt', None, (31, 32, 33, 34, 35, 38, 39, 40)), ('tie', None, (36, 37))], **SUIT)
add('suit_checked', 'Checked suit and purple shirt', 'Business_Male_05',
    'suit, checked suit, plaid suit, purple shirt, party suit, smart', 'formal',
    [('suit', None, None), ('shirt', None, (6, 7, 8, 9, 10, 11, 13, 14, 15)), ('tie', None, range(38, 47))], **SUIT)
tucked('waistcoat_shirt', 'Waistcoat over a shirt', 'Business_Male_04',
       'waistcoat, vest, suit vest, shirt and waistcoat, barman, bartender', 'formal work casual',
       [('waistcoat', None, None), ('shirt', None, (2, 3, 7, 8, 10, 11, 12, 13, 14, 15, 24, 25))], fabric='wool', layer=2.5, reach=.485,
       strip=2, drop=(17,))  # the loose end of the strap behind
tucked('shirt_white', 'White dress shirt', 'Business_Male_06',
       'shirt, dress shirt, white shirt, button-up shirt, office shirt, formal shirt', 'formal work', whole('shirt'))
trousers('trousers_black', 'Black dress trousers', 'Business_Male_06',
         'trousers, dress pants, suit trousers, black trousers, slacks, pants', 'formal work', whole('trousers'), fabric='wool')
shoes('shoes_slip_on', 'Black slip-on shoes', 'Business_Male_06',
      'loafers, slip-on shoes, dress shoes, black shoes, leather shoes', 'formal work', whole('shoes'))
tucked('shirt_tie', 'Shirt and striped tie', 'Business_Male_07',
       'shirt and tie, office shirt, tie, necktie, teacher, office worker', 'work formal',
       [('shirt', None, None), ('tie', None, (22, 23, 24))], fine=.04, snug=.6)
jeans('jeans_belt', 'Blue jeans with belt', 'Business_Male_07', 'blue jeans, belt',
      [('jeans', '#445257 #2f3c42 #7a8688', None), ('belt', '#1a1714', None)], snug=.6, within=BELT)
add('suit_women', 'Women\'s trouser suit', 'Business_Female_01',
    'suit, trouser suit, pantsuit, business suit, black suit, businesswoman, blazer, office', 'formal work',
    [('suit', '#1d1d1d #141414 #161819', None), ('blouse', '#abadc8 #cfd2ed #7b7d8c', 'top')], gender='female', **SUIT)
jacket('blazer_red', 'Red wool blazer', 'Business_Female_02', 'blazer, red blazer, tweed jacket, jacket, smart jacket, office',
       'formal work casual', [('blazer', '#572b26 #421e19 #25100e', None), ('top', '#d0cbb8 #38352c', None)], longer=.03)
add('suit_skirt', 'Skirt suit', 'Business_Female_03', "skirt suit, suit, business suit, brown suit, businesswoman, secretary, librarian, office, suit with skirt, women's suit",
    'formal work', [('suit', None, None), ('blouse', None, range(61, 68))], gender='female', **SUIT | {'kind': 'skirt', 'layer': 3.1})
add('suit_pinstripe', 'Pinstripe trouser suit', 'Business_Female_04',
    "pinstripe suit, suit, trouser suit, pantsuit, business suit, lawyer, businesswoman, women's suit, power suit", 'formal work',
    [('suit', '#262722 #111210 #1f1f1b', None), ('top', '#a0a0a0 #c0c0c0', 'top')], gender='female', **SUIT)

# --- men's casual ---
shirt('polo_striped', 'Striped polo shirt', 'Male_Adult_01', 'striped polo shirt, striped polo, striped shirt, golf shirt, short sleeves', 'casual sport',
      [('shirt', '#cbc1b7 #a3998f', None), ('stripes', '#4c3d31 #6d6055 #261e15', None)], blot=3)
trousers('shorts_chino', 'Chino shorts', 'Male_Adult_01', 'shorts, chino shorts, khaki shorts, cargo shorts, summer', 'casual',
         whole('shorts'), drop=range(7, 31))
shirt('polo', 'Polo shirt', 'Male_Adult_01', 'polo shirt, polo, plain polo shirt, golf shirt, collared t-shirt', 'casual sport work',
      [('shirt', '#cbc1b7 #a3998f', None), ('collar', '#4c3d31 #6d6055 #261e15', None)], blot=15, fill=11,
      dye={'shirt': '#2f5d50', 'collar': '#28503f'})
shoes('sneakers_grey', 'Grey sneakers', 'Male_Adult_01', 'sneakers, trainers, canvas shoes, plimsolls, shoes', 'casual',
      [('shoes', '#514f4d #312e2c', None), ('trim', '#c8c8c6 #a3a3a1', None)], fabric='canvas')
shirt('sweater_vneck', 'V-neck sweater', 'Male_Adult_02', 'sweater, jumper, pullover, v-neck, knit, wool sweater', 'casual',
      whole('sweater'), layer=4, fabric='knit', longer=.03)
shoes('shoes_brown', 'Brown leather shoes', 'Male_Adult_02', 'shoes, brown shoes, leather shoes, casual shoes, brogues', 'casual formal',
      [('shoes', '#4d2e1d #6f4730', None), (None, '#8c7862 #292928', None)], names=[(393, 366, 464, 420, 7), (497, 366, 568, 420, 7)])
trousers('trousers_dark', 'Dark casual trousers', 'Male_Adult_02', 'trousers, pants, chinos, dark trousers', 'casual work',
         whole('trousers'), reach=.56)
jacket('blazer_tweed', 'Tweed jacket', 'Male_Adult_03', 'tweed jacket, blazer, sports jacket, professor, checked jacket, wool jacket',
       'casual formal work', [('jacket', '#554e45 #403a32 #6e685f #27211b', None), ('shirt', '#4a1e22 #5e2428 #2a1013', None)])
jacket('jacket_hooded', 'Hooded bomber jacket', 'Male_Adult_04', 'jacket, bomber jacket, hooded jacket, streetwear, black jacket', 'casual',
       [('jacket', '#2b2c27 #171815', None), ('hood', '#848579 #9a9b90', None), (None, '#065d76 #7a3a8c', None)], fabric='canvas', drop=[8], hood=1.32, own=[None])
trousers('trousers_cord', 'Brown baggy trousers', 'Male_Adult_04', 'trousers, baggy trousers, cargo trousers, brown trousers, pants',
         'casual',
         [('trousers', '#393124 #493f2f #2a2319', None), (None, '#044255', None)])
shoes('sneakers_high', 'High-top sneakers', 'Male_Adult_04', 'high tops, sneakers, trainers, basketball shoes, white sneakers',
      'casual sport',
      [('shoes', '#9e9b99 #c4c1bf #7a7b7a', None), ('trim', '#6d1e5c #8c2a76 #227282 #357f92', None), (None, '#3f4140', None)], twin=1)
jacket('vest_outdoor', 'Outdoor vest over a sweater', 'Male_Adult_05',
       'vest, gilet, body warmer, fishing vest, hunting vest, sleeveless jacket, outdoors, farmer', 'casual work',
       [('vest', '#c1a176 #a88a60', None), ('sweater', '#3d432c #232916', None), (None, '#1c180e', None)], fabric='canvas')
trousers('trousers_brown', 'Brown trousers', 'Male_Adult_05', 'trousers, brown trousers, cords, corduroys, work trousers, pants',
         'casual work',
         whole('trousers'))
shoes('shoes_suede', 'Tan suede shoes', 'Male_Adult_05', 'suede shoes, lace-up shoes, casual shoes, tan shoes, moccasins', 'casual work',
      [('shoes', '#5c472b #7a5e3b #957754', None), (None, '#1f1e1e', None)])
shirt('henley_red', 'Red henley shirt', 'Male_Adult_06', 'henley, long-sleeved shirt, red shirt, long sleeves, tee', 'casual',
      whole('shirt'))
jeans('jeans_dark', 'Dark jeans', 'Male_Adult_06', 'dark jeans, black jeans, indigo jeans', reach=.56)
shoes('sneakers_blue', 'Blue sneakers', 'Male_Adult_06', 'sneakers, trainers, canvas shoes, blue shoes', 'casual',
      [('shoes', '#485055 #5c6369 #383f43', None), (None, '#bbbcbd #8f9194', None)], fabric='canvas')
jacket('blazer_wool', 'Grey wool blazer', 'Male_Adult_07', 'blazer, wool jacket, grey blazer, smart casual, jacket', 'casual formal',
       [('jacket', '#3f403b #2a2a26', None), ('shirt', '#5a372b #41281f #7f4f3e', None)])
jacket('blazer_navy', 'Navy blazer', 'Male_Adult_07',
       'blazer, sport coat, suit jacket, smart jacket, navy blazer, dinner jacket, blue blazer', 'formal work casual',
       [('blazer', '#3f403b #2a2a26', None), ('shirt', '#5a372b #41281f #7f4f3e', None)], dye={'blazer': '#212c49', 'shirt': '#dfe3e8'})
shoes('shoes_red_brown', 'Red-brown derby shoes', 'Male_Adult_07', 'derby shoes, leather shoes, shoes, tan shoes', 'casual formal',
      [('shoes', '#7b493b #5c3125 #5d3d31', None), (None, '#1a120e', None)])
shirt('shirt_blue', 'Blue shirt with rolled sleeves', 'Male_Adult_08', 'shirt, blue shirt, button-up shirt, casual shirt, rolled sleeves',
      'casual work', [('shirt', '#95acc2 #7d94a8 #5b6f83', None), (None, '#e8e8e8', None)])
shirt('tshirt_print', 'Black T-shirt with print', 'Male_Adult_09', 't-shirt, tee, black t-shirt, printed t-shirt, graphic tee', 'casual',
      [('shirt', '#29272f #1e1d22 #121216', None), (None, '#454245 #7a4a28', None)])
jeans('jeans_light', 'Light washed jeans', 'Male_Adult_09', 'light jeans, faded jeans, washed jeans, baggy jeans')
shoes('shoes_skate', 'Skate shoes', 'Male_Adult_09', 'skate shoes, sneakers, brown sneakers, shoes', 'casual',
      [('shoes', '#2c2a23 #1d1812 #4d3a2d', None), (None, '#d9ceb2 #807a6a', None)],
      names=[(50, 135, 78, 151, 7), (149, 135, 175, 151, 7)])
shirt('track_jacket', 'Red track jacket', 'Male_Adult_10', 'track jacket, tracksuit top, sport jacket, warm-up jacket, zip-up',
      'sport casual',
      [('jacket', '#762421 #5b1d1a', None), ('stripes', '#bbb9b7 #585858', None)], layer=5, gap=.011, slot='outer', fabric='spandex', own=[], seams=3, drop=(3, 7))
trousers('track_trousers', 'Black track trousers', 'Male_Adult_10', 'track pants, tracksuit bottoms, joggers, sweatpants, gym',
         'sport casual',
         whole('trousers'), fabric='spandex', reach=.56)
shoes('running_shoes', 'White running shoes', 'Male_Adult_10', 'running shoes, trainers, sneakers, sport shoes, gym shoes, jogging shoes', 'sport casual',
      [('shoes', '#c2c0b9 #94938e', None), ('trim', '#772221 #1c1a19', None)],
      marks=[(322, 108, 350, 184, 14), (454, 108, 484, 198, 14), (104, 370, 134, 456, 14), (234, 370, 270, 460, 14)])
shirt('shirt_short_sleeves', 'Dark short-sleeved shirt', 'Male_Adult_11', 'shirt, short-sleeved shirt, black shirt, button-up shirt',
      'casual',
      whole('shirt'))
jeans('jeans_blue', 'Classic blue jeans', 'Male_Adult_11', 'blue jeans, classic jeans, straight jeans')
shoes('shoes_dark_brown', 'Dark brown leather shoes', 'Male_Adult_11', 'brown shoes, leather shoes, work shoes, casual shoes', 'casual work', whole('shoes'))
jacket('jacket_denim', 'Denim jacket', 'Male_Adult_12', 'denim jacket, jean jacket, blue jacket, jacket, trucker jacket', 'casual',
       [('jacket', '#292d31 #3a434d #5e6a72', None), ('shirt', '#c2c2c2 #dddddd', None)], fabric='denim')
shoes('sneakers_canvas', 'White canvas sneakers', 'Male_Adult_12', 'white sneakers, sneakers, trainers, canvas shoes, white shoes',
      'casual sport',
      [('shoes', '#cccccd #afafb0 #89898b', None), (None, '#323232 #232143', None)], fabric='canvas')
shirt('cardigan_argyle', 'Argyle zip cardigan', 'Male_Adult_13',
      'cardigan, argyle, zip cardigan, golf sweater, sweater, knit, grandfather', 'casual',
      [('cardigan', '#676767 #575757 #424242', None), (None, '#0d0e12 #c5c5c4', None)], layer=4, fabric='knit')
tucked('shirt_grey', 'Grey linen shirt', 'Male_Adult_14', 'shirt, linen shirt, grey shirt, button-up shirt', 'casual work', whole('shirt'))
trousers('chinos', 'Beige chinos with belt', 'Male_Adult_14', 'chinos, khakis, beige trousers, trousers, belt, pants', 'casual work',
         [('trousers', '#978364 #826f51 #ab9879 #68563b', None), ('belt', '#422c1d', None)], within=BELT, names=[(124, 20, 174, 46, 16)])
shirt('tshirt_blue', 'Blue patterned T-shirt', 'Male_Adult_16', 't-shirt, tee, blue t-shirt, patterned t-shirt', 'casual',
      [('shirt', '#49617c #3e5570 #324760', None), (None, '#687e97 #9fb0c0', None)])
shirt('hoodie_hood_up', 'Hoodie with the hood up', 'Male_Adult_18', 'hoodie, hood up, hooded sweater, grey hoodie, hooded sweatshirt',
      'casual',
      whole('hoodie'), layer=4, hair='hide', fabric='knit', hood=1.32)
shirt('hoodie', 'Brown hoodie', 'Male_Adult_20', 'hoodie, hooded sweatshirt, sweatshirt, pullover, brown hoodie', 'casual sport',
      whole('hoodie'), layer=4, hood=1.32)

# --- women's casual ---
shirt('blouse_pink', 'Pink blouse', 'Female_Adult_01', 'blouse, pink blouse, shirt, pink shirt, short-sleeved blouse', 'casual work',
      whole('blouse'), gender='female')
jeans('jeans_women', 'Women\'s blue jeans', 'Female_Adult_01', 'blue jeans, bootcut jeans', gender='female')
shirt('sweater_shirt', 'Sweater over a shirt', 'Female_Adult_02', 'sweater, jumper, knit, sweater and shirt, preppy, teacher',
      'casual work',
      [('sweater', '#b2b4a8 #c4c5b9 #9d9e93', None), ('shirt', '#9ca3a8 #cbd4da', None)], layer=4, fabric='knit', gender='female', longer=.04)
trousers('skirt_denim', 'Denim skirt', 'Female_Adult_02', 'denim skirt, skirt, jean skirt, knee-length skirt', 'casual', whole('skirt'),
         kind='skirt', layer=3.1, fabric='denim', gender='female', reach=.56, higher=.05)
shirt('tunic_purple', 'Purple summer top', 'Female_Adult_03', 'summer top, sleeveless top, purple top, tunic, strappy top', 'casual',
      whole('top'), gender='female', kind='coat', straps=1.36)
jacket('jacket_leather', 'Brown leather jacket', 'Female_Adult_04', 'leather jacket, brown jacket, biker jacket, hooded jacket, jacket',
       'casual',
       [('jacket', '#442920 #352019 #593d31', None), ('top', '#0d0c09', None)], fabric='leather', gender='female', hood=1.32, low=True)
trousers('trousers_cargo', 'Rolled-up olive cargo trousers', 'Female_Adult_04',
         'cargo trousers, cargo pants, olive trousers, khaki trousers, combat trousers',
         'casual work', whole('trousers'), gender='female', fabric='canvas', reach=.56)
boots('boots_laced', 'Black slouch boots', 'Female_Adult_04', 'black boots, slouch boots, heeled boots, tall boots', 'casual work',
      whole('boots'),
      gender='female')
jacket('blazer_pink', 'Pink tweed blazer', 'Female_Adult_05', 'pink blazer, blazer, tweed jacket, pink jacket, smart casual',
       'casual formal work',
       [('blazer', '#dda99f #c7847c #e4c2b8', None), ('shirt', '#7f8b96 #9aa8b6', None)], gender='female')
jeans('jeans_belted', 'Slim jeans with belt', 'Female_Adult_05', 'blue jeans, slim jeans, straight jeans, belt',
      [('jeans', '#34525f #1a3744 #5c727d', None), ('belt', '#2a1a14 #171314', None)], drop=[10], gender='female')
jacket('blazer_corduroy', 'Belted brown jacket', 'Female_Adult_07',
       'brown jacket, belted jacket, corduroy jacket, blazer, autumn jacket', 'casual',
       [('jacket', '#33221b #291a13 #3f2c24', None), ('top', '#a02848 #c03858', None)], gender='female')
jeans('jeans_grey', 'Cropped grey-blue jeans', 'Female_Adult_07', 'cropped jeans, grey jeans, slim jeans, capri jeans, skinny jeans', gender='female')
jeans('jeans_ripped', 'Ripped jeans', 'Female_Adult_08', 'ripped jeans, torn jeans, distressed jeans', gender='female', higher=.04)
jacket('cardigan_long', 'Long cardigan', 'Female_Adult_09', 'long cardigan, cardigan, knit coat, brown cardigan, cosy, wool', 'casual work',
       [('cardigan', '#594d3f #483e32 #675c4f', None), ('shirt', '#aea8a5 #d0ccca #77777b #4c4d52', None)], kind='coat', fabric='knit', layer=5,
       gender='female', calm=.009)
add('dress_knit', 'Brown knit dress', 'Female_Adult_11', 'knit dress, sweater dress, dress, winter dress, brown dress, belted dress',
    'casual work',
    [('dress', None, None), ('belt', '#100a07 #1c1512', range(38, 237)), (None, '#a08040 #604a20', range(38, 237))],
    take='top bottom', slot='dress', layer=3.1, kind='skirt', fabric='knit', gender='female')
boots('boots_knee', 'Brown leather knee boots', 'Female_Adult_11', 'knee boots, brown boots, leather boots, tall boots, riding boots', 'casual',
      whole('boots'),
      gender='female')
shirt('hoodie_zip', 'Zip-up hoodie', 'Female_Adult_12', 'hoodie, zip-up hoodie, hooded jacket, sweatshirt, skater', 'casual sport',
      [('hoodie', '#24241f #141511', None), ('trim', '#226321 #2f8a2e', None)], layer=4, gender='female', hood=1.32, open=True,
      marks=[(534, 520, 626, 598, 14)], ink='#9614b4')
trousers('shorts_long', 'Long denim shorts', 'Female_Adult_12', 'shorts, long shorts, denim shorts, bermuda shorts', 'casual',
         [('shorts', '#202d32 #131c20', None), (None, '#5b605c #678c5d #804e78', None)], fabric='denim', gender='female')
shoes('sneakers_green', 'Black and green sneakers', 'Female_Adult_12', 'sneakers, trainers, skate shoes, canvas shoes', 'casual sport',
      [('shoes', '#1a1717 #333230', None), ('trim', '#2c8f41', None), (None, '#d9cdd4 #b0a4ac', None)], fabric='canvas')
tucked('waistcoat_women', 'Waistcoat over a T-shirt', 'Female_Adult_13', 'waistcoat, vest, grey waistcoat, smart casual', 'casual work',
       [('waistcoat', '#4c4b45 #57564f #3c3b36', None), ('shirt', '#1e1e1d #0b0b0b', None)], layer=2.5, reach=.525, longer=.035,
       fabric='wool', gender='female')
jeans('jeans_indigo', 'Indigo jeans', 'Female_Adult_13', 'indigo jeans, blue jeans, bootcut jeans', gender='female')
shirt('cardigan_wrap', 'Wrap cardigan', 'Female_Adult_14', 'cardigan, wrap cardigan, knit, beige cardigan, wool cardigan', 'casual work',
      [('cardigan', '#8d8373 #796f60 #a09585 #5f574a', None), ('top', '#0e0a07', None)], layer=4, fabric='knit', gender='female')
shirt('blouse_blue', 'Blue satin blouse', 'Female_Adult_15', 'blouse, blue blouse, satin blouse, silk blouse, long-sleeved blouse',
      'formal work casual',
      whole('blouse'), fabric='crepe', gender='female', shadows=True)
trousers('skirt_black', 'Black pencil skirt', 'Female_Adult_15', 'pencil skirt, black skirt, skirt, midi skirt, knee-length skirt',
         'formal work',
         whole('skirt'), kind='skirt', layer=3.1, gender='female', higher=.045)
boots('boots_black', 'Tall black boots', 'Female_Adult_15', 'black boots, tall boots, leather boots, winter boots', 'casual work',
      whole('boots'), gender='female')
shirt('tshirt_green', 'Green T-shirt', 'Female_Adult_17', 't-shirt, green top, green t-shirt, scoop neck, top', 'casual',
      [('shirt', '#589a71 #71ac86 #42835b', None), ('trim', '#9fa294 #c4c6ba', None)], gender='female',
      names=[(313, 657, 352, 677, 14), (378, 908, 426, 936, 14)])
jeans('jeans_pale', 'Pale skinny jeans', 'Female_Adult_17', 'light jeans, skinny jeans, pale jeans, slim jeans', gender='female')

# --- parties ---
shirt('tank_layered', 'Layered tank top', 'Female_Party_01', 'tank top, white top, summer top, party top, sleeveless top', 'casual',
      [('top', '#bdbdbd #cacaca #a4a4a4', None), ('trim', '#4f96a1', None)], gender='female', straps=1.36, fine=.025, sides=1,
      names=[(360, 860, 452, 910, 14)])
trousers('shorts_denim', 'Denim shorts', 'Female_Party_01', 'denim shorts, short shorts, jean shorts, summer', 'casual', whole('shorts'),
         fabric='denim', gender='female', reach=.56)
boots('boots_white', 'White knee boots', 'Female_Party_01', 'white boots, knee boots, tall boots, party boots', 'casual',
      whole('boots'), gender='female')
add('dress_party', 'Diamond-pattern party dress', 'Female_Party_02',
    'party dress, cocktail dress, patterned dress, short dress, argyle dress', 'formal casual',
    [('top', '#1b1714 #413834 #8d857f #3a2530 #542a29', 'top'), ('skirt', None, 'bottom')], take='top bottom', slot='dress', layer=3.1,
    kind='skirt', fabric={'': 'crepe', 'bottom': 'cotton'}, gender='female', rim=0)

# --- traditional and modest ---
add('thobe', 'White thobe', 'Male_Adult_21', 'thobe, dishdasha, kandura, thawb, arab robe, white robe, emirati, saudi',
    'traditional modest formal',
    whole('thobe'), take='top bottom', slot='dress', layer=3.1, gap=.012, kind='skirt', even=True, gender='male', rim=.008,
    borrow=('Male_Adult_15', (-.36, 1.08, -.4), (.36, 1.7, .04)))
add('ghutra', 'Red ghutra with agal', 'Male_Adult_19', 'ghutra, keffiyeh, shemagh, kufiya, headscarf, arab headdress, agal',
    'traditional modest',
    [('checks', '#a8433c #c0605a', None), ('cloth', '#d8d0cc #b8aeaa', None), (None, '#101010', None)], parts={'keffiyeh': ()},
    slot='scarf',
    layer=7, kind='loose', hair='hide', gender='male', gap=.022)
add('ghutra_back', 'Ghutra thrown back', 'Male_Adult_21', 'ghutra, keffiyeh, shemagh, headscarf, arab headdress, agal',
    'traditional modest',
    [('checks', '#a8433c #c0605a', None), ('cloth', '#d8d0cc #b8aeaa', None), (None, '#101010', None)], parts={'keffiyeh': ()},
    slot='scarf',
    layer=7, kind='loose', hair='hide', gender='male', gap=.022)
shoes('sandals', 'Leather sandals', 'Male_Adult_15', 'sandals, leather sandals, open shoes, slippers', 'casual traditional',
      whole('sandals'),
      closed=False, gap=.002, grow=1.07, heel=.008, twin=1, soft=5, rim=.035)
add('shalwar_kameez', 'Shalwar kameez', 'Male_Adult_15', 'shalwar kameez, salwar kameez, kurta, pakistani, afghan, indian, tunic',
    'traditional modest',
    [('tunic', None, 'top'), ('trousers', None, 'bottom')], take='top bottom', slot='suit', layer=2.5, kind='loose')
hat('kufi', 'Patterned prayer cap', 'Male_Adult_15', 'kufi, prayer cap, taqiyah, topi, skull cap', 'traditional modest', whole('cap'),
    hat=True, gap=.012)
add('abaya', 'Abaya with khimar', 'Female_Adult_10', 'abaya, khimar, jilbab, chador, hijab, black robe, islamic dress',
    'modest traditional',
    whole('abaya'), take='top bottom', slot='dress', layer=3.1, gap=.012, kind='skirt', cape='top', front=.2, hair='hide', gender='female')
add('tunic_hijab', 'Long tunic, trousers and hijab', 'Female_Adult_06',
    'long tunic, modest dress, tunic, salwar kameez, jilbab, hijab, muslim dress',
    'modest traditional casual', [('tunic', None, 'top bottom'), ('hijab', None, 'hat opacity')], take='top bottom',
    hat=(1, 2, 3, 4, 5, 6), parts={'opacity': range(8, 16)},
    slot='suit', layer=2.5, kind='loose', hair='hide', gender='female', flare=.045, lap=.012,
    fabric='canvas')
add('hijab_fringed', 'White hijab with fringe', 'Female_Adult_06', 'hijab, headscarf, white hijab, veil, shawl', 'modest traditional',
    whole('hijab'), hat=(1, 2, 3, 4, 5, 6), parts={'opacity': range(8, 16)}, slot='scarf', layer=7, kind='loose', hair='hide',
    gender='female')

# --- sport ---
add('football_kit', 'Football kit', 'Sports_Male_02', 'football kit, soccer kit, football shirt, soccer player, footballer, jersey',
    'sport',
    [('stripes', '#bdbdbd #91908f', 'top'), ('kit', '#1e1e1e #171717', 'top bottom'), ('trim', '#c12806 #923522 #751c02', 'top bottom'),
     (None, None, 'shoes')], take='top bottom shoes', slot='full', layer=2.5, fabric={'': 'spandex', 'shoes': 'cotton'},
    names=[(424, 356, 549, 404, 90), (414, 594, 554, 660, 60), (435, 558, 469, 578, 90), (274, 422, 284, 458, 90), (786, 180, 828, 194, 90)], tucked=True)
shirt('tank_sport', 'Sport tank top', 'Sports_Male_04', 'tank top, sleeveless shirt, running shirt, gym shirt, singlet, runner',
      'sport', whole('top'),
      fabric='spandex', gap=.003, fine=.03)
trousers('shorts_sport', 'White sport shorts', 'Sports_Male_04', 'sport shorts, running shorts, gym shorts, shorts, white shorts', 'sport',
         whole('shorts'), fabric='spandex')
# --- work ---
uniform('chef', 'Chef\'s whites and apron', 'Chef_Female_01', 'chef, cook, chef jacket, apron, kitchen, baker', 'work',
        [('jacket', None, 'top'), ('apron', '#dedfe1 #bebfc1 #979799', 'bottom'), ('trousers', '#171717', 'bottom')], kind='loose')
hat('hat_chef', 'Chef\'s hat', 'Chef_Female_01', 'chef hat, cook hat, toque, kitchen', 'work', whole('hat'), hat=(15, 16, 17, 18), gap=.016)
uniform('overalls_blue', 'Blue work clothes', 'Construction_Male_03',
        'overalls, coveralls, boiler suit, jumpsuit, work clothes, mechanic, plumber, electrician, construction worker, builder', 'work',
        [('overalls', '#10417b #174a84 #0f417b #081e38', 'top bottom'), ('boots', None, 'shoes')], tucked=True)
uniform('dungarees', 'Blue dungarees', 'Construction_Male_04', 'dungarees, bib overalls, overalls, painter, builder, handyman, farmer',
        'work',
        [('dungarees', '#0d4a87 #0e58a6 #0d396c', 'top bottom'), ('shirt', '#c1bdb0 #68655e', 'top'), ('boots', None, 'shoes')], tucked=True)
uniform('high_visibility', 'High-visibility work clothes', 'Construction_Male_07',
        'high-visibility vest, safety vest, hi-vis, construction worker, builder, road worker, engineer', 'work',
        [('vest', '#f5703d #963d1f', 'top'), ('work clothes', '#205c91 #184269 #165182', 'top bottom'),
         (None, '#bfbaad', None), (None, None, 'shoes')], grey=range(12, 20))
hat('helmet_orange', 'Orange hard hat', 'Construction_Male_07', 'hard hat, safety helmet, helmet, construction helmet, builder', 'work',
    whole('helmet'), parts={'helmet': ()}, fabric='plastic')
hat('helmet_white', 'White hard hat', 'Construction_Male_03', 'hard hat, safety helmet, helmet, white helmet, engineer, architect', 'work',
    whole('helmet'), parts={'helmet': ()}, fabric='plastic')
add('tool_belt', 'Tool belt', 'Construction_Male_03', 'tool belt, tools, handyman, builder, carpenter', 'work',
    [('belt', '#b08a58 #8a6a40', None)], parts={'tools': ()}, slot='outer', layer=5, kind='loose', fabric='leather', gap=.02)
tucked('shirt_flannel', 'Red flannel shirt', 'Delivery_Male_01',
       'flannel shirt, checked shirt, plaid shirt, lumberjack shirt, red shirt', 'casual work',
       whole('shirt'))
jeans('jeans_rolled', 'Rolled-up jeans', 'Delivery_Male_01', 'rolled jeans, cuffed jeans, turned-up jeans')
boots('boots_work', 'Black work boots', 'Delivery_Male_01', 'work boots, black boots, combat boots, laced boots', 'work casual',
      whole('boots'))
uniform('firefighter', 'Firefighter\'s turnout gear', 'Fire_Male_06', 'firefighter, fireman, turnout gear, fire suit, bunker gear', 'work',
        [('suit', '#8f6c48 #6c5135 #745739', 'top bottom'), ('reflectors', '#aeb333 #a4a341', 'top bottom'),
        (None, '#282725 #94968a', None)],
        fabric={'': 'canvas', 'shoes': 'leather'}, layer=4.5)
hat('helmet_fire', 'Fire helmet', 'Fire_Male_06', 'fire helmet, firefighter helmet, fireman helmet', 'work', whole('helmet'),
    parts={'helmet': ()}, fabric='plastic', names=[(521, 498, 555, 509, 60), (511, 571, 567, 583, 35)])
uniform('gardener', 'Gardener\'s clothes and wellingtons', 'Gardener_Male_01',
        'gardener, farmer, wellingtons, rubber boots, work jacket, fisherman', 'work',
        [('clothes', '#403123 #352a1c #2c2318', 'top bottom'), ('boots', '#b88f32 #a37d2c #6f5823', 'shoes'),
        (None, '#a6a399 #68665f', 'top')],
        fabric={'': 'canvas', 'shoes': 'rubber'})
uniform('nurse', 'Nurse\'s uniform', 'Medical_Female_01', 'nurse, nurse uniform, carer, caregiver, dentist, hospital', 'work',
        [('uniform', '#d7d2cc #b1aeaa #cecac5', 'top bottom'), ('top', '#63707c #252d35', 'top'), ('shoes', None, 'shoes')],
        gender='female')
jacket('coat_doctor_women', 'Doctor\'s coat over a shirt', 'Medical_Female_02',
       'doctor, lab coat, white coat, scientist, physician, pharmacist, vet', 'work',
       [('coat', '#d0d0d0 #bdbdbe #989899 #6f6f72', None), ('shirt', '#8d9fbf #a8b8d8', None)], kind='coat', fabric='cotton',
       gender='female', shadows=True, patch=[(579, 18, 601, 45, 24, 0)])  # no stranger's photograph on the badge
jacket('coat_doctor', 'Doctor\'s coat, shirt and tie', 'Medical_Male_03',
       'doctor, lab coat, white coat, scientist, physician, professor, surgeon', 'work',
       [('coat', '#cecdc7 #bcbcb6 #959896', None), ('shirt', '#8ca5b8 #a0b8cc', None), ('tie', None, (6, 7)),
        (None, '#5b5e63', None)], kind='coat', fabric='cotton', patch=[(297, 876, 319, 903, 0, 28)])
COAT = dict(kind='coat', fabric='wool')
WINTER = 'winter coat, coat, overcoat, long coat, wool coat, warm coat, dress coat'
jacket('coat_winter', 'Wool overcoat', 'Medical_Male_03', WINTER, 'formal casual work',
       [('coat', '#cecdc7 #bcbcb6 #959896', None), ('shirt', '#8ca5b8 #a0b8cc', None), ('tie', None, (6, 7)), (None, '#5b5e63', None)],
       dye={'coat': '#2c2f38', 'shirt': '#d9dadb', 'tie': '#5a1f28'}, drop=range(34, 58), gender='male', **COAT)
jacket('coat_winter_women', "Women's wool overcoat", 'Medical_Female_02', WINTER, 'formal casual work',
       [('coat', '#d0d0d0 #bdbdbe #989899 #6f6f72', None), ('shirt', '#8d9fbf #a8b8d8', None)], shadows=True,
       dye={'coat': '#6b4f3a', 'shirt': '#e6e2da'}, drop=range(42, 55), gender='female', **COAT)
add('stethoscope', 'Stethoscope', 'Medical_Male_03', 'stethoscope, doctor, nurse', 'work', [('tubes', None, None)],
    parts={'stetoskop': ()}, slot='neck',
    layer=7.5, fabric='rubber', px=256, gap=.022)
uniform('paramedic', 'Paramedic\'s uniform', 'Medical_Male_02', 'paramedic, ambulance, emergency, rescue worker, first aid, emt', 'work',
        [('uniform', '#224fbb #193a92 #2049b2 #122760', 'top bottom'), (None, '#bdbdbe #262626', 'top bottom'), (None, None, 'shoes')],
        layer=4.5,
        fabric={'': 'canvas', 'shoes': 'leather'})
uniform('scrubs', 'Green scrubs and clogs', 'Medical_Male_04', 'scrubs, surgeon, nurse, doctor, hospital, surgical, vet', 'work',
        [('scrubs', None, 'top bottom'), ('clogs', None, 'shoes')])
hat('surgeon_cap', 'Surgical cap and mask', 'Medical_Male_04', 'surgical cap, surgical mask, face mask, surgeon, hospital', 'work',
    [('cap', '#3a7a68 #5a9a88', None), ('mask', '#d0d0d0 #b0b0b0', None)], parts={'protection': ()})
uniform('army', 'Camouflage uniform', 'Military_Male_05',
        'soldier, army, camouflage, military uniform, combat uniform, fatigues, veteran', 'work',
        [(None, None, 'top bottom'), ('boots', None, 'shoes')], fabric={'': 'canvas', 'shoes': 'leather'},
        names=[(395, 525, 442, 537, 16)], patch=[(126, 478, 204, 584, 374, 200), (773, 482, 851, 588, -270, 205)])
hat('cap_army', 'Camouflage cap', 'Military_Male_05', 'army cap, patrol cap, camouflage cap, military cap, soldier', 'work casual',
    [(None, None, None)], hat=True, patch=[(148, 280, 208, 303, 70, -115)])
uniform('pilot', 'Airline captain\'s uniform', 'Pilot_Male_01', 'pilot, airline pilot, captain, flight crew, uniform, airline',
        'work formal',
        [('uniform', '#161714 #10110e', 'top bottom'), ('shirt', None, range(29, 41)), ('tie', None, (41, 42)),
         (None, '#c2a956 #c8cbcc', 'top')], fabric={'': 'wool', 'shoes': 'leather'})
hat('cap_pilot', 'Pilot\'s cap', 'Pilot_Male_01', 'pilot cap, captain hat, peaked cap, airline', 'work',
    [('cap', '#1a1a1c #101012', None), (None, '#c2a956', None)],
    hat=True)
uniform('officer_white', 'White officer\'s uniform', 'Pilot_Male_03',
        'captain, ship captain, sailor, navy officer, pilot, cruise, sea captain', 'work formal',
        [('shirt', '#eaebee #d8d9dc #b5b6b9', 'top'), ('trousers', None, 'bottom')], tucked=True)
uniform('officer_white_women', 'White officer\'s uniform, women\'s cut', 'Pilot_Female_02',
        'captain, pilot, navy officer, flight attendant, sailor, uniform',
        'work formal', [('shirt', '#e4e6e8 #c0c2c4', 'top'), ('trousers', None, 'bottom')], gender='female', tucked=True)
hat('cap_captain', 'White captain\'s cap', 'Pilot_Male_03', 'captain hat, sailor hat, navy cap, ship captain, peaked cap', 'work',
    [('cap', '#f0f0f0 #d0d0d0', None), (None, '#101010 #c09030', None)], hat=True)
uniform('police', 'Police uniform', 'Police_Male_03', 'police, police officer, policeman, cop, police uniform, law enforcement', 'work',
        [('uniform', '#202022 #121213 #242629', 'top bottom'), (None, '#d6d7db #cecfcf', 'top bottom')], layer=2.5, drop=(4, 9),
        fabric={'': 'canvas', 'shoes': 'leather'})
hat('cap_police', 'Police cap', 'Police_Male_03', 'police cap, police hat, officer cap, peaked cap', 'work',
    [('cap', '#17171a #0c0c0e', None), (None, '#c0c0c0', None)],
    hat=True, gap=.01, tilt=-5, rise=.012)
uniform('police_vest', 'Detective with police vest', 'Police_Male_06',
        'detective, police vest, police, undercover police, bulletproof vest, fbi, swat', 'work',
        [('vest', '#232322 #141414', 'top'), ('shirt', '#d7d7d7 #a8a8a8', 'top'), ('jeans', '#2b3943 #1d2730 #5d6165', 'bottom')],
        fabric={'': 'canvas', 'shoes': 'leather', 'bottom': 'denim'}, tucked=True)
uniform('security', 'Security guard\'s uniform', 'Security_Male_01', 'security guard, guard, security, bouncer, warden', 'work',
        [('shirt', '#48474c #38383b', 'top'), ('trousers', None, 'bottom'), ('tie', None, (6, 7, 8))], tucked=True)
hat('beret', 'Red beret', 'Police_Male_04', 'beret, red beret, french hat, military beret, artist', 'casual work', whole('beret'),
    hat=True, fabric='wool')
tucked('shirt_denim', 'Pale denim shirt', 'Wood_Male_01', 'denim shirt, shirt, cowboy shirt, western shirt, blue shirt, chambray',
       'casual work', whole('shirt'),
       fabric='denim')
jeans('jeans_work', 'Jeans with brown belt', 'Wood_Male_01', 'blue jeans, work jeans, belt, cowboy',
      [('jeans', '#425c72 #688293 #2c3e4f', None), ('belt', '#5b331a', None)], within=BELT)
hat('cap', 'Beige baseball cap', 'Wood_Male_01', 'baseball cap, cap, beige cap, trucker cap, hat', 'casual sport work', whole('cap'),
    hat=True, gap=.012)
hat('cap_black', 'Black baseball cap', 'Male_Adult_17', 'baseball cap, black cap, cap, hat', 'casual sport', whole('cap'), hat=True,
    gap=.012, tilt=17)
