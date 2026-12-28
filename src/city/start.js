// The first thing the page loads: the city, or with #boss the admin's page about its boss, which needs none of it.
const alone = () => location.hash === '#boss', was = alone();
addEventListener('hashchange', () => { if (alone() !== was) location.reload(); });
if (was) import('./agent/page.js').then(m => m.bossPage()); else import('./main.js');
