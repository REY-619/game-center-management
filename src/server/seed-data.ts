import {
  type Booking,
  type Branch,
  type Game,
  type MenuItem,
  type Payment,
  type PlaySession,
  type PricingRule,
  type Station,
  type User,
  type WalletTransaction,
  bookingQuote,
  sessionBill,
} from '@/lib/domain';

export interface Db {
  branches: Branch[];
  stations: Station[];
  games: Game[];
  users: User[];
  bookings: Booking[];
  sessions: PlaySession[];
  walletTransactions: WalletTransaction[];
  menu: MenuItem[];
  pricingRules: PricingRule[];
}

const MIN = 60_000;

export const GAMES: Game[] = [
  { id: 'g-valorant', title: 'Valorant', genre: 'Tactical Shooter', coverImage: null, maxPlayers: 10, platforms: ['PC_VIP', 'PC_STANDARD'] },
  { id: 'g-cs2', title: 'Counter-Strike 2', genre: 'Tactical Shooter', coverImage: null, maxPlayers: 10, platforms: ['PC_VIP', 'PC_STANDARD'] },
  { id: 'g-fc25', title: 'EA Sports FC 25', genre: 'Sports', coverImage: null, maxPlayers: 4, platforms: ['PS5', 'PC_VIP'] },
  { id: 'g-gt7', title: 'Gran Turismo 7', genre: 'Racing', coverImage: null, maxPlayers: 2, platforms: ['PS5', 'SIM_RACING'] },
  { id: 'g-f124', title: 'F1 24', genre: 'Racing', coverImage: null, maxPlayers: 2, platforms: ['SIM_RACING', 'PC_VIP', 'PS5'] },
  { id: 'g-tekken8', title: 'Tekken 8', genre: 'Fighting', coverImage: null, maxPlayers: 2, platforms: ['PS5', 'PC_VIP'] },
  { id: 'g-cod', title: 'Call of Duty: Black Ops 6', genre: 'Shooter', coverImage: null, maxPlayers: 4, platforms: ['PS5', 'PC_VIP', 'PC_STANDARD'] },
  { id: 'g-beatsaber', title: 'Beat Saber', genre: 'Rhythm', coverImage: null, maxPlayers: 1, platforms: ['VR'] },
  { id: 'g-alyx', title: 'Half-Life: Alyx', genre: 'Adventure', coverImage: null, maxPlayers: 1, platforms: ['VR'] },
  { id: 'g-fortnite', title: 'Fortnite', genre: 'Battle Royale', coverImage: null, maxPlayers: 4, platforms: ['PS5', 'PC_VIP', 'PC_STANDARD'] },
];

const gamesFor = (cat: Station['category']) => GAMES.filter((g) => g.platforms.includes(cat)).map((g) => g.id);

const BRANCHES: Branch[] = [
  {
    id: 'br-bandra',
    slug: 'mumbai-bandra',
    name: 'Bandra Arena',
    address: '14 Hill Road, Bandra West',
    city: 'Mumbai',
    timezone: 'Asia/Kolkata',
    operatingHours: { open: '10:00', close: '24:00' },
    taxRate: 0.18,
  },
  {
    id: 'br-indiranagar',
    slug: 'bengaluru-indiranagar',
    name: 'Indiranagar Hub',
    address: '100 Feet Road, HAL 2nd Stage',
    city: 'Bengaluru',
    timezone: 'Asia/Kolkata',
    operatingHours: { open: '11:00', close: '24:00' },
    taxRate: 0.18,
  },
];

type StationSeed = [id: string, branchId: string, name: string, cat: Station['category'], rate: number, ctrl: number, specs: string, status?: Station['status']];

