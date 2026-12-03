// Words the voice parser understands: Hindi (Devanagari), English and Hinglish (Hindi written in Latin letters).

// ---- units --------------------------------------------------------------------------------------------------------
// token -> unit code (codes match the server: kg gm l ml piece packet box dozen bundle meter)
const UNIT_GROUPS = {
  kg: 'किलो किलोग्राम किलोग्रम केजी kg kgs kilo kilos kilogram kilograms',
  gm: 'ग्राम ग्रा ग्राम्स gm gms g gram grams gr',
  l: 'लीटर लिटर लीटर्स ltr ltrs l litre litres liter liters',
  ml: 'मिलीलीटर मिली मिलि ml mls millilitre milliliter',
  piece: 'पीस पिस नग piece pieces pcs pc दाना',
  packet: 'पैकेट पैकिट पैक पैकेट्स packet packets pkt pkts pack packs',
  box: 'डिब्बा डब्बा डिब्बे बॉक्स बोक्स कार्टन पेटी box boxes carton',
  dozen: 'दर्जन दरजन दर्ज़न dozen dozens darjan',
  bundle: 'बंडल गट्ठर गड्डी bundle bundles',
  meter: 'मीटर मीटर्स मी meter meters metre metres mtr',
};
export const UNIT_WORDS = new Map(Object.entries(UNIT_GROUPS).flatMap(([code, words]) => words.split(' ').map((w) => [w, code])));

// How many "base" units one unit is. Units in the same dimension can be converted into each other.
export const UNIT_DIMENSIONS = {
  kg: { dim: 'mass', factor: 1000 }, gm: { dim: 'mass', factor: 1 },
  l: { dim: 'volume', factor: 1000 }, ml: { dim: 'volume', factor: 1 },
  piece: { dim: 'count', factor: 1 }, dozen: { dim: 'count', factor: 12 },
  packet: { dim: 'packet', factor: 1 }, box: { dim: 'box', factor: 1 }, bundle: { dim: 'bundle', factor: 1 }, meter: { dim: 'meter', factor: 1 },
};
export const UNIT_LABELS = { kg: 'Kg', gm: 'Gm', l: 'L', ml: 'ML', piece: 'Piece', packet: 'Packet', box: 'Box', dozen: 'Dozen', bundle: 'Bundle', meter: 'Meter' };
export const DECIMAL_UNITS = new Set(['kg', 'gm', 'l', 'ml', 'dozen', 'meter']);

// ---- currency / price words -------------------------------------------------------------------------------------
export const CURRENCY_WORDS = new Set('रुपये रुपया रुपए रुपैया रुपैये रुपयों रूपये रूपए रूपया रु रू rupees rupee rupaye rupaya rupya rupiya rupay rupai rupaiya rupye rs inr ₹'.split(' '));
export const RATE_WORDS = new Set('प्रति हर per भाव रेट rate at @ bhav'.split(' '));
// "3 pcs 35 ₹ each": said after a price, it makes the price per single unit.
export const EACH_WORDS = new Set('each प्रत्येक हरएक'.split(' '));
export const PRICE_WORDS = new Set('दाम कीमत price cost dam keemat'.split(' '));

// ---- commands ------------------------------------------------------------------------------------------------------
export const DELETE_WORDS = new Set('हटाओ हटा हटाइए हटाइये निकालो निकाल डिलीट delete remove cancel कैंसिल रद्द hatao hata nikalo'.split(' '));
export const EDIT_WORDS = new Set('करो कीजिए कीजिये बदलो बदल बदलिए सुधारो change update set make correct karo kardo badlo'.split(' '));

// ---- filler words that carry no meaning for the order -------------------------------------------------------------
export const FILLER_PHRASES = [
  'दे दो', 'दे दीजिए', 'दे दीजिये', 'दीजिए', 'दीजिये', 'देना', 'चाहिए', 'चाहिये', 'कृपया', 'जोड़ दो', 'जोड़ो', 'डालो', 'लिखो', 'लिख दो', 'और भी',
  'de do', 'dijiye', 'dijie', 'chahiye', 'please', 'add', 'also', 'next', 'then', 'plus', 'एड',
];
export const FILLER_WORDS = new Set('का की के को से में है हैं तो ही भी ka ki ke ko se mein me hai hain of for to with'.split(' '));
export const CONJUNCTIONS = new Set(['और', 'aur', 'and', 'फिर', 'phir']);

