"""What s30_hair.py and s31_brows_lashes.py write to the catalogue: names, search words and where each item comes from.

People type the keywords; the first ones are the most telling. `gender` only says who gets a
style when nobody asked for one: every style fits everyone.
"""
CORTU, TOIGO, TEAM = 'Cortu Johnstone', 'Margaret Toigo', 'MakeHuman team'
COMMUNITY = 'http://www.makehumancommunity.org'
CC0 = {'source': 'MakeHuman community', 'license': 'CC0-1.0'}
OWN = {'source': 'This project', 'author': 'This project, on the skin of GNM Body (Google)', 'license': 'Apache-2.0',
       'url': 'https://github.com/google/GNM'}


def made(author, node=None):
    return {**CC0, 'author': author, 'url': f'{COMMUNITY}/node/{node}' if node else COMMUNITY}


def hair(id, name, length, texture, gender, credit, *keywords, bangs=False, tied=False):
    return {'id': id, 'name': name, 'kind': 'hair', 'length': length, 'texture': texture, 'keywords': list(keywords),
            'gender': gender, 'bangs': bangs, 'tied': tied, **credit}


def part(id, name, kind, gender, credit, *keywords):
    return {'id': id, 'name': name, 'kind': kind, 'keywords': list(keywords), 'gender': gender, **credit}


