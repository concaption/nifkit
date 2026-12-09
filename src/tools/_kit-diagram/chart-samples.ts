// Example datasets for chart-maker, one per chart family, so every chart type has something real to show.
import type { ChartSpec, ChartType } from "./chart";
import { parseTable, type Table } from "./table";

export type ChartSample = { id: string; type: ChartType; csv: string; spec: Partial<ChartSpec> };

export const CHART_SAMPLES: ChartSample[] = [
  {
    id: "sales",
    type: "bar",
    csv: "Quarter,Online,In store,Wholesale\nQ1,42000,31000,18000\nQ2,51000,29500,21000\nQ3,58500,27000,24500\nQ4,71000,34000,26000",
    spec: { title: "Revenue by channel", subtitle: "2026, in US dollars", fmt: { style: "compact", decimals: null, prefix: "$", suffix: "", sep: "en" }, barMode: "grouped", yTitle: "", source: "Source: internal sales report" },
  },
  {
    id: "visitors",
    type: "line",
    csv: "Month,Website,App\nJan,12400,8100\nFeb,13900,8800\nMar,15200,9900\nApr,14800,11200\nMay,17100,12800\nJun,19400,14100\nJul,18800,15900\nAug,21300,17400\nSep,23900,18200\nOct,24600,20100\nNov,26800,21900\nDec,29400,23800",
    spec: { title: "Monthly visitors", subtitle: "Unique users per month", fmt: { style: "compact", decimals: null, prefix: "", suffix: "", sep: "en" }, smooth: true, zero: true },
  },
  {
    id: "share",
    type: "donut",
    csv: "Browser,Share\nChrome,64.7\nSafari,18.6\nEdge,5.3\nFirefox,2.8\nSamsung Internet,2.5\nOther,6.1",
    spec: { title: "Browser market share", subtitle: "Share of page views, %", fmt: { style: "auto", decimals: null, prefix: "", suffix: "%", sep: "en" } },
  },
  {
    id: "height",
    type: "scatter",
    csv: "Name,Height (cm),Weight (kg)\nAva,162,55\nBen,178,74\nCara,170,63\nDan,185,82\nEli,158,51\nFay,167,60\nGus,181,79\nHal,174,70\nIvy,165,57\nJon,190,88\nKai,176,71\nLea,160,54",
    spec: { title: "Height and weight", xTitle: "Height (cm)", yTitle: "Weight (kg)", zero: false, values: false },
  },
  {
    id: "countries",
    type: "bubble",
    csv: "Country,Life expectancy,GDP per person,Population (m)\nJapan,84.5,33800,124\nGermany,81.4,52700,84\nBrazil,75.8,10200,216\nIndia,70.8,2500,1428\nNigeria,54.5,1600,224\nUSA,79.3,80400,335\nMexico,75.1,13900,129\nIndonesia,71.9,4900,278",
    spec: { title: "Health and wealth", subtitle: "Bubble size is population", xTitle: "Life expectancy (years)", yTitle: "GDP per person", xCol: 1, yCol: 2, sizeCol: 3, zero: false, values: true, fmt: { style: "compact", decimals: null, prefix: "$", suffix: "", sep: "en" } },
  },
  {
    id: "scores",
    type: "histogram",
    csv: "Student,Score\n" + [72, 85, 64, 91, 78, 69, 88, 95, 57, 74, 81, 77, 83, 66, 90, 73, 79, 86, 62, 70, 84, 76, 68, 92, 80, 75, 87, 71, 59, 82].map((s, i) => `S${i + 1},${s}`).join("\n"),
    spec: { title: "Exam scores", subtitle: "30 students", yTitle: "Students", xTitle: "Score", bins: 0 },
  },
  {
    id: "skills",
    type: "radar",
    csv: "Skill,Ana,Ben\nDesign,8,5\nCode,6,9\nWriting,9,6\nData,5,8\nSpeaking,7,6\nResearch,8,7",
    spec: { title: "Team skills", subtitle: "Self rated, 0 to 10", yMin: 0, yMax: 10 },
  },
];

export function sampleTable(id: string): Table {
  const s = CHART_SAMPLES.find((x) => x.id === id) ?? CHART_SAMPLES[0];
  return parseTable(s.csv)!;
}

/** The sample that best fits a chart type. */
export function sampleFor(type: ChartType): ChartSample {
  const map: Partial<Record<ChartType, string>> = { bar: "sales", line: "visitors", area: "visitors", pie: "share", donut: "share", scatter: "height", bubble: "countries", histogram: "scores", radar: "skills" };
  return CHART_SAMPLES.find((x) => x.id === map[type]) ?? CHART_SAMPLES[0];
}
