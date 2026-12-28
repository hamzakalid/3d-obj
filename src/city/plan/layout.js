// The city as somebody would draw it on squared paper; plan.js makes everything else out of it.
// Numbers are metres: x to the east, z to the south. The whole town is then bent a little, see bend().

/** half: from the middle of the street to the kerb (or, without cars, to the houses). walk: width of the pavement. lanes: each way. */
export const KINDS = {
  avenue: {half: 9.4, walk: 5.5, lanes: 2, lane: 3.3, median: 3, parking: 0, speed: 13},
  street: {half: 5.7, walk: 3.6, lanes: 1, lane: 3.3, median: 0, parking: 2.3, speed: 10},
  local: {half: 3.3, walk: 2.6, lanes: 1, lane: 3.1, median: 0, parking: 0, speed: 7},
  walk: {half: 5, walk: 0, lanes: 0}, // for people only, lined with shops and tables
  souk: {half: 3.4, walk: 0, lanes: 0}, // covered market lane
  alley: {half: 2, walk: 0, lanes: 0}
};

/** Streets: kind, English name, Arabic name, the points they run through. A crossing is wherever two of them share a point. */
export const STREETS = [
  ['avenue', 'Corniche', 'الكورنيش', [[-400, 290], [-295, 290], [-190, 290], [-95, 290], [0, 290], [130, 290], [260, 290], [390, 290]]],
  ['avenue', 'Palm Avenue', 'شارع النخيل', [[0, -330], [0, -210], [0, -90], [0, 20], [0, 130], [0, 210], [0, 290]]],
  ['street', 'Harbour Road', 'طريق الميناء', [[-400, -330], [-400, -210], [-400, -90], [-400, -25], [-400, 45], [-400, 130], [-400, 214], [-400, 290]]],
  ['street', 'North Road', 'طريق الشمال', [[-400, -330], [-295, -330], [-190, -330], [0, -330], [130, -330], [260, -330], [390, -330]]],
  ['street', 'Hill Road', 'طريق التل', [[390, -330], [390, -210], [390, -90], [390, 20], [390, 130], [390, 210], [390, 290]]],
  ['street', 'Old Wall Road', 'طريق السور القديم', [[-190, -330], [-190, -210], [-190, -90], [-190, -30], [-190, 20], [-190, 85], [-190, 130], [-190, 290]]],
  ['street', 'Museum Street', 'شارع المتحف', [[-400, -90], [-345, -90], [-295, -90], [-250, -90], [-190, -90], [-95, -90], [0, -90], [130, -90], [260, -90], [390, -90]]],
  ['street', 'Bakers Street', 'شارع الخبازين', [[-400, 130], [-330, 130], [-265, 130], [-190, 130], [-95, 130], [0, 130], [130, 130], [260, 130], [390, 130]]],
  ['street', 'Bank Street', 'شارع البنوك', [[0, 20], [130, 20], [260, 20], [390, 20]]],
  ['street', 'Lake Street', 'شارع البحيرة', [[0, -210], [130, -210], [260, -210], [390, -210]]],
  ['street', 'First Street', 'الشارع الأول', [[130, -330], [130, -210], [130, -90], [130, 20], [130, 130], [130, 210], [130, 290]]],
  ['street', 'Second Street', 'الشارع الثاني', [[260, -330], [260, -210], [260, -90], [260, 20], [260, 130], [260, 210], [260, 290]]],
  ['local', 'Jasmine Lane', 'زقاق الياسمين', [[0, 210], [130, 210], [260, 210], [390, 210]]],
  ['local', 'Fig Lane', 'زقاق التين', [[-400, -210], [-295, -210], [-190, -210]]],
  ['local', 'Almond Lane', 'زقاق اللوز', [[-295, -330], [-295, -210], [-295, -90]]],
  ['local', 'Fishers Lane', 'زقاق الصيادين', [[-265, 130], [-282, 210], [-295, 290]]],

  ['walk', 'Fountain Square', 'ساحة النافورة', [[-134, -18], [-95, -18], [-56, -18], [-56, 20], [-56, 58], [-95, 58], [-134, 58], [-134, 20], [-134, -18]]],
  ['walk', 'Park Passage', 'ممر الحديقة', [[-95, -90], [-95, -18]]],
  ['walk', 'Cafe Street', 'شارع المقاهي', [[-190, 20], [-134, 20]]],
  ['walk', 'Cafe Street', 'شارع المقاهي', [[-56, 20], [0, 20]]],
  ['walk', 'Sea Walk', 'ممشى البحر', [[-95, 58], [-95, 130], [-95, 290]]],

  ['souk', 'Old Market', 'السوق القديم', [[-190, 20], [-235, 33], [-290, 28], [-336, 34], [-400, 45]]],
  ['alley', 'Potters Alley', 'زقاق الفخارين', [[-345, -90], [-340, -32], [-336, 34], [-345, 86], [-330, 130]]],
  ['alley', 'Mosque Alley', 'زقاق المسجد', [[-250, -90], [-235, -27], [-235, 33], [-237, 84]]],
  ['alley', 'Dyers Alley', 'زقاق الصباغين', [[-400, -25], [-340, -32], [-285, -38], [-235, -27], [-190, -30]]],
  ['alley', 'Lamp Alley', 'زقاق المصابيح', [[-285, -38], [-290, 28], [-281, 92], [-265, 130]]],
  ['alley', 'Net Alley', 'زقاق الشباك', [[-400, 214], [-345, 206], [-282, 210]]],
  ['alley', 'Weavers Alley', 'زقاق النساجين', [[-345, 86], [-281, 92], [-237, 84], [-190, 85]]]
];