const STATION_SEED: StationSeed[] = [
  ['st-b-ps1', 'br-bandra', 'PS5 Bay 01', 'PS5', 200, 50, '65" OLED · DualSense Edge'],
  ['st-b-ps2', 'br-bandra', 'PS5 Bay 02', 'PS5', 200, 50, '55" QLED · 4 controllers'],
  ['st-b-vip1', 'br-bandra', 'VIP Rig 01', 'PC_VIP', 300, 0, 'RTX 4090 · 360Hz OLED'],
  ['st-b-vip2', 'br-bandra', 'VIP Rig 02', 'PC_VIP', 300, 0, 'RTX 4090 · 360Hz OLED'],
  ['st-b-pc1', 'br-bandra', 'Arena PC 01', 'PC_STANDARD', 150, 0, 'RTX 4070 · 240Hz'],
  ['st-b-sim1', 'br-bandra', 'Sim Pod 01', 'SIM_RACING', 400, 0, 'Fanatec DD · triple 32"'],
  ['st-i-ps1', 'br-indiranagar', 'PS5 Lounge A', 'PS5', 180, 40, '65" OLED · couch for 4'],
  ['st-i-pc1', 'br-indiranagar', 'Arena PC 01', 'PC_STANDARD', 120, 0, 'RTX 4070 · 240Hz'],
  ['st-i-pc2', 'br-indiranagar', 'Arena PC 02', 'PC_STANDARD', 120, 0, 'RTX 4070 · 240Hz'],
  ['st-i-vip1', 'br-indiranagar', 'VIP Rig 01', 'PC_VIP', 280, 0, 'RTX 4090 · 480Hz OLED'],
  ['st-i-vr1', 'br-indiranagar', 'VR Pod 01', 'VR', 350, 0, 'Meta Quest 3 · 3×3m arena'],
  ['st-i-sim1', 'br-indiranagar', 'Sim Pod 01', 'SIM_RACING', 380, 0, 'Moza R16 · 49" ultrawide', 'MAINTENANCE'],
];

const MENU: MenuItem[] = [
  { id: 'm-cola', name: 'Cola (330ml)', category: 'DRINK', price: 60 },
  { id: 'm-energy', name: 'Energy Drink', category: 'DRINK', price: 140 },
  { id: 'm-coldbrew', name: 'Cold Brew', category: 'DRINK', price: 180 },
  { id: 'm-water', name: 'Mineral Water', category: 'DRINK', price: 30 },
  { id: 'm-fries', name: 'Peri-Peri Fries', category: 'SNACK', price: 150 },
  { id: 'm-nachos', name: 'Loaded Nachos', category: 'SNACK', price: 220 },
  { id: 'm-popcorn', name: 'Caramel Popcorn', category: 'SNACK', price: 120 },
  { id: 'm-burger', name: 'Smash Burger', category: 'MEAL', price: 320 },
  { id: 'm-pizza', name: 'Margherita Pizza', category: 'MEAL', price: 380 },
];

const rule = (r: Partial<PricingRule> & Pick<PricingRule, 'id' | 'name' | 'type'>): PricingRule => ({
  branchId: null,
  category: null,
  adjustmentType: 'PERCENT',
  adjustmentValue: 0,
  baseHourlyRate: null,
  extraControllerRate: null,
  minHours: null,
  minStations: null,
  startTime: null,
  endTime: null,
  daysOfWeek: [],
  active: true,
  ...r,
});

const RULES: PricingRule[] = [
  rule({ id: 'pr-peak', name: 'Weekend prime time', type: 'PEAK_HOUR', adjustmentValue: 25, startTime: '18:00', endTime: '23:00', daysOfWeek: [5, 6, 0] }),
  rule({ id: 'pr-happy', name: 'Weekday happy hour', type: 'HAPPY_HOUR', adjustmentValue: -20, startTime: '11:00', endTime: '16:00', daysOfWeek: [1, 2, 3, 4] }),
  rule({ id: 'pr-party-ps5', name: 'PS5 party pack', type: 'GROUP_PACKAGE', category: 'PS5', adjustmentType: 'FLAT', adjustmentValue: 150, minHours: 3, minStations: 2 }),
  rule({ id: 'pr-party-pc', name: 'LAN party pack', type: 'GROUP_PACKAGE', category: 'PC_STANDARD', adjustmentType: 'FLAT', adjustmentValue: 100, minHours: 3, minStations: 2 }),
];

