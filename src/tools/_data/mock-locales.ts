// Locale data for the mock data generator: names, places, phone, postcode and street formats per locale.
// Names in non-Latin scripts are "native|latin" so emails and usernames stay ASCII. All data is made up or
// common words; numbers use reserved or fictional ranges where a country has one.

type Int = (a: number, b: number) => number;
type Pick = <T>(a: T[]) => T;

export type MockLocale = {
  first: string[];
  last: string[];
  /** [city, country, ISO code] */
  cities: [string, string, string][];
  phone: (int: Int) => string;
  zip: (int: Int) => string;
  street: (int: Int, pick: Pick) => string;
  /** Family name first (ja, zh). */
  familyFirst?: boolean;
  /** Join between given and family name in fullName (default " "). */
  sep?: string;
};

const w = (s: string) => s.split(" ");
const pad = (n: number, len: number) => String(n).padStart(len, "0");

export const MOCK_LOCALES: Record<string, MockLocale> = {
  "en-US": {
    first: w("James Mary Robert Patricia John Jennifer Michael Linda David Elizabeth William Barbara Richard Susan Joseph Jessica Thomas Sarah Charles Karen Daniel Emily Matthew Ashley"),
    last: w("Smith Johnson Williams Brown Jones Garcia Miller Davis Rodriguez Martinez Wilson Anderson Taylor Thomas Moore Jackson Martin Lee Thompson White Harris Clark"),
    cities: [["New York", "United States", "US"], ["Austin", "United States", "US"], ["Seattle", "United States", "US"], ["Chicago", "United States", "US"], ["Denver", "United States", "US"], ["Boston", "United States", "US"]],
    phone: (int) => `+1-555-${int(100, 999)}-${int(1000, 9999)}`,
    zip: (int) => pad(int(10000, 99999), 5),
    street: (int, pick) => `${int(1, 9999)} ${pick(w("Main Oak Pine Maple Cedar Elm Washington Lake Hill Park"))} ${pick(w("St Ave Rd Blvd Lane Way Drive"))}`,
  },
  "en-GB": {
    first: w("Oliver George Harry Jack Noah Charlie Jacob Thomas Oscar William Amelia Olivia Isla Emily Poppy Ava Isabella Jessica Lily Sophie Grace Freya"),
    last: w("Smith Jones Taylor Brown Williams Wilson Johnson Davies Robinson Wright Thompson Evans Walker White Roberts Green Hall Wood Jackson Clarke"),
    cities: [["London", "United Kingdom", "GB"], ["Manchester", "United Kingdom", "GB"], ["Bristol", "United Kingdom", "GB"], ["Leeds", "United Kingdom", "GB"], ["Edinburgh", "United Kingdom", "GB"], ["Cardiff", "United Kingdom", "GB"]],
    phone: (int) => `+44 7700 ${pad(int(900000, 900999), 6)}`,
    zip: (int) => `${"ABCEGHJKLMNPRSTWY"[int(0, 16)]}${"ABCEGHJKLMNPRSTWY"[int(0, 16)]}${int(1, 20)} ${int(1, 9)}${"ABDEFGHJLNPQRSTUWXYZ"[int(0, 19)]}${"ABDEFGHJLNPQRSTUWXYZ"[int(0, 19)]}`,
    street: (int, pick) => `${int(1, 250)} ${pick(w("High Station Church Victoria Mill Park Queen King Green London"))} ${pick(w("Street Road Lane Avenue Close Gardens Crescent"))}`,
  },
  "de-DE": {
    first: w("Lukas Leon Finn Jonas Paul Felix Elias Ben Noah Maximilian Emma Mia Hannah Sophia Lena Lea Marie Anna Laura Johanna Clara Lina"),
    last: w("Müller Schmidt Schneider Fischer Weber Meyer Wagner Becker Schulz Hoffmann Koch Richter Klein Wolf Neumann Schwarz Zimmermann Braun Krüger Hartmann"),
    cities: [["Berlin", "Deutschland", "DE"], ["Hamburg", "Deutschland", "DE"], ["München", "Deutschland", "DE"], ["Köln", "Deutschland", "DE"], ["Frankfurt am Main", "Deutschland", "DE"], ["Leipzig", "Deutschland", "DE"]],
    phone: (int) => `+49 151 ${int(1000, 9999)} ${int(1000, 9999)}`,
    zip: (int) => pad(int(1067, 99998), 5),
    street: (int, pick) => `${pick(w("Haupt Bahnhof Garten Schiller Goethe Linden Berg Kirch Schul Wald"))}${pick(w("straße weg allee platz gasse"))} ${int(1, 180)}`,
  },
  "fr-FR": {
    first: w("Gabriel Léo Raphaël Louis Arthur Jules Adam Hugo Lucas Nathan Jade Louise Emma Alice Ambre Lina Rose Chloé Léa Manon Camille Inès"),
    last: w("Martin Bernard Dubois Thomas Robert Richard Petit Durand Leroy Moreau Simon Laurent Lefebvre Michel Garcia David Bertrand Roux Vincent Fournier"),
    cities: [["Paris", "France", "FR"], ["Lyon", "France", "FR"], ["Marseille", "France", "FR"], ["Toulouse", "France", "FR"], ["Bordeaux", "France", "FR"], ["Lille", "France", "FR"]],
    phone: (int) => `+33 6 ${pad(int(0, 99), 2)} ${pad(int(0, 99), 2)} ${pad(int(0, 99), 2)} ${pad(int(0, 99), 2)}`,
    zip: (int) => pad(int(1000, 95999), 5),
    street: (int, pick) => `${int(1, 150)} ${pick(["rue", "avenue", "boulevard", "place", "impasse"])} ${pick(["de la République", "Victor Hugo", "des Lilas", "du Moulin", "Jean Jaurès", "de la Gare", "Pasteur", "des Écoles"])}`,
  },
  "es-ES": {
    first: w("Hugo Martín Lucas Mateo Leo Daniel Alejandro Pablo Manuel Álvaro Lucía Sofía Martina María Julia Paula Valeria Emma Daniela Carla Alba Noa"),
    last: w("García Rodríguez González Fernández López Martínez Sánchez Pérez Gómez Martín Jiménez Ruiz Hernández Díaz Moreno Muñoz Álvarez Romero Alonso Navarro"),
    cities: [["Madrid", "España", "ES"], ["Barcelona", "España", "ES"], ["Valencia", "España", "ES"], ["Sevilla", "España", "ES"], ["Zaragoza", "España", "ES"], ["Málaga", "España", "ES"]],
    phone: (int) => `+34 6${int(10, 99)} ${int(100, 999)} ${int(100, 999)}`,
    zip: (int) => pad(int(1001, 52999), 5),
    street: (int, pick) => `${pick(["Calle", "Avenida", "Plaza", "Paseo"])} ${pick(["Mayor", "de la Paz", "del Sol", "Real", "de Cervantes", "Nueva", "del Carmen", "de Goya"])}, ${int(1, 150)}`,
  },
  "it-IT": {
    first: w("Leonardo Francesco Alessandro Lorenzo Mattia Andrea Gabriele Riccardo Tommaso Edoardo Sofia Giulia Aurora Alice Ginevra Emma Giorgia Beatrice Greta Martina Chiara Anna"),
    last: w("Rossi Russo Ferrari Esposito Bianchi Romano Colombo Ricci Marino Greco Bruno Gallo Conti De Luca Mancini Costa Giordano Rizzo Lombardi Moretti"),
    cities: [["Roma", "Italia", "IT"], ["Milano", "Italia", "IT"], ["Napoli", "Italia", "IT"], ["Torino", "Italia", "IT"], ["Bologna", "Italia", "IT"], ["Firenze", "Italia", "IT"]],
    phone: (int) => `+39 3${int(20, 49)} ${int(100, 999)} ${int(1000, 9999)}`,
    zip: (int) => pad(int(10, 98168), 5),
    street: (int, pick) => `${pick(["Via", "Viale", "Piazza", "Corso"])} ${pick(["Roma", "Garibaldi", "Mazzini", "Dante", "Verdi", "Cavour", "Marconi", "della Repubblica"])} ${int(1, 200)}`,
  },
  "pt-BR": {
    first: w("Miguel Arthur Gael Heitor Theo Davi Gabriel Bernardo Samuel João Helena Alice Laura Maria Valentina Heloísa Sophia Isabella Manuela Júlia Cecília Lívia"),
    last: w("Silva Santos Oliveira Souza Rodrigues Ferreira Alves Pereira Lima Gomes Costa Ribeiro Martins Carvalho Almeida Lopes Soares Fernandes Vieira Barbosa"),
    cities: [["São Paulo", "Brasil", "BR"], ["Rio de Janeiro", "Brasil", "BR"], ["Belo Horizonte", "Brasil", "BR"], ["Salvador", "Brasil", "BR"], ["Curitiba", "Brasil", "BR"], ["Recife", "Brasil", "BR"]],
    phone: (int) => `+55 11 9${int(1000, 9999)}-${int(1000, 9999)}`,
    zip: (int) => `${pad(int(1000, 99999), 5)}-${pad(int(0, 999), 3)}`,
    street: (int, pick) => `${pick(["Rua", "Avenida", "Travessa", "Alameda"])} ${pick(["das Flores", "Brasil", "São João", "Paulista", "Sete de Setembro", "XV de Novembro", "da Paz", "Santos Dumont"])}, ${int(1, 2500)}`,
  },
  "nl-NL": {
    first: w("Noah Sem Liam Lucas Daan Finn Levi Luuk Mees James Emma Julia Mila Tess Sophie Zoë Sara Nora Yara Eva Lotte Saar"),
    last: ["de Jong", "Jansen", "de Vries", "van den Berg", "van Dijk", "Bakker", "Janssen", "Visser", "Smit", "Meijer", "de Boer", "Mulder", "de Groot", "Bos", "Vos", "Peters", "Hendriks"],
    cities: [["Amsterdam", "Nederland", "NL"], ["Rotterdam", "Nederland", "NL"], ["Utrecht", "Nederland", "NL"], ["Den Haag", "Nederland", "NL"], ["Eindhoven", "Nederland", "NL"], ["Groningen", "Nederland", "NL"]],
    phone: (int) => `+31 6 ${int(1000, 9999)} ${int(1000, 9999)}`,
    zip: (int) => `${int(1000, 9999)} ${"ABCDEFGHJKLMNPRSTVWXZ"[int(0, 20)]}${"ABCDEFGHJKLMNPRSTVWXZ"[int(0, 20)]}`,
    street: (int, pick) => `${pick(["Kerk", "Dorps", "School", "Molen", "Haven", "Prinsen", "Heren", "Linden"])}${pick(["straat", "weg", "laan", "gracht", "plein"])} ${int(1, 250)}`,
  },
  "ja-JP": {
    first: ["翔|Sho", "蓮|Ren", "大翔|Hiroto", "陽向|Hinata", "湊|Minato", "悠真|Yuma", "健太|Kenta", "拓海|Takumi", "陽菜|Hina", "結衣|Yui", "葵|Aoi", "さくら|Sakura", "美咲|Misaki", "愛|Ai", "花子|Hanako", "優奈|Yuna"],
    last: ["佐藤|Sato", "鈴木|Suzuki", "高橋|Takahashi", "田中|Tanaka", "伊藤|Ito", "渡辺|Watanabe", "山本|Yamamoto", "中村|Nakamura", "小林|Kobayashi", "加藤|Kato", "吉田|Yoshida", "山田|Yamada"],
    cities: [["東京", "日本", "JP"], ["大阪", "日本", "JP"], ["横浜", "日本", "JP"], ["名古屋", "日本", "JP"], ["札幌", "日本", "JP"], ["福岡", "日本", "JP"]],
    phone: (int) => `+81 90-${int(1000, 9999)}-${int(1000, 9999)}`,
    zip: (int) => `${pad(int(100, 999), 3)}-${pad(int(0, 9999), 4)}`,
    street: (int, pick) => `${pick(["中央", "本町", "緑町", "桜木町", "旭町", "栄町"])}${int(1, 9)}-${int(1, 30)}-${int(1, 20)}`,
    familyFirst: true,
    sep: " ",
  },
  "zh-CN": {
    first: ["伟|Wei", "芳|Fang", "娜|Na", "秀英|Xiuying", "敏|Min", "静|Jing", "丽|Li", "强|Qiang", "磊|Lei", "军|Jun", "洋|Yang", "勇|Yong", "艳|Yan", "杰|Jie", "涛|Tao", "明|Ming"],
    last: ["王|Wang", "李|Li", "张|Zhang", "刘|Liu", "陈|Chen", "杨|Yang", "黄|Huang", "赵|Zhao", "吴|Wu", "周|Zhou", "徐|Xu", "孙|Sun"],
    cities: [["北京", "中国", "CN"], ["上海", "中国", "CN"], ["广州", "中国", "CN"], ["深圳", "中国", "CN"], ["成都", "中国", "CN"], ["杭州", "中国", "CN"]],
    phone: (int) => `+86 13${int(0, 9)} ${int(1000, 9999)} ${int(1000, 9999)}`,
    zip: (int) => pad(int(100000, 850000), 6),
    street: (int, pick) => `${pick(["人民路", "中山路", "解放路", "建设路", "和平路", "长江路"])}${int(1, 999)}号`,
    familyFirst: true,
    sep: "",
  },
  "hi-IN": {
    first: w("Aarav Vivaan Aditya Arjun Reyansh Sai Krishna Ishaan Rohan Kabir Aadhya Ananya Diya Saanvi Priya Isha Kavya Meera Riya Pooja Neha Sneha"),
    last: w("Sharma Verma Gupta Patel Singh Kumar Reddy Iyer Nair Mehta Joshi Rao Desai Kapoor Malhotra Chopra Bose Das Agarwal Mishra"),
    cities: [["Mumbai", "India", "IN"], ["Delhi", "India", "IN"], ["Bengaluru", "India", "IN"], ["Hyderabad", "India", "IN"], ["Pune", "India", "IN"], ["Chennai", "India", "IN"]],
    phone: (int) => `+91 9${int(1000, 9999)} ${int(10000, 99999)}`,
    zip: (int) => String(int(110001, 855999)),
    street: (int, pick) => `${int(1, 500)}, ${pick(["MG Road", "Station Road", "Gandhi Nagar", "Nehru Marg", "Park Street", "Lake View Road", "Sector 12", "Civil Lines"])}`,
  },
  "ar-SA": {
    first: ["محمد|Mohammed", "أحمد|Ahmed", "عبدالله|Abdullah", "خالد|Khalid", "فهد|Fahad", "سعود|Saud", "عمر|Omar", "يوسف|Yousef", "فاطمة|Fatimah", "نورة|Noura", "سارة|Sarah", "ريم|Reem", "لينا|Lina", "هند|Hind", "مريم|Maryam", "جود|Joud"],
    last: ["العتيبي|Alotaibi", "القحطاني|Alqahtani", "الغامدي|Alghamdi", "الشمري|Alshammari", "الدوسري|Aldosari", "الحربي|Alharbi", "الزهراني|Alzahrani", "المطيري|Almutairi", "السبيعي|Alsubaie", "العنزي|Alanazi"],
    cities: [["الرياض", "السعودية", "SA"], ["جدة", "السعودية", "SA"], ["مكة", "السعودية", "SA"], ["المدينة", "السعودية", "SA"], ["الدمام", "السعودية", "SA"], ["الخبر", "السعودية", "SA"]],
    phone: (int) => `+966 5${int(0, 9)} ${int(100, 999)} ${int(1000, 9999)}`,
    zip: (int) => pad(int(11000, 34999), 5),
    street: (int, pick) => `${int(1, 9999)} ${pick(["طريق الملك فهد", "شارع العليا", "طريق الملك عبدالعزيز", "شارع التحلية", "طريق الأمير سلطان", "شارع الستين"])}`,
  },
};

export const MOCK_LOCALE_CODES = Object.keys(MOCK_LOCALES);
