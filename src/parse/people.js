// Words about the person: sex, age, body, looks, skin, hair, face, mood and movement.

export const PERSON = [
  {words: 'man, men, male, guy, gentleman, dude, bloke, chap, lad, fella, fellow, bro, brother, husband, boyfriend, mister, mr, sir, macho, rajul, ragel, rajel, zalameh, homme, hombre', label: 'man', gender: 1},
  {words: 'shab', label: 'young man', gender: 1, age: [19, 30]},
  {words: 'woman, women, female, lady, chick, gal, sister, wife, housewife, girlfriend, madam, maam, mrs, ms, miss, sitt, imraa, femme, mujer', label: 'woman', gender: 0},
  {words: 'father, dad, daddy, uncle, stepfather', label: 'man', gender: 1, age: [36, 54]},
  {words: 'mother, mom, mum, mommy, mama, aunt, auntie, stepmother', label: 'woman', gender: 0, age: [34, 52]},
  {words: 'grandfather, grandpa, granddad, grandad, gramps', label: 'grandfather', gender: 1, age: [66, 80]},
  {words: 'grandmother, grandma, granny, nana', label: 'grandmother', gender: 0, age: [66, 80]},
  {words: 'boy, son, nephew, grandson, young boy', label: 'young man', gender: 1, age: [18, 23]},
  {words: 'girl, daughter, niece, granddaughter, young girl, bint', label: 'young woman', gender: 0, age: [18, 23]},
  {words: 'schoolboy, little boy, small boy, baby boy', label: 'young man', gender: 1, age: [18, 21], minor: true},
  {words: 'schoolgirl, little girl, small girl, baby girl', label: 'young woman', gender: 0, age: [18, 21], minor: true},
  {words: 'he, his, him, himself', label: 'man', gender: 1, weak: true},
  {words: 'she, her, hers, herself', label: 'woman', gender: 0, weak: true},
  {words: 'androgynous, gender neutral, nonbinary, non binary, unisex, genderless', label: 'androgynous', gender: .5},
  {words: 'masculine, manly, tomboy', label: 'masculine', lean: .3},
  {words: 'feminine, girly, womanly', label: 'feminine', lean: -.3},
  {words: 'person, human, someone, somebody, individual, character, people, humans', label: 'person'}
];

export const AGES = [
  {words: 'young, youthful, youngster, twentysomething', label: 'young', range: [20, 28], very: [18, 21], slightly: [26, 33], not: [45, 65]},
  {words: 'young adult', label: 'young adult', range: [18, 25]},
  {words: 'teen, teenager, teenage, adolescent, preteen, tween, high school', label: 'young adult', range: [18, 19], minor: true},
  {words: 'kid, child, children, baby, toddler, infant, newborn, minor, underage, kiddo', label: 'young adult', range: [18, 21], minor: true},
  {words: 'adult, grown up, grownup, grown', label: 'adult', range: [26, 45]},
  {words: 'middle aged, middle age, midlife, middleaged', label: 'middle-aged', range: [42, 55]},
  {words: 'mature', label: 'mature', range: [44, 58]},
  {words: 'old, elderly, elder, senior, senior citizen, ancient, retired, pensioner, retiree, geriatric', label: 'old', range: [66, 80], very: [82, 92], slightly: [54, 63], not: [20, 45]}
];
export const DECADES = {__proto__: null, twenties: 20, thirties: 30, forties: 40, fourties: 40, fifties: 50, sixties: 60, seventies: 70, eighties: 80, nineties: 90};
export const NUMBERS = {__proto__: null,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fourty: 40,
  fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100,
  واحد: 1, اثنين: 2, ثلاثه: 3, اربعه: 4, خمسه: 5, سته: 6, سبعه: 7, ثمانيه: 8, تمانيه: 8, تسعه: 9, عشره: 10, عشرين: 20, عشرون: 20, ثلاثين: 30, ثلاثون: 30, تلاتين: 30,
  اربعين: 40, اربعون: 40, خمسين: 50, خمسون: 50, ستين: 60, ستون: 60, سبعين: 70, سبعون: 70, ثمانين: 80, ثمانون: 80, تمانين: 80, تسعين: 90
};

/** What most people weigh, on the scale of the character spec. */
export const AVERAGE_WEIGHT = -.72;

