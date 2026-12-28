// Where people say someone is from, as weights over the four groups Google's face model
// knows. Most of the world lies between those groups, so many regions are blends; `approx`
// marks those the groups are a poor match for. `tone` is the mean and spread of natural skin tones there (see colors.js).
const REGIONS = {
  asian: {mix: {asian: 1}},
  east_asian: {mix: {asian: 1}, tone: [2.5, 1]},
  southeast_asian: {mix: {asian: .9, black: .1}, tone: [4.1, 1.2]},
  central_asian: {mix: {asian: .55, middle_eastern: .25, white: .2}, tone: [2.9, 1]},
  south_asian: {mix: {middle_eastern: .5, asian: .35, black: .15}, tone: [5, 1.5]},
  himalayan: {mix: {asian: .6, middle_eastern: .4}, tone: [3.9, .9]},
  middle_eastern: {mix: {middle_eastern: 1}, tone: [3.4, 1.2]},
  gulf: {mix: {middle_eastern: 1}, tone: [4, 1.3]},
  west_asian: {mix: {middle_eastern: .7, white: .3}, tone: [2.8, 1]},
  north_african: {mix: {middle_eastern: .85, black: .15}, tone: [4.2, 1.3]},
  sudanese: {mix: {black: .7, middle_eastern: .3}, tone: [6.8, 1.1]},
  horn_african: {mix: {black: .75, middle_eastern: .25}, tone: [6.7, 1.1]},
  african: {mix: {black: 1}, tone: [7.2, 1.2], loose: true},
  sub_saharan: {mix: {black: 1}, tone: [7.4, 1.1]},
  european: {mix: {white: 1}, tone: [1.4, .9], loose: true},
  north_european: {mix: {white: 1}, tone: [1, .7]},
  south_european: {mix: {white: .85, middle_eastern: .15}, tone: [2.5, 1]},
  latin: {mix: {white: .45, asian: .25, middle_eastern: .15, black: .15}, tone: [4, 1.6]},
  andean: {mix: {asian: .6, middle_eastern: .25, white: .15}, tone: [4.7, 1.1], approx: true},
  native_american: {mix: {asian: .65, middle_eastern: .2, white: .15}, tone: [4.5, 1.1], approx: true},
  caribbean: {mix: {black: .85, white: .15}, tone: [6.7, 1.5]},
  pacific: {mix: {asian: .6, black: .4}, tone: [5.3, 1.1], approx: true},
  aboriginal: {mix: {black: .7, asian: .15, white: .15}, tone: [6.9, 1.1], approx: true},
  brown: {mix: {middle_eastern: .5, asian: .35, black: .15}, tone: [5.3, .7]},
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
  east_asian: 'East Asian|east asia|far east; Chinese|china|han chinese|beijing|shanghai; Japanese|japan|tokyo|osaka|kyoto; Korean|korea|south korea|south korean|north korea|north korean|seoul; Taiwanese|taiwan; Hong Kong|hongkong; Mongolian|mongolia|mongol',
  southeast_asian: 'Southeast Asian|southeast asia|south east asia|south east asian; Thai|thailand|bangkok; Vietnamese|vietnam|hanoi|saigon; Filipino|philippines|filipina|pinoy|pinay|philippine|manila; Indonesian|indonesia|javanese|balinese|jakarta|bali; Cambodian|cambodia|khmer; Laotian|laos|lao; Burmese|burma|myanmar; Bruneian|brunei; Timorese|timor',
  central_asian: 'Central Asian|central asia; Kazakh|kazakhstan|kazakhstani; Uzbek|uzbekistan; Kyrgyz|kyrgyzstan; Turkmen|turkmenistan; Tajik|tajikistan; Uyghur|uighur|xinjiang; Afghan|afghanistan|afghani|pashtun|hazara|kabul; Tibetan|tibet; Tatar',
  himalayan: 'Nepali|nepal|nepalese; Bhutanese|bhutan; Tibetan|tibet',
  south_asian: 'South Asian|south asia|desi; Indian|india|hindustani|delhi|new delhi|mumbai|bombay|bollywood; Pakistani|pakistan|punjabi|punjab|karachi|lahore|islamabad; Bangladeshi|bangladesh|bengali|dhaka; Sri Lankan|sri lanka|srilanka|srilankan|sinhalese|tamil|colombo; Maldivian|maldives; Kashmiri|kashmir',
  middle_eastern: 'Middle Eastern|middle east|mideast|mid east|near east; Arab|arabic|arabian|arabia; Jordanian|jordan|amman; Palestinian|palestine|gaza|jerusalem; Iraqi|iraq|mesopotamian|baghdad; Kurdish|kurd|kurdistan; Iranian|iran|persian|persia|tehran; Bedouin|badawi',
  gulf: 'Khaleeji|khaliji|gulf arab|gulf; Saudi|saudi arabia|saudi arabian|ksa|riyadh|jeddah|mecca|makkah|medina; Emirati|emirates|uae|united arab emirates|dubai|abu dhabi|sharjah; Qatari|qatar|doha; Kuwaiti|kuwait; Bahraini|bahrain; Omani|oman|muscat; Yemeni|yemen|sanaa',
  west_asian: 'Levantine|levant; Turkish|turkey|turk|turkiye|istanbul|ankara; Syrian|syria|damascus|aleppo; Lebanese|lebanon|beirut; Armenian|armenia; Azerbaijani|azerbaijan|azeri; Georgian|georgia; Israeli|israel; Cypriot|cyprus; Chechen|chechnya|circassian',
  north_african: 'North African|north africa; Egyptian|egypt|cairo|alexandria|giza; Moroccan|morocco|maroc|casablanca|marrakech|marrakesh|rabat|fes; Algerian|algeria|algiers|oran; Tunisian|tunisia|tunis; Libyan|libya|tripoli; Berber|amazigh; Maghrebi|maghreb',
  sudanese: 'Sudanese|sudan|nubian|nubia|khartoum; Mauritanian|mauritania; Chadian|chad',
  horn_african: 'East African|east africa; Ethiopian|ethiopia|habesha|amhara|oromo|addis ababa; Somali|somalia|mogadishu; Eritrean|eritrea; Djiboutian|djibouti; Malagasy|madagascar',
  african: 'African|africa',
  sub_saharan: 'Sub Saharan|subsaharan|sub saharan african; West African|west africa; Central African|central africa; Nigerian|nigeria|yoruba|igbo|hausa|lagos|abuja; Ghanaian|ghana|ghanian|accra; Senegalese|senegal|dakar; Malian|mali; Nigerien|niger|niamey; Ivorian|ivory coast|cote d ivoire; Cameroonian|cameroon; Congolese|congo|drc; Kenyan|kenya|maasai|masai|nairobi; Tanzanian|tanzania; Ugandan|uganda; Rwandan|rwanda; Burundian|burundi; Zambian|zambia; Zimbabwean|zimbabwe; Angolan|angola; Mozambican|mozambique; Botswanan|botswana; Namibian|namibia; Malawian|malawi; Gambian|gambia; Guinean|guinea; Liberian|liberia; Sierra Leonean|sierra leone; Togolese|togo; Beninese|benin; Burkinabe|burkina faso; Gabonese|gabon; South Sudanese|south sudan; Zulu|xhosa; Cape Verdean|cape verde; African American|afro american|african americans|afroamerican; Black British; Afro Caribbean',
  european: 'European|europe|caucasian; Polish|poland|warsaw; Czech|czechia|czech republic|prague; Slovak|slovakia; Hungarian|hungary; Austrian|austria|vienna; Swiss|switzerland; German|germany|berlin|munich; Belgian|belgium; Romanian|romania|moldovan|moldova; Bulgarian|bulgaria; Serbian|serbia; Croatian|croatia; Slovenian|slovenia; Bosnian|bosnia; Albanian|albania|kosovo|kosovar; Macedonian|macedonia; Montenegrin|montenegro; Luxembourgish|luxembourg; East European|eastern european|eastern europe|slavic|slav',
  north_european: 'Northern European|northern europe|nordic|scandinavian|scandinavia; Swedish|sweden|swede|stockholm; Norwegian|norway|oslo; Danish|denmark|dane|copenhagen; Finnish|finland|finn; Icelandic|iceland; Dutch|netherlands|holland|amsterdam; Irish|ireland|celtic|dublin; Scottish|scotland|scot; Welsh|wales; English; Estonian|estonia; Latvian|latvia; Lithuanian|lithuania; Russian|russia|moscow|siberian|siberia; Ukrainian|ukraine|kyiv|kiev; Belarusian|belarus; Anglo Saxon',
  south_european: 'Southern European|southern europe|mediterranean; Italian|italy|sicilian|rome|milan|naples|venice; Spanish|spain|spaniard|catalan|basque|madrid|barcelona|seville; Portuguese|portugal|lisbon; Greek|greece|athens; Maltese|malta',
  latin: 'Latin American|latin america|latino|latina|latinx|latin|hispanic|south american|south america|central american|central america; Mexican|mexico|chicano|chicana|mexico city; Colombian|colombia|columbian|bogota|medellin; Venezuelan|venezuela; Argentinian|argentina|argentine|buenos aires; Chilean|chile; Uruguayan|uruguay; Paraguayan|paraguay; Cuban|cuba|havana; Puerto Rican|puerto rico; Dominican|dominican republic; Costa Rican|costa rica; Panamanian|panama; Honduran|honduras; Salvadoran|el salvador|salvadorian; Nicaraguan|nicaragua',
  andean: 'Peruvian|peru|andean|inca|quechua|lima; Bolivian|bolivia|aymara; Ecuadorian|ecuador; Guatemalan|guatemala|mayan|maya|aztec',
  native_american: 'Native American|native americans|american indian|first nations|cherokee|navajo|apache|sioux; Inuit|eskimo|greenlandic|greenland',
  caribbean: 'Caribbean|carribean|west indian; Jamaican|jamaica|kingston; Haitian|haiti; Trinidadian|trinidad; Barbadian|barbados|bajan; Bahamian|bahamas',
  pacific: 'Pacific Islander|pacific island|polynesian|polynesia; Hawaiian|hawaii; Samoan|samoa; Maori; Tongan|tonga; Fijian|fiji|melanesian; Papuan|papua|papua new guinea|new guinean; Micronesian|tahitian|tahiti',
  aboriginal: 'Aboriginal|aboriginal australian|aborigine|indigenous australian',
  american: 'American|america|usa|united states|north american|north america|us american|new york|nyc|los angeles|california|texas|texan|californian|new yorker|chicago|miami; Canadian|canada; Australian|australia|aussie; New Zealander|new zealand',
  british: 'British|britain|uk|united kingdom|great britain|england|london',
  french: 'French|france|parisian|paris', brazilian: 'Brazilian|brazil|brasil|rio|rio de janeiro|sao paulo',
  south_african: 'South African|south africa|johannesburg|cape town', singaporean: 'Singaporean|singapore', malaysian: 'Malaysian|malaysia|kuala lumpur'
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
