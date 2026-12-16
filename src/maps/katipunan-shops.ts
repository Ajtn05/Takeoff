import type { MapPoint } from '../flight/simulation';

// OSM building way -> exterior edge -> bays from left to right when
// facing the building. The order follows the mapped points of interest.
// Unit boundaries, upper floors and colours are illustrative.
export type Shop = [
  name: string,
  kind:
    | 'bank'
    | 'office'
    | 'cafe'
    | 'tea'
    | 'diner'
    | 'food'
    | 'grill'
    | 'market'
    | 'pharmacy'
    | 'books'
    | 'shop'
    | 'bar'
    | 'kitchen'
    | 'church',
  fascia: string,
  trim?: string,
];
export interface ShopFront {
  ground: Shop[];
  upper?: Shop[];
  title?: string;
}
export type ShopFronts = Record<number, ShopFront>;

// The strip immediately north of the Oracle is mapped with restaurant
// nodes but no enclosing building. Keep the service drive to its north.
export const ORACLE_SHOPS: ShopFront = {
  ground: [
    ['The Fat Persian', 'food', '#205754'],
    ['Flaming Wings', 'grill', '#9d2b21'],
  ],
  upper: [
    ['Gravy Fix', 'grill', '#63432c'],
    ['Dimsum Treats', 'food', '#bb392c'],
  ],
};

const bdo: Shop = ['BDO', 'bank', '#11428a', '#ffc547'];
const bpi: Shop = ['BPI', 'bank', '#b11c30', '#ecc97d'];
const seven: Shop = ['7-Eleven', 'market', '#007557', '#ff8026'];
const starbucks: Shop = ['Starbucks', 'cafe', '#006749', '#ddc59c'];
const union: Shop = ['UnionBank', 'bank', '#dd5815', '#fda626'];
const psbank: Shop = ['PSBank', 'bank', '#174275', '#f33935'];
const burger: Shop = ["McDonald's", 'diner', '#34302d', '#ffc126'];
const row = (...ground: Shop[]): ShopFront => ({ ground });

// Free-standing double-sided signs face approaching traffic. Keep the
// poles out of the parking rows, service drives and pedestrian stairs.
export const SHOP_SIGNS: Record<number, MapPoint> = {
  931935712: [-505, 285.5],
  1303877046: [-507, 354.3],
  162338083: [-508, 398.7],
  162338080: [-506, 423.1],
};