/** height in steps of 11 cm from the average; weight and muscle as in the character spec. */
export const BUILDS = [
  {words: 'tall', label: 'tall', kind: 'height', height: 1, not: -.25, size: 'long'},
  {words: 'short', label: 'short', kind: 'height', height: -1, not: .3, size: 'short'},
  {words: 'long, waist length, to the waist, to her waist, to his waist, down to the waist, hip length, floor length', kind: 'size', size: 'long'},
  {words: 'medium length, shoulder length, to the shoulders, to her shoulders, to his shoulders, chin length, mid length, medium', kind: 'size', size: 'medium'},
  {words: 'big', label: 'big', kind: 'build', height: .5, weight: 1.1, muscle: .5, not: -.7, size: 'big'},
  {words: 'small, little', label: 'small', kind: 'build', height: -.9, weight: -.9, not: -.5, size: 'small'},
  {words: 'thick', label: 'heavier', kind: 'build', weight: 1, not: -.7, size: 'thick'},
  {words: 'thin', label: 'thin', kind: 'build', weight: -1.65, not: -.2, size: 'thin'},
  {words: 'trimmed, neatly trimmed, well trimmed', label: 'trimmed', kind: 'size', size: 'short'},
  {words: 'narrow', label: 'narrow', kind: 'size', size: 'thin'},
  {words: 'sparse, wispy', label: 'thin', kind: 'size', size: 'thin'},
  {words: 'giant, gigantic', label: 'giant', kind: 'height', height: 2.6, not: 0},
  {words: 'tiny', label: 'tiny', kind: 'height', height: -1.7, weight: -.8, not: 0},
  {words: 'dwarf', label: 'very short', kind: 'height', height: -2.4, not: 0},
  {words: 'petite', label: 'petite', kind: 'build', height: -.8, weight: -1.1, not: -.5},
  {words: 'average height, medium height, normal height', label: 'average', kind: 'height', height: 0},
  {words: 'fat, heavy, plump, large, overweight, fatty, big belly, fat belly, beer belly, pot belly, huge belly, belly hanging out', label: 'fat', kind: 'build', weight: 2.1, not: -.75},
  {words: 'chubby, plus size, rounded, tubby, belly, small belly, little belly, round belly, tummy, gut, beer gut, dad bod, paunch', label: 'chubby', kind: 'build', weight: 1.5, not: -.75},
  {words: 'curvy, curvaceous, full figured, hourglass, voluptuous', label: 'curvy', kind: 'build', weight: .3, not: -.75},
  {words: 'obese, sumo, sumo wrestler, huge, massive, enormous, very fat', label: 'very heavy', kind: 'build', weight: 2.6, not: -.6},
  {words: 'stocky, sturdy, burly, broad, broad shouldered, thickset, bulky', label: 'stocky', kind: 'build', weight: .7, muscle: .8, height: -.2, not: -.75},
  {words: 'slim, slender, lean, lanky, light build, slim build, flat belly, flat stomach, flat tummy', label: 'slim', kind: 'build', weight: -1.2, not: 0},
  {words: 'skinny, scrawny, bony, underweight, very thin, skeletal', label: 'very thin', kind: 'build', weight: -2.05, not: -.3},
  {words: 'average build, normal build, medium build, average weight, normal weight', label: 'average', kind: 'build', weight: -.6},
  {words: 'fit, toned, athletic, athletic build, in shape', label: 'athletic', kind: 'build', weight: -.5, muscle: .75, not: .2, noMuscle: true},
  {words: 'muscular, muscle, muscled, strong, buff, ripped body, jacked, muscly, powerful, swole, six pack, abs, big arms, strong arms, huge arms, muscular arms, big muscles, huge muscles, biceps, big biceps', label: 'muscular', kind: 'build', weight: .15, muscle: 1.15, not: -.6, noMuscle: true},
  {words: 'bodybuilder, body builder, strongman, weightlifter, hulk, heavily muscled', label: 'bodybuilder', kind: 'build', weight: .6, muscle: 1.6, not: -.6, noMuscle: true},
  {words: 'weak, frail', label: 'frail', kind: 'build', weight: -1.3, muscle: 0, noMuscle: true, not: -.5},
  {words: 'out of shape, unfit', label: 'unfit', kind: 'build', weight: .7, muscle: 0, noMuscle: true, not: -.6}
];

export const LOOKS = [
  {words: 'ugly, unattractive, bad looking, ugly looking, ugly face, uglyness, ugliness, homely, unpretty, ill favoured', label: 'ugly', by: 1},
  {words: 'hideous, grotesque, repulsive, very ugly, monstrous', label: 'very ugly', by: 1.35},
  {words: 'weird looking, strange looking, odd looking, weird face, strange face, unusual face', label: 'unusual', by: .6},
  {words: 'scary, creepy, scary looking, frightening', label: 'scary', by: .8, expression: {angry: .5}},
  {words: 'handsome', label: 'handsome', by: -1, gender: 1},
  {words: 'beautiful, pretty, attractive, gorgeous, smoking hot, good looking, cute, lovely, stunning, hot, sexy, beauty, charming, adorable, beautiful face, pretty face, helwa, hilwa, helw, jamila, jamil', label: 'beautiful', by: -1},
  {words: 'plain looking, ordinary looking, average looking, normal looking, average, normal, ordinary, regular, average face, normal face, ordinary face', label: 'average', by: 0}
];

