export interface Society {
  id: string;
  /** University id. Only "imperial" and "exeter" have rules in university-rules.ts; others are mock listings. */
  university: string;
  name: string;
  /** False for mock listings that are shown but cannot be selected yet. */
  available: boolean;
  /** Example descriptions, written the way a committee member would type them. */
  presets: Array<{ label: string; text: string }>;
}

export interface UniversityEntry {
  id: string;
  label: string;
  /** Short place name used in labels. */
  short: string;
  /** True only where university-rules.ts has real rules. Everything else is a mock listing. */
  supported: boolean;
}

export const UNIVERSITIES: UniversityEntry[] = [
  { id: "imperial", label: "Imperial College Union", short: "Imperial", supported: true },
  { id: "exeter", label: "Exeter Students' Guild", short: "Exeter", supported: true },
  { id: "ucl", label: "UCL Students' Union", short: "UCL", supported: false },
  { id: "kcl", label: "King's College London Students' Union", short: "King's", supported: false },
  { id: "manchester", label: "University of Manchester Students' Union", short: "Manchester", supported: false },
  { id: "warwick", label: "Warwick Students' Union", short: "Warwick", supported: false },
];

export const SOCIETIES: Society[] = [
  {
    id: "imperial-judo",
    university: "imperial",
    available: true,
    name: "Judo Society",
    presets: [
      { label: "BUCS Judo Championships", text: "I'm the Imperial Judo Society president. We're taking 15 judoka to the BUCS Judo Championships on March 13-14, with two nights in a hotel and a hired minibus. Total spend is £800, we'll ask members for £35 each, and one BJA-licensed coach is coming." },
      { label: "London Varsity friendly", text: "I'm organising a friendly for Imperial Judo Society against the UCL, King's and LSE judo clubs. We'll host it on our own mats on campus with 45 players and 3 hours of randori. I'll spend £90 on water and a first-aid kit, and entry is free." },
      { label: "Kyu grading", text: "I'm running a kyu grading day for Imperial Judo Society on campus. 40 members are grading in front of an external BJA examiner. I'll pay the examiner £150 and spend £5 per member on belts and licences." },
      { label: "Loughborough camp", text: "I'm planning an overnight training camp at Loughborough for Imperial Judo Society, with a guest sensei. 20 of us are going, the coach costs £450 and the hostel £650, so I'll ask for £55 each." },
      { label: "Judogi & hoodie order", text: "I'm placing a club order for Imperial Judo Society through the SUMS shop: 25 embroidered hoodies at £35 each and 15 competition judogi at £60 each. The supplier invoice comes to £1,500." },
      { label: "Freshers taster", text: "I'm running a free taster session for Imperial Judo Society at the Ethos sports centre. I expect 60 beginners, we'll lend them judogi, and I'm not spending anything or selling tickets." },
    ],
  },
  {
    id: "imperial-robotics",
    university: "imperial",
    available: true,
    name: "Robotics Society",
    presets: [
      { label: "Robot arena day", text: "I'm organising a robot combat arena day for Imperial Robotics Society in a campus lab. 30 members are bringing robots, I'll spend £220 on arena panels, safety screens and batteries, and entry is free." },
      { label: "Competition travel", text: "I'm taking 8 members from Imperial Robotics Society to a robotics competition in Birmingham on April 18-19. Train tickets and one night in a hotel come to £560, and we'll ask for £25 each." },
      { label: "Kit & parts order", text: "I'm placing an order for Imperial Robotics Society for 3D printer filament, motors and sensors worth £780 from a supplier, to be paid by the society account." },
    ],
  },
  {
    id: "exeter-eurasian",
    university: "exeter",
    available: true,
    name: "Eurasian Society",
    presets: [
      { label: "Lunar New Year gala", text: "I'm organising the Exeter Eurasian Society Lunar New Year gala at an Exeter venue. We expect 180 guests, a lion dance troupe and an external keynote speaker. I'll spend £1,400 and sell £12 tickets through FIXR." },
      { label: "Hotpot night", text: "I'm booking a hotpot night for Exeter Eurasian Society at a restaurant in the city centre. 30 members are coming, I'll collect £18 from each person, and I'll pay the restaurant from the society account." },
      { label: "Dragon boat on the Exe", text: "I'm planning a dragon boat day on the River Exe for Exeter Eurasian Society. 36 of us will be in 3 boats, the hire and coaches cost £720, and I'll charge £20 each. We'll provide life jackets." },
      { label: "Mooncake sale", text: "I'm running a Mid-Autumn Festival mooncake sale for Exeter Eurasian Society on the Forum. I expect about 300 customers, the stock costs me £450, and I'll sell boxes for £4." },
      { label: "Calligraphy workshop", text: "I'm hosting a calligraphy and tea workshop for Exeter Eurasian Society in a campus room. 25 students are coming, I'll pay an external tutor £120, and tickets are £6." },
      { label: "K-pop dance showcase", text: "I'm putting on a K-pop and traditional dance showcase for Exeter Eurasian Society. We have 12 performers and 150 attendees, I need to hire a hall for £500, and tickets will be £8." },
    ],
  },
  {
    id: "exeter-surf",
    university: "exeter",
    available: true,
    name: "Surf Club",
    presets: [
      { label: "Newquay surf weekend", text: "I'm planning an overnight surf weekend in Newquay for Exeter Surf Club. 28 members are coming, the coach costs £650 and the hostel £800, so I'll charge £55 each. Wetsuits and instructors are included." },
      { label: "Beach clean & social", text: "I'm organising a beach clean followed by a barbecue for Exeter Surf Club at Exmouth. 40 members are coming, I'll spend £150 on food and bin bags, and it's free to attend." },
      { label: "Club hoodies", text: "I'm ordering 50 Exeter Surf Club hoodies at £28 each from a supplier. I'll sell them to members at £32, and the invoice is £1,400." },
    ],
  },
  // Mock listings: shown in the picker, not selectable yet.
  { id: "imperial-chess-society", university: "imperial", name: "Chess Society", available: false, presets: [] },
  { id: "imperial-hockey-club", university: "imperial", name: "Hockey Club", available: false, presets: [] },
  { id: "imperial-debating-society", university: "imperial", name: "Debating Society", available: false, presets: [] },
  { id: "exeter-hockey-club", university: "exeter", name: "Hockey Club", available: false, presets: [] },
  { id: "exeter-photography-society", university: "exeter", name: "Photography Society", available: false, presets: [] },
  { id: "ucl-judo-club", university: "ucl", name: "Judo Club", available: false, presets: [] },
  { id: "ucl-film-society", university: "ucl", name: "Film Society", available: false, presets: [] },
  { id: "kcl-judo-club", university: "kcl", name: "Judo Club", available: false, presets: [] },
  { id: "kcl-debating-society", university: "kcl", name: "Debating Society", available: false, presets: [] },
  { id: "manchester-judo-club", university: "manchester", name: "Judo Club", available: false, presets: [] },
  { id: "manchester-ski-club", university: "manchester", name: "Ski Club", available: false, presets: [] },
  { id: "warwick-judo-club", university: "warwick", name: "Judo Club", available: false, presets: [] },
  { id: "warwick-music-society", university: "warwick", name: "Music Society", available: false, presets: [] },
];

export const societiesFor = (u: string) => SOCIETIES.filter((s) => s.university === u);
export const societyById = (id: string) => SOCIETIES.find((s) => s.id === id && s.available);
export const universityOf = (s: Society) => UNIVERSITIES.find((u) => u.id === s.university);
export const fullName = (s: Society) => `${universityOf(s)?.short ?? ""} ${s.name}`.trim();
