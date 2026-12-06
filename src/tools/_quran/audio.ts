// Recitation audio for the quran pack: one MP3 per ayah from the public everyayah.com mirror
// (https://everyayah.com/data/<folder>/<sss><aaa>.mp3). Folder names checked against the live site on
// 2026-12-06 (HTTP 206 for 001001, 002286 and 114006 in each, CORS open). Only the file is requested.
export type Reciter = { id: string; folder: string; name: string; style: "murattal" | "mujawwad" | "muallim" };

export const RECITERS: Reciter[] = [
  { id: "alafasy", folder: "Alafasy_128kbps", name: "Mishary Rashid Alafasy", style: "murattal" },
  { id: "husary", folder: "Husary_128kbps", name: "Mahmoud Khalil Al-Husary", style: "murattal" },
  { id: "husary-muallim", folder: "Husary_Muallim_128kbps", name: "Mahmoud Khalil Al-Husary", style: "muallim" },
  { id: "minshawy", folder: "Minshawy_Murattal_128kbps", name: "Mohamed Siddiq El-Minshawi", style: "murattal" },
  { id: "abdulbasit", folder: "Abdul_Basit_Murattal_192kbps", name: "Abdul Basit Abdul Samad", style: "murattal" },
  { id: "abdulbasit-mujawwad", folder: "Abdul_Basit_Mujawwad_128kbps", name: "Abdul Basit Abdul Samad", style: "mujawwad" },
  { id: "sudais", folder: "Abdurrahmaan_As-Sudais_192kbps", name: "Abdur-Rahman As-Sudais", style: "murattal" },
  { id: "shuraym", folder: "Saood_ash-Shuraym_128kbps", name: "Saud Ash-Shuraim", style: "murattal" },
  { id: "muaiqly", folder: "Maher_AlMuaiqly_64kbps", name: "Maher Al-Muaiqly", style: "murattal" },
];
export const AUDIO_HOST = "everyayah.com";
const pad = (n: number) => String(n).padStart(3, "0");
export const audioUrl = (folder: string, s: number, a: number) => `https://${AUDIO_HOST}/data/${folder}/${pad(s)}${pad(a)}.mp3`;
/** Surahs whose recitation starts with a separate basmala file (all but 1, where it is ayah 1, and 9). */
export const needsBasmala = (s: number) => s !== 1 && s !== 9;