/** Adjectives and nouns of the skin; `noun` ones stand on their own, the rest also go before "skin". */
export const SKIN = [
  {words: 'freckles, freckle, freckled, freckly', label: 'freckles', set: {freckles: .75}, off: {freckles: 0}, noun: true},
  {words: 'wrinkles, wrinkle, wrinkled, wrinkly, crows feet, laugh lines', label: 'wrinkles', set: {wrinkles: .9}, off: {wrinkles: 0}, noun: true},
  {words: 'smooth, smooth skin, clear skin, flawless skin, perfect skin, soft skin', label: 'smooth', set: {wrinkles: 0, freckles: 0, blemishes: 0}, off: {blemishes: .7}},
  {words: 'blemishes, blemished, blemished skin, bad skin, warts, wart, warty, moles, mole, birthmark, spotty, spotty skin, pimples, pimply, acne, broken veins', label: 'blemishes', set: {blemishes: .8}, off: {blemishes: 0}, noun: true},
  {words: 'beauty mark, beauty spot', label: 'beauty mark', set: {blemishes: .15}, off: {blemishes: 0}, noun: true},
  {words: 'rosy cheeks, red cheeks, pink cheeks, blushing, flushed, sunburn, sunburnt, sunburned', label: 'rosy cheeks', set: {blush: .7}, off: {blush: 0}, noun: true},
  {words: 'dark circles, dark circles under eyes, dark circles under the eyes, dark circles under his eyes, dark circles under her eyes, dark circles under their eyes, circles under the eyes, dark rings, dark rings under the eyes', label: 'dark circles', set: {circles: .8}, off: {circles: 0}, noun: true},
  {words: 'red nose, reddish nose, rosy nose, pink nose', label: 'red nose', set: {nose_red: .8}, off: {nose_red: 0}, noun: true},
  {words: 'ruddy, ruddy skin, ruddy face, reddish skin, rosacea, blotchy, blotchy skin', label: 'ruddy', set: {redness: .7}, off: {redness: 0}, noun: true},
  {words: 'oily skin, greasy skin, shiny skin, glossy skin, glowing skin, dewy skin, oily face, shiny face', label: 'shiny', set: {shine: .7}, off: {shine: -.4}, noun: true},
  {words: 'dry skin, matt skin, matte skin', label: 'matt', set: {shine: -.7}, off: {shine: 0}, noun: true},
  {words: 'rough skin, coarse skin, weathered, weathered skin, weathered face, leathery skin, big pores, large pores', label: 'rough', set: {texture: .7}, off: {texture: -.5}, noun: true},
  {words: 'glossy lips, shiny lips, wet lips, lip gloss, lipgloss', label: 'glossy lips', set: {lip_shine: .9}, off: {lip_shine: 0}, noun: true},
  {words: 'dry lips, chapped lips, cracked lips', label: 'dry lips', set: {lip_shine: -.9}, off: {lip_shine: 0}, noun: true},
  {words: 'tanned, suntanned, sun tanned, sunkissed', label: 'tanned', tone: 4.7},
  {words: 'swarthy, dusky, brown complexion', label: 'brown', tone: 5.3}
];

/** part: which channel the colour goes to; amounts are for spec.skin. */
export const MAKEUP = [
  {words: 'lipstick, lip gloss, lipgloss', label: 'lipstick', part: 'lips', color: '#a62f3a'},
  {words: 'eyeshadow, eye shadow, eyeliner, eye liner, smokey eyes, smoky eyes, kohl, kajal, mascara', label: 'eye make-up', part: 'shadow', color: '#3b2c33'},
  {words: 'blush, blusher, rouge', label: 'blush', part: 'blush'},
  {words: 'makeup, make up, made up, cosmetics, full makeup, heavy makeup, heavy make up, glam', label: 'make-up', part: 'all', color: '#b0454f'}
];

/**
 * Cuts and styles. `find`: what to look for in the hair catalogue; `strands`: the strand
 * style that shows it better where the graphics card can draw strands; `exact`: any other cut is only the nearest.
 */
export const CUTS = [
  {words: 'bald, bald head, bald headed, shaved head, shaven head, hairless, balding, no hair, baldy, shaved hair', label: 'bald', length: 'bald', bald: true},
  {words: 'buzz cut, buzzcut, crew cut, crewcut, military cut, shaved sides, very short hair, close cropped', label: 'buzz cut', find: ['buzz', 'cropped', 'crew cut'], length: 'buzz', strands: 'buzz'},
  {words: 'cropped, crop, short crop, short back and sides', label: 'cropped', find: ['cropped', 'crop', 'short'], length: 'short'},
  {words: 'dreadlocks, dreadlock, dreads, dread locks, locs, rasta hair, rastafarian hair', label: 'locs', find: ['dreadlocks', 'locs', 'dreads', 'braids'], texture: 'coily', strands: 'locs'},
  {words: 'box braids, braids, knotless braids, african braids', label: 'braids', find: ['box braids', 'braids', 'braided', 'braid'], texture: 'coily', strands: 'braids'},
  {words: 'cornrows, corn rows, cornrow, canerows', label: 'cornrows', find: ['cornrows', 'braids', 'braid', 'cropped'], texture: 'coily', strands: 'cornrows'},
  {words: 'twists, two strand twists, senegalese twists, hair twists', label: 'twists', find: ['twists', 'braids', 'dreadlocks', 'braid', 'curly'], texture: 'coily', strands: 'twists'},
  {words: 'chunky twists, chunky locs, thick locs, freeform locs, jumbo twists, chunky curls', label: 'chunky twists', find: ['twists', 'locs', 'curls', 'curly'], texture: 'coily', strands: 'chunky'},
  {words: 'afro, afro hair, fro, afros', label: 'afro', find: ['afro'], texture: 'coily', strands: 'afro'},
  {words: 'short afro, small afro, teeny weeny afro, twa, short coils', label: 'short afro', find: ['short afro', 'afro', 'cropped'], length: 'short', texture: 'coily', strands: 'coily'},
  {words: 'curls, ringlets, tight curls, loose curls', label: 'curls', find: [], texture: 'curly'},
  {words: 'braid, braided, plait, plaits, plaited, french braid, dutch braid, long braid, single braid', label: 'braid', find: ['braid', 'braided', 'plait'], tied: true},
  {words: 'ponytail, pony tail, tied back, tied hair, hair tied, high ponytail', label: 'ponytail', find: ['ponytail', 'tied back'], tied: true},
  {words: 'pigtails, pig tails, twin tails, twintails, two ponytails', label: 'pigtails', find: ['pigtails', 'ponytail', 'braid'], tied: true, exact: true},
  {words: 'two braids, twin braids, two plaits, braided pigtails', label: 'two braids', find: ['two braids', 'braid', 'plait'], tied: true, exact: true},
  {words: 'man bun, topknot, top knot', label: 'man bun', find: ['man bun', 'topknot', 'bun'], tied: true},
  {words: 'bun, hair bun, chignon, updo, up do, messy bun, hair up', label: 'bun', find: ['bun', 'updo', 'ponytail'], tied: true},
  {words: 'space buns, two buns, double buns', label: 'space buns', find: ['space buns', 'bun', 'updo'], tied: true, exact: true},
  {words: 'bob, bob cut, bobbed, lob', label: 'bob', find: ['bob'], length: 'medium'},
  {words: 'pixie, pixie cut', label: 'pixie cut', find: ['pixie', 'pixie cut', 'cropped', 'short'], length: 'short'},
  {words: 'mohawk, mohican, faux hawk, fauxhawk', label: 'mohawk', find: ['mohawk', 'faux hawk', 'undercut', 'swept up'], length: 'short', exact: true},
  {words: 'undercut, fade, taper, taper fade, fade cut, skin fade', label: 'undercut', find: ['undercut', 'fade', 'side part', 'cropped'], length: 'short'},
  {words: 'quiff, pompadour, slicked back, slick back, slicked, swept back, combed back, gelled', label: 'swept back', find: ['slicked back', 'quiff', 'pompadour', 'swept'], length: 'short'},
  {words: 'side part, side parting, parted, combed, neat, side parted, comb over', label: 'side part', find: ['side part', 'parted', 'neat'], length: 'short'},
  {words: 'middle part, center part, curtains, curtain bangs', label: 'middle part', find: ['middle part', 'curtains', 'parted']},
  {words: 'mullet', label: 'mullet', find: ['mullet', 'wavy bob', 'layered'], length: 'medium', exact: true},
  {words: 'bangs, fringe, full bangs, blunt bangs', label: 'bangs', find: ['bangs', 'fringe'], bangs: true},
  {words: 'messy, spiky, spiked, shaggy, tousled, wild, unkempt, bedhead, bed head, bed hair, layered, bushy', label: 'messy', find: ['messy', 'shaggy', 'spiky', 'tousled', 'layered']},
  {words: 'bowl cut', label: 'bowl cut', find: ['bowl cut', 'side fringe', 'bob'], length: 'short', exact: true},
  {words: 'redhead, red head, red headed, red haired', label: 'ginger', color: 'ginger'},
  {words: 'brunette', label: 'dark brown', color: 'dark brown'},
  {words: 'blondie', label: 'blonde', color: 'blonde'}
];
export const TEXTURES = [
  {words: 'straight, sleek, silky straight', texture: 'straight'},
  {words: 'wavy, beachy waves, soft waves, loose waves', texture: 'wavy'},
  {words: 'curly, curl, curled', texture: 'curly'},
  {words: 'coily, kinky, 4c, 4b, 4a, frizzy, coils, natural black hair', texture: 'coily', strands: 'coily'}
];

