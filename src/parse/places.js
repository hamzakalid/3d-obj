// Where people say someone is from, as weights over the four groups Google's face model
// knows. Most of the world lies between those groups, so many regions are blends and
// marked `approx`. `tone` is the mean and spread of natural skin tones there (see colors.js).
const REGIONS = {
  asian: {mix: {asian: 1}},
  east_asian: {mix: {asian: 1}, tone: [2.5, 1]},
  southeast_asian: {mix: {asian: .9, black: .1}, tone: [4.1, 1.2], approx: true},
  central_asian: {mix: {asian: .55, middle_eastern: .25, white: .2}, tone: [2.9, 1], approx: true},
  south_asian: {mix: {middle_eastern: .5, asian: .35, black: .15}, tone: [5, 1.5], approx: true},
  middle_eastern: {mix: {middle_eastern: 1}, tone: [3.4, 1.2]},
  gulf: {mix: {middle_eastern: 1}, tone: [4, 1.3]},
  west_asian: {mix: {middle_eastern: .7, white: .3}, tone: [2.8, 1], approx: true},
  north_african: {mix: {middle_eastern: .85, black: .15}, tone: [4.2, 1.3], approx: true},
  sudanese: {mix: {black: .7, middle_eastern: .3}, tone: [6.8, 1.1], approx: true},
  horn_african: {mix: {black: .75, middle_eastern: .25}, tone: [6.7, 1.1], approx: true},
  african: {mix: {black: 1}, tone: [7.2, 1.2], loose: true},
  sub_saharan: {mix: {black: 1}, tone: [7.4, 1.1]},
  european: {mix: {white: 1}, tone: [1.4, .9], loose: true},
  north_european: {mix: {white: 1}, tone: [1, .7]},
  south_european: {mix: {white: .85, middle_eastern: .15}, tone: [2.5, 1], approx: true},
  latin: {mix: {white: .45, asian: .25, middle_eastern: .15, black: .15}, tone: [4, 1.6], approx: true},
  andean: {mix: {asian: .6, middle_eastern: .25, white: .15}, tone: [4.7, 1.1], approx: true},
  native_american: {mix: {asian: .65, middle_eastern: .2, white: .15}, tone: [4.5, 1.1], approx: true},
  caribbean: {mix: {black: .85, white: .15}, tone: [6.7, 1.5], approx: true},
  pacific: {mix: {asian: .6, black: .4}, tone: [5.3, 1.1], approx: true},
  aboriginal: {mix: {black: .7, asian: .15, white: .15}, tone: [6.9, 1.1], approx: true},
  brown: {mix: {middle_eastern: .5, asian: .35, black: .15}, tone: [5.3, .7], approx: true},
  // Countries whose people come from everywhere: one origin is drawn for each person.
  american: {draw: {north_european: 58, sub_saharan: 14, latin: 18, east_asian: 5, south_asian: 3, middle_eastern: 2}},
  british: {draw: {north_european: 80, south_asian: 10, sub_saharan: 6, east_asian: 2, middle_eastern: 2}},
  french: {draw: {european: 78, north_african: 12, sub_saharan: 8, east_asian: 2}},
  brazilian: {draw: {latin: 60, south_european: 25, sub_saharan: 13, east_asian: 2}},
  south_african: {draw: {sub_saharan: 81, european: 8, latin: 8, south_asian: 3}},
  singaporean: {draw: {east_asian: 74, southeast_asian: 16, south_asian: 10}},
  malaysian: {draw: {southeast_asian: 68, east_asian: 24, south_asian: 8}}
};

