// Welded and seamless wrought steel pipe: nominal pipe size (NPS), DN, outside diameter and nominal wall
// thickness by schedule, in inches, as widely published from ASME B36.10M (carbon steel: 10-160, STD, XS,
// XXS) and ASME B36.19M (stainless: 5S, 10S, 40S, 80S). Inside diameter, areas and mass per length are
// computed. Verify with the governing standard before ordering or designing.
export const SCHEDULES = ["5S", "10S", "10", "20", "30", "STD", "40", "40S", "60", "XS", "80", "80S", "100", "120", "140", "160", "XXS"] as const;
export type Schedule = (typeof SCHEDULES)[number];

export type Pipe = { nps: string; dn: number; od: number; walls: Partial<Record<Schedule, number>> };

type W = Partial<Record<Schedule, number>>;
const P = (nps: string, dn: number, od: number, walls: W): Pipe => ({ nps, dn, od, walls });
// Up to NPS 8, STD = 40 = 40S and XS = 80 = 80S.
const small = (s40: number, s80: number, extra: W = {}): W => ({ STD: s40, "40": s40, "40S": s40, XS: s80, "80": s80, "80S": s80, ...extra });

export const PIPES: Pipe[] = [
  P("1/8", 6, 0.405, small(0.068, 0.095, { "10S": 0.049 })),
  P("1/4", 8, 0.54, small(0.088, 0.119, { "10S": 0.065 })),
  P("3/8", 10, 0.675, small(0.091, 0.126, { "10S": 0.065 })),
  P("1/2", 15, 0.84, small(0.109, 0.147, { "5S": 0.065, "10S": 0.083, "160": 0.188, XXS: 0.294 })),
  P("3/4", 20, 1.05, small(0.113, 0.154, { "5S": 0.065, "10S": 0.083, "160": 0.219, XXS: 0.308 })),
  P("1", 25, 1.315, small(0.133, 0.179, { "5S": 0.065, "10S": 0.109, "160": 0.25, XXS: 0.358 })),
  P("1-1/4", 32, 1.66, small(0.14, 0.191, { "5S": 0.065, "10S": 0.109, "160": 0.25, XXS: 0.382 })),
  P("1-1/2", 40, 1.9, small(0.145, 0.2, { "5S": 0.065, "10S": 0.109, "160": 0.281, XXS: 0.4 })),
  P("2", 50, 2.375, small(0.154, 0.218, { "5S": 0.065, "10S": 0.109, "160": 0.344, XXS: 0.436 })),
  P("2-1/2", 65, 2.875, small(0.203, 0.276, { "5S": 0.083, "10S": 0.12, "160": 0.375, XXS: 0.552 })),
  P("3", 80, 3.5, small(0.216, 0.3, { "5S": 0.083, "10S": 0.12, "160": 0.438, XXS: 0.6 })),
  P("3-1/2", 90, 4.0, small(0.226, 0.318, { "5S": 0.083, "10S": 0.12 })),
  P("4", 100, 4.5, small(0.237, 0.337, { "5S": 0.083, "10S": 0.12, "120": 0.438, "160": 0.531, XXS: 0.674 })),
  P("5", 125, 5.563, small(0.258, 0.375, { "5S": 0.109, "10S": 0.134, "120": 0.5, "160": 0.625, XXS: 0.75 })),
  P("6", 150, 6.625, small(0.28, 0.432, { "5S": 0.109, "10S": 0.134, "120": 0.562, "160": 0.719, XXS: 0.864 })),
  P("8", 200, 8.625, small(0.322, 0.5, { "5S": 0.109, "10S": 0.148, "20": 0.25, "30": 0.277, "60": 0.406, "100": 0.594, "120": 0.719, "140": 0.812, "160": 0.906, XXS: 0.875 })),
  P("10", 250, 10.75, { "5S": 0.134, "10S": 0.165, "20": 0.25, "30": 0.307, STD: 0.365, "40": 0.365, "40S": 0.365, "60": 0.5, XS: 0.5, "80S": 0.5, "80": 0.594, "100": 0.719, "120": 0.844, "140": 1.0, "160": 1.125, XXS: 1.0 }),
  P("12", 300, 12.75, { "5S": 0.156, "10S": 0.18, "20": 0.25, "30": 0.33, STD: 0.375, "40S": 0.375, "40": 0.406, XS: 0.5, "80S": 0.5, "60": 0.562, "80": 0.688, "100": 0.844, "120": 1.0, "140": 1.125, "160": 1.312, XXS: 1.0 }),
  P("14", 350, 14.0, { "5S": 0.156, "10S": 0.188, "10": 0.25, "20": 0.312, "30": 0.375, STD: 0.375, "40": 0.438, XS: 0.5, "60": 0.594, "80": 0.75, "100": 0.938, "120": 1.094, "140": 1.25, "160": 1.406 }),
  P("16", 400, 16.0, { "5S": 0.165, "10S": 0.188, "10": 0.25, "20": 0.312, "30": 0.375, STD: 0.375, "40": 0.5, XS: 0.5, "60": 0.656, "80": 0.844, "100": 1.031, "120": 1.219, "140": 1.438, "160": 1.594 }),
  P("18", 450, 18.0, { "5S": 0.165, "10S": 0.188, "10": 0.25, "20": 0.312, "30": 0.438, STD: 0.375, "40": 0.562, XS: 0.5, "60": 0.75, "80": 0.938, "100": 1.156, "120": 1.375, "140": 1.562, "160": 1.781 }),
  P("20", 500, 20.0, { "5S": 0.188, "10S": 0.218, "10": 0.25, "20": 0.375, "30": 0.5, STD: 0.375, "40": 0.594, XS: 0.5, "60": 0.812, "80": 1.031, "100": 1.281, "120": 1.5, "140": 1.75, "160": 1.969 }),
  P("24", 600, 24.0, { "5S": 0.218, "10S": 0.25, "10": 0.25, "20": 0.375, "30": 0.562, STD: 0.375, "40": 0.688, XS: 0.5, "60": 0.969, "80": 1.219, "100": 1.531, "120": 1.812, "140": 2.062, "160": 2.344 }),
];

/** Steel pipe mass per length (kg/m) from OD and wall in mm, density 7850 kg/m3. */
export function steelKgPerM(odMm: number, tMm: number) {
  return (Math.PI * (odMm - tMm) * tMm * 7850) / 1e6;
}

export function pipeCalc(odIn: number, tIn: number) {
  const idIn = odIn - 2 * tIn;
  const odMm = odIn * 25.4, tMm = tIn * 25.4, idMm = idIn * 25.4;
  return {
    idIn,
    odMm,
    tMm,
    idMm,
    flowIn2: (Math.PI / 4) * idIn * idIn,
    flowMm2: (Math.PI / 4) * idMm * idMm,
    metalMm2: (Math.PI / 4) * (odMm * odMm - idMm * idMm),
    kgPerM: steelKgPerM(odMm, tMm),
    lbPerFt: 10.69 * (odIn - tIn) * tIn,
    waterKgPerM: ((Math.PI / 4) * idMm * idMm) / 1000, // litres per metre = kg/m of water
  };
}