export const BEARDS = [
  {words: 'beard, beards, bearded, beardy, facial hair, full beard', label: 'beard', find: ['full beard', 'beard'], kind: 'beard'},
  {words: 'big beard, thick beard', label: 'big beard', find: ['full beard', 'long beard', 'beard'], kind: 'beard'},
  {words: 'long beard, viking beard, wizard beard, bushy beard, huge beard', label: 'long beard', find: ['long beard', 'viking beard', 'full beard', 'long', 'beard'], kind: 'beard'},
  {words: 'short beard, scruffy beard, light beard, small beard', label: 'short beard', find: ['short beard', 'jawline', 'short', 'beard'], kind: 'beard'},
  {words: 'stubble, five o clock shadow, 5 o clock shadow, unshaven, stubbly, scruff, scruffy, stubble beard', label: 'stubble', find: ['stubble'], kind: 'beard'},
  {words: 'goatee, goatie, chin beard, pointed beard, pointy beard, van dyke, soul patch', label: 'goatee', find: ['goatee', 'beard'], kind: 'beard'},
  {words: 'moustache, mustache, moustaches, mustaches, tash', label: 'moustache', find: ['moustache', 'mustache'], kind: 'moustache'},
  {words: 'long moustache, long mustache, handlebar moustache, handlebar mustache, walrus moustache, walrus mustache, viking moustache', label: 'long moustache', find: ['long moustache', 'handlebar moustache', 'moustache'], kind: 'moustache'},
  {words: 'sideburns, side burns, mutton chops', label: 'sideburns', find: ['sideburns', 'short beard', 'jawline', 'beard'], kind: 'beard'},
  {words: 'clean shaven, cleanshaven, clean shaved, shaved face, beardless, shaved, shaven', label: 'none', none: true}
];

