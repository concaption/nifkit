// Word lists and practice passages for the typing test. All text is original. Lists are common,
// everyday words so a test measures typing, not vocabulary. Normalised (NFC + Urdu letter forms)
// before use, see engine.ts.

export type LangId = "en" | "hi" | "ur" | "bn";
export type Lang = {
  id: LangId;
  label: string;
  dir: "ltr" | "rtl";
  /** Latin text is coloured per letter; joined scripts per word, so letters keep their shapes. */
  perLetter: boolean;
  end: string;
  comma: string;
  /** Built-in InScript layout available. */
  inscript: boolean;
  words: string;
  passages: string[];
};

const EN_WORDS = `the be of and a to in he have it that for they with as not on she at by this we you do but from or which one would all will there say who make when can more if no man out other so what time up go about than into could state only new year some take come these know see use get like then first any work now may such give over think most even find day also after way many must look before great back through long where much should well people down own just because good each those feel seem how high too place little world very still nation hand old life tell write become here show house both between need mean call develop under last right move thing general school never same another begin while number part turn real leave might want point form off child few small since against ask late home interest large person end open public follow during present without again hold govern around possible head consider word program problem however lead system set order eye plan run keep face fact group play stand increase early course change help line city put close case force meet once water upon war build hear light unite live every country bring center let side try provide continue name certain power pay result question study woman member until far night always service away report something company week church toward start social room figure nature though young less enough almost read include president nothing yet better big boy cost business value second why clear expect family complete act sense mind experience art next near direct car law industry important girl god several matter usual rather per often kind among white reason action return foot care simple within love human along appear doctor believe speak active student month drive concern best door hope example inform body ever least probable understand reach effect different idea whole control condition field pass fall note special talk particular today measure walk team sort past seven free paper eight sit`;

const HI_WORDS = `और का की के में है हैं यह वह से को पर भी नहीं एक कि तो हम आप मैं था थी थे हो गया गई कर करना किया लिए साथ अपने अपना अपनी कुछ सब बहुत अब जब तब यहाँ वहाँ कहाँ क्या क्यों कैसे कौन जो उस इस उन इन लोग समय दिन रात साल काम घर देश शहर गाँव पानी खाना बात बच्चे माता पिता भाई बहन दोस्त स्कूल किताब पढ़ना लिखना बोलना सुनना देखना जाना आना रहना देना लेना मिलना चलना बैठना सोचना समझना जानना चाहना सकना पाना बनाना रखना खेलना हाथ आँख सिर दिल मन नाम सवाल जवाब रास्ता सड़क गाड़ी पैसा बाज़ार दुकान सरकार राज्य भारत हिंदी भाषा शब्द वाक्य सही गलत अच्छा बुरा बड़ा छोटा नया पुराना पहला दूसरा आज कल फिर अभी हमेशा कभी ज़्यादा कम सुबह शाम मौसम बारिश धूप पेड़ फूल नदी पहाड़ आसमान धरती सूरज चाँद हवा आग खुशी प्यार सच जीवन दुनिया परिवार समाज शिक्षा विज्ञान इतिहास कहानी गीत खेल मैदान टीम जीत हार मेहनत सपना उम्मीद ध्यान सेवा मदद ज़रूरी आसान मुश्किल तेज़ धीरे ऊपर नीचे अंदर बाहर पास दूर सामने पीछे लेकिन क्योंकि इसलिए अगर या ही तक बिना सभी हर कोई किसी उनके हमारे तुम उसे उन्हें होता होती रहा रही सकते चाहिए जाता जाती कहा कहते बताया लगता शिक्षक छात्र परीक्षा दफ़्तर पत्र खबर सुंदर`;

const UR_WORDS = `اور کا کی کے میں ہے ہیں یہ وہ سے کو پر بھی نہیں ایک کہ تو ہم آپ تھا تھی تھے ہو گیا گئی کر کرنا کیا لیے ساتھ اپنے اپنا اپنی کچھ سب بہت اب جب تب یہاں وہاں کہاں کیوں کیسے کون جو اس ان لوگ وقت دن رات سال کام گھر ملک شہر گاؤں پانی کھانا بات بچے ماں باپ بھائی بہن دوست اسکول کتاب پڑھنا لکھنا بولنا سننا دیکھنا جانا آنا رہنا دینا لینا ملنا چلنا بیٹھنا سوچنا سمجھنا جاننا چاہنا سکنا بنانا رکھنا کھیلنا ہاتھ آنکھ سر دل نام سوال جواب راستہ سڑک گاڑی پیسہ بازار دکان حکومت پاکستان اردو زبان لفظ جملہ صحیح غلط اچھا برا بڑا چھوٹا نیا پرانا پہلا دوسرا آج کل پھر ابھی ہمیشہ کبھی زیادہ کم صبح شام موسم بارش دھوپ درخت پھول دریا پہاڑ آسمان زمین سورج چاند ہوا آگ خوشی محبت سچ زندگی دنیا خاندان معاشرہ تعلیم سائنس تاریخ کہانی گیت کھیل میدان ٹیم جیت ہار محنت خواب امید توجہ خدمت مدد ضروری آسان مشکل تیز آہستہ اوپر نیچے اندر باہر پاس دور سامنے پیچھے لیکن کیونکہ اگر یا ہی تک بغیر سبھی ہر کوئی کسی ہمارے تم اسے انہیں ہوتا ہوتی رہا رہی سکتے چاہیے جاتا جاتی کہا کہتے بتایا لگتا شکریہ استاد طالب علم امتحان دفتر خط خبر خوبصورت`;

