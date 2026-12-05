// Bundled topic map for the hashtag generator. "broad" tags are general, high-traffic topics; "niche" tags are
// narrower communities. Matching is by keyword stems; no popularity data is claimed.

export type Topic = { id: string; match: string[]; broad: string[]; niche: string[] };

export const TOPICS: Topic[] = [
  { id: "travel", match: ["travel", "trip", "vacation", "holiday", "wander", "backpack", "explore", "journey", "abroad"], broad: ["travel", "travelgram", "wanderlust", "instatravel", "travelphotography", "explore", "vacation"], niche: ["solotravel", "budgettravel", "slowtravel", "travelblogger", "backpacking", "travelguide", "hiddengems", "weekendgetaway", "traveltips"] },
  { id: "photography", match: ["photo", "camera", "shoot", "portrait", "lens", "film", "street"], broad: ["photography", "photooftheday", "photographer", "picoftheday", "instaphoto", "canon", "nikon"], niche: ["streetphotography", "portraitphotography", "filmphotography", "35mm", "goldenhour", "naturephotography", "urbanphotography", "mobilephotography", "lightroom"] },
  { id: "food", match: ["food", "recipe", "cook", "bake", "kitchen", "eat", "dinner", "lunch", "breakfast", "chef", "vegan"], broad: ["food", "foodie", "foodporn", "instafood", "yummy", "delicious", "homemade"], niche: ["easyrecipes", "homecooking", "mealprep", "foodblogger", "plantbased", "veganrecipes", "baking", "comfortfood", "recipeoftheday"] },
  { id: "coffee", match: ["coffee", "cafe", "espresso", "latte", "barista"], broad: ["coffee", "coffeetime", "coffeelover", "cafe", "coffeeaddict"], niche: ["latteart", "specialtycoffee", "barista", "pourover", "coffeeshop", "espresso", "homebarista", "coffeegram"] },
  { id: "fitness", match: ["fit", "gym", "workout", "train", "lift", "run", "muscle", "exercise", "cardio", "yoga"], broad: ["fitness", "gym", "workout", "fitnessmotivation", "fit", "training", "health"], niche: ["homeworkout", "strengthtraining", "fitover40", "running", "yogapractice", "calisthenics", "fitnessjourney", "legday", "personaltrainer"] },
  { id: "fashion", match: ["fashion", "style", "outfit", "ootd", "wear", "dress", "thrift", "clothes"], broad: ["fashion", "style", "ootd", "outfitoftheday", "fashionista", "instafashion", "streetstyle"], niche: ["thrifted", "capsulewardrobe", "slowfashion", "vintagestyle", "sustainablefashion", "styleinspo", "minimalstyle", "whatiwore", "fashionblogger"] },
  { id: "beauty", match: ["beauty", "makeup", "skin", "skincare", "nail", "hair", "glow", "cosmetic"], broad: ["beauty", "makeup", "skincare", "beautytips", "glow", "selfcare"], niche: ["skincareroutine", "cleanbeauty", "makeuptutorial", "nailart", "glowingskin", "naturalhair", "skincaretips", "makeuplooks", "beautyblogger"] },
  { id: "business", match: ["business", "startup", "entrepreneur", "founder", "brand", "smallbusiness", "marketing", "sales", "money"], broad: ["business", "entrepreneur", "smallbusiness", "success", "motivation", "marketing", "startup"], niche: ["shopsmall", "womeninbusiness", "solopreneur", "businesstips", "contentmarketing", "personalbranding", "sidehustle", "founderlife", "buildinpublic"] },
  { id: "tech", match: ["tech", "code", "coding", "developer", "programming", "software", "ai", "app", "web", "gadget"], broad: ["technology", "tech", "coding", "programming", "developer", "innovation", "ai"], niche: ["webdevelopment", "100daysofcode", "javascript", "python", "codinglife", "softwareengineer", "techtips", "machinelearning", "devlife"] },
  { id: "art", match: ["art", "draw", "paint", "illustrat", "sketch", "artist", "design", "doodle"], broad: ["art", "artist", "artwork", "drawing", "illustration", "painting", "creative"], niche: ["sketchbook", "digitalart", "watercolor", "procreate", "artistsoninstagram", "inkdrawing", "characterdesign", "arttips", "dailysketch"] },
  { id: "music", match: ["music", "song", "sing", "guitar", "piano", "band", "beat", "producer", "dj", "rap"], broad: ["music", "musician", "song", "singer", "newmusic", "livemusic"], niche: ["guitarist", "pianocover", "songwriter", "musicproducer", "bedroompop", "indiemusic", "coversong", "beatmaker", "homestudio"] },
  { id: "pets", match: ["dog", "cat", "pet", "puppy", "kitten", "paw"], broad: ["pets", "dogsofinstagram", "catsofinstagram", "petsofinstagram", "dog", "cat", "cute"], niche: ["puppylove", "rescuedog", "adoptdontshop", "catlife", "doglife", "petlovers", "dogtraining", "furbaby", "caturday"] },
  { id: "nature", match: ["nature", "hike", "hiking", "mountain", "forest", "outdoor", "camp", "beach", "sea", "ocean", "sunset"], broad: ["nature", "naturelovers", "outdoors", "landscape", "sunset", "beautiful"], niche: ["hiking", "mountains", "camping", "beachlife", "trailrunning", "getoutside", "wildlife", "forestbathing", "optoutside"] },
  { id: "books", match: ["book", "read", "novel", "author", "writ", "poetry", "library"], broad: ["books", "bookstagram", "reading", "booklover", "read", "writer"], niche: ["bookrecommendations", "currentlyreading", "booktok", "amreading", "writingcommunity", "poetrycommunity", "bookreview", "fantasybooks", "booknerd"] },
  { id: "wellness", match: ["wellness", "mental", "mindful", "meditat", "selfcare", "health", "sleep", "calm"], broad: ["wellness", "selfcare", "mentalhealth", "health", "mindfulness", "wellbeing"], niche: ["mentalhealthmatters", "meditation", "selflove", "healthyhabits", "slowliving", "gratitude", "breathwork", "journaling", "selfcaresunday"] },
  { id: "parenting", match: ["mom", "dad", "parent", "baby", "kid", "family", "toddler", "mum"], broad: ["family", "parenting", "momlife", "baby", "kids", "love"], niche: ["dadlife", "toddlerlife", "newmom", "parentingtips", "momblogger", "familytime", "kidsactivities", "motherhood", "boymom"] },
  { id: "gaming", match: ["game", "gaming", "gamer", "stream", "twitch", "esport", "console", "playstation", "xbox", "nintendo"], broad: ["gaming", "gamer", "videogames", "games", "playstation", "xbox", "nintendo"], niche: ["twitchstreamer", "gamingcommunity", "pcgaming", "retrogaming", "indiegames", "gamingsetup", "esports", "gameplay", "speedrun"] },
  { id: "home", match: ["home", "decor", "interior", "house", "garden", "plant", "diy", "renovat"], broad: ["home", "homedecor", "interiordesign", "interior", "decor", "diy"], niche: ["houseplants", "plantsofinstagram", "homeinspo", "diyhome", "smallspaces", "gardening", "cozyhome", "renovation", "scandinavianhome"] },
  { id: "wedding", match: ["wedding", "bride", "groom", "engaged", "marriage"], broad: ["wedding", "love", "bride", "weddingday", "engaged"], niche: ["weddinginspiration", "bridetobe", "weddingphotography", "weddingplanning", "elopement", "weddingdress", "weddingideas", "justmarried"] },
  { id: "realestate", match: ["realestate", "property", "realtor", "house", "apartment", "home", "rent"], broad: ["realestate", "realtor", "property", "home", "investment"], niche: ["househunting", "firsthomebuyer", "justlisted", "realestateagent", "homeforsale", "propertyinvestment", "dreamhome", "openhouse"] },
  { id: "education", match: ["learn", "study", "student", "teach", "school", "education", "tutor", "language"], broad: ["education", "learning", "study", "student", "teacher", "knowledge"], niche: ["studygram", "studytips", "teachersofinstagram", "languagelearning", "edtech", "onlinelearning", "studymotivation", "homeschool"] },
];