export const MOODS = [
  {words: 'smiling, smile, smiley, smiles, warm smile, in love, loving', label: 'smiling', face: {happy: .65}},
  {words: 'happy, joyful, cheerful, glad, joy, excited, delighted, joyous, merry, friendly', label: 'happy', face: {happy: .85}},
  {words: 'laughing, laugh, laughs, giggling', label: 'laughing', face: {happy: 1, open_wide: .25}, act: 'laugh'},
  {words: 'grinning, grin, big smile, toothy smile, white smile, bright smile, perfect smile', label: 'grinning', face: {grin: .9}},
  {words: 'sad, unhappy, sadness, depressed, gloomy, upset, heartbroken, miserable, melancholic, lonely', label: 'sad', face: {sad: .9}},
  {words: 'crying, cry, cries, weeping, sobbing, tears', label: 'crying', face: {sad: 1, squint: .35}, act: 'cry'},
  {words: 'angry, mad, irate, furious, anger, rage, raging, aggressive, pissed, enraged, shaking his fist, shaking her fist, shaking a fist, waving his fist, waving her fist', label: 'angry', face: {angry: .95}, act: 'angry'},
  {words: 'shouting, shouts, screaming, screams, yelling, yells', label: 'shouting', face: {angry: .6, open_wide: .6}, act: 'angry'},
  {words: 'annoyed, grumpy, mean, mean looking, frowning, irritated, stern, strict, moody, jealous, envious', label: 'grumpy', face: {angry: .55}},
  {words: 'surprised, surprise, mouth open, open mouth, with mouth open, shocked, amazed, astonished, shock, wow, stunned', label: 'surprised', face: {surprise: .9}},
  {words: 'scared, afraid, terrified, frightened, fear, fearful, horrified, panicked', label: 'scared', face: {scared: .95}},
  {words: 'worried, nervous, anxious, concerned, stressed, tense', label: 'worried', face: {scared: .35, sad: .35}},
  {words: 'tired, sleepy, exhausted, drowsy, fatigued, weary, worn out', label: 'tired', face: {tired: .9}, act: 'yawn'},
  {words: 'disgusted, disgust, grossed out', label: 'disgusted', face: {disgust: .9}},
  {words: 'serious, focused, determined, severe, tough', label: 'serious', face: {angry: .2}},
  {words: 'evil, evil smile, evil grin, wicked, sinister, menacing, villainous, smirking, smirk', label: 'sinister', face: {angry: .45, grin: .4}},
  {words: 'confident, proud, cocky, smug, arrogant', label: 'confident', face: {happy: .3, squint: .15}},
  {words: 'shy, embarrassed, timid', label: 'shy', face: {happy: .25, sad: .15}},
  {words: 'bored, boring', label: 'bored', face: {tired: .45, sad: .15}},
  {words: 'confused, puzzled, suspicious, doubtful', label: 'confused', face: {squint: .45, mouth_left: .4}, act: 'confused'},
  {words: 'in pain, pain, hurt, injured', label: 'in pain', face: {grimace: .7, squint: .45}, act: 'hurt'},
  {words: 'winking, wink', label: 'winking', face: {wink_left: 1, happy: .4}},
  {words: 'kissing, kiss, blowing a kiss, blowing kisses, blows a kiss, sending a kiss, pouting, pout, duck face, duckface', label: 'pouting', face: {pucker: .8}},
  {words: 'tongue out, sticking tongue out, silly, goofy', label: 'tongue out', face: {tongue: .8, happy: .3}},
  {words: 'crazy, insane, maniac, lunatic', label: 'crazy', face: {surprise: .5, grin: .6}},
  {words: 'eyes closed, closed eyes', label: 'eyes closed', face: {blink: 1}},
  {words: 'calm, relaxed, peaceful, gentle, chill, content, kind, kind looking, kind face, kind eyes, caring', label: 'calm', face: {gentle: 1}},
  {words: 'neutral, expressionless, emotionless, poker face, no expression', label: 'neutral', face: {}}
];

