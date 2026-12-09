// Example timelines for timeline-maker: one dated (scales by date), one with free labels (evenly spaced).
import type { TEvent, TimelineDoc } from "./timeline";

let n = 0;
const ev = (start: string, title: string, text = "", extra: Partial<TEvent> = {}): TEvent => ({ id: `s${n++}`, kind: "event", start, end: "", title, text, color: "", icon: "", ...extra });

export type TimelineSample = { id: string; doc: Pick<TimelineDoc, "title" | "subtitle" | "orient" | "spacing" | "alternate"> & { events: TEvent[] } };

export const TIMELINE_SAMPLES: TimelineSample[] = [
  {
    id: "space",
    doc: {
      title: "The space age",
      subtitle: "Milestones of human spaceflight",
      orient: "h",
      spacing: "scaled",
      alternate: true,
      events: [
        ev("1955", "Space Race", "", { kind: "era", end: "1975" }),
        ev("1957-10-04", "Sputnik 1", "The first artificial satellite reaches orbit.", { icon: "rocket" }),
        ev("1961-04-12", "First human in space", "Yuri Gagarin orbits Earth once in 108 minutes.", { icon: "person" }),
        ev("1969-07-20", "Moon landing", "Apollo 11 lands; two astronauts walk on the Moon.", { icon: "flag" }),
        ev("1971", "Space stations", "Salyut 1 to Mir: long stays in orbit.", { kind: "range", end: "2001" }),
        ev("1981-04-12", "First Shuttle flight", "A reusable orbiter flies for the first time."),
        ev("1990-04-24", "Hubble launched", "A telescope above the atmosphere.", { icon: "globe" }),
        ev("1998-11-20", "ISS first module", "Assembly of the International Space Station begins.", { icon: "star" }),
      ],
    },
  },
  {
    id: "roadmap",
    doc: {
      title: "Product roadmap",
      subtitle: "Next four quarters",
      orient: "h",
      spacing: "even",
      alternate: false,
      events: [
        ev("Q1", "Beta", "Invite 200 early users and collect feedback.", { icon: "bolt" }),
        ev("Q2", "Public launch", "Pricing page, onboarding and docs.", { icon: "rocket" }),
        ev("Q3", "Mobile apps", "iOS and Android with offline mode.", { icon: "code" }),
        ev("Q4", "Teams", "Shared workspaces, roles and billing.", { icon: "person" }),
      ],
    },
  },
  {
    id: "history",
    doc: {
      title: "Our story",
      subtitle: "From a garage to 40 people",
      orient: "v",
      spacing: "scaled",
      alternate: true,
      events: [
        ev("2014-03", "Founded", "Two friends start building in a garage.", { icon: "home" }),
        ev("2015-09", "First customer", "A local bakery signs up.", { icon: "heart" }),
        ev("2017-06", "Seed round", "Raised to hire the first ten people.", { icon: "money" }),
        ev("2019-01", "New office", "Moved downtown.", { icon: "home" }),
        ev("2021-11", "10,000 customers", "Word of mouth did most of the work.", { icon: "trophy" }),
        ev("2024-05", "Award", "Best small software company in the region.", { icon: "star" }),
      ],
    },
  },
];
