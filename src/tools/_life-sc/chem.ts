// Element data and a small compound table for the Element Mixer (life-sc). Pure data and logic, no React.

export type Cat = "am" | "ae" | "tm" | "pt" | "ml" | "nm" | "hg" | "ng" | "ln" | "ac";
export type El = { z: number; sym: string; name: string; cat: Cat; ox: number; row: number; col: number };

// symbol, name, category, most common ion charge (0 = none / not reactive / unknown)
const RAW =
  "H,Hydrogen,nm,1|He,Helium,ng,0|Li,Lithium,am,1|Be,Beryllium,ae,2|B,Boron,ml,3|C,Carbon,nm,4|N,Nitrogen,nm,-3|O,Oxygen,nm,-2|F,Fluorine,hg,-1|Ne,Neon,ng,0|" +
  "Na,Sodium,am,1|Mg,Magnesium,ae,2|Al,Aluminium,pt,3|Si,Silicon,ml,4|P,Phosphorus,nm,-3|S,Sulfur,nm,-2|Cl,Chlorine,hg,-1|Ar,Argon,ng,0|" +
  "K,Potassium,am,1|Ca,Calcium,ae,2|Sc,Scandium,tm,3|Ti,Titanium,tm,4|V,Vanadium,tm,5|Cr,Chromium,tm,3|Mn,Manganese,tm,2|Fe,Iron,tm,3|Co,Cobalt,tm,2|Ni,Nickel,tm,2|Cu,Copper,tm,2|Zn,Zinc,tm,2|Ga,Gallium,pt,3|Ge,Germanium,ml,4|As,Arsenic,ml,-3|Se,Selenium,nm,-2|Br,Bromine,hg,-1|Kr,Krypton,ng,0|" +
  "Rb,Rubidium,am,1|Sr,Strontium,ae,2|Y,Yttrium,tm,3|Zr,Zirconium,tm,4|Nb,Niobium,tm,5|Mo,Molybdenum,tm,6|Tc,Technetium,tm,7|Ru,Ruthenium,tm,3|Rh,Rhodium,tm,3|Pd,Palladium,tm,2|Ag,Silver,tm,1|Cd,Cadmium,tm,2|In,Indium,pt,3|Sn,Tin,pt,4|Sb,Antimony,ml,3|Te,Tellurium,ml,-2|I,Iodine,hg,-1|Xe,Xenon,ng,0|" +
  "Cs,Caesium,am,1|Ba,Barium,ae,2|La,Lanthanum,ln,3|Ce,Cerium,ln,3|Pr,Praseodymium,ln,3|Nd,Neodymium,ln,3|Pm,Promethium,ln,3|Sm,Samarium,ln,3|Eu,Europium,ln,3|Gd,Gadolinium,ln,3|Tb,Terbium,ln,3|Dy,Dysprosium,ln,3|Ho,Holmium,ln,3|Er,Erbium,ln,3|Tm,Thulium,ln,3|Yb,Ytterbium,ln,3|Lu,Lutetium,ln,3|" +
  "Hf,Hafnium,tm,4|Ta,Tantalum,tm,5|W,Tungsten,tm,6|Re,Rhenium,tm,7|Os,Osmium,tm,4|Ir,Iridium,tm,4|Pt,Platinum,tm,2|Au,Gold,tm,3|Hg,Mercury,tm,2|Tl,Thallium,pt,1|Pb,Lead,pt,2|Bi,Bismuth,pt,3|Po,Polonium,ml,2|At,Astatine,hg,-1|Rn,Radon,ng,0|" +
  "Fr,Francium,am,1|Ra,Radium,ae,2|Ac,Actinium,ac,3|Th,Thorium,ac,4|Pa,Protactinium,ac,5|U,Uranium,ac,6|Np,Neptunium,ac,5|Pu,Plutonium,ac,4|Am,Americium,ac,3|Cm,Curium,ac,3|Bk,Berkelium,ac,3|Cf,Californium,ac,3|Es,Einsteinium,ac,3|Fm,Fermium,ac,3|Md,Mendelevium,ac,3|No,Nobelium,ac,2|Lr,Lawrencium,ac,3|" +
  "Rf,Rutherfordium,tm,0|Db,Dubnium,tm,0|Sg,Seaborgium,tm,0|Bh,Bohrium,tm,0|Hs,Hassium,tm,0|Mt,Meitnerium,tm,0|Ds,Darmstadtium,tm,0|Rg,Roentgenium,tm,0|Cn,Copernicium,tm,0|Nh,Nihonium,pt,0|Fl,Flerovium,pt,0|Mc,Moscovium,pt,0|Lv,Livermorium,pt,0|Ts,Tennessine,hg,0|Og,Oganesson,ng,0";

