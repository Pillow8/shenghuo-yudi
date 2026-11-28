export const cityGroups = [
  '超一线',
  '广州及强新一线',
  '二线省会与热门城市',
  '更多省会与代表性三四线／县城',
] as const;

const nationalListings = 'https://m.creprice.cn/?statType=lease';
const localListings: Partial<Record<string, { month: string; source: string }>> = {
  kunshan: { month: '2026 年 10 月', source: 'https://m.creprice.cn/city/su.html?type=lease' },
  yiwu: { month: '2026 年 7 月', source: 'https://www.creprice.cn/report/jh/2026-07.html' },
};

export type CityTier = 0 | 1 | 2 | 3;

export interface City {
  name: string;
  pinyin: string;
  initials: string;
  aliases: readonly string[];
  tier: CityTier;
  listingRent: number;
  listingMonth: string;
  listingSource: string;
}

type Row = readonly [name: string, pinyin: string, initials: string, sampledRent: number, aliases?: readonly string[]];

// Average residential asking rent in yuan per square metre per month.
// The national table and city reports use the same data provider.
const groups: readonly (readonly Row[])[] = [
  [
    ['北京', 'beijing', 'bj', 92.21],
    ['上海', 'shanghai', 'sh', 93.13],
    ['深圳', 'shenzhen', 'sz', 77.15],
  ],
  [
    ['广州', 'guangzhou', 'gz', 50.01],
    ['杭州', 'hangzhou', 'hz', 54.34],
    ['南京', 'nanjing', 'nj', 41.74],
    ['苏州', 'suzhou', 'sz', 31.98],
    ['成都', 'chengdu', 'cd', 33.92],
    ['武汉', 'wuhan', 'wh', 37.50],
    ['重庆', 'chongqing', 'cq', 24.32, ['zhongqing', 'zq']],
    ['西安', 'xian', 'xa', 26.15],
  ],
  [
    ['天津', 'tianjin', 'tj', 33.64],
    ['宁波', 'ningbo', 'nb', 31.45],
    ['厦门', 'xiamen', 'xm', 41.99],
    ['福州', 'fuzhou', 'fz', 34.37],
    ['青岛', 'qingdao', 'qd', 26.10],
    ['济南', 'jinan', 'jn', 24.27],
    ['长沙', 'changsha', 'cs', 26.78],
    ['郑州', 'zhengzhou', 'zz', 21.57],
    ['合肥', 'hefei', 'hf', 25.01],
    ['昆明', 'kunming', 'km', 24.04],
    ['沈阳', 'shenyang', 'sy', 24.64],
    ['大连', 'dalian', 'dl', 28.90],
    ['长春', 'changchun', 'cc', 22.97],
    ['哈尔滨', 'haerbin', 'heb', 25.37],
    ['南昌', 'nanchang', 'nc', 21.34],
    ['太原', 'taiyuan', 'ty', 18.85],
    ['石家庄', 'shijiazhuang', 'sjz', 20.98],
    ['南宁', 'nanning', 'nn', 22.11],
    ['贵阳', 'guiyang', 'gy', 22.02],
    ['海口', 'haikou', 'hk', 28.65],
    ['佛山', 'foshan', 'fs', 25.11],
    ['东莞', 'dongguan', 'dg', 26.80],
    ['无锡', 'wuxi', 'wx', 26.76],
    ['温州', 'wenzhou', 'wz', 25.11],
    ['珠海', 'zhuhai', 'zh', 34.11],
    ['三亚', 'sanya', 'sy', 42.21],
  ],
  [
    ['兰州', 'lanzhou', 'lz', 24.40],
    ['西宁', 'xining', 'xn', 24.16],
    ['银川', 'yinchuan', 'yc', 15.46],
    ['呼和浩特', 'huhehaote', 'hhht', 19.89, ['hohhot']],
    ['乌鲁木齐', 'wulumuqi', 'wlmq', 25.99, ['urumqi']],
    ['拉萨', 'lasa', 'ls', 30.71],
    ['保定', 'baoding', 'bd', 14.65],
    ['唐山', 'tangshan', 'ts', 16.08],
    ['烟台', 'yantai', 'yt', 17.71],
    ['威海', 'weihai', 'wh', 16.26],
    ['淄博', 'zibo', 'zb', 14.75],
    ['洛阳', 'luoyang', 'ly', 17.43],
    ['开封', 'kaifeng', 'kf', 14.07],
    ['徐州', 'xuzhou', 'xz', 16.34],
    ['常州', 'changzhou', 'cz', 22.58],
    ['南通', 'nantong', 'nt', 20.06],
    ['扬州', 'yangzhou', 'yz', 20.68],
    ['绍兴', 'shaoxing', 'sx', 25.17],
    ['嘉兴', 'jiaxing', 'jx', 22.17],
    ['金华', 'jinhua', 'jh', 23.74],
    ['义乌', 'yiwu', 'yw', 42.40],
    ['昆山', 'kunshan', 'ks', 27.87],
    ['泉州', 'quanzhou', 'qz', 22.14],
    ['桂林', 'guilin', 'gl', 15.70],
    ['大理', 'dali', 'dl', 24.19],
    ['绵阳', 'mianyang', 'my', 16.65],
    ['乐山', 'leshan', 'ls', 14.25],
    ['龙岩', 'longyan', 'ly', 17.34],
  ],
];

export const cities: readonly City[] = groups.flatMap((rows, tier) =>
  rows.map(([name, pinyin, initials, rate, aliases = []]) => {
    const listing = localListings[pinyin];
    return {
      name, pinyin, initials, aliases, tier: tier as CityTier,
      listingRent: Math.round(rate * 45 / 10) * 10,
      listingMonth: listing?.month ?? '2026 年 10 月',
      listingSource: listing?.source ?? nationalListings,
    };
  }),
);

export function searchCities(query: string): readonly City[] {
  const term = query.toLowerCase().normalize('NFKD').replace(/[\p{M}\s'’-]+/gu, '');
  if (!term) return cities;
  const rank = (city: City) => {
    const names = [city.name, city.pinyin, city.initials, ...city.aliases];
    if (names.includes(term)) return 0;
    if (names.some((name) => name.startsWith(term))) return 1;
    if (names.some((name) => name.includes(term))) return 2;
    return 3;
  };
  return cities.map((city) => ({ city, rank: rank(city) }))
    .filter((match) => match.rank < 3)
    .sort((a, b) => a.rank - b.rank)
    .map((match) => match.city);
}
