// Common English words by part of speech, chosen to be familiar and family-friendly (games, writing prompts,
// test data). Space separated; base forms only (verbs in the infinitive without "to").

const NOUNS =
  "apple arrow attic badge bakery balloon banana basket beach bear bell bicycle blanket boat book bottle bridge brush bucket butter button cabin cactus cake camera candle canyon carpet castle cave chair chalk cheese cherry chimney circle city clock cloud coast coat coffee comet compass cookie corner cotton country crayon crown cup curtain daisy desert diamond doctor dolphin door dragon drawer dream drum eagle earth engine envelope eraser fabric farm feather fence field finger fire flag flower forest fountain fox garden ghost giant glove goat guitar hammer harbor hat helmet hill honey horse island jacket jelly jungle kettle key kingdom kitchen kite ladder lake lamp lantern leaf lemon letter library lighthouse lion map marble market meadow mirror monkey moon mountain museum needle nest notebook ocean office orange owl paint palace panda paper parrot pebble pencil penguin pepper piano picture pillow pirate planet plate pocket pond potato puzzle queen rabbit radio rain rainbow river robot rocket roof rose sail sandwich saucer scarf school scissors shadow shell ship shoe shovel island skate sky snail snow sock spoon squirrel stairs star station storm street sugar summer sun sweater table teacher teapot tent thunder ticket tiger toast tomato tooth torch tower town train treasure tree truck tulip tunnel turtle umbrella valley vase village violin volcano wagon wallet whale wheel whistle window winter wizard wolf zebra";

const VERBS =
  "accept add admire answer arrive ask bake balance borrow bounce build bump calculate call carry catch celebrate change chase cheer choose clap clean climb close collect color comb cook count cover crawl create cross dance decide deliver describe design dig discover dive drag draw dream drink drive drop explain explore fetch fill find fix float fly fold follow gather giggle give glow grab grow guess hammer help hide hop hug hum imagine invent jog join juggle jump kick knit knock laugh learn lift listen look march measure melt mix move nod open organize paint pack paddle pass plant play point polish pour practice pretend pull push race read reach relax remember repair rescue ride roll run sail scan search sew shake share shout sing sit sketch skip sleep slide smile sneeze solve sort spin splash sprint squeeze stack stir stretch swim swing talk taste teach think throw tickle travel tumble turn type visit walk wander wash watch wave whisper whistle wiggle wink wonder write yawn yell zoom";

const ADJECTIVES =
  "able ancient angry bitter blue bold brave breezy bright brisk bumpy busy calm careful cheerful chilly clever cloudy clumsy colorful cozy crisp crunchy curious curly dazzling deep delicate dizzy dusty eager early easy elegant empty fancy fast fierce fluffy foggy fresh friendly frozen funny fuzzy gentle giant glad glossy golden gorgeous grand green grumpy happy hasty heavy helpful hollow honest huge humble hungry icy jolly juicy kind large lazy light little lively lonely loud lucky magic mighty misty modern muddy narrow neat nervous noisy odd old orange patient perfect plain playful polite proud purple quick quiet rapid rare rich rough round rusty sandy shiny short silent silly sleepy slow small smooth snowy soft sparkly speedy spicy spotted steady sticky stormy strong sunny super sweet swift tall tame tiny tidy tough tricky warm wavy wild windy wise witty wooden young zany";

const ADVERBS =
  "always boldly cleverly curiously fiercely gleefully bravely briefly brightly busily calmly carefully cheerfully clearly closely correctly daily deeply eagerly easily equally exactly fairly finally firmly fondly freely gently gladly gracefully happily honestly hungrily kindly lazily lightly loudly lovingly loyally madly merrily mostly neatly nearly never newly noisily often openly patiently perfectly politely promptly proudly quickly quietly rapidly rarely really safely seldom sharply shyly silently simply slowly smoothly softly soon steadily sternly suddenly surely swiftly tenderly thankfully tightly together truly usually warmly weekly wisely yearly";

export const POS = ["noun", "verb", "adjective", "adverb"] as const;
export type Pos = (typeof POS)[number];

const uniq = (s: string) => [...new Set(s.split(" ").filter(Boolean))];

export const WORDS: Record<Pos, string[]> = {
  noun: uniq(NOUNS),
  verb: uniq(VERBS),
  adjective: uniq(ADJECTIVES),
  adverb: uniq(ADVERBS),
};