const pick = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");

/** Topics whose match stems appear in the words. */
export function matchTopics(words: string[]): Topic[] {
  const ws = words.map(pick).filter(Boolean);
  return TOPICS.filter((tp) => tp.match.some((m) => ws.some((w) => w.startsWith(m) || (w.length >= 4 && m.startsWith(w)))));
}

/** Tags made from the user's own words: the word, two-word joins and common community suffixes. */
export function fromWords(words: string[]): string[] {
  const ws = [...new Set(words.map(pick).filter((w) => w.length >= 3))];
  const out: string[] = [];
  for (const w of ws) out.push(w, `${w}lover`, `${w}life`, `${w}community`, `${w}tips`, `${w}oftheday`);
  for (let i = 0; i < ws.length; i++) for (let j = 0; j < ws.length; j++) if (i !== j && out.length < 60) out.push(ws[i] + ws[j]);
  return [...new Set(out)];
}

/** Split free text into keyword phrases; a phrase of several words also becomes one joined word. */
export function keywordsOf(text: string) {
  const parts = text
    .split(/[,;\n#]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const words = new Set<string>();
  for (const p of parts) {
    const ws = p.split(/\s+/);
    if (ws.length > 1) words.add(ws.join(""));
    for (const w of ws) words.add(w);
  }
  return [...words];
}