/** One rate card rule per branch × category, matching the seeded station rates. */
function baseRateRules(stations: Station[]): PricingRule[] {
  const seen = new Map<string, PricingRule>();
  for (const st of stations) {
    const key = `${st.branchId}:${st.category}`;
    if (seen.has(key)) continue;
    seen.set(key, rule({
      id: `pr-base-${st.branchId.replace('br-', '')}-${st.category.toLowerCase().replace('_', '-')}`,
      name: `${st.category.replace('_', ' ')} base rate`,
      type: 'BASE_RATE',
      branchId: st.branchId,
      category: st.category,
      baseHourlyRate: st.hourlyRate,
      extraControllerRate: st.extraControllerRate,
    }));
  }
  return [...seen.values()];
}

const USERS: User[] = [
  { id: 'u-aarav', name: 'Aarav Mehta', email: 'aarav@example.com', phone: '+91 98200 11111', walletBalance: 1500 },
  { id: 'u-isha', name: 'Isha Rao', email: 'isha@example.com', phone: '+91 98450 22222', walletBalance: 820 },
  { id: 'u-kabir', name: 'Kabir Singh', email: 'kabir@example.com', phone: '+91 99000 33333', walletBalance: 300 },
];

/** Builds a fresh database snapshot. Live sessions are placed relative to `now` so timers are mid-play. */
export function buildSeed(now = Date.now()): Db {
  const stations: Station[] = STATION_SEED.map(([id, branchId, name, category, hourlyRate, extraControllerRate, specs, status]) => ({
    id,
    branchId,
    name,
    category,
    specs,
    hourlyRate,
    extraControllerRate,
    status: status ?? 'AVAILABLE',
    installedGames: gamesFor(category),
  }));

  const iso = (t: number) => new Date(t).toISOString();
  const session = (
    id: string,
    stationId: string,
    customerName: string,
    startedMinAgo: number,
    durationMin: number | null,
    extra: Partial<PlaySession> = {},
  ): PlaySession => {
    const station = stations.find((s) => s.id === stationId)!;
    const start = now - startedMinAgo * MIN;
    return {
      id,
      bookingId: null,
      branchId: station.branchId,
      stationId,
      customerName,
      playerCount: 1,
      extraControllers: 0,
      actualStartTime: iso(start),
      scheduledEndTime: durationMin === null ? null : iso(start + durationMin * MIN),
      pausedAt: null,
      accumulatedPauseSeconds: 0,
      fnbItems: [],
      endedAt: null,
      finalBillAmount: null,
      gameId: null,
      refundedAt: null,
      refundAmount: null,
      payments: [],
      ...extra,
    };
  };

  const sessions: PlaySession[] = [
    session('se-1', 'st-b-ps1', 'Rohan & friends', 73, 120, {
      gameId: 'g-fc25',
      playerCount: 4,
      extraControllers: 2,
      fnbItems: [{ itemId: 'm-nachos', name: 'Loaded Nachos', unitPrice: 220, qty: 1 }],
    }),
    session('se-2', 'st-b-vip1', 'Aarav Mehta', 57, 60, {
      gameId: 'g-valorant',
      fnbItems: [{ itemId: 'm-energy', name: 'Energy Drink', unitPrice: 140, qty: 2 }],
    }),
    session('se-3', 'st-b-sim1', 'Neha K.', 64, 60, { gameId: 'g-f124' }),
    session('se-4', 'st-i-vip1', 'Isha Rao', 35, 120, {
      gameId: 'g-cs2',
      pausedAt: iso(now - 4 * MIN),
      accumulatedPauseSeconds: 120,
    }),
    session('se-5', 'st-i-pc1', 'Walk-in · Dev', 48, null, {
      gameId: 'g-fortnite',
      fnbItems: [{ itemId: 'm-cola', name: 'Cola (330ml)', unitPrice: 60, qty: 1 }],
    }),
  ];

  // Sessions already settled earlier today, so the owner dashboard has history to show.
  const rules = [...RULES, ...baseRateRules(stations)];
  const settled: [string, string, string, number, number, string, Payment['method']][] = [
    ['se-h1', 'st-b-ps2', 'Sana & crew', 290, 120, 'g-fc25', 'UPI'],
    ['se-h2', 'st-b-pc1', 'Walk-in · Om', 250, 60, 'g-valorant', 'CASH'],
    ['se-h3', 'st-b-vip2', 'Kunal', 200, 90, 'g-cs2', 'CARD'],
    ['se-h4', 'st-i-ps1', 'Ritu & Varun', 260, 120, 'g-tekken8', 'UPI'],
    ['se-h5', 'st-i-vr1', 'Ananya', 150, 60, 'g-beatsaber', 'CARD'],
    ['se-h6', 'st-i-pc2', 'Walk-in · Raj', 180, 90, 'g-fortnite', 'CASH'],
  ];
  for (const [sid, stationId, name, startedMinAgo, durationMin, gameId, method] of settled) {
    const s = session(sid, stationId, name, startedMinAgo, durationMin, { gameId });
    const end = Date.parse(s.actualStartTime) + durationMin * MIN;
    const station = stations.find((x) => x.id === stationId)!;
    const branch = BRANCHES.find((b) => b.id === station.branchId)!;
    const bill = sessionBill({ session: s, station, branch, rules, booking: null, now: end });
    s.endedAt = iso(end);
    s.finalBillAmount = bill.total;
    s.payments = [{ method, amount: bill.due, userId: null }];
    sessions.push(s);
  }

  // Upcoming bookings later today (branch local time), rounded to the next half hour.
  const bookings: Booking[] = [];
  const addBooking = (code: string, stationId: string, name: string, offsetMin: number, durationMin: number, players = 1, gameId: string | null = null) => {
    const station = stations.find((s) => s.id === stationId)!;
    const branch = BRANCHES.find((b) => b.id === station.branchId)!;
    const start = Math.ceil((now + offsetMin * MIN) / (30 * MIN)) * 30 * MIN;
    const quote = bookingQuote({ station, branch, rules, start: new Date(start), minutes: durationMin, extraControllers: 0, snacks: [] });
    bookings.push({
      id: `bk-${code.toLowerCase()}`,
      code,
      branchId: branch.id,
      stationId,
      userId: null,
      customerName: name,
      customerEmail: `${name.split(' ')[0].toLowerCase()}@example.com`,
      customerPhone: null,
      startTime: iso(start),
      endTime: iso(start + durationMin * MIN),
      playerCount: players,
      extraControllers: 0,
      snacks: [],
      status: 'CONFIRMED',
      totalAmount: quote.total,
      paymentStatus: 'PAID',
      paymentMethod: 'UPI',
      gameId,
      groupSize: 1,
      refundedAt: null,
      createdAt: iso(now - 24 * 60 * MIN),
    });
  };
  addBooking('GZ-4F7KQ', 'st-b-ps2', 'Kabir Singh', 20, 120, 3, 'g-cod');
  addBooking('GZ-9M2XP', 'st-b-vip2', 'Tanvi Shah', 90, 60, 1, 'g-valorant');
  addBooking('GZ-7H3LD', 'st-i-vr1', 'Arjun Nair', 25, 60, 1, 'g-alyx');
  addBooking('GZ-2Q8WN', 'st-i-ps1', 'Meera Iyer', 150, 180, 4, 'g-fc25');

  const walletTransactions: WalletTransaction[] = USERS.map((u, i) => ({
    id: `wt-${i}`,
    userId: u.id,
    amount: u.walletBalance,
    type: 'TOPUP',
    note: 'Opening balance',
    createdAt: iso(now - 7 * 24 * 60 * MIN),
  }));

  return {
    branches: structuredClone(BRANCHES),
    stations,
    games: structuredClone(GAMES),
    users: structuredClone(USERS),
    bookings,
    sessions,
    walletTransactions,
    menu: structuredClone(MENU),
    pricingRules: structuredClone(rules),
  };
}