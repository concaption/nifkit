// Zmanim (halachic times) from solar positions (_faith/astro, astronomy-engine), written from the published
// definitions: depression angles and proportional hours (sha'ot zmaniyot). Not derived from kosher-zmanim.
// Every opinion is returned so the tool can show the one the user follows; none is presented as "the" time.
//
//   const z = zmanimFor(astro, day, spot, { elevation: false });
//   z.sofZmanShmaGra, z.sofZmanShmaMga72, z.tzeit85 ...   // UTC ms, NaN when the sun never reaches the angle
import type { Astro, Spot } from "../_faith/astro";
import { localMidnight } from "../_faith/zone";

const MIN = 60000;

export type ZmanimOptions = {
  /** Use the place's elevation for sunrise and sunset (some communities, e.g. Jerusalem netz tables). */
  elevation?: boolean;
};

export type Zmanim = ReturnType<typeof zmanimFor>;

/**
 * Sun-angle times around a local day's solar noon: rising in the 12 hours before noon, setting in the 12 hours
 * after it (so a dusk that falls after midnight in summer is still found). Angles are degrees below the horizon
 * (geometric, sun's centre). NaN when the sun never gets that low (high latitudes in summer).
 */
function angles(A: Astro, noon: number, spot: Spot) {
  const L = A.lib;
  const obs = new L.Observer(spot.lat, spot.lng, 0);
  return (deg: number) => {
    const r = L.SearchAltitude(L.Body.Sun, obs, +1, new Date(noon - 12 * 3600000), 0.5, -deg);
    const s = L.SearchAltitude(L.Body.Sun, obs, -1, new Date(noon), 0.5, -deg);
    return { rising: r ? r.date.getTime() : NaN, setting: s ? s.date.getTime() : NaN };
  };
}

export function zmanimFor(A: Astro, day: number, spot: Spot, o: ZmanimOptions = {}) {
  const sp = o.elevation ? spot : { ...spot, elev: 0 };
  const rs = A.sunRiseSet(day, sp, { limb: "upper", refraction: true, dip: !!o.elevation });
  const sunrise = rs.rise;
  const sunset = rs.set;
  const next = A.sunRiseSet(day + 86400000, sp, { limb: "upper", refraction: true, dip: !!o.elevation });
  const L = A.lib;
  const noon = L.SearchHourAngle(L.Body.Sun, new L.Observer(spot.lat, spot.lng, 0), 0, new Date(localMidnight(day, spot.tz)), +1).time.date.getTime();
  const angle = (_A: Astro, _day: number, _spot: Spot, deg: number) => at0(deg);
  const at0 = angles(A, noon, spot);
  const a161 = angle(A, day, spot, 16.1);
  const a198 = angle(A, day, spot, 19.8);
  const a169 = angle(A, day, spot, 16.9);
  const a115 = angle(A, day, spot, 11.5);
  const a110 = angle(A, day, spot, 11);
  const a102 = angle(A, day, spot, 10.2);
  const a6 = angle(A, day, spot, 6);
  const a85 = angle(A, day, spot, 8.5);
  const a7083 = angle(A, day, spot, 7.083);
  const a1324 = angle(A, day, spot, 13.24);
  const amiti = angle(A, day, spot, 1.583);

  /** Proportional hour: a day from `start` to `end` split into 12. */
  const at = (start: number, end: number, hours: number) => start + ((end - start) / 12) * hours;
  const gra = (h: number) => at(sunrise, sunset, h);
  const alot72 = sunrise - 72 * MIN;
  const tzeit72 = sunset + 72 * MIN;
  const mga72 = (h: number) => at(alot72, tzeit72, h);
  const mga161 = (h: number) => at(a161.rising, a161.setting, h);
  const mga198 = (h: number) => at(a198.rising, a198.setting, h);
  const tanya = (h: number) => at(amiti.rising, amiti.setting, h);

  return {
    sunrise,
    sunset,
    chatzotNight: sunset + (next.rise - sunset) / 2,
    alot161: a161.rising,
    alot198: a198.rising,
    alot72,
    alot90: sunrise - 90 * MIN,
    alotTanya: a169.rising,
    misheyakir115: a115.rising,
    misheyakir110: a110.rising,
    misheyakir102: a102.rising,
    dawn: a6.rising,
    sofZmanShmaGra: gra(3),
    sofZmanShmaMga72: mga72(3),
    sofZmanShmaMga161: mga161(3),
    sofZmanShmaMga198: mga198(3),
    sofZmanShmaTanya: tanya(3),
    sofZmanTfillaGra: gra(4),
    sofZmanTfillaMga72: mga72(4),
    sofZmanTfillaMga161: mga161(4),
    sofZmanTfillaMga198: mga198(4),
    sofZmanTfillaTanya: tanya(4),
    chatzot: gra(6),
    minchaGedolaGra: gra(6.5),
    minchaGedolaMga72: mga72(6.5),
    minchaGedolaTanya: tanya(6.5),
    minchaKetanaGra: gra(9.5),
    minchaKetanaMga72: mga72(9.5),
    minchaKetanaTanya: tanya(9.5),
    plagGra: gra(10.75),
    plagMga72: mga72(10.75),
    plagTanya: tanya(10.75),
    /** End of bein hashmashot of Rabbeinu Tam, sun 13.24 degrees below the horizon. */
    beinHashmashot: a1324.setting,
    dusk: a6.setting,
    tzeit85: a85.setting,
    tzeit7083: a7083.setting,
    tzeit42: sunset + 42 * MIN,
    tzeit50: sunset + 50 * MIN,
    tzeit72,
    tzeitTanya: a6.setting,
    /** Length of a proportional hour (GRA), ms. */
    shaahZmanitGra: (sunset - sunrise) / 12,
    shaahZmanitMga72: (tzeit72 - alot72) / 12,
  };
}

export type ZmanKey = keyof Zmanim;

/** Round an instant to the minute, earlier ("floor") for deadlines and later ("ceil") for start times. */
export function roundMinute(ms: number, mode: "nearest" | "floor" | "ceil" = "nearest") {
  if (!Number.isFinite(ms)) return ms;
  const f = mode === "floor" ? Math.floor : mode === "ceil" ? Math.ceil : Math.round;
  return f(ms / MIN) * MIN;
}