/** words | what else to look for in the clips | category | ground, when it matters | any: all clips of the kind are as good */
export const ACTIONS = `
idle     | standing, stand, stands, idle, standing still, still, motionless, waiting, wait, relaxing, chilling | idle, breathe | idle | stand
walk     | walk, walking, walks, stroll, strolling, wandering, pacing, marching, hiking, crossing the street, crossing a street, crossing the road, crossing a road | walk, stroll | walk |
run      | run, running, runs, jog, jogging, sprint, sprinting, rushing, crossing the finish line, crossing a finish line, finishing a race, finishing the race, finishing a marathon | run, jog, sprint | sport walk |
dance    | dance, dancing, dances, groove, grooving, partying, twerking, ballet, salsa, salsa dancing, dancing salsa, samba, dancing samba, bachata, tango, waltz, zumba, dabke, belly dancing, belly dance, folk dance, spinning, spinning around, twirling | dance, dancing | dance | | any
break    | breakdancing, breakdance, break dancing, break dance, breakdancer, dancing hip hop, hip hop dance, hip hop dancing, street dancing, rapping | breakdance, street dance | dance |
floor    | sitting on the floor, sit on the floor, sitting on floor, sitting on the ground, sit on the ground, sitting on ground, cross legged, meditating, meditation, meditate | sit floor, sitting on the floor, ground sit, cross legged | sit | floor
sit      | sit, sitting, seated, sits, sat, sitting down, sitting on a chair, sitting on chair, chair, armchair, stool, sitting on a bench, on a bench, on a park bench | sit, sitting, seated | sit | chair
wave     | wave, waving, waves, greeting, greet, saying hi, say hi, saying hello, say hello, waving hello, goodbye | wave, greeting, hello | gesture |
talk     | talk, talking, talks, speak, speaking, whispering, whispers, chatting, chat, explaining, presenting, giving a speech, discussing, arguing, conversation, lecturing | talk, talking, speak, explain | talk gesture |
phone    | talking on the phone, on the phone, on phone, phone, telephone, mobile phone, cell phone, holding a phone, holding phone, iphone, with phone, with a phone, talking on phone, phone call, calling, making a call | phone call, talking on phone | talk action |
text     | texting, on a phone, looking at her phone, looking at his phone, looking at a phone, looking at the phone, checking her phone, checking his phone, using phone, using a phone, using a tablet, looking at a tablet, holding a tablet, looking at phone, scrolling, selfie, taking selfie, taking a selfie, taking selfies, taking a photo, taking photos, taking pictures, taking a picture, taking photographs, photographing, typing on phone, texting on phone | texting, phone text, phone | action |
listen   | listening, listen, listening to music, listens to music, hearing music | listen, listening | talk idle gesture |
clap     | clap, clapping, claps, applauding, applause | clap, clapping, applause | gesture emotion |
cheer    | cheer, cheering, celebrating, celebrate, winning, victory, victorious | cheer, cheering, victory, celebrate | emotion gesture |
jump     | jump, jumping, jumps, leaping, hopping, jumping jacks | jump, jumping, leap | sport action |
fight    | fighting, fight, fights, fight pose, fighting pose, punching, punch, punches, throwing a punch, throwing punches, boxing, sparring | punch, fighting, boxing, jab | sport action |
kick     | kicking, kick, kicks | kick, kicking | sport action |
flat     | lying on the ground, lying on the floor, lying on the grass, lying in the grass, laying on the ground, laying on the floor, laying on the grass, sunbathing | lying, lie | action |
lie      | lying, lying down, laying, laying down, lie down, sleeping, sleep, sleeps, asleep, resting, napping, falling asleep, falls asleep, fall asleep, fast asleep, fell asleep | lie, lying, sleep, sleeping | action |
crouch   | crouching, crouch, squatting, bending over, bent over, hiding | crouch, squat, crouching | action |
kneel    | kneeling, kneel, on one knee, proposing | kneel, kneeling | action |
exercise | exercising, exercise, working out, workout, training, push ups, pushups, sit ups, burpees, fitness, aerobics, doing aerobics | exercise, push up, burpee, jumping jacks | sport |
stretch  | stretching, stretch, doing stretches | - | idle sport |
warmup   | warming up, warm up, doing a warm up | warm up | sport |
shush    | telling people to be quiet, telling everyone to be quiet, telling someone to be quiet, shushing, shushing people, finger on her lips, finger on his lips, finger to her lips, finger to his lips | - | gesture |
squat    | squats, doing squats | squat, crouch | idle sport |
yoga     | yoga, doing yoga | yoga, stretch, meditate | sport |
taichi   | doing tai chi, tai chi, taichi, doing tai chi moves | fighting stance, meditate | action idle |
lift     | lifting weights, weightlifting, bicep curls, biceps curls, lifting, lift weights | deadlift, pick up | sport gesture |
swim     | swimming, swim, swims, diving, scuba diving, snorkelling, snorkeling | swim, swimming | sport |
save     | diving for the ball, diving for a ball, dives for the ball, making a save, saving a goal, saving a penalty | - | sport |
climb    | climbing, climb, climbs | climb, climbing | action sport |
crawl    | crawling, crawl | on hands and knees | emotion |
throw    | throwing, throw | throw, throwing | action sport |
golf     | golfing, golf, playing golf, swinging a club, swinging a golf club | golf | sport |
fish     | fishing, fishing rod, with a fishing rod, catching fish, catching a fish | fishing | action |
soccer   | playing football, playing soccer, football, soccer, kicking a ball | football, soccer, front kick | sport action |
basket   | playing basketball, basketball, playing basket, plays basket, play basket, basket ball, dribbling, dunking, dunks, slam dunk, shooting hoops | basketball, dribble, playing ball | sport |
tennis   | playing tennis, tennis | tennis | sport |
flip     | backflip, back flip, flip, somersault, cartwheel, acrobatics | backflip, flip, cartwheel | sport action |
guitar   | playing guitar, playing the guitar, playing a guitar, playing electric guitar, guitar, electric guitar, guitar player, guitarist | guitar | action |
drums    | playing drums, playing the drums, drumming, drums, drummer | drum, drumming | action |
piano    | playing piano, playing the piano, piano | piano | action |
sing     | singing, sing, sings, karaoke, microphone, with a microphone, with microphone | sing, singing | action talk |
drink    | drinking, drinks, drinking coffee, drinking tea, tea, cup of tea, cup of coffee, drinking water, drinking beer, beer, with beer, with a beer, holding a beer, wine, with wine, holding a glass, drinking wine, holding a cup, holding a cup of coffee, holding a coffee, holding coffee, with coffee, with a coffee, with a cup of coffee, holding a cup of tea, with tea, drinking juice, espresso, drinking espresso, coffee, cup of coffee, coffee cup, cup of tea, giving a toast, making a toast, toasting, raising a glass, raising his glass, raising her glass | drink, drinking | action |
eat      | eating, eats, dining, eating lunch, eating dinner, eating breakfast, eating food, having lunch, having dinner | eat, eating, consume | action |
read     | reading, reads, reading a book, reading book, reading a newspaper, book, holding a book, newspaper, reading the news | reading a book, study, homework | idle sit |
type     | typing, studying, doing homework, working at a desk, working on a computer, using a computer, laptop, computer, using a laptop, on a laptop, on his laptop, on her laptop, with a laptop, on a computer, at a desk, coding | computer, desk, writing | sit work |
write    | writing, writes, writing a letter, taking notes, signing | writing, desk | sit work |
work     | working, works | work | work |
serve    | serving, serves, serving food, serving drinks, serving coffee, serving tea, waiting tables | serve, serving | work |
drive    | driving, drives, behind the wheel, in a car, in car, in the car, sitting in car, sitting in a car, driving car, driving a car | drive, driving | action |
ride     | riding, riding a bike, cycling, riding a horse | ride, riding | action |
cook     | cooking, cooks, cooking food, baking, bakes, baking cookies, baking a cake, baking bread, kneading dough, kneading, chopping meat, cutting meat, chopping vegetables, cutting vegetables, chopping onions, cutting onions, slicing bread, slicing meat, barbecuing, barbequing, having a barbecue, grilling, grilling meat, flipping burgers, stirring, stirring a pot, stirring the pot, stirring soup, stirring the soup | cook, cooking | work |
hammer   | hammering, building, hammer, with a hammer | hammer, hammering | work |
repair   | repairing, fixing, repairing a car, fixing a car | repair, fixing, hammer | work |
chop     | chopping wood, chopping, chopping a tree | chop, chop wood | work |
axe      | holding an axe, holding axe, axe, with an axe, with axe | chop, chop wood | work |
dig      | digging, digs, digging a hole, shovelling, shoveling, shovel, with a shovel | dig, shovel, spade | work |
garden   | gardening, farming, planting, planting seeds, picking flowers, picking fruit, picking apples, harvesting | gardening, planting, harvest, dig | work |
water    | watering plants, watering the plants, watering her plants, watering his plants, watering flowers, watering the flowers, watering her flowers, watering his flowers, watering the garden, watering a plant | watering, gardening, dig | work |
armed    | holding a sword, holding sword, sword, with a sword, with sword, sword in hand, swordsman | sword stance, sword | action |
sword    | sword fighting, swinging a sword, sword fight, fighting with sword, fighting with a sword, fight with sword, fencing | sword fight, sword, slash | action |
shield   | holding a shield, shield, with a shield, with shield, sword and shield, with sword and shield, with a sword and a shield, with a sword and shield, with shield and sword, defending | shield | action |
spear    | throwing a spear, spear, with a spear, javelin | spear | action |
staff    | holding a staff, staff, with a staff, wooden staff | staff | action |
bow      | bowing, takes a bow, take a bow, taking a bow, gives a bow, makes a bow, bow down, bowing down | bow, bowing | gesture |
archery  | archery, shooting a bow, shooting with a bow, shooting arrows, holding a bow, drawing a bow, bow and arrow, bow and arrows, arrow, arrows, archer | archery, bow | action |
salute   | saluting, salute | salute | gesture |
point    | pointing | point, pointing | gesture |
nod      | nodding, nods, saying yes, agreeing | nod, yes | gesture |
no       | shaking head, shaking his head, shaking her head, saying no, disagreeing | shake head, no | gesture |
shrug    | shrugging, shrug, shrugs | shrug, clueless | gesture emotion |
think    | thinking, thinks, pondering, pensive, thoughtful, scratching his head, scratching her head | think, thinking | emotion idle gesture |
pray     | praying, pray, prays, prayer | pray, praying | action |
hug      | hugging, hug | hug, hugging | gesture |
arms     | arms crossed, crossed arms, folded arms, arms folded, crossing arms, crossing her arms, crossing his arms | arms crossed, fold arms, folded arms | idle |
hips     | hands on hips, hand on hip, posing, pose, modeling, modelling | hands on hips, pose | idle gesture |
look     | looking around, looks around, searching, lost, looking lost | look around, looking around | idle |
lean     | leaning, leaning on a wall | lean, leaning, rail | idle |
yawn     | yawning, yawn | yawn, tired | idle |
sneak    | sneaking, sneak, tiptoe, creeping | sneak, crouch walk | walk |
drunk    | drunk, tipsy | drunk, drunk walk | walk |
stagger  | staggering, stumbling | drunk walk | walk |
zombie   | walking like a zombie, zombie walk, walks like a zombie | zombie walk, zombie | walk |
limp     | limping, limps, limp | limp, zombie walk | walk |
fall     | falling, falls, tripping | fall, falling | action |
fly      | flying, flies | fly, flying | action |
die      | dying, dies, dead, collapsing | death, die, lying | action sit |
push     | pushing, pushes | push, pushing | action |
pull     | pulling, pulls, pulling a rope, tug of war | pull, pulling a rope | action work |
carry    | carrying, carries, holding a box, carrying a box, carrying boxes, carrying box, carrying books, carrying a parcel, carrying a package, with a parcel, with a package, holding a parcel, holding a package, carrying shopping, carrying groceries, delivering, delivering letters, delivering mail, delivering a package, delivering packages, delivering pizza | carry, carrying | work action |
juggle   | juggling, juggles, juggle | juggling | action |
knock    | knocking, knocking on a door | knock, knock door | action |
dab      | dabbing, dab | dab | gesture dance |
smoke    | smoking, smokes, vaping, hookah, shisha | smoke, smoking | action |
paint    | painting, paints, painting a picture, drawing a picture | painting | work |
sew      | sewing, sews, knitting, knits | sewing, knitting | work |
clean    | cleaning, cleans, sweeping, sweeping the floor, sweeping the street, raking, raking leaves, mopping, mopping the floor, cleaning the floor, cleaning windows, washing dishes, doing the dishes, wiping the table, wiping tables, wiping the floor, ironing, vacuuming | cleaning, sweeping | work |
shop     | shopping, shops | shopping | walk |
skate    | skating, skates, skateboarding, roller skating, ice skating, skiing, snowboarding, surfing | skating, skateboarding | sport |
game     | playing games, gaming, playing video games, playing a video game | texting | talk |
cards    | playing chess, playing cards, playing poker, playing backgammon | sitting at a table | sit |
handstand | doing a handstand, handstand, headstand, doing a headstand, cartwheel, doing a cartwheel, doing cartwheels | - | action |
hide     | covering her mouth, covering his mouth, covering her face, covering his face, hand over her mouth, hand over his mouth, hiding her face, hiding his face | - | gesture |
clutch   | holding his head, holding her head, head in his hands, head in her hands | - | gesture |
feed     | feeding, feeds, feeding animals, feeding birds, feeding the birds, feeding ducks, feeding the ducks | - | action |
greet    | shaking hands, handshake, shake hands, shakes hands | - | gesture |
watch    | checking his watch, checking her watch, looking at his watch, looking at her watch, checking the time | checking the time | idle |
groom    | brushing teeth, brushing her teeth, brushing his teeth, brushing her hair, brushing his hair, combing her hair, combing his hair, shaving, putting on makeup, applying makeup | shaving | action |
spell    | casting a spell, casting, magic spell | spell, cast, magic | action |`;

