/**
 * Films on their way, shown on the homepage as "Coming soon". Edit this list by hand.
 * `date` is the release day (YYYY-MM-DD); `dateLabel` replaces it when only the month is known.
 * An entry drops off the list once its date (or month, for `dateLabel` entries) has passed.
 */
export interface ComingSoonFilm {
  title: string;
  language: string; // a language category slug from categories.ts
  date: string;
  dateLabel?: string;
  note?: string;
}

export const COMING_SOON: ComingSoonFilm[] = [
  { title: "Athimanoharam", language: "malayalam", date: "2026-12-24", note: "Mohanlal, Meera Jasmine" },
  { title: "Padayaatra", language: "malayalam", date: "2026-12-31", dateLabel: "31 Dec?", note: "Mammootty · may move to 15 Jan" },
  { title: "Mission: Cross 2", language: "korean", date: "2026-12-25", note: "Hwang Jung-min · streaming" },
  { title: "Colony", language: "korean", date: "2027-01-01", note: "Yeon Sang-ho" },
  { title: "Living with the King", language: "korean", date: "2027-01-08" },
  { title: "Thagappan", language: "tamil", date: "2026-12-24", note: "Jiiva" },
  { title: "MoonWalk", language: "tamil", date: "2026-12-24", note: "Prabhu Deva" },
  { title: "Dayangaram", language: "tamil", date: "2026-12-25" },
  { title: "Love & War", language: "hindi", date: "2027-01-21", note: "Sanjay Leela Bhansali" },
  { title: "Shri Ram Janmabhoomi", language: "hindi", date: "2027-01-22", note: "Anupam Kher" },
  { title: "Golmaal 5", language: "hindi", date: "2027-01-31", dateLabel: "Jan", note: "Ajay Devgn, Akshay Kumar" },
  { title: "Dada", language: "telugu", date: "2026-12-24", note: "Balakrishna, Kajal Aggarwal" },
  { title: "King 100", language: "telugu", date: "2026-12-24", note: "Nagarjuna, Tabu" },
  { title: "Rowdy Janardhana", language: "telugu", date: "2026-12-25", note: "Vijay Deverakonda" },
  { title: "Pendulum", language: "english", date: "2027-01-01", note: "Joseph Gordon-Levitt" },
  { title: "Artificial", language: "english", date: "2027-01-08", note: "Andrew Garfield" },
  { title: "The Liberation", language: "english", date: "2027-01-08" },
  { title: "Billy Knight", language: "english", date: "2027-01-08" },
  { title: "Hurricanna", language: "english", date: "2027-01-08" },
  { title: "The Beekeeper 2", language: "english", date: "2027-01-15" },
  { title: "Children of Blood and Bone", language: "english", date: "2027-01-15" },
  { title: "River", language: "english", date: "2027-01-15", note: "Jane Levy" },
  { title: "Lords of War", language: "english", date: "2027-01-22", note: "Nicolas Cage" },
  { title: "Air Bud Returns", language: "english", date: "2027-01-22" },
  { title: "Slayground", language: "english", date: "2027-01-29" },
  { title: "Drag", language: "english", date: "2027-01-29" },
];

/** Films not yet released, soonest first. */
export function upcomingFilms(today = new Date()): ComingSoonFilm[] {
  const todayIso = today.toISOString().slice(0, 10);
  return COMING_SOON.filter((f) => f.date >= todayIso).sort((a, b) => a.date.localeCompare(b.date));
}
