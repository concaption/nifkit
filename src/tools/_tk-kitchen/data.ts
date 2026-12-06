// Ingredient densities for the kitchen pack, as grams per US cup (236.6 ml), measured the usual way (flour spooned
// and levelled, brown sugar packed). Sources:
//   ka   = King Arthur Baking, "Ingredient Weight Chart" (kingarthurbaking.com/learn/ingredient-weight-chart)
//   usda = USDA FoodData Central household measures (fdc.nal.usda.gov)
// Values are rounded to the gram; how you fill the cup changes the weight by 10 to 20%, so these are kitchen estimates.

export type Ingredient = { id: string; g: number; src: "ka" | "usda"; group: "flour" | "sugar" | "fat" | "dairy" | "liquid" | "grain" | "leaven" | "other" };

export const US_CUP_ML = 236.5882365;
export const TBSP_ML = 14.78676478125;
export const TSP_ML = 4.92892159375;

export const INGREDIENTS: Ingredient[] = [
  { id: "flourAP", g: 120, src: "ka", group: "flour" },
  { id: "flourBread", g: 120, src: "ka", group: "flour" },
  { id: "flourWhole", g: 113, src: "ka", group: "flour" },
  { id: "flourCake", g: 120, src: "ka", group: "flour" },
  { id: "flourSelfRising", g: 113, src: "ka", group: "flour" },
  { id: "flourAlmond", g: 96, src: "ka", group: "flour" },
  { id: "flourRye", g: 106, src: "ka", group: "flour" },
  { id: "cornmeal", g: 138, src: "ka", group: "flour" },
  { id: "semolina", g: 163, src: "ka", group: "flour" },
  { id: "cornstarch", g: 112, src: "ka", group: "flour" },
  { id: "cocoa", g: 84, src: "ka", group: "flour" },
  { id: "sugar", g: 198, src: "ka", group: "sugar" },
  { id: "sugarBrown", g: 213, src: "ka", group: "sugar" },
  { id: "sugarPowdered", g: 113, src: "ka", group: "sugar" },
  { id: "honey", g: 336, src: "ka", group: "sugar" },
  { id: "maple", g: 312, src: "ka", group: "sugar" },
  { id: "molasses", g: 340, src: "ka", group: "sugar" },
  { id: "butter", g: 227, src: "ka", group: "fat" },
  { id: "oil", g: 218, src: "usda", group: "fat" },
  { id: "peanutButter", g: 270, src: "ka", group: "fat" },
  { id: "water", g: 237, src: "usda", group: "liquid" },
  { id: "milk", g: 244, src: "usda", group: "dairy" },
  { id: "buttermilk", g: 245, src: "usda", group: "dairy" },
  { id: "cream", g: 238, src: "usda", group: "dairy" },
  { id: "yogurt", g: 245, src: "usda", group: "dairy" },
  { id: "sourCream", g: 230, src: "usda", group: "dairy" },
  { id: "creamCheese", g: 232, src: "usda", group: "dairy" },
  { id: "parmesan", g: 100, src: "usda", group: "dairy" },
  { id: "cheddar", g: 113, src: "ka", group: "dairy" },
  { id: "oats", g: 89, src: "ka", group: "grain" },
  { id: "riceWhite", g: 185, src: "usda", group: "grain" },
  { id: "breadcrumbs", g: 112, src: "ka", group: "grain" },
  { id: "panko", g: 50, src: "ka", group: "grain" },
  { id: "chocChips", g: 170, src: "ka", group: "other" },
  { id: "walnuts", g: 113, src: "ka", group: "other" },
  { id: "almondsSliced", g: 86, src: "ka", group: "other" },
  { id: "raisins", g: 149, src: "ka", group: "other" },
  { id: "coconut", g: 85, src: "ka", group: "other" },
  { id: "pumpkin", g: 227, src: "ka", group: "other" },
  { id: "banana", g: 227, src: "ka", group: "other" },
  { id: "bakingPowder", g: 192, src: "ka", group: "leaven" },
  { id: "bakingSoda", g: 288, src: "usda", group: "leaven" },
  { id: "yeast", g: 144, src: "ka", group: "leaven" },
  { id: "saltTable", g: 288, src: "usda", group: "leaven" },
  { id: "saltKosherDC", g: 128, src: "ka", group: "leaven" },
  { id: "saltKosherMorton", g: 240, src: "usda", group: "leaven" },
  { id: "cinnamon", g: 125, src: "usda", group: "leaven" },
];

export const ingredient = (id: string) => INGREDIENTS.find((i) => i.id === id) ?? INGREDIENTS[0];
/** Grams per millilitre. */
export const gPerMl = (id: string) => ingredient(id).g / US_CUP_ML;

/** Cup standards: US customary, US legal (nutrition labels), metric (AU/NZ/CA/UK recipes today) and the old UK imperial cup. */
export const CUPS: { id: string; ml: number }[] = [
  { id: "us", ml: US_CUP_ML },
  { id: "legal", ml: 240 },
  { id: "metric", ml: 250 },
  { id: "imperial", ml: 284.130625 },
];
/** Tablespoons: US 14.8 ml, metric 15 ml, Australian 20 ml. */
export const TBSPS: { id: string; ml: number }[] = [
  { id: "us", ml: TBSP_ML },
  { id: "metric", ml: 15 },
  { id: "au", ml: 20 },
];

/** Gas marks with conventional-oven temperatures (UK cookery standard) and the usual word. */
export const GAS: { mark: number; label: string; c: number; f: number; word: string }[] = [
  { mark: 0.25, label: "1/4", c: 110, f: 225, word: "veryCool" },
  { mark: 0.5, label: "1/2", c: 120, f: 250, word: "veryCool" },
  { mark: 1, label: "1", c: 140, f: 275, word: "cool" },
  { mark: 2, label: "2", c: 150, f: 300, word: "cool" },
  { mark: 3, label: "3", c: 160, f: 325, word: "moderate" },
  { mark: 4, label: "4", c: 180, f: 350, word: "moderate" },
  { mark: 5, label: "5", c: 190, f: 375, word: "moderatelyHot" },
  { mark: 6, label: "6", c: 200, f: 400, word: "moderatelyHot" },
  { mark: 7, label: "7", c: 220, f: 425, word: "hot" },
  { mark: 8, label: "8", c: 230, f: 450, word: "veryHot" },
  { mark: 9, label: "9", c: 240, f: 475, word: "veryHot" },
  { mark: 10, label: "10", c: 260, f: 500, word: "extremelyHot" },
];
export const FAN_OFFSET = 20; // fan (convection) ovens: about 20 °C lower than conventional
export const cToF = (c: number) => (c * 9) / 5 + 32;
export const fToC = (f: number) => ((f - 32) * 5) / 9;
export function nearestGas(c: number) {
  if (c < 100 || c > 270) return null;
  return GAS.reduce((a, b) => (Math.abs(b.c - c) < Math.abs(a.c - c) ? b : a));
}
