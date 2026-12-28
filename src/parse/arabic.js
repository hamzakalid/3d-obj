// Everyday Arabic words, listed under the English phrase each one stands for.
// Arabic adjectives show the sex of the person they describe: - masculine, + feminine.
const TABLE = `
man: rajol, rajoul, رجل, رجال, ذكر, راجل, زلمه, زول-, ريال
woman: bent, bnt, imra2a, imra2ah, mar2a, امراه, مراه, نساء, انثي, بنت, ست, سيده, حرمه, مره
boy: walad, weled, wlad, sabi, ولد, صبي
girl: فتاه
person: شخص, انسان
grandfather: جد, رجل عجوز, رجل كبير, رجل مسن, شايب-, عجوز رجل
grandmother: جده, امراه عجوز, امراه كبيره, امراه مسنه
old: 3ajouz, 3agouz, kabir, عجوز, كبير-, كبيره+, مسن-, مسنه+, كبير السن-, كبيره السن+, كبير بالسن-, كبيره بالسن+, عجوزه+
young: saghir, saghira, sghira, soghayar, soghayara, zghira, شاب-, شابه+, صغير-, صغيره+, صغير السن-, صغيره السن+, فتي-, شباب
teenager: مراهق-, مراهقه+, مراهقين
child: طفل-, طفله+, اطفال, رضيع, بيبي
years: سنه, سنوات, عام, سنين
black: aswad, aswed, eswed, soda, sawda, sawdaa, اسود, سوداء, سودا, سود
white: abyad, abyed, bayda, beda, bayda2, ابيض, بيضاء, بيضا, بيض
red: a7mar, ahmar, hamra, 7amra, احمر, حمراء, حمرا, حمر
blue: azraq, azra2, zarqa, zar2a, ازرق, زرقاء, زرقا, زرق, ازرقاوي
green: akhdar, khadra, اخضر, خضراء, خضرا, خضر
yellow: asfar, safra, اصفر, صفراء, صفرا, صفر
brown: bunni, bonni, بني, بنيه, بنيات, بنيين
grey: رمادي, رماديه, رصاصي, رماديين
orange: برتقالي, برتقاليه
pink: وردي, ورديه, زهري
purple: بنفسجي, بنفسجيه
beige: بيج
gold: ذهبي, ذهبيه
silver: فضي, فضيه
navy: كحلي
honey: عسلي, عسليه
blonde: اشقر, شقراء, شقرا, شقر, اشقراني-
turquoise: فيروزي
dark: غامق, غامقه, داكن, داكنه, غامقين, غامقات
light: فاتح, فاتحه, فاتحين, فاتحات
swarthy: asmar, samra, سمر, اسمر-, سمراء+, سمرا+, اسمراني-
wheat: حنطي, حنطيه, قمحي, قمحيه, قمحاوي
skin: بشره, جلد, البشره
hair: sha3r, sha3ar, shaar, cha3r, شعر, شعرات, الشعر
eyes: 3uyun, 3yoon, 3oyoun, 3eyoun, عيون, عين, عينين, عينان
eyebrows: حواجب, حاجب, الحاجبين
beard: lehya, le7ya, da2n, لحيه, ذقن, دقن, ملتحي-
moustache: shanab, شارب, شنب, شوارب
clothes: ملابس, ثياب, لبس, هدوم, زي, ملبس, لباس
lipstick: روج, احمر شفاه, احمر الشفاه, حمره
make up: مكياج, ميك اب
freckles: نمش
wrinkles: تجاعيد
tall: tawil, tawila, taweel, taweela, 6awil, طويل-, طويله+, طويل القامه-, طويله القامه+, طوال
short: qasir, asir, 2asir, 2asira, قصير-, قصيره+, قصير القامه-, قصيره القامه+, قصار
fat: sameen, samin, tkhin, takhin, سمين-, سمينه+, بدين-, بدينه+, تخين-, تخينه+, دبدوب-, متين-, متينه+, سمان
thin: na7if, nahif, rofaya3, نحيف-, نحيفه+, نحيل-, نحيله+, رفيع-, رفيعه+, ضعيف-, ضعيفه+, نحاف
slim: رشيق-, رشيقه+
muscular: عضلي-, مفتول العضلات-, قوي-, قويه+, معضل-, معضله+, عضلات, عضلات كبيره, مفتول-
ugly: qabih, qabe7, wahesh, we7esh, bashe3, قبيح-, قبيحه+, بشع-, بشعه+, وحش-, وحشه+, قبيحين, شين-, شينه+, كريه-, دميم-, دميمه+, اقبح, ابشع
beautiful: 7elwa, 7elw, 7ilwa, gamila, gamil, جميل-, جميله+, وسيمه+, حلو-, حلوه+, حسناء+, مزيون-, مزيونه+, زوين-, زوينه+, فاتنه+, جذاب-, جذابه+, قمر, اجمل, كيوت
handsome: وسيم-
curly: مجعد, مجعده, كيرلي
wavy: مموج, مموجه
straight: ناعم, ناعمه, املس
bald: اصلع-, صلعاء+, اقرع-, بدون شعر, بلا شعر, من غير شعر
braids: ضفاير
ponytail: ذيل حصان, ذيل الحصان
thobe: ثوب, توب
dishdasha: دشداشه
kandura: كندوره, قندوره
galabeya: جلابيه, جلباب
djellaba: جلابه
abaya: عبايه, عباءه, عبايا, عبايات
hijab: 7ijab, hijeb, mohajaba, mo7ajaba, حجاب, طرحه, شيله, محجبه+, الحجاب, متحجبه+, خمار
niqab: نقاب, منقبه+
shmagh: شماغ, غتره
keffiyeh: كوفيه, عقال
turban: عمامه, عمه
bisht: بشت
shirt: قميص, قمصان
t shirt: تيشيرت, تي شيرت, بلوزه, فانيله, تي شرت, تيشرت, تشيرت
trousers: بنطلون, بنطال, سروال, بناطيل, سراويل
jeans: جينز
shorts: شورت
dress: فستان, فساتين
skirt: تنوره, جيبه, تنانير
jacket: جاكيت, جاكيته, ستره, جكيت, جاكت
coat: معطف, بالطو
suit: بدله, طقم, بدلات, بذله, بدله رسميه, طقم رسمي
shoes: حذاء, جزمه, احذيه, كندره, جزم, صباط, كنادر
sneakers: كوتش, سنيكرز, حذاء رياضي, احذيه رياضيه, كوتشي, سنيكر, بوتي
boots: بوت, بوت طويل, جزمه طويله
sandals: صندل, نعال, شبشب, شباشب, صنادل, نعل
glasses: نظاره, نظارات, نضاره, نضارات, عوينات
sunglasses: نظاره شمسيه, نظارات شمسيه, نضاره شمسيه, نضارات شمسيه, نظاره سوداء, نظارات سوداء, نظارات شمس, نظاره شمس
hat: قبعه, برنيطه, قبعات
cap: كاب, طاقيه, كاسكيت, قبعه رياضيه
scarf: وشاح, سكارف
tie: ربطه عنق, كرافته
doctor: طبيب-, دكتور-, طبيبه+, دكتوره+
nurse: ممرض-, ممرضه+
police officer: شرطي-, شرطه, شرطيه+, ضابط-, شرطي مرور-, ضابط شرطه-
soldier: جندي-, عسكري-, مجند-, عساكر, جيش
chef: طباخ-, شيف, طباخه+
engineer: مهندس-, مهندسه+
teacher: معلم-, مدرس-, استاذ-, معلمه+, مدرسه+, مدرسين
businessman: رجل اعمال
king: ملك, الملك
queen: ملكه, الملكه
sheikh: شيخ
farmer: فلاح-, مزارع-
asian: اسيا, اسيوي-, اسيويه+
african: افريقيا, افريقي-, افريقيه+, افارقه
european: اوروبا, اوروبي-, اوروبيه+, اوربي-, اوربيه+, اوروبيين
arab: 3arab, 3arabi, 3araby, 3arabia, 3arabiya, arabi, 3rabi, عرب, عربي-, عربيه+
middle eastern: الشرق الاوسط, شرق اوسطي-
south asian: جنوب اسيا
american: امريكا, امريكي-, امريكيه+
egyptian: masri, masry, masria, misri, مصر, مصري-, مصريه+, صعيدي-, صعيديه+
saudi: saudia, سعودي-, سعوديه+, السعوديه, السعودي, سعوديين
iraqi: العراق, عراقي-, عراقيه+
syrian: souri, سوريا, سوري-, سوريه+
lebanese: lubnani, لبنان, لبناني-, لبنانيه+
moroccan: maghribi, maghrabi, maghribia, المغرب, مغربي-, مغربيه+
sudanese: السودان, سوداني-, سودانيه+
emirati: الامارات, اماراتي-, اماراتيه+
kuwaiti: الكويت, كويتي-, كويتيه+
yemeni: اليمن, يمني-, يمنيه+
palestinian: فلسطين, فلسطيني-, فلسطينيه+
jordanian: الاردن, اردني-, اردنيه+
turkish: تركيا, تركي-, تركيه+
iranian: ايران, ايراني-, ايرانيه+
indian: الهند, هندي-, هنديه+
pakistani: باكستان, باكستاني-, باكستانيه+
chinese: الصين, صيني-, صينيه+
japanese: اليابان, ياباني-, يابانيه+
korean: كوريا, كوري-, كوريه+
happy: mabsout, mabsouta, sa3id, سعيد-, سعيده+, فرحان-, فرحانه+, مبسوط-, مبسوطه+, سعداء, سعاده
smiling: مبتسم-, مبتسمه+, يبتسم-, تبتسم+, ابتسامه, بابتسامه
sad: hazin, 7azin, za3lan, حزين-, حزينه+, زعلان-, زعلانه+, حزن
angry: 3asabi, غاضب-, غاضبه+, معصب-, معصبه+, عصبي-, عصبيه+, غضبان-, غضبانه+, غضب
surprised: متفاجي-, متفاجيه+, مندهش-, مندهشه+, مصدوم-, مصدومه+, متعجب-
scared: خايف-, خايفه+, مرعوب-, مرعوبه+
tired: تعبان-, تعبانه+, متعب-, متعبه+
walking: يمشي-, تمشي+, ماشي-, مشي, يتمشي-, تتمشي+
running: يركض-, يجري-, تركض+, تجري+, جري, ركض
dancing: يرقص-, ترقص+, رقص, بيرقص-, بترقص+
sitting: جالس-, جالسه+, يجلس-, تجلس+, قاعد-, قاعده+, جلوس
standing: واقف-, واقفه+
waving: يلوح-, تلوح+
talking: يتكلم-, تتكلم+, يتحدث-, تتحدث+
sleeping: نايم-, نايمه+, ينام-, تنام+
laughing: يضحك-, تضحك+
very: awi, awy, ktir, kteer, jiddan, جدا, كثير, اوي, للغايه, كتير, بزاف
a bit: قليلا, شويه, شوي, نوعا ما, قليل
not: لا, ليس, ليست, غير, مش, مو, ليس لديه, ليس لديها, ما عنده, ما عندها, مش لابس, موب, مهو, ليسوا
without: بدون, بلا, من غير, دون, بدون اي
with: ma3a, مع, لديه, لديها, عنده, عندها, ذو, ذات, له, لها, عندو, معه, معها, صاحب, صاحبه
wearing: labes, labsa, yelbas, يرتدي-, ترتدي+, يلبس-, تلبس+, لابس-, لابسه+, مرتدي-, مرتديه+, يرتدون, لابسين, ارتداء, بيلبس-, بتلبس+, يلبسون
and: و
or: او, ام
in: في
want: تضع, ضع, حط, تحط, اضف, خلي, خليه, خليها, سوي, سوي لي, اعمل لي, غير لون, اريد, ابغي, ابغا, ابي, عايز, عايزه, عاوز, عاوزه, بدي, حابب, نبي, بغيت, اعطني, اعطيني, اصنع, اعمل, ارسم, صمم, ممكن, لو سمحت, من فضلك
of: من, علي, الي, عن, الذي, التي, اللي, يكون, تكون, هذا, هذه, كان, فيه, فيها, ايضا, كمان, لون, لونه, لونها, اللون, بلون, باللون, واحد, واحده, فقط, شكل, شكله, شكلها
he: هو
she: هي
age: عمره, عمرها, العمر, عمر, بعمر, سنه, سنها
height: طوله, طولها, الطول, بطول
weight: وزنه, وزنها, الوزن, بوزن
like: مثل, زي ما, كانه, كانها, يشبه, تشبه
world: العالم, الدنيا
most: الاكثر, اكثر
all: كله, كلها, بالكامل, كل
traditional: تقليدي, تقليديه, شعبي
formal: رسمي, رسميه
sporty: رياضي, رياضيه
middle aged: متوسط العمر, في منتصف العمر, كهل-
ginger: اصهب, صهباء
burgundy: خمري, عنابي, نبيتي
olive: زيتي
light blue: سماوي, لبني
joined eyebrows: حواجب متصله, حواجب مقرونه, حاجب واحد
eyelashes: رموش
lips: شفايف, شفاه, شفه
long beard: لحيه طويله, دقن طويله, لحيه كثيفه
goatee: سكسوكه
stubble: لحيه خفيفه, دقن خفيفه
clean shaven: حليق-, بدون لحيه, بلا لحيه, بدون ذقن
eyeliner: كحل, ايلاينر
giant: عملاق-, عملاقه+
dwarf: قزم-, قزمه+
average height: متوسط الطول-, متوسطه الطول+, متوسط القامه-, متوسطه القامه+
chubby: ممتلي-, ممتليه+, مدملك-
scary: مخيف-, مخيفه+, مرعب-, مرعبه+
smooth: بشره صافيه
coily: خشن, اكرت, منكوش
afro: افرو
dreadlocks: دريدلوكس, راستا, جدايل
braid: ضفيره, جديله, مضفور, مضفر
bun: كعكه
bangs: غره
sweater: كنزه, بلوفر, سويتر
hoodie: هودي
wedding dress: فستان زفاف, فستان عرس
leather: جلدي, جلديه
leather jacket: جاكيت جلد, جاكيت جلدي, جكيت جلد, ستره جلديه, جاكت جلد
vest: صديري
heels: كعب عالي, كعب, حذاء بكعب, كعب عال
cowboy hat: قبعه رعاه البقر, قبعه كاوبوي
helmet: خوذه
crown: تاج
mask: كمامه, قناع
gloves: قفازات, قفاز, جوانتي
necklace: قلاده, سلسله, عقد
earrings: حلق, اقراط
ring: خاتم
watch: ساعه, ساعه يد
bag: حقيبه, شنطه
tattoo: وشم, تاتو, تاتوه
sword: سيف
scar: ندبه
kimono: كيمونو
sari: ساري
costume: زي تنكري
uniform: زي موحد, يونيفورم
tracksuit: بدله رياضيه, ترينج, ترينق, بيجامه رياضيه
pyjamas: بيجامه, بجامه
swimsuit: مايوه, ملابس سباحه
pilot: طيار-, كابتن طيار-, طياره+
firefighter: اطفايي-, رجل اطفاء-, رجل مطافي-
student: طالب-, طالبه+, تلميذ-, تلميذه+
businesswoman: سيده اعمال, سيده الاعمال
driver: سواق-, سايق-, سايقه+
builder: عامل بناء-, عامل-, بناء-
mechanic: ميكانيكي-
waiter: نادل-, جرسون-, نادله+
judge: قاضي-, قاضيه+
lawyer: محامي-, محاميه+
football player: لاعب كره قدم-, لاعب كره-, لاعبه كره قدم+, لاعب كوره-, لاعب قدم-
basketball player: لاعب كره سله-, لاعب سله-, لاعبه سله+
boxer: ملاكم-, ملاكمه+
athlete: لاعب-, لاعبه+, رياضي محترف-
singer: مغني-, مغنيه+, مطرب-, مطربه+
actor: ممثل-, ممثله+
dancer: راقص-, راقصه+
artist: رسام-, رسامه+, فنان-, فنانه+
fashion model: عارض ازياء-, عارضه ازياء+
prince: امير-
princess: اميره+
sultan: سلطان-
bride: عروس+, عروسه+
groom: عريس-
sailor: بحار-, بحاره+
fisherman: صياد-, صياد سمك-
hunter: قناص-
pirate: قرصان-, قرصانه+
wizard: ساحر-
witch: ساحره+
superhero: بطل خارق-, سوبر هيرو, سوبرمان-, باتمان-, سبايدرمان-
astronaut: رايد فضاء-, رايده فضاء+, رجل فضاء-
vampire: مصاص دماء-, مصاصه دماء+
zombie: زومبي
cowboy: راعي بقر-, راعي البقر-, كاوبوي-, راعيه بقر+
knight: فارس-, فارسه+
samurai: ساموراي
ninja: نينجا
robot: روبوت, رجل الي, انسان الي
viking: فايكنج, فايكنغ
clown: مهرج-, مهرجه+
santa: بابا نويل
thief: حرامي-, لص-
east asian: شرق اسيا, شرق اسيوي-
southeast asian: جنوب شرق اسيا
latin american: لاتيني-, لاتينيه+, امريكا اللاتينيه, امريكا الجنوبيه
north african: شمال افريقيا, شمال افريقي-
gulf: خليجي-, خليجيه+, الخليج
african american: امريكي افريقي-, امريكي من اصل افريقي-, افريقي امريكي-, امريكي اسود-
qatari: قطر, قطري-, قطريه+
bahraini: البحرين, بحريني-, بحرينيه+
omani: عمان, عماني-, عمانيه+
algerian: الجزاير, جزايري-, جزايريه+
tunisian: تونس, تونسي-, تونسيه+
libyan: ليبيا, ليبي-, ليبيه+
mauritanian: موريتانيا, موريتاني-, موريتانيه+
somali: الصومال, صومالي-, صوماليه+
ethiopian: اثيوبيا, اثيوبي-, اثيوبيه+, الحبشه, حبشي-, حبشيه+
eritrean: اريتريا, اريتري-, اريتريه+
nigerian: نيجيريا, نيجيري-, نيجيريه+
senegalese: السنغال, سنغالي-, سنغاليه+
kenyan: كينيا, كيني-, كينيه+
ghanaian: غانا, غاني-, غانيه+
south african: جنوب افريقيا, جنوب افريقي-
kurdish: كردستان, كردي-, كرديه+
armenian: ارمينيا, ارمني-, ارمنيه+
berber: امازيغي-, امازيغيه+, بربري-
bedouin: بدوي-, بدويه+
afghan: افغانستان, افغاني-, افغانيه+
bangladeshi: بنغلاديش, بنغالي-, بنغاليه+
sri lankan: سريلانكا, سريلانكي-, سريلانكيه+
indonesian: اندونيسيا, اندونيسي-, اندونيسيه+
filipino: الفلبين, فلبيني-, فلبينيه+
malaysian: ماليزيا, ماليزي-, ماليزيه+
thai: تايلاند, تايلاندي-, تايلانديه+
vietnamese: فيتنام, فيتنامي-, فيتناميه+
russian: روسيا, روسي-, روسيه+
ukrainian: اوكرانيا, اوكراني-, اوكرانيه+
french: فرنسا, فرنسي-, فرنسيه+
british: بريطانيا, بريطاني-, بريطانيه+, انجلترا
english: انجليزي-, انجليزيه+, انكليزي-
german: المانيا, الماني-, المانيه+
italian: ايطاليا, ايطالي-, ايطاليه+
spanish: اسبانيا, اسباني-, اسبانيه+
swedish: السويد, سويدي-, سويديه+
greek: اليونان, يوناني-, يونانيه+
dutch: هولندا, هولندي-, هولنديه+
mexican: المكسيك, مكسيكي-, مكسيكيه+
brazilian: البرازيل, برازيلي-, برازيليه+
argentinian: الارجنتين, ارجنتيني-, ارجنتينيه+
colombian: كولومبيا, كولومبي-, كولومبيه+
canadian: كندا, كندي-, كنديه+
australian: استراليا, استرالي-, استراليه+
crying: يبكي-, تبكي+, باكي-, باكيه+
serious: جدي-, جديه+, جاد-, جاده+
calm: هادي-, هاديه+
shy: خجول-, خجوله+
confident: واثق-, واثقه+
sitting on a chair: جالس علي كرسي-, جالسه علي كرسي+, يجلس علي كرسي-, تجلس علي كرسي+, قاعد علي كرسي-
sitting on the floor: جالس علي الارض-, جالسه علي الارض+, يجلس علي الارض-, تجلس علي الارض+
jumping: يقفز-, تقفز+, ينط-, تنط+
singing: يغني-, تغني+
praying: يصلي-, تصلي+, يدعو-
fighting: يقاتل-, يضرب-, يلاكم-
swimming: يسبح-, تسبح+
reading: يقرا-, تقرا+
eating: ياكل-, تاكل+
drinking: يشرب-, تشرب+
working: يعمل-, تعمل+, يشتغل-
cooking: يطبخ-, تطبخ+
playing football: يلعب كره قدم-, يلعب كره-, يلعب كوره-, تلعب كره قدم+
clapping: يصفق-, تصفق+
thinking: يفكر-, تفكر+
on the phone: يتكلم بالهاتف-, تتكلم بالهاتف+, يتكلم في الهاتف-, يتكلم في التلفون-
exercising: يتمرن-, تتمرن+, يتدرب-
but: لكن, ولكن, بس
elegant: انيق-, انيقه+, شيك, كشخه, فخم, فخمه
casual: كاجوال, عادي, عاديه, يوميه
modest: محتشم, محتشمه, ساتر
striped: مخطط, مخططه, مقلم
checked: كاروهات, مربعات
floral: مزهر, مشجر, ورود
wool: صوف, صوفي
silk: حرير
round face: وجه مدور, وجه داييري, وجه مستدير
long face: وجه طويل
big: واسع, واسعه, عريض, عريضه, ضخم-, ضخمه+
big eyes: عيون واسعه, عيون كبيره, عيون وساع
big nose: انف كبير, خشم كبير, مناخير كبيره
nose: انف, خشم, منخار, مناخير
face: وجه, وجهه, وجهها
ears: اذن, اذنين, اذان`;