/**
 * What stands on the blocks, by a point that lies in them. The first one that fits counts; `towers` and the like say which houses, see parcels.js.
 * floors: from, to.
 */
export const QUARTERS = [
  {at: [-95, 20], use: 'square'},
  {at: [-95, -210], use: 'park'},
  {at: [-262, 0], use: 'market'},
  {at: [-312, 0], use: 'mosque'},
  {at: [65, -35], use: 'museum', name: 'City Museum', arabic: 'متحف المدينة'},
  {at: [195, -35], use: 'towers', floors: [14, 34], landmark: 'sky-tower'},
  {at: [65, -150], use: 'towers', floors: [9, 20]},
  {at: [195, -150], use: 'towers', floors: [12, 28]},
  {at: [65, 75], use: 'towers', floors: [8, 18]},
  {at: [195, 75], use: 'towers', floors: [10, 24]},
  {at: [325, -35], use: 'offices', floors: [5, 9]},
  {at: [325, -150], use: 'sports'},
  {at: [325, 75], use: 'flats', floors: [5, 8]},
  {at: [65, -270], use: 'flats', floors: [5, 7]},
  {at: [195, -270], use: 'houses', floors: [2, 3]},
  {at: [325, -270], use: 'houses', floors: [2, 3]},
  {at: [-347, -270], use: 'houses', floors: [2, 2]},
  {at: [-242, -270], use: 'houses', floors: [2, 3]},
  {at: [-347, -150], use: 'houses', floors: [2, 3]},
  {at: [-242, -150], use: 'flats', floors: [4, 6]},
  {within: [-400, -90, -190, 130], use: 'old', floors: [2, 3]},
  {within: [-400, 130, -190, 290], use: 'terrace', floors: [3, 5]},
  {within: [-190, -90, 0, 130], use: 'centre', floors: [4, 6]},
  {within: [-190, 130, 0, 290], use: 'centre', floors: [4, 6]},
  {within: [0, 130, 390, 210], use: 'flats', floors: [5, 8]},
  {within: [0, 210, 390, 290], use: 'seafront', floors: [6, 11]}
];

/** The coast, bent like everything else. Its south side is the beach. */
export const COAST = [
  [-470, -300], [-455, -355], [-400, -385], [-320, -378], [-230, -392], [-130, -380], [-30, -396], [70, -385], [170, -398], [270, -388], [360, -396], [430, -370],
  [458, -310], [450, -220], [466, -130], [455, -40], [468, 60], [455, 150], [470, 240], [462, 320], [425, 362], [340, 378], [240, 384], [140, 376], [40, 383], [-60, 378],
  [-160, 384], [-260, 376], [-350, 370], [-420, 352], [-446, 310], [-446, 240], [-446, 120], [-446, 0], [-446, -120], [-452, -220]
];