// ---- number words ---------------------------------------------------------------------------------------------------
// 0-100 in Hindi each have their own name, so they are listed (with common spelling variants and Hinglish forms).
const SMALL = `
0 शून्य shunya zero|1 एक ek one|2 दो do two|3 तीन teen tin three|4 चार char chaar four|5 पांच पाँच पाच panch paanch paach five|6 छह छः छे छ chhe chhah che chah six
7 सात saat sat seven|8 आठ aath ath eight|9 नौ nau nao nine|10 दस das ten|11 ग्यारह gyarah giyarah eleven|12 बारह barah twelve|13 तेरह terah thirteen
14 चौदह chaudah fourteen|15 पंद्रह पन्द्रह pandrah pandraah fifteen|16 सोलह solah sixteen|17 सत्रह satrah seventeen|18 अठारह अट्ठारह atharah eighteen
19 उन्नीस unnis nineteen|20 बीस bees bis twenty|21 इक्कीस ikkis|22 बाईस baais|23 तेईस teis|24 चौबीस chaubis|25 पच्चीस pachchis pachees|26 छब्बीस chhabbis
27 सत्ताईस sattais|28 अट्ठाईस अठाईस atthais|29 उनतीस unatis|30 तीस tees thirty|31 इकतीस|32 बत्तीस battis|33 तैंतीस तेंतीस|34 चौंतीस|35 पैंतीस paintis
36 छत्तीस|37 सैंतीस|38 अड़तीस|39 उनतालीस उन्तालीस|40 चालीस chalis forty|41 इकतालीस|42 बयालीस|43 तैंतालीस|44 चौवालीस चवालीस|45 पैंतालीस paintalis
46 छियालीस|47 सैंतालीस|48 अड़तालीस|49 उनचास|50 पचास pachas fifty|51 इक्यावन|52 बावन|53 तिरपन तिरेपन|54 चौवन|55 पचपन|56 छप्पन|57 सत्तावन
58 अट्ठावन अठावन|59 उनसठ|60 साठ saath sixty|61 इकसठ|62 बासठ|63 तिरसठ|64 चौंसठ|65 पैंसठ|66 छियासठ|67 सड़सठ|68 अड़सठ|69 उनहत्तर|70 सत्तर sattar seventy
71 इकहत्तर|72 बहत्तर|73 तिहत्तर|74 चौहत्तर|75 पचहत्तर|76 छिहत्तर|77 सतहत्तर|78 अठहत्तर|79 उनासी|80 अस्सी assi eighty|81 इक्यासी|82 बयासी|83 तिरासी
84 चौरासी|85 पचासी|86 छियासी|87 सत्तासी|88 अट्ठासी|89 नवासी|90 नब्बे nabbe ninety|91 इक्यानवे|92 बानवे|93 तिरानवे|94 चौरानवे|95 पंचानवे|96 छियानवे
97 सत्तानवे|98 अट्ठानवे|99 निन्यानवे|100 सौ sau`;

export const NUMBER_WORDS = new Map();
for (const entry of SMALL.split('|')) {
  const [value, ...words] = entry.trim().split(/\s+/);
  for (const word of words) NUMBER_WORDS.set(word, Number(value));
}
// "twenty five" style English / "bees paanch" are built by adding small numbers; 100/1000/100000 are multipliers.
export const MULTIPLIERS = new Map([
  ['सौ', 100], ['sau', 100], ['hundred', 100], ['सैकड़ा', 100],
  ['हज़ार', 1000], ['हजार', 1000], ['hazaar', 1000], ['hazar', 1000], ['thousand', 1000],
  ['लाख', 100000], ['lakh', 100000], ['lac', 100000],
]);
NUMBER_WORDS.delete('सौ');
NUMBER_WORDS.delete('sau');