const BN_WORDS = `এবং এই সেই আমি তুমি আপনি আমরা তারা সে কি না হ্যাঁ একটি এক দুই তিন আছে ছিল হবে করে করা করতে হয় হয়ে গেল যায় থেকে দিয়ে জন্য সাথে মধ্যে উপর নিচে ভিতরে বাইরে কাছে দূরে সামনে পিছনে কিন্তু কারণ তাই যদি অথবা শুধু পর্যন্ত ছাড়া সব প্রতি কেউ কোনো আমার তোমার তার আমাদের তাদের মানুষ সময় দিন রাত বছর কাজ বাড়ি দেশ শহর গ্রাম পানি জল ভাত খাবার কথা শিশু মা বাবা ভাই বোন বন্ধু স্কুল বই পড়া লেখা বলা শোনা দেখা যাওয়া আসা থাকা দেওয়া নেওয়া পাওয়া চলা বসা ভাবা বোঝা জানা চাওয়া পারা রাখা খেলা হাত চোখ মাথা মন নাম প্রশ্ন উত্তর রাস্তা গাড়ি টাকা বাজার দোকান সরকার বাংলাদেশ বাংলা ভাষা শব্দ বাক্য ঠিক ভুল ভালো খারাপ বড় ছোট নতুন পুরনো প্রথম দ্বিতীয় আজ কাল আবার এখন সবসময় কখনো বেশি কম সকাল সন্ধ্যা আবহাওয়া বৃষ্টি রোদ গাছ ফুল নদী পাহাড় আকাশ পৃথিবী সূর্য চাঁদ বাতাস আগুন আনন্দ ভালোবাসা সত্য জীবন পরিবার সমাজ শিক্ষা বিজ্ঞান ইতিহাস গল্প গান মাঠ দল জয় পরিশ্রম স্বপ্ন আশা মনোযোগ সেবা সাহায্য দরকার সহজ কঠিন দ্রুত ধীরে শিক্ষক ছাত্র পরীক্ষা অফিস চিঠি খবর সুন্দর`;

const EN_PASSAGES = [
  "The small library at the end of our street opens at nine every morning. Before the doors unlock, a few people are already waiting outside with bags of books to return. The librarian knows most of them by name. She remembers who likes old detective stories and who only reads about gardens, and she often keeps a new book aside for someone she thinks will enjoy it.",
  "Learning to type well is mostly about rhythm, not speed. Keep your fingers resting on the home row and let each finger reach only the keys it owns. Look at the screen, not at your hands. At first you will feel slower than before, but after a week of short daily practice your speed will pass your old habit and keep climbing.",
  "Rain had fallen all night, and by morning the river was wider than anyone in the village could remember. Farmers walked along the bank to check their fields while children counted the boats tied near the bridge. By noon the clouds had moved east, the sun came out, and the water slowly began to go down again.",
  "A good plan for a busy week starts with three questions. What must be finished, what can wait, and what can someone else do? Write the answers down before you open your email. When the urgent work is listed in front of you, it becomes much easier to say no to the small tasks that quietly eat the whole day.",
];

const HI_PASSAGES = [
  "हमारे गाँव के पास एक छोटी नदी बहती है। गर्मी के दिनों में बच्चे शाम को उसके किनारे खेलने जाते हैं। बड़े लोग पेड़ की छाया में बैठकर दिन भर की बातें करते हैं। बारिश के मौसम में नदी का पानी बढ़ जाता है और खेतों में हरियाली छा जाती है।",
  "अच्छी टाइपिंग के लिए सबसे ज़रूरी चीज़ अभ्यास है। हर दिन थोड़ा समय निकालकर ध्यान से टाइप करें। अपनी उँगलियों को सही जगह पर रखें और स्क्रीन की ओर देखें। शुरू में गति कम लगेगी, लेकिन कुछ ही हफ़्तों में आप पहले से कहीं तेज़ और सही टाइप करने लगेंगे।",
  "शिक्षा किसी भी देश की प्रगति का आधार है। जब बच्चे पढ़ना और लिखना सीखते हैं, तो वे अपने परिवार और समाज के लिए नए रास्ते खोलते हैं। एक अच्छा शिक्षक केवल किताब नहीं पढ़ाता, बल्कि सवाल पूछना और सोचना भी सिखाता है।",
  "सुबह जल्दी उठना स्वास्थ्य के लिए बहुत लाभदायक माना जाता है। ताज़ी हवा में थोड़ी देर टहलने से मन शांत रहता है और दिन का काम अच्छे से होता है। समय पर भोजन करना और पूरी नींद लेना भी उतना ही ज़रूरी है।",
];

