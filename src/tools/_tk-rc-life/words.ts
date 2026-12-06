// Word of the day list for the dictionary tool: 366 English words chosen for Nifkit (one per day of the year).
// Only the words are bundled; definitions are looked up live like any other word.
export const WORDS_OF_THE_DAY = `serendipity ephemeral luminous resilient eloquent meander quintessential ubiquitous sonder petrichor
halcyon wanderlust labyrinth ineffable mellifluous nostalgia candor tenacious whimsical zenith
gregarious lucid audacious benevolent cacophony diligent effervescent frugal gossamer harbinger
idyllic jubilant kindred lethargic magnanimous nebulous oblivious panacea quixotic reverie
sagacious tranquil unfathomable verbose wistful zealous aplomb bucolic cogent dauntless
ebullient fortitude loquacity hubris impetuous juxtapose kaleidoscope laconic maverick nonchalant
opulent paradigm quandary rhetoric sanguine taciturn umbrage vicarious wherewithal yearn
alacrity bellwether conundrum demure enigma felicity gambit hiatus incandescent jargon
kudos limerick mosaic nuance oscillate pensive quagmire rapport scintilla tangible
unabashed vestige winsome zephyr abate bravado catalyst deference elucidate facetious
gumption histrionic inertia jovial knack lackadaisical mundane nimble obsequious paragon
quaint recalcitrant scrupulous tenuous untenable vivacious wry yokel zest acumen
blithe camaraderie debonair esoteric fastidious galvanize hapless iconoclast jocular kinetic
languid meticulous nascent ostentatious perfunctory quell rambunctious sublime truculent unwieldy
verisimilitude wane xenial yeoman abstruse bombastic capricious diaphanous enervate furtive
gallant heuristic insipid juggernaut keen loquacious myriad nefarious obdurate pernicious
querulous ruminate serene trepidation ubiquity vex wily zany acquiesce brusque
clandestine dichotomy emollient fervent gauche harangue idiosyncrasy jaunty kowtow lilt
malleable nadir oblique palpable quip redolent stoic tryst usurp verdant
wizened yonder zealot affable beguile cerebral dulcet epiphany fickle gargantuan
hiraeth imbue jettison knell lugubrious mirth nomad onomatopoeia plethora quiescent
rigmarole solace temerity unctuous vagary whet amicable brevity cadence derelict
eclectic flummox gratitude holistic inimitable jabber kerfuffle lambent magnum nonplussed
orotund pastiche quorum resplendent sycophant tumult upbraid vigilant waft yammer
zenana anomaly bliss cornucopia dither ethereal fathom glean hinterland intrepid
jamboree kitsch lodestar melancholy nexus overture pinnacle quaff rhapsody sojourn
throes umami venerable whimsy aficionado bespoke cogitate dalliance enclave flair
gusto hearth incognito juncture kismet lexicon mirage nocturnal oeuvre penchant
quarry raconteur saunter tapestry undulate vivid woebegone yen adroit bonhomie
chimera demeanor elixir finesse gambol harmony insouciant jest kinship lullaby
maelstrom nirvana oasis panache quasar renaissance scrumptious talisman utopia vignette
wherefore aurora bramble crescendo dapple ember fable glimmer haven inkling
jubilee knoll lagoon marvel nectar orchard prism quest ripple sapling
tempest unison velvet willow yarn zigzag almanac bonfire cascade dusk
equinox firefly grove horizon island jasmine kindle lantern meadow nightfall
ocean pebble quill rainbow solstice thistle umbrella voyage whisper wonder
riddle compass lyric marigold nimbus sonnet nightingale`.split(/\s+/);

/** Day of the year (1-366) in local time. */
export function dayOfYear(d = new Date()) {
  return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 864e5);
}
export const wordOfTheDay = (d = new Date()) => WORDS_OF_THE_DAY[(dayOfYear(d) - 1) % WORDS_OF_THE_DAY.length];