// Fraction words.
export const FRACTION_WORDS = new Map([
  ['आधा', 0.5], ['आधी', 0.5], ['आधे', 0.5], ['aadha', 0.5], ['adha', 0.5], ['half', 0.5],
  ['डेढ़', 1.5], ['डेढ', 1.5], ['dedh', 1.5], ['derh', 1.5],
  ['ढाई', 2.5], ['अढ़ाई', 2.5], ['अढाई', 2.5], ['dhai', 2.5], ['adhai', 2.5],
  ['पौन', 0.75], ['पौना', 0.75], ['pauna', 0.75], ['paun', 0.75],
  ['सवा', 1.25], ['sawa', 1.25], ['sava', 1.25], ['quarter', 0.25],
]);
export const PLUS_HALF = new Set(['साढ़े', 'साढे', 'sadhe', 'saadhe']); // साढ़े तीन = 3.5
export const MINUS_QUARTER = new Set(['पौने', 'paune']); // पौने दो = 1.75
export const PLUS_QUARTER = new Set(['सवा', 'sawa', 'sava']); // सवा दो = 2.25
export const QUARTER_KG_WORDS = new Set(['पाव', 'paav']); // पाव = 250 g

// ---- common product names: Hindi <-> English <-> Hinglish ---------------------------------------------------------
// Transliteration ("aata" ~ "आटा") is handled by the phonetic key. These groups cover words that MEAN the same in another
// language ("चीनी" = "sugar"). Phrases are comma separated; a multi-word phrase only matches as a whole.
export const SYNONYM_GROUPS = [
  'sugar, चीनी, cheeni, chini, शक्कर, shakkar, khand, खांड',
  'wheat flour, atta, आटा, aata, गेहूं का आटा, flour',
  'potato, aloo, आलू, alu, batata',
  'onion, pyaz, प्याज, pyaaj, kanda',
  'tomato, tamatar, टमाटर',
  'rice, chawal, चावल',
  'lentil, dal, दाल, daal, pulse',
  'oil, tel, तेल',
  'salt, namak, नमक',
  'tea, chai, चाय, chay',
  'milk, doodh, दूध, dudh',
  'soap, sabun, साबुन',
  'ghee, घी, clarified butter',
  'maida, मैदा, refined flour',
  'besan, बेसन, gram flour',
  'semolina, sooji, सूजी, suji, rava, रवा',
  'turmeric, haldi, हल्दी',
  'chilli, mirch, मिर्च, mirchi, chili',
  'cumin, jeera, जीरा, zeera',
  'coriander, dhaniya, धनिया',
  'paneer, पनीर, cottage cheese',
  'butter, makhan, मक्खन',
  'biscuit, biscuits, biskut, बिस्किट',
  'bread, ब्रेड, double roti, डबल रोटी',
  'egg, eggs, anda, अंडा, ande, अंडे',
  'banana, kela, केला',
  'apple, seb, सेब',
  'coffee, kofi, कॉफी',
  'detergent, washing powder, surf, सर्फ',
  'toothpaste, टूथपेस्ट, manjan',
  'matchbox, machis, माचिस, matches',
  'candle, mombatti, मोमबत्ती',
  'incense, agarbatti, अगरबत्ती',
  'chickpea, chana, चना, gram',
  'kidney beans, rajma, राजमा',
  'green gram, moong, मूंग, mung',
  'urad, उड़द, black gram',
  'pigeon pea, arhar, अरहर, toor, तुअर',
  'flattened rice, poha, पोहा',
  'jaggery, gud, गुड़, gur',
  'curd, dahi, दही, yogurt, yoghurt',
  'garlic, lahsun, लहसुन',
  'ginger, adrak, अदरक',
  'mustard oil, sarson ka tel, सरसों का तेल',
  'cold drink, soft drink, cola, कोल्ड ड्रिंक',
  'water, pani, पानी',
  'noodles, maggi, मैगी, नूडल्स',
  'namkeen, नमकीन, snacks',
  'almond, badam, बादाम',
  'cashew, kaju, काजू',
  'raisin, kishmish, किशमिश',
].map((group) => group.split(',').map((phrase) => phrase.trim()).filter(Boolean));