/** Row and column (1-based) in the 18-column table; lanthanides on row 9 and actinides on row 10. */
function place(z: number): [number, number] {
  if (z === 1) return [1, 1];
  if (z === 2) return [1, 18];
  const starts = [3, 11, 19, 37, 55, 87];
  let p = 0;
  for (let i = 0; i < starts.length; i++) if (z >= starts[i]) p = i;
  const row = p + 2;
  const k = z - starts[p];
  if (row <= 3) return [row, k < 2 ? k + 1 : k + 11];
  if (row <= 5) return [row, k + 1];
  // periods 6 and 7
  if (k < 2) return [row, k + 1];
  if (k < 17) return [row === 6 ? 9 : 10, k + 1]; // f-block: columns 3..17
  return [row, k - 13];
}

export const ELEMENTS: El[] = RAW.split("|").map((s, i) => {
  const [sym, name, cat, ox] = s.split(",");
  const [row, col] = place(i + 1);
  return { z: i + 1, sym, name, cat: cat as Cat, ox: Number(ox), row, col };
});
export const BY_SYM = new Map(ELEMENTS.map((e) => [e.sym, e]));

export type Kind = "ionic" | "covalent" | "acid" | "base" | "salt" | "element" | "organic";
export type Compound = { f: string; name: string; kind: Kind; fact: string; els: Record<string, number> };

/** Parse a formula such as "Ca(OH)2" or "C6H12O6" into element counts. */
export function parseFormula(f: string): Record<string, number> {
  const stack: Record<string, number>[] = [{}];
  const re = /([A-Z][a-z]?)(\d*)|(\()|(\))(\d*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(f))) {
    if (m[1]) {
      const top = stack[stack.length - 1];
      top[m[1]] = (top[m[1]] ?? 0) + (m[2] ? Number(m[2]) : 1);
    } else if (m[3]) stack.push({});
    else if (m[4]) {
      const g = stack.pop()!;
      const k = m[5] ? Number(m[5]) : 1;
      const top = stack[stack.length - 1];
      for (const [e, n] of Object.entries(g)) top[e] = (top[e] ?? 0) + n * k;
    }
  }
  return stack[0];
}

