// Moved to the shared faith module (src/tools/_faith/place.tsx) so every time-of-day tool uses one
// place picker and one remembered place. Kept as a re-export for the Islamic tools.
export { PlacePicker, placeTx, usePlace, nearest, type Place } from "../_faith/place";