export const PARK = {
  lake: [[-150, -262], [-118, -276], [-82, -270], [-52, -252], [-46, -224], [-66, -202], [-96, -196], [-122, -206], [-146, -226]],
  /** Paths, as wide as said. Their ends at the edge of the park are its gates. */
  paths: [
    {half: 2.2, line: [[-176, -316], [-164, -270], [-160, -226], [-138, -196], [-98, -182], [-56, -188], [-32, -216], [-34, -258], [-60, -286], [-112, -294], [-150, -282], [-164, -270]]},
    {half: 2.6, line: [[-95, -104], [-97, -140], [-98, -182]]},
    {half: 1.8, line: [[-14, -104], [-40, -140], [-56, -188]]},
    {half: 1.8, line: [[-176, -104], [-160, -150], [-138, -196]]},
    {half: 1.8, line: [[-14, -316], [-44, -300], [-60, -286]]},
    {half: 1.5, line: [[-160, -150], [-97, -140], [-40, -140]]}
  ],
  mounds: [{at: [-148, -128], reach: 26, high: 3.2}, {at: [-24, -172], reach: 22, high: 2.6}, {at: [-20, -286], reach: 18, high: 2.2}]
};

/** A path along the wild side of the coast, from the harbour round to the big wheel. */
export const COAST_PATH = [
  [-424, -190], [-428, -262], [-420, -338], [-376, -360], [-300, -356], [-215, -364], [-120, -358], [-30, -368], [70, -360], [165, -370], [262, -363], [350, -368],
  [412, -346], [430, -290], [426, -210], [438, -128], [430, -40], [440, 58], [430, 150], [440, 236], [428, 300]
];

/** Things to find. at: where one stands, look: what to look at from there. */
export const PLACES = [
  {id: 'fountain', name: 'Fountain Square', arabic: 'ساحة النافورة', at: [-95, 44], look: [-95, 20]},
  {id: 'market', name: 'Old Market', arabic: 'السوق القديم', at: [-247, 18.7], look: [-272, 12]},
  {id: 'mosque', name: 'Old Mosque', arabic: 'المسجد القديم', at: [-313, 31], look: [-313, 0]},
  {id: 'lighthouse', name: 'Lighthouse', arabic: 'المنارة', at: [-506, 352], look: [-524, 366]},
  {id: 'harbour', name: 'Harbour', arabic: 'الميناء', at: [-436, 60], look: [-480, 60]},
  {id: 'lake', name: 'Park Lake', arabic: 'بحيرة الحديقة', at: [-98, -186], look: [-96, -235]},
  {id: 'museum', name: 'City Museum', arabic: 'متحف المدينة', at: [65, -76], look: [65, -40]},
  {id: 'sky', name: 'Sky Tower', arabic: 'برج السماء', at: [195, -76], look: [195, -36]},
  {id: 'wheel', name: 'Big Wheel', arabic: 'العجلة الكبيرة', at: [352, 318], look: [385, 330]},
  {id: 'pier', name: 'Long Pier', arabic: 'الرصيف الطويل', at: [195, 446], look: [195, 470]},
  {id: 'beach', name: 'White Beach', arabic: 'الشاطئ الأبيض', at: [40, 352], look: [40, 400]},
  {id: 'pitch', name: 'Hill Pitch', arabic: 'ملعب التل', at: [282, -112], look: [325, -150]}
];

/** Straight things that reach out over the water: from, to, half their width. */
export const PIERS = [
  {id: 'pier', from: [195, 330], to: [195, 462], half: 4, wood: true},
  {id: 'mole', from: [-440, 318], to: [-520, 364], half: 5},
  {id: 'dock-a', from: [-444, -40], to: [-512, -40], half: 1.6, wood: true},
  {id: 'dock-b', from: [-444, 20], to: [-520, 20], half: 1.6, wood: true},
  {id: 'dock-c', from: [-444, 80], to: [-520, 80], half: 1.6, wood: true},
  {id: 'dock-d', from: [-444, 140], to: [-512, 140], half: 1.6, wood: true}
];

/** Gentle hills under streets and houses alike. */
export const HILLS = [{at: [-292, 18], flat: 30, reach: 118, high: 5}, {at: [330, -290], flat: 20, reach: 175, high: 7.5}];

export const SEA = -1.7; // height of the water
/** Nothing in a town is quite straight. */
export const bend = ([x, z]) => [
  x + 11 * Math.sin(z / 150 + .6) + 5 * Math.sin(x / 120 + z / 95),
  z + 9 * Math.sin(x / 165 - .4) + 4 * Math.sin(z / 105 - x / 140 + 1)
];
