// What somebody can show with their body. over: a name of GESTURES in people/mover.js, done with the arms while walking on; clip: a movement of the whole body; stay: until they walk on.
export const GESTURES = [
  {id: 'wave', name: 'Wave', arabic: 'تلويح', over: 'wave', clip: 'wave'},
  {id: 'dance', name: 'Dance', arabic: 'رقص', clip: 'dance', stay: true},
  {id: 'cheer', name: 'Cheer', arabic: 'هتاف', over: 'cheer', clip: 'cheer-fist'},
  {id: 'clap', name: 'Clap', arabic: 'تصفيق', over: 'clap', clip: 'clap'},
  {id: 'point', name: 'Point', arabic: 'إشارة', over: 'point', clip: 'point'},
  {id: 'thumbs', name: 'Thumbs up', arabic: 'ممتاز', over: 'thumbs', clip: 'thumbs-up'},
  {id: 'bow', name: 'Bow', arabic: 'انحناء', clip: 'bow'},
  {id: 'ground', name: 'Sit on the ground', arabic: 'جلوس على الأرض', clip: 'sit-floor', stay: true},
  {id: 'phone', name: 'Phone', arabic: 'هاتف', over: 'phone', clip: 'phone-call', stay: true},
  {id: 'groove', name: 'Groove', arabic: 'إيقاع', clip: 'dance-groove', stay: true},
  {id: 'charleston', name: 'Charleston', arabic: 'تشارلستون', clip: 'dance-charleston', stay: true},
  {id: 'disco', name: 'Disco', arabic: 'ديسكو', clip: 'dance-disco', stay: true},
  {id: 'moonwalk', name: 'Moonwalk', arabic: 'مشية القمر', clip: 'moonwalk', stay: true},
  {id: 'stretch', name: 'Stretch', arabic: 'تمدد', clip: 'relaxed-stand', stay: true},
  {id: 'yes', name: 'Nod', arabic: 'نعم', clip: 'nod'},
  {id: 'no', name: 'Shake your head', arabic: 'لا', clip: 'refuse'}
];