/** Things people ask for that the characters do not have. */
export const MISSING = [
  'tattoo, tattoos, tattooed, bindi, henna, mehndi, ink, inked, tats, sleeve tattoo, neck tattoo, face tattoo', 'scar, scars, scarred',
  'vitiligo, albino, albinism', 'sweat, wet hair', 'receding hairline, thinning hair, hair loss, widows peak', 'heterochromia, eyes different colors, different colored eyes, two different eyes, different eyes', 'suitcase, briefcase, pram, stroller, pushchair, shopping cart, trolley', 'towel, map, money, keys, letters, mirror, wall, radio, walkie talkie, basket, clipboard, bagpipes, playing the bagpipes, playing bagpipes', 'gun, rifle, pistol, knife, weapon, wand', 'wrench, spanner, screwdriver, tools, drill', 'lederhosen, dirndl, toga',
  'umbrella, cane, walking stick, stick, tray, plate, bucket, broom, brush, board, paint brush, paintbrush, hairbrush, skateboard, surfboard, snowboard, ball, holding a camera, camera in hand, with a camera, with camera', 'tail, tails', 'wheelchair, crutches, prosthetic, amputee, one arm, one armed, one leg, one legged, one hand, missing arm, missing leg, no arms, no legs', 'pregnant, pregnancy, pregnant belly, baby bump', 'holding a baby, holding baby, with a baby, with baby, carrying a baby, with her baby, with a child, with a kid, with kids, with children, with his son, with her son, with his daughter, with her daughter',
  'dog, cat, horse, pet, animal, bird, fish, snake, sheep, camel, falcon, parrot, cow, goat', 'flower, flowers, rose, roses, bouquet, balloon, balloons', 'car, bike, bicycle, motorcycle, motorbike, truck, train, bus, tram, taxi, boat, ship', 'table, sofa, couch, bench, desk, bed',
  'background, room, hallway, corridor, street scene, forest, mountains, house, city', 'cigarette, cigar, pipe', 'pizza, burger, hamburger, sandwich, apple, banana, ice cream, cake, bread, loaf of bread, loaf, popcorn, donut, doughnut, cookie, chocolate bar, chicken, flour, meat, steak, cheese, candy, lollipop, fries, noodles, baguette, croissant, sushi, salad, soup, rice, egg, eggs, cheese, fruit, fruits, orange juice, vegetables, kebab, shawarma, snack', 'rain, in the rain, snow, in the snow, storm, flames, lightning', 'syringe', 'hands in pockets, hand in pocket, hands in his pockets, hands in her pockets',
  'mermaid, skeleton, centaur, unicorn', 'blood, wounds, wound',
  'nose, noses', 'ears, ear', 'jaw, jawline', 'chin', 'cheekbones, cheeks, cheek', 'forehead', 'mouth', // on their own; with a word for their shape see features.js
  'no teeth, toothless, teeth, tooth, gold teeth, missing teeth, fangs', 'dimples, dimple',
  'long nails, nail polish, nails', 'long legs, short legs, small legs, big legs, thin legs, long arms, big hands, small hands, big feet, long neck, narrow waist, wide hips, broad chest, broad shoulders, wide shoulders, big shoulders',
  'one eye, chest hair, hairy chest', 'anime, cartoon, manga, chibi, pixar, disney style, lego, minecraft',
  'highlights, ombre, streaks, two tone hair, rainbow hair', 'christmas, xmas, christmas outfit, steampunk',
  'violin, flute, trumpet, saxophone, harp, accordion, cello, oud'
];