export const STOREFRONTS: Record<number, ShopFronts> = {
  // U.P. Town Center to Miriam College
  264917322: { 3: row(['Alensdrei Carinderia', 'food', '#356865']) },
  264917324: { 3: row(["Annie's Carinderia", 'food', '#ad4e31']) },
  603176342: { 8: row(['Santa Maria della Strada', 'church', '#864931']) },
  255884310: {
    1: {
      title: 'Elizabeth Hall Dormitory',
      ground: [union, ['EastWest', 'bank', '#714778', '#84bd49'], ['Chinabank', 'bank', '#ac2236']],
      upper: [
        ['BloodWorks', 'office', '#912f3c'],
        ['Music 21 KTV', 'bar', '#602453'],
        ['Bayan PC', 'shop', '#264566'],
      ],
    },
  },
  117041568: {
    3: row(
      ["Ineng's Barbecue", 'grill', '#982f20'],
      ['Tapa King', 'diner', '#a31c23'],
      ['Bank of Commerce', 'bank', '#204d91'],
      starbucks,
      ['Treats', 'market', '#175686'],
    ),
    5: row(['Uniflora', 'shop', '#376456']),
  },
  255884309: { 5: row(['Shoppersville Storage', 'office', '#536261']) },
  796443811: { 3: row(["Uncle John's", 'market', '#922833', '#f5bd2d']) },
  796286698: {
    3: row(['Pickup Coffee', 'cafe', '#287054']),
    2: row(['Pickup Coffee', 'cafe', '#287054']),
  },
  18338383: {
    14: row(['Miriam College', 'office', '#254678', '#f3cb49']),
    17: row(['Miriam College', 'office', '#254678', '#f3cb49']),
  },
  92621725: {
    0: row(['Bakeshoppe', 'cafe', '#945233']),
    7: row(['Shoppersville', 'market', '#bf2925', '#f0c844']),
  },
  200448194: { 7: row(bpi) },
  33175685: {
    8: {
      title: 'Berkeley Residences',
      ground: [['Savemore', 'market', '#0b67a6', '#7ac24c'], bdo],
    },
  },
  256796199: { 3: row(['Metrobank', 'bank', '#11589c', '#ffc338']) },
  794226875: {
    2: {
      ground: [
        ['PNB', 'bank', '#123d82', '#ca2b3a'],
        ["Garcia's Meat Shop", 'market', '#9c3634'],
      ],
      upper: [
        ['Sneaker Lab', 'shop', '#27272b'],
        ['Studio 337', 'office', '#466072'],
      ],
    },
  },
  256796200: {
    2: row(['Mr. Quickie', 'shop', '#b32e2b', '#f6c731'], ['Fabbricare', 'shop', '#297883']),
  },
  162338069: { 1: { title: 'AGCOR Building', ground: [union] } },
  162338071: {
    2: {
      title: 'Golan Plaza',
      ground: [
        ['Maybank', 'bank', '#ffca28', '#292827'],
        ['The Marketplace', 'market', '#344742', '#cfaa70'],
        ['TGP', 'pharmacy', '#b92830'],
      ],
    },
  },
  794226886: { 3: row(['Citystate Bank', 'bank', '#1a4778'], ['Turks', 'food', '#a51e27']) },
  160265607: {
    0: row(['CVM', 'shop', '#2d5864'], ['Sizzle Steam', 'grill', '#902a1e']),
    1: row(['The Sandwich Guy', 'food', '#2e784c']),
    2: {
      ground: [
        ['Boston Barbers', 'shop', '#373438'],
        ['Egg Stop Jr', 'food', '#ffc74b'],
      ],
      upper: [['Neolivbrews', 'cafe', '#645647']],
    },
    4: {
      ground: [['Soy & Bean', 'tea', '#6f4736']],
      upper: [['V. V. Dental Clinic', 'office', '#3e7487']],
    },
  },
  160265608: { 1: row(['Sisid', 'diner', '#284f67']) },
  464687377: { 1: row(['Henry Sy Innovation Center', 'office', '#1e436d']) },
  794226890: { 1: row(['Dormitoryana', 'office', '#954837']) },

  // Gate 3.5 to the footbridge into Regis Center
  1066990136: {
    0: {
      title: 'Vista Pointe Katipunan',
      ground: [['Southstar Drug', 'pharmacy', '#154782', '#ec3445'], starbucks],
    },
  },
  138252950: {
    5: {
      title: 'Burgundy Plaza',
      ground: [
        ['InterMatrix', 'shop', '#174871'],
        ['Western Union', 'bank', '#292728', '#fbd432'],
      ],
      upper: [
        ['My Busy Bee', 'shop', '#e6ba48'],
        ['Tyche Nails', 'shop', '#844865'],
      ],
    },
  },
  794226944: { 5: row(['Xocolat', 'cafe', '#563629']) },
  138252956: { 2: row(['Loyola Heights Gym', 'office', '#235f68']) },
  138252988: { 2: row(['Barangay Loyola Heights', 'office', '#305785']) },
  138252959: {
    4: {
      title: 'Regis Center',
      ground: [
        ["Domino's", 'diner', '#0079a6', '#ee2942'],
        ['Fully Booked', 'books', '#252729', '#e9b95e'],
        ['The Coffee Bean & Tea Leaf', 'cafe', '#482f58'],
        ['Bonchon', 'grill', '#be2329'],
        ['Subway', 'food', '#057749', '#ffcf27'],
        bdo,
      ],
      upper: [['Brothers Burger', 'diner', '#713f2f']],
    },
  },
  138252986: { 1: row(['Freecut', 'bar', '#473354'], ['Kanto Freestyle', 'grill', '#2c3839']) },
  255886683: {
    1: {
      ground: [seven, ['Tech-IT-E', 'shop', '#295679']],
      upper: [
        ['Resonate Coffee', 'cafe', '#4c4844'],
        ['Ukiyo', 'bar', '#663045'],
      ],
    },
  },
  138252954: {
    2: {
      title: 'Miranda Building',
      ground: [
        bpi,
        ['Mercury Drug', 'pharmacy', '#ba1e2c'],
        ['KFC', 'diner', '#b61926', '#fff4e4'],
      ],
    },
  },
  255888094: { 2: row(['Chicken United', 'grill', '#bc3821'], ['Go! Salads', 'food', '#4f863f']) },
  25775489: {
    9: {
      title: 'Xanland Place',
      ground: [
        ['Security Bank', 'bank', '#003e82', '#73bd46'],
        ['Tea.ology', 'tea', '#334737'],
      ],
    },
  },
  160265609: {
    2: {
      title: 'Torres Building',
      ground: [
        ['Robinsons Bank', 'bank', '#165c4c'],
        ['RCBC', 'bank', '#18558d', '#5fb2cf'],
      ],
    },
  },
  290831030: { 1: row(["Dunkin'", 'cafe', '#ee6813', '#e62578']) },
  290831033: {
    1: row(["Tyler's Cafe", 'cafe', '#453b33'], ["Gino's Brick Oven Pizza", 'diner', '#772727']),
  },
  162338077: {
    1: {
      title: 'The Oracle Residences',
      ground: [
        ['Afterglow', 'bar', '#622847'],
        ["Mason's", 'grill', '#664637'],
      ],
    },
  },
  162338070: {
    2: row(['Tapa King', 'diner', '#a31c23'], ['Yellow Cab', 'diner', '#f8be22', '#202225']),
    3: { title: 'FBR Arcade', ground: [bpi, ["JT's Manukan", 'grill', '#81241c']] },
  },
  290831023: { 2: row(["Cello's Doughnuts", 'cafe', '#703820', '#ffc856']) },
  290831025: { 0: row(['MSA', 'office', '#285390', '#ecbb4f']) },
  290831037: { 1: row(['Milk + Tea', 'tea', '#54716a'], psbank) },
  290831024: {
    0: row(["David's Salon", 'shop', '#372f2d'], ['Sweet Inspirations', 'cafe', '#7f3630']),
  },
  290831035: {
    0: {
      title: 'Vista Residences',
      ground: [
        ['All Day', 'market', '#a32129'],
        ['Anytime Fitness', 'shop', '#654081'],
      ],
    },
    1: row(['Tealive', 'tea', '#633881']),
  },
  25775500: {
    3: row(seven),
    4: {
      title: 'One Burgundy Plaza',
      ground: [
        ['ZUS Coffee', 'cafe', '#284c87'],
        ['Landbank', 'bank', '#176847', '#fbd261'],
      ],
    },
  },
  25775491: {
    4: {
      title: 'Prince David',
      ground: [
        ['MiniMart', 'market', '#136659'],
        ['Kebomb', 'food', '#8b3520'],
      ],
    },
  },

  // Gate 2.5 and the Blue Eagle Gym. Jollibee is relation 12596447
  // and McDonald's is site way 162338073, both enclosing these buildings.
  290831018: {
    7: row(
      ["Seattle's Best Coffee", 'cafe', '#903127'],
      ['Kenny Rogers Roasters', 'grill', '#822020', '#d8a262'],
    ),
  },
  931935712: { 1: row(['Jollibee', 'diner', '#d51d33', '#ff8624']) },
  290831031: { 2: row(bdo), 3: row(['ATM', 'bank', '#11428a', '#ffc547']) },
  290831045: { 0: row(['Beanleaf Katipunan', 'tea', '#587941']) },
  1303877046: { 2: row(starbucks) },
  162338083: { 1: row(["Shakey's", 'diner', '#aa2024', '#efbe4c']) },
  160265610: { 1: row(['Torre Lorenzo Loyola', 'office', '#313b46']) },
  162338080: { 1: row(burger), 2: row(['McCafé', 'cafe', '#42332b']), 3: row(burger) },
  162338078: { 3: row(['Gates Professional Schools', 'office', '#2a5276']) },
  197152369: {
    1: {
      title: 'Center for Culinary Arts',
      ground: [
        ['Cravings', 'diner', '#762735'],
        ['The Coffee Beanery', 'cafe', '#633f30'],
      ],
      upper: [['CCA Manila', 'kitchen', '#374858']],
    },
  },
  197152364: {
    0: {
      title: 'Alcal Building',
      ground: [
        ['Motolite', 'shop', '#b92429', '#fed746'],
        ['Old School', 'bar', '#3d4146'],
        ['Crazy Peri Peri', 'grill', '#9d3822'],
      ],
    },
  },

  // Xavierville and the two sides of the flyover
  316651464: { 1: row(['101 Xavierville', 'office', '#2a425c']), 2: row(seven) },
  316651465: { 3: { title: 'Bellagio Residences', ground: [['Hangout', 'bar', '#643954']] } },
  255887706: {
    5: row(
      ['Palawan Pawnshop', 'bank', '#078044', '#f3d427'],
      ['Manroy', 'shop', '#2d535c'],
      ['Joel Tire Supply', 'shop', '#a72b22'],
      ['Toppers Tailoring', 'shop', '#333d4c'],
    ),
    0: row(
      ['Xavierville Construction & Supply', 'shop', '#2d5681'],
      ['ETAs Hardware', 'shop', '#a63124'],
      ['Clothesline', 'shop', '#316c80'],
      ['Life Point', 'office', '#605042'],
    ),
  },
  1066990141: { 6: row(['Hawthorne Heights', 'office', '#385570']) },
  290848352: {
    2: row(['SVL Dental Clinic', 'office', '#266a7b'], ['M Lhuillier', 'bank', '#be2233']),
  },
  259940438: {
    3: row(
      seven,
      ['Pares & Mami House', 'food', '#9d3924'],
      ['Bellamina', 'shop', '#854169'],
      ['Fleur de Lis', 'shop', '#594a58'],
      ["Choi's Burger", 'grill', '#862e25'],
    ),
  },
  // These edge indices refer to the Blue Residences retail podium.
  1066990142: {
    7: row(['Alfamart', 'market', '#bc2934', '#ffde37'], ['Blue Residences', 'office', '#233f95']),
    2: row(
      ['Mipanda', 'tea', '#345961'],
      ['Nailandia', 'shop', '#934965'],
      ['Pickup Coffee', 'cafe', '#287054'],
    ),
  },
  1432449019: {
    0: {
      title: 'Golan Arcade',
      ground: [
        ['Watsons', 'pharmacy', '#00898d', '#e43641'],
        ['Mr. Laba-Lavuh', 'shop', '#245b89'],
      ],
    },
  },
  1451852171: { 0: row(['Petron', 'office', '#133e84', '#cc2343']) },
  1066990137: {
    5: {
      title: 'One Katipunan Residences',
      ground: [
        ['True Blends', 'tea', '#8a3a55'],
        ['Lawson', 'market', '#1267ac', '#f1f5f4'],
      ],
    },
  },
  931231225: { 0: row(['Santa Clara de Manila', 'church', '#84543c']) },
};
