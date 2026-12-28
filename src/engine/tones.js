// Named skin tones from very light to very dark, evenly spaced in lightness and made with
// real melanin and blood levels (src/lib/hueman.js). No three.js here, so any module can use it.
export const SKIN_TONES = [
  {name: 'Porcelain', color: '#eeceb7'},
  {name: 'Fair', color: '#e4bda7'},
  {name: 'Light', color: '#d8ac94'},
  {name: 'Light beige', color: '#ca9d82'},
  {name: 'Beige', color: '#bb8e72'},
  {name: 'Olive', color: '#a88162'},
  {name: 'Tan', color: '#9a7154'},
  {name: 'Golden brown', color: '#8a6347'},
  {name: 'Brown', color: '#79573f'},
  {name: 'Deep brown', color: '#674a35'},
  {name: 'Dark brown', color: '#583f2c'},
  {name: 'Ebony', color: '#473221'}
];

/** How lined a skin is at some age when nobody says so: 0 .. 1. */
export const linesAt = age => Math.min(1, Math.max(0, (age - 24) / 52));