// formula | name | kind | short fact
const CRAW = `H2O|Water|covalent|Covers about 71% of Earth's surface; the only common substance found naturally as solid, liquid and gas.
H2O2|Hydrogen peroxide|covalent|A mild antiseptic and bleach that slowly breaks down into water and oxygen.
NaCl|Sodium chloride (table salt)|ionic|A reactive metal and a toxic gas combine into the salt on your table.
KCl|Potassium chloride|ionic|Used as a salt substitute and as fertiliser (potash).
CaCl2|Calcium chloride|ionic|Spread on roads to melt ice; it releases heat as it dissolves.
MgCl2|Magnesium chloride|ionic|Found in sea water; used in tofu making and de-icing.
LiCl|Lithium chloride|ionic|So hygroscopic it pulls water out of the air; used in dehumidifiers.
NaF|Sodium fluoride|ionic|Added to some toothpastes to strengthen tooth enamel.
KI|Potassium iodide|ionic|Added to iodised salt; also taken to protect the thyroid after radiation leaks.
NaI|Sodium iodide|ionic|Used in radiation detectors and as an iodine supplement.
AgCl|Silver chloride|ionic|Darkens in light; used in early photography and reference electrodes.
MgO|Magnesium oxide|ionic|The bright white ash left when magnesium ribbon burns.
CaO|Calcium oxide (quicklime)|ionic|Reacts with water so strongly it can boil it; used in cement.
Al2O3|Aluminium oxide|ionic|Corundum; with traces of other metals it forms rubies and sapphires.
Fe2O3|Iron(III) oxide (rust)|ionic|The red-brown rust that forms when iron meets oxygen and water.
FeO|Iron(II) oxide|ionic|A black powder; unstable in air, where it turns into other iron oxides.
Fe3O4|Iron(II,III) oxide (magnetite)|ionic|The most magnetic natural mineral; lodestones are made of it.
CuO|Copper(II) oxide|ionic|The black coating on heated copper; gives glass and glazes a blue-green colour.
Cu2O|Copper(I) oxide|ionic|A red oxide used in antifouling paint on ship hulls.
ZnO|Zinc oxide|ionic|The white mineral sunscreen and nappy cream ingredient.
TiO2|Titanium dioxide|ionic|The bright white pigment in paint, paper and toothpaste.
SiO2|Silicon dioxide (quartz)|covalent|Sand and quartz; the main ingredient of glass.
SiC|Silicon carbide|covalent|Nearly as hard as diamond; used in grinding wheels and electric car chips.
CO2|Carbon dioxide|covalent|Exhaled by animals, used by plants; the gas in fizzy drinks.
CO|Carbon monoxide|covalent|A colourless, odourless and toxic gas from incomplete burning.
CS2|Carbon disulfide|covalent|A volatile solvent used to make rayon fibre.
CH4|Methane|organic|The main part of natural gas and a strong greenhouse gas.
C2H6|Ethane|organic|The second part of natural gas, used to make plastics.
C3H8|Propane|organic|Bottled gas for barbecues and heaters.
C4H10|Butane|organic|The fuel in pocket lighters and camping stoves.
C2H4|Ethylene|organic|A plant hormone that ripens fruit, and the building block of polythene.
C2H2|Acetylene|organic|Burns with oxygen at over 3,000 degrees C in welding torches.
C6H6|Benzene|organic|A ring-shaped molecule at the root of aromatic chemistry.
C2H6O|Ethanol|organic|The alcohol in drinks, also used as a fuel and disinfectant.
CH4O|Methanol|organic|Wood alcohol: a fuel and solvent, toxic to drink.
C2H4O2|Acetic acid|acid|Gives vinegar its sour taste and smell.
C6H12O6|Glucose|organic|The sugar cells burn for energy; made by plants in photosynthesis.
C12H22O11|Sucrose|organic|Table sugar, from sugar cane or sugar beet.
C8H10N4O2|Caffeine|organic|The stimulant in coffee, tea and cola.
C9H8O4|Aspirin|organic|Acetylsalicylic acid, a painkiller first sold in 1899.
CHCl3|Chloroform|covalent|An early anaesthetic, now a lab solvent.
CCl4|Carbon tetrachloride|covalent|Once used in fire extinguishers; now restricted because it harms the ozone layer.
NH3|Ammonia|covalent|Made by the Haber process; the base of most fertilisers.
N2O|Nitrous oxide|covalent|Laughing gas, used as an anaesthetic and in whipped cream cans.
NO|Nitric oxide|covalent|A signalling molecule in the body that widens blood vessels.
NO2|Nitrogen dioxide|covalent|The brown gas in city smog.
HCN|Hydrogen cyanide|covalent|A highly toxic gas with a faint smell of bitter almonds.
HCl|Hydrochloric acid|acid|Your stomach makes it to digest food.
HF|Hydrofluoric acid|acid|Weak, yet one of the few acids that etch glass.
HBr|Hydrobromic acid|acid|A strong acid used to make bromide compounds.
HI|Hydroiodic acid|acid|One of the strongest common acids.
H2S|Hydrogen sulfide|covalent|The rotten-egg smell of volcanoes and drains.
H2SO4|Sulfuric acid|acid|The most produced industrial chemical; used in car batteries.
HNO3|Nitric acid|acid|Used to make fertilisers and explosives.
H3PO4|Phosphoric acid|acid|Gives cola drinks their tang; also a rust remover.
H2CO3|Carbonic acid|acid|Forms when carbon dioxide dissolves in water, as in soda.
NaOH|Sodium hydroxide (lye)|base|A strong base used to make soap and unclog drains.
KOH|Potassium hydroxide|base|Used in soft soaps and alkaline batteries.
Ca(OH)2|Calcium hydroxide (slaked lime)|base|Used in mortar, plaster and to lower soil acidity.
Mg(OH)2|Magnesium hydroxide|base|Milk of magnesia, an antacid.
NaHCO3|Sodium bicarbonate|salt|Baking soda: releases carbon dioxide to make dough rise.
Na2CO3|Sodium carbonate|salt|Washing soda, used to soften water and make glass.
CaCO3|Calcium carbonate|salt|Chalk, limestone, marble, eggshells and seashells.
KNO3|Potassium nitrate|salt|Saltpetre: the oxidiser in black powder.
NaNO3|Sodium nitrate|salt|Chile saltpetre, a fertiliser and food preservative.
NH4Cl|Ammonium chloride|salt|Sal ammoniac, used in liquorice and as a soldering flux.
AgNO3|Silver nitrate|salt|Turns skin black on contact; used in photography and medicine.
MgSO4|Magnesium sulfate|salt|Epsom salt, used in bath soaks.
CuSO4|Copper(II) sulfate|salt|Forms bright blue crystals; used to kill algae and fungi.
CaSO4|Calcium sulfate|salt|Gypsum and plaster of Paris.
BaSO4|Barium sulfate|salt|Swallowed before X-rays because it shows up clearly.
NaClO|Sodium hypochlorite|salt|Household bleach.
KMnO4|Potassium permanganate|salt|Deep purple crystals; a strong oxidiser and disinfectant.
SO2|Sulfur dioxide|covalent|Released by volcanoes; used as a preservative in wine.
SO3|Sulfur trioxide|covalent|Reacts with water to make sulfuric acid.
P4O10|Phosphorus pentoxide|covalent|A drying agent that grabs water from almost anything.
PCl3|Phosphorus trichloride|covalent|A starting material for many pesticides.
ZnS|Zinc sulfide|ionic|Glows in the dark when activated; the mineral sphalerite.
PbS|Lead(II) sulfide|ionic|Galena, the main ore of lead; used in early crystal radios.
FeS2|Iron pyrite|ionic|Fool's gold: shiny, brassy and worthless.
HgS|Mercury(II) sulfide|ionic|Cinnabar, the red pigment vermilion.
UO2|Uranium dioxide|ionic|The fuel inside most nuclear reactor rods.
NaH|Sodium hydride|ionic|A strong base used in organic chemistry; reacts violently with water.
O3|Ozone|element|A layer high in the atmosphere that blocks most UV light.
H2|Hydrogen gas|element|The lightest gas; fuel for rockets and fuel cells.
O2|Oxygen gas|element|About 21% of the air you breathe.
N2|Nitrogen gas|element|About 78% of the air; very unreactive because of its triple bond.
Cl2|Chlorine gas|element|A yellow-green toxic gas used to disinfect water.
F2|Fluorine gas|element|The most reactive element of all.
Br2|Bromine|element|One of only two elements that are liquid at room temperature.
I2|Iodine|element|Shiny purple-black crystals that turn straight into violet vapour.`;