ITEMS = [
    hair('buzz', 'Buzz cut', 'buzz', 'straight', 'any', OWN, 'buzz cut', 'buzzcut', 'buzz', 'crew cut', 'shaved', 'very short', 'military cut'),
    hair('coily-short', 'Short coils', 'short', 'coily', 'any', OWN, 'short coils', 'short afro', 'coily', 'kinky', 'twa', 'teeny weeny afro', 'natural hair', 'curly crop'),
    hair('cropped', 'Cropped', 'short', 'straight', 'male', made(TEAM), 'cropped', 'crop', 'caesar cut', 'short', 'neat'),
    hair('short-side-part', 'Short side part', 'short', 'straight', 'any', made(TEAM), 'side part', 'side parting', 'short', 'neat', 'classic', 'business cut', 'gentleman cut'),
    hair('short-swept', 'Short, swept up', 'short', 'wavy', 'male', made(TEAM), 'swept up', 'quiff', 'tousled', 'short', 'textured crop', 'brushed up', 'messy', 'spiky'),
    hair('short-fringe', 'Short with side fringe', 'short', 'straight', 'any', made(TEAM), 'side fringe', 'pixie', 'pixie cut', 'short', 'side bangs', bangs=True),
    hair('layered', 'Short layers', 'short', 'straight', 'any', OWN, 'short layers', 'layered', 'layers', 'short', 'feathered', 'messy', 'choppy', 'shaggy', 'tousled'),
    hair('afro', 'Afro', 'medium', 'coily', 'any', OWN, 'afro', 'fro', 'natural hair', 'round afro', 'picked out'),
    hair('afro-big', 'Big afro', 'medium', 'coily', 'any', OWN, 'big afro', 'huge afro', 'afro', 'fro', 'big hair', 'seventies', 'disco'),
    hair('high-top', 'High-top fade', 'short', 'coily', 'any', OWN, 'high top', 'high top hair', 'high top haircut', 'high top hairstyle', 'high-top fade', 'flat top', 'flattop', 'fade', 'box fade'),
    hair('box-braids-bob', 'Short box braids', 'short', 'coily', 'any', OWN, 'short box braids', 'box braids', 'braids', 'braided bob', 'chin length', 'knotless braids', 'african braids', 'braided hair'),
    hair('box-braids', 'Box braids', 'medium', 'coily', 'any', OWN, 'box braids', 'braids', 'knotless braids', 'african braids', 'braided hair', 'shoulder length', 'protective style'),
    hair('box-braids-long', 'Long box braids', 'long', 'coily', 'any', OWN, 'long box braids', 'box braids', 'braids', 'knotless braids', 'african braids', 'braided hair', 'waist length', 'protective style'),
    hair('twists-short', 'Short twists', 'short', 'coily', 'any', OWN, 'short twists', 'twists', 'two-strand twists', 'mini twists', 'hair twists', 'twisted hair', 'sponge twists'),
    hair('twists', 'Two-strand twists', 'medium', 'coily', 'any', OWN, 'two-strand twists', 'twists', 'hair twists', 'twisted hair', 'senegalese twists', 'marley twists', 'shoulder length', 'protective style'),
    hair('twists-long', 'Long twists', 'long', 'coily', 'any', OWN, 'long twists', 'twists', 'two-strand twists', 'senegalese twists', 'marley twists', 'rope twists', 'twisted hair', 'protective style'),
    hair('locs-short', 'Short locs', 'short', 'coily', 'any', OWN, 'short locs', 'locs', 'dreadlocks', 'dreads', 'short dreads', 'starter locs', 'rasta hair'),
    hair('locs', 'Locs', 'medium', 'coily', 'any', OWN, 'locs', 'dreadlocks', 'dreads', 'dreadlock', 'rasta hair', 'shoulder length'),
    hair('locs-long', 'Long locs', 'long', 'coily', 'any', OWN, 'long locs', 'locs', 'dreadlocks', 'dreads', 'long dreads', 'rasta hair'),
    hair('locs-thick', 'Thick locs', 'medium', 'coily', 'any', OWN, 'thick locs', 'chunky locs', 'chunky twists', 'jumbo twists', 'freeform locs', 'thick dreadlocks', 'dreads', 'jumbo braids'),
    hair('cornrows', 'Cornrows', 'short', 'coily', 'any', OWN, 'cornrows', 'cornrow', 'canerows', 'straight back braids', 'braided back', 'cane rows'),
    hair('cornrows-long', 'Cornrows with long ends', 'long', 'coily', 'any', OWN, 'long cornrows', 'cornrows', 'cornrow', 'canerows', 'straight back braids', 'feed-in braids', 'cornrows with braids'),
    hair('curls-short', 'Short curls', 'short', 'curly', 'any', OWN, 'short curls', 'curls', 'curly', 'curly hair', 'curly bob', 'ringlets', 'corkscrew curls', 'loose curls'),
    hair('curls', 'Shoulder curls', 'medium', 'curly', 'any', OWN, 'curls', 'curly', 'curly hair', 'ringlets', 'corkscrew curls', 'spiral curls', 'shoulder length', 'big curls'),
    hair('curls-long', 'Long curls', 'long', 'curly', 'any', OWN, 'long curls', 'curls', 'curly', 'curly hair', 'ringlets', 'corkscrew curls', 'spiral curls', 'big hair'),
    hair('bob', 'Bob', 'medium', 'straight', 'female', made(TEAM), 'bob', 'bob cut', 'chin length', 'side swept', 'side swept bangs'),
    hair('bob-swept', 'Swept bob', 'medium', 'straight', 'female', made(TEAM), 'swept bob', 'bob', 'bob cut', 'side part bob'),
    hair('blunt-bob', 'Blunt bob', 'medium', 'straight', 'female', made(TOIGO, 1669), 'blunt bob', 'bob', 'bob cut', 'lob', 'long bob', 'sleek'),
    hair('blunt-bob-bangs', 'Blunt bob with bangs', 'medium', 'straight', 'female', made(TOIGO, 1681), 'blunt bob with bangs', 'bob', 'bangs', 'fringe', 'bob with fringe', bangs=True),
    hair('curled-bob', 'Curled bob', 'medium', 'straight', 'female', made(TOIGO, 1677), 'curled bob', 'curled under', 'bob', 'bob cut', 'retro', 'pageboy'),
    hair('curled-bob-bangs', 'Curled bob with bangs', 'medium', 'straight', 'female', made(TOIGO), 'curled bob with bangs', 'bob', 'bangs', 'fringe', 'pageboy', 'retro', bangs=True),
    hair('inverted-bob', 'Inverted bob', 'medium', 'straight', 'female', made(TOIGO), 'inverted bob', 'a-line bob', 'angled bob', 'bob', 'bob cut'),
    hair('inverted-bob-bangs', 'Inverted bob with bangs', 'medium', 'straight', 'female', made(TOIGO, 1685), 'inverted bob with bangs', 'bob', 'bangs', 'fringe', 'angled bob', bangs=True),
    hair('straight-bangs', 'Straight with bangs', 'medium', 'straight', 'female', made(CORTU, 2810), 'straight with bangs', 'bangs', 'fringe', 'hime cut', 'shoulder length', 'straight', bangs=True),
    hair('long-straight', 'Long and straight', 'long', 'straight', 'female', made(TEAM), 'long', 'long straight', 'straight', 'sleek', 'loose', 'flowing', 'hair down'),
    hair('long', 'Very long', 'long', 'straight', 'female', made(TEAM), 'very long', 'waist length', 'long', 'straight', 'flowing', 'loose'),
    hair('waves', 'Shoulder waves', 'medium', 'wavy', 'any', OWN, 'shoulder waves', 'waves', 'wavy', 'wavy hair', 'shoulder length', 'beach waves', 'wavy bob', 'loose'),
    hair('long-waves', 'Long waves', 'long', 'wavy', 'any', OWN, 'long waves', 'waves', 'wavy', 'wavy hair', 'long', 'beach waves', 'mermaid hair', 'middle part', 'loose'),
    hair('ponytail', 'Ponytail', 'long', 'straight', 'any', made(TEAM), 'ponytail', 'pony tail', 'tied back', 'pulled back', 'tied up', tied=True),
    hair('short-ponytail', 'Short ponytail', 'medium', 'straight', 'any', made(TEAM), 'short ponytail', 'ponytail', 'tied back', 'sporty', 'pulled back', tied=True),
    hair('braid', 'Long braid', 'long', 'straight', 'female', made(TEAM), 'braid', 'plait', 'long braid', 'braided', 'french braid', tied=True),
    hair('bun', 'Bun', 'medium', 'straight', 'any', made('Rehman Polanski', 2477), 'bun', 'man bun', 'top knot', 'topknot', 'updo', 'hair up', 'ballet bun', tied=True),

    part('brows-natural', 'Natural brows', 'brows', 'any', OWN, 'natural', 'medium'),
    part('brows-arched', 'Arched brows', 'brows', 'female', OWN, 'arched', 'high'),
    part('brows-angled', 'Angled brows', 'brows', 'any', OWN, 'angled', 'sharp'),
    part('brows-straight', 'Straight brows', 'brows', 'any', OWN, 'straight'),
    part('brows-flat', 'Flat square brows', 'brows', 'male', OWN, 'flat', 'square'),
    part('brows-pencil', 'Pencil-thin brows', 'brows', 'female', OWN, 'pencil thin', 'very thin'),
    part('brows-thin', 'Thin straight brows', 'brows', 'female', OWN, 'thin', 'straight'),
    part('brows-soft', 'Soft thick brows', 'brows', 'any', OWN, 'soft', 'thick'),
    part('brows-bushy', 'Bushy brows', 'brows', 'male', OWN, 'bushy', 'heavy', 'thick'),
    part('brows-feathered', 'Feathered brows', 'brows', 'any', OWN, 'feathered', 'brushed up'),
    part('brows-fine', 'Fine curved brows', 'brows', 'female', OWN, 'fine', 'curved', 'thin'),
    part('brows-thick', 'Thick brows', 'brows', 'any', OWN, 'thick', 'full'),
    part('brows-joined', 'Joined brows', 'brows', 'any', OWN, 'joined', 'monobrow', 'unibrow'),

    part('lashes-short', 'Short lashes', 'lashes', 'any', OWN, 'short'),
    part('lashes-natural', 'Natural lashes', 'lashes', 'any', OWN, 'natural', 'medium'),
    part('lashes-full', 'Full lashes', 'lashes', 'female', OWN, 'full', 'thick'),
    part('lashes-dramatic', 'Long dramatic lashes', 'lashes', 'female', OWN, 'long', 'dramatic', 'false lashes', 'glamorous'),

    part('stubble', 'Stubble', 'beard', 'male', OWN, 'stubble', 'five o\'clock shadow', 'unshaven', 'light beard', 'scruff'),
    part('short-beard', 'Short beard', 'beard', 'male', OWN, 'short beard', 'beard', 'trimmed beard', 'neat beard', 'boxed beard'),
    part('full-beard', 'Full beard', 'beard', 'male', OWN, 'full beard', 'beard', 'thick beard', 'big beard', 'bushy beard'),
    part('long-beard', 'Long beard', 'beard', 'male', made('Rehman Polanski'), 'long beard', 'viking beard', 'wizard beard', 'very long beard'),
    part('goatee', 'Goatee', 'beard', 'male', OWN, 'goatee', 'chin beard'),
    part('circle-beard', 'Goatee with moustache', 'beard', 'male', OWN, 'circle beard', 'goatee with moustache', 'van dyke', 'goatee and moustache'),
    part('moustache', 'Moustache', 'moustache', 'male', OWN, 'moustache', 'mustache', 'tache'),
    part('long-moustache', 'Long moustache', 'moustache', 'male', made('Rehman Polanski'), 'long moustache', 'handlebar moustache', 'viking moustache', 'walrus moustache'),
]
