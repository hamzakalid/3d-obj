// Colours offered in the panel.
const list = o => Object.entries(o).map(([name, color]) => ({name, color}));

export const HAIR = list({
  Black: '#15110f', 'Dark brown': '#2e1f17', Brown: '#4f3524', Chestnut: '#6d3a22', Auburn: '#7c2f1b', Ginger: '#b4552a',
  'Dark blond': '#8f6d43', Blond: '#c39a5f', 'Light blond': '#e0c48f', Grey: '#8d8b88', White: '#e6e3de',
  Red: '#a81f2c', Pink: '#d77a9f', Purple: '#6a3f8f', Blue: '#2f5fa8', Green: '#3d7a55'
});
export const EYES = [
  ['Brown', '#5a3820', 'brown'], ['Hazel', '#8a6a36', 'hazel'], ['Amber', '#b57a2a', 'amber'],
  ['Green', '#5f8757', 'green'], ['Blue', '#5b8db8', 'blue'], ['Grey', '#8b98a0', 'grey']
].map(([name, color, value]) => ({name, color, value}));
export const LIPS = list({
  Rose: '#b5566a', Coral: '#d2604f', Red: '#b3202a', Wine: '#6f1c2f', Berry: '#8d2b5b', Nude: '#b07a63', Brown: '#6e4030', Black: '#231a1c'
});
export const SHADOW = list({
  Smoke: '#3d3a3f', Brown: '#6b4632', Bronze: '#a06c3a', Gold: '#c79a45', Rose: '#b8707c', Plum: '#5f3358', Blue: '#33588f', Green: '#3b6e58'
});
export const CLOTH = list({
  White: '#f2f1ee', Black: '#1b1b1e', Grey: '#85888c', Navy: '#1f2f4d', Blue: '#2f66a8', Teal: '#1f7a78', Green: '#3f7a48', Olive: '#6b6b3c',
  Yellow: '#e0b43a', Orange: '#d5712e', Red: '#b3202a', Wine: '#6b1f2e', Pink: '#d98aa5', Purple: '#6b4a92', Brown: '#6a4630', Beige: '#cdb692'
});
export const EXPRESSIONS = [
  [null, 'Neutral'], ['gentle', 'Calm'], ['happy', 'Happy'], ['grin', 'Grinning'], ['sad', 'Sad'], ['angry', 'Angry'], ['surprise', 'Surprised'], ['scared', 'Scared'],
  ['disgust', 'Disgusted'], ['tired', 'Tired'], ['grimace', 'Grimacing'], ['squint', 'Squinting'], ['pucker', 'Kissing'], ['snarl', 'Snarling'],
  ['blink', 'Eyes closed'], ['wink_left', 'Winking'], ['mouth_right', 'Wry'], ['blow', 'Puffed cheeks'], ['tongue', 'Tongue out']
];