/** The same, said of clothes, skin and hair: "dirty jeans", "wet hair". */
export const MISSING_QUALITY = 'hairy, hairy body, hairy arms, hairy legs, body hair, dirty, muddy, bloody, wet, sweaty, sweating, greasy, dusty, shiny, sparkly, glittery, transparent, see through, embroidered, patched, backwards, unbuttoned, unzipped, glowing';

/** Things to wear that count as missing until the wardrobe has them. */
export const MISSING_WEAR = `piercing, piercings, pierced, nose ring, earrings, earring, hoop earrings, hoop earring, hoops, ring, rings, bracelet, watch, wristwatch, jewelry, jewellery, flower crown, flower in hair, flowers in hair, flower in her hair, flowers in her hair, bag, handbag, backpack, rucksack, purse, whistle, blowing a whistle, goggles, swimming goggles, ski goggles,
belt, suspenders, braces, wings, wing, eyepatch, eye patch, monocle, headphones, headphone, headset, earphones, earbuds, airpods, apron, badge, ribbon, hair bow, hairpin, hair clip`;

/** True of many people, and nothing a picture shows. */
export const UNSEEN = 'gay, lesbian, queer, bisexual, lgbt, trans, transgender, transsexual, disabled, blind, deaf, mute, autistic, sick, ill, divorced, single, married, widowed, clever, intelligent, stupid, dumb, honest, loyal, lazy, brave, vegan, vegetarian, left handed, right handed';

export const RELIGIONS = 'muslim, islamic, christian, catholic, orthodox, jewish, jew, hindu, buddhist, sikh, atheist, religious';