export const COMPOUNDS: Compound[] = CRAW.split("\n").map((l) => {
  const [f, name, kind, fact] = l.split("|");
  return { f, name, kind: kind as Kind, fact, els: parseFormula(f) };
});

const key = (els: Record<string, number>) =>
  Object.entries(els)
    .filter(([, n]) => n > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([e, n]) => `${e}${n}`)
    .join("");
const setKey = (els: Record<string, number>) =>
  Object.keys(els)
    .filter((e) => els[e] > 0)
    .sort()
    .join(",");

const ANION: Record<string, string> = { O: "oxide", S: "sulfide", N: "nitride", P: "phosphide", F: "fluoride", Cl: "chloride", Br: "bromide", I: "iodide", H: "hydride", Se: "selenide", Te: "telluride", C: "carbide", As: "arsenide", At: "astatide" };
const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII"];
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const sub = (n: number) => (n === 1 ? "" : String(n));

export type MixResult =
  | { type: "exact"; compound: Compound; others: Compound[] }
  | { type: "same"; compounds: Compound[]; need: string }
  | { type: "predicted"; f: string; name: string; els: Record<string, number> }
  | { type: "noble"; el: El }
  | { type: "metal"; els: El[] }
  | { type: "unstable"; el: El }
  | { type: "empty" }
  | { type: "single"; el: El }
  | { type: "none" };