// "Label|other words" per region. Country names, peoples and nationalities.
const NAMES = {
  asian: 'Asian|asia|asiatic|orient',
  east_asian: 'East Asian|east asia|far east; Chinese|china|han chinese; Japanese|japan; Korean|korea|south korea|south korean|north korea|north korean; Taiwanese|taiwan; Hong Kong|hongkong; Mongolian|mongolia|mongol',
  southeast_asian: 'Southeast Asian|southeast asia|south east asia|south east asian; Thai|thailand; Vietnamese|vietnam; Filipino|philippines|filipina|pinoy|pinay|philippine; Indonesian|indonesia|javanese|balinese; Cambodian|cambodia|khmer; Laotian|laos|lao; Burmese|burma|myanmar; Bruneian|brunei; Timorese|timor',
  central_asian: 'Central Asian|central asia; Kazakh|kazakhstan|kazakhstani; Uzbek|uzbekistan; Kyrgyz|kyrgyzstan; Turkmen|turkmenistan; Tajik|tajikistan; Uyghur|uighur|xinjiang; Afghan|afghanistan|afghani|pashtun|hazara; Tibetan|tibet; Tatar',
  south_asian: 'South Asian|south asia|desi; Indian|india|hindustani; Pakistani|pakistan|punjabi|punjab; Bangladeshi|bangladesh|bengali; Sri Lankan|sri lanka|srilanka|srilankan|sinhalese|tamil; Nepali|nepal|nepalese; Bhutanese|bhutan; Maldivian|maldives; Kashmiri|kashmir',
  middle_eastern: 'Middle Eastern|middle east|mideast|mid east|near east; Arab|arabic|arabian|arabia; Jordanian|jordan; Palestinian|palestine; Iraqi|iraq|mesopotamian; Kurdish|kurd|kurdistan; Iranian|iran|persian|persia; Bedouin|badawi',
  gulf: 'Khaleeji|khaliji|gulf arab|gulf; Saudi|saudi arabia|saudi arabian|ksa; Emirati|emirates|uae|united arab emirates|dubai|abu dhabi; Qatari|qatar; Kuwaiti|kuwait; Bahraini|bahrain; Omani|oman; Yemeni|yemen',
  west_asian: 'Levantine|levant; Turkish|turkey|turk|turkiye; Syrian|syria; Lebanese|lebanon; Armenian|armenia; Azerbaijani|azerbaijan|azeri; Georgian|georgia; Israeli|israel; Cypriot|cyprus; Chechen|chechnya|circassian',
  north_african: 'North African|north africa; Egyptian|egypt; Moroccan|morocco|maroc; Algerian|algeria; Tunisian|tunisia; Libyan|libya; Berber|amazigh; Maghrebi|maghreb',
  sudanese: 'Sudanese|sudan|nubian|nubia; Mauritanian|mauritania; Chadian|chad',
  horn_african: 'East African|east africa; Ethiopian|ethiopia|habesha|amhara|oromo; Somali|somalia; Eritrean|eritrea; Djiboutian|djibouti; Malagasy|madagascar',
  african: 'African|africa',
  sub_saharan: 'Sub Saharan|subsaharan|sub saharan african; West African|west africa; Central African|central africa; Nigerian|nigeria|yoruba|igbo|hausa; Ghanaian|ghana|ghanian; Senegalese|senegal; Malian|mali; Ivorian|ivory coast|cote d ivoire; Cameroonian|cameroon; Congolese|congo|drc; Kenyan|kenya|maasai|masai; Tanzanian|tanzania; Ugandan|uganda; Rwandan|rwanda; Burundian|burundi; Zambian|zambia; Zimbabwean|zimbabwe; Angolan|angola; Mozambican|mozambique; Botswanan|botswana; Namibian|namibia; Malawian|malawi; Gambian|gambia; Guinean|guinea; Liberian|liberia; Sierra Leonean|sierra leone; Togolese|togo; Beninese|benin; Burkinabe|burkina faso; Gabonese|gabon; South Sudanese|south sudan; Zulu|xhosa; Cape Verdean|cape verde; African American|afro american|african americans|afroamerican; Black British; Afro Caribbean',
  european: 'European|europe|caucasian; Polish|poland; Czech|czechia|czech republic; Slovak|slovakia; Hungarian|hungary; Austrian|austria; Swiss|switzerland; German|germany; Belgian|belgium; Romanian|romania|moldovan|moldova; Bulgarian|bulgaria; Serbian|serbia; Croatian|croatia; Slovenian|slovenia; Bosnian|bosnia; Albanian|albania|kosovo|kosovar; Macedonian|macedonia; Montenegrin|montenegro; Luxembourgish|luxembourg; East European|eastern european|eastern europe|slavic|slav',
  north_european: 'Northern European|northern europe|nordic|scandinavian|scandinavia; Swedish|sweden|swede; Norwegian|norway; Danish|denmark|dane; Finnish|finland|finn; Icelandic|iceland; Dutch|netherlands|holland; Irish|ireland|celtic; Scottish|scotland|scot; Welsh|wales; English; Estonian|estonia; Latvian|latvia; Lithuanian|lithuania; Russian|russia; Ukrainian|ukraine; Belarusian|belarus; Anglo Saxon',
  south_european: 'Southern European|southern europe|mediterranean; Italian|italy|sicilian; Spanish|spain|spaniard|catalan|basque; Portuguese|portugal; Greek|greece; Maltese|malta',
  latin: 'Latin American|latin america|latino|latina|latinx|latin|hispanic|south american|south america|central american|central america; Mexican|mexico|chicano|chicana; Colombian|colombia|columbian; Venezuelan|venezuela; Argentinian|argentina|argentine; Chilean|chile; Uruguayan|uruguay; Paraguayan|paraguay; Cuban|cuba; Puerto Rican|puerto rico; Dominican|dominican republic; Costa Rican|costa rica; Panamanian|panama; Honduran|honduras; Salvadoran|el salvador|salvadorian; Nicaraguan|nicaragua',
  andean: 'Peruvian|peru|andean|inca|quechua; Bolivian|bolivia|aymara; Ecuadorian|ecuador; Guatemalan|guatemala|mayan|maya|aztec',
  native_american: 'Native American|native americans|american indian|first nations|cherokee|navajo|apache|sioux; Inuit|greenlandic|greenland',
  caribbean: 'Caribbean|carribean|west indian; Jamaican|jamaica; Haitian|haiti; Trinidadian|trinidad; Barbadian|barbados|bajan; Bahamian|bahamas',
  pacific: 'Pacific Islander|pacific island|polynesian|polynesia; Hawaiian|hawaii; Samoan|samoa; Maori; Tongan|tonga; Fijian|fiji|melanesian; Papuan|papua|papua new guinea|new guinean; Micronesian|tahitian|tahiti',
  aboriginal: 'Aboriginal|aboriginal australian|aborigine|indigenous australian',
  american: 'American|america|usa|united states|north american|north america|us american; Canadian|canada; Australian|australia|aussie; New Zealander|new zealand',
  british: 'British|britain|uk|united kingdom|great britain|england|london',
  french: 'French|france|parisian|paris', brazilian: 'Brazilian|brazil|brasil',
  south_african: 'South African|south africa', singaporean: 'Singaporean|singapore', malaysian: 'Malaysian|malaysia'
};

/** [{label, words, region}] */
export const PLACES = Object.entries(NAMES).flatMap(([region, line]) => line.split('; ').map(entry => {
  const [label, ...words] = entry.split('|');
  return {label, region, words: [label.toLowerCase(), ...words]};
}));

/** The mix of groups for a region, drawing an origin where the country has many. */
export function originOf(region, draw) {
  const place = REGIONS[region];
  return place.draw ? {...REGIONS[draw.pick(`origin ${region}`, Object.entries(place.draw))], drawn: true} : place;
}