/** [{phrase, means, gender}] */
export const ARABIC = TABLE.trim().split('\n').flatMap(line => {
  const [means, words] = line.split(': ');
  return words.split(', ').map(word => ({
    phrase: word.replace(/[+-]$/, ''), means, gender: word.endsWith('+') ? 0 : word.endsWith('-') ? 1 : undefined
  }));
});

/** Arabic typed in Latin letters, with digits for the sounds English lacks: "3arabi", "a7mar". */
export const ARABIZI = '[a-z]+[2379][a-z]+|[37](?!d\\b|st|nd|rd|th|f(?:oo|ee)?t|y|inch|months|cm|kg|lb)[a-z]{3,}';

export const isArabic = word => /[\u0600-\u06FF]/.test(word);

/** One spelling for the letters people write in several ways. */
export const plainArabic = word => word.replace(/[\u064B-\u0652\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي');

/** The word without "the", "with" or "his/her" stuck to it, most complete form first. */
export function arabicForms(word) {
  const starts = [word];
  for (const p of ['ال', 'بال', 'لل', 'ب', 'ل']) if (word.startsWith(p) && word.length - p.length > 2) starts.push(word.slice(p.length), 'ال' + word.slice(p.length));
  return starts.flatMap(w => [w, w.replace(/(تها|ته|ت)$/, 'ه'), w.replace(/(ها|ه|هم)$/, '')]).filter((w, i, all) => w.length > 1 && all.indexOf(w) === i);
}