/** What happens when these atoms are mixed. */
export function mix(lab: Record<string, number>): MixResult {
  const syms = Object.keys(lab).filter((s) => lab[s] > 0);
  if (!syms.length) return { type: "empty" };
  const els = syms.map((s) => BY_SYM.get(s)!).filter(Boolean);
  const exact = COMPOUNDS.find((c) => key(c.els) === key(lab));
  const sameSet = COMPOUNDS.filter((c) => setKey(c.els) === setKey(lab));
  if (exact) return { type: "exact", compound: exact, others: sameSet.filter((c) => c !== exact) };
  const unstable = els.find((e) => e.z > 103);
  if (unstable) return { type: "unstable", el: unstable };
  const noble = els.find((e) => e.cat === "ng");
  if (noble) return { type: "noble", el: noble };
  if (sameSet.length) return { type: "same", compounds: sameSet, need: key(sameSet[0].els) };
  if (els.length === 1) return { type: "single", el: els[0] };
  // Binary ionic prediction: one metal + one non-metal with opposite charges.
  if (els.length === 2) {
    const metalCats: Cat[] = ["am", "ae", "tm", "pt", "ln", "ac"];
    const m = els.find((e) => metalCats.includes(e.cat) && e.ox > 0);
    const n = els.find((e) => e !== m && ANION[e.sym]);
    if (m && n) {
      const a = Math.abs(n.sym === "H" ? -1 : n.sym === "C" ? -4 : n.sym === "Si" ? -4 : n.ox < 0 ? n.ox : -2);
      const c = m.ox;
      const g = gcd(c, a);
      const x = a / g,
        y = c / g;
      const roman = m.cat === "tm" && !["Zn", "Ag", "Sc", "Y", "Cd"].includes(m.sym) ? `(${ROMAN[c] ?? c})` : "";
      return { type: "predicted", f: `${m.sym}${sub(x)}${n.sym}${sub(y)}`, name: `${m.name}${roman} ${ANION[n.sym]}`, els: { [m.sym]: x, [n.sym]: y } };
    }
    if (els.every((e) => metalCats.includes(e.cat))) return { type: "metal", els };
  }
  if (els.every((e) => ["am", "ae", "tm", "pt", "ln", "ac"].includes(e.cat))) return { type: "metal", els };
  return { type: "none" };
}

/** Compounds that use at least all the elements in the lab (for suggestions). */
export function suggestions(lab: Record<string, number>, max = 8) {
  const syms = Object.keys(lab).filter((s) => lab[s] > 0);
  if (!syms.length) return [];
  return COMPOUNDS.filter((c) => syms.every((s) => c.els[s])).slice(0, max);
}