const UR_PASSAGES = [
  "ہمارے گاؤں کے قریب ایک چھوٹا سا دریا بہتا ہے۔ گرمیوں میں بچے شام کو اس کے کنارے کھیلنے جاتے ہیں۔ بڑے لوگ درختوں کے سائے میں بیٹھ کر دن بھر کی باتیں کرتے ہیں۔ بارش کے موسم میں دریا کا پانی بڑھ جاتا ہے اور کھیت ہرے بھرے ہو جاتے ہیں۔",
  "اچھی ٹائپنگ کے لیے سب سے ضروری چیز مشق ہے۔ ہر روز تھوڑا وقت نکال کر توجہ سے ٹائپ کریں۔ اپنی انگلیاں صحیح جگہ پر رکھیں اور اسکرین کی طرف دیکھیں۔ شروع میں رفتار کم لگے گی، لیکن چند ہفتوں میں آپ پہلے سے کہیں تیز اور درست ٹائپ کرنے لگیں گے۔",
  "تعلیم کسی بھی ملک کی ترقی کی بنیاد ہے۔ جب بچے پڑھنا اور لکھنا سیکھتے ہیں تو وہ اپنے خاندان اور معاشرے کے لیے نئے راستے کھولتے ہیں۔ ایک اچھا استاد صرف کتاب نہیں پڑھاتا بلکہ سوال پوچھنا اور سوچنا بھی سکھاتا ہے۔",
  "صبح جلدی اٹھنا صحت کے لیے بہت فائدہ مند سمجھا جاتا ہے۔ تازہ ہوا میں تھوڑی دیر چہل قدمی کرنے سے ذہن پرسکون رہتا ہے اور دن کا کام بہتر ہوتا ہے۔ وقت پر کھانا کھانا اور پوری نیند لینا بھی اتنا ہی ضروری ہے۔",
];

const BN_PASSAGES = [
  "আমাদের গ্রামের পাশ দিয়ে একটি ছোট নদী বয়ে গেছে। গরমের দিনে শিশুরা বিকেলে তার পাড়ে খেলতে যায়। বড়রা গাছের ছায়ায় বসে সারাদিনের গল্প করে। বর্ষাকালে নদীর পানি বেড়ে যায় আর মাঠ সবুজ হয়ে ওঠে।",
  "ভালো টাইপ করার জন্য সবচেয়ে দরকারি জিনিস হলো অনুশীলন। প্রতিদিন একটু সময় বের করে মনোযোগ দিয়ে টাইপ করুন। আঙুলগুলো ঠিক জায়গায় রাখুন আর পর্দার দিকে তাকান। শুরুতে গতি কম মনে হবে, কিন্তু কয়েক সপ্তাহের মধ্যেই আপনি আগের চেয়ে দ্রুত আর নির্ভুল টাইপ করতে পারবেন।",
  "শিক্ষা যেকোনো দেশের উন্নতির ভিত্তি। শিশুরা যখন পড়তে আর লিখতে শেখে, তখন তারা নিজের পরিবার আর সমাজের জন্য নতুন পথ খুলে দেয়। একজন ভালো শিক্ষক শুধু বই পড়ান না, প্রশ্ন করতে আর ভাবতেও শেখান।",
  "সকালে তাড়াতাড়ি ঘুম থেকে ওঠা স্বাস্থ্যের জন্য খুব উপকারী। খোলা বাতাসে কিছুক্ষণ হাঁটলে মন শান্ত থাকে আর সারাদিনের কাজ ভালোভাবে হয়। সময়মতো খাওয়া আর পুরো ঘুমানোও সমান জরুরি।",
];

export const LANGS: Record<LangId, Lang> = {
  en: { id: "en", label: "English", dir: "ltr", perLetter: true, end: ".", comma: ",", inscript: false, words: EN_WORDS, passages: EN_PASSAGES },
  hi: { id: "hi", label: "हिन्दी", dir: "ltr", perLetter: false, end: "।", comma: ",", inscript: true, words: HI_WORDS, passages: HI_PASSAGES },
  ur: { id: "ur", label: "اردو", dir: "rtl", perLetter: false, end: "۔", comma: "،", inscript: false, words: UR_WORDS, passages: UR_PASSAGES },
  bn: { id: "bn", label: "বাংলা", dir: "ltr", perLetter: false, end: "।", comma: ",", inscript: true, words: BN_WORDS, passages: BN_PASSAGES },
};
export const LANG_IDS: LangId[] = ["en", "hi", "ur", "bn"];
