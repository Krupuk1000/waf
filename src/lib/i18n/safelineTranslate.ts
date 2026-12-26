const EXACT_TERM_MAP: Record<string, string> = {
  // Built-in SafeLine IP Groups & Policies
  "搜索引擎爬虫白名单": "Whitelist Crawler Mesin Pencari",
  "搜索引擎爬虫 IP": "IP Crawler Mesin Pencari",
  "雷池社区恶意 IP 情报": "Intelijen IP Berbahaya SafeLine",
  "长亭社区恶意 IP 情报": "Intelijen IP Berbahaya SafeLine",
  "雷池社区恶意 JA4 指纹情报": "Intelijen Sidik Jari JA4 Berbahaya SafeLine",
  "恶意 IP 情报组拦截": "Blokir Grup Intelijen IP Berbahaya",
  // Built-in SafeLine ACL Rules
  "基础访问限制": "Pembatasan Frekuensi Akses Dasar",
  "基础攻击限制": "Pembatasan Frekuensi Serangan Dasar",
  "基础错误限制": "Pembatasan Frekuensi Error Dasar",
  // ASN / Cloud / ISP names
  "谷歌公司": "Google LLC",
  "微软公司": "Microsoft Corporation",
  "亚马逊": "Amazon Web Services",
  "亚马逊云": "Amazon Web Services",
  "阿里云": "Alibaba Cloud",
  "腾讯云": "Tencent Cloud",
  "华为云": "Huawei Cloud",
  "甲骨文": "Oracle Corporation",
  "数字海洋": "DigitalOcean",
  "中国电信": "China Telecom",
  "中国联通": "China Unicom",
  "中国移动": "China Mobile",
  "香港宽频": "HKBN",
  "法兰克福": "Frankfurt",
  // Cities & Provinces
  "雅加达": "Jakarta",
  "新加坡": "Singapura",
  "伦敦": "London",
  "阿姆斯特丹": "Amsterdam",
  "斯德哥尔摩": "Stockholm",
  "斯德哥尔摩省": "Stockholm",
  "圣保罗": "Sao Paulo",
  "圣保罗州": "Sao Paulo",
  "布加勒斯特": "Bucharest",
  "金边": "Phnom Penh",
  "加利福尼亚州": "California",
  "加利福尼亚": "California",
  "艾奥瓦州": "Iowa",
  "康瑟尔布拉夫斯": "Council Bluffs",
  "南卡罗来纳州": "South Carolina",
  "北查尔斯顿": "North Charleston",
  "新泽西州": "New Jersey",
  "北伯根": "North Bergen",
  "森尼韦尔": "Sunnyvale",
  "英格兰": "Inggris",
  "北荷兰省": "North Holland",
  "韦拉克鲁斯州": "Veracruz",
  "香港": "Hong Kong",
  "东京": "Tokyo",
  "首尔": "Seoul",
  "法兰克福市": "Frankfurt",
  "巴黎": "Paris",
  "悉尼": "Sydney",
  "多伦多": "Toronto",
  "弗吉尼亚州": "Virginia",
  "俄勒冈州": "Oregon",
  "得克萨斯州": "Texas",
  "纽约州": "New York",
  "纽约": "New York",
  "上海市": "Shanghai",
  "北京市": "Beijing",
  "广东省": "Guangdong",
  "浙江省": "Zhejiang",
  "江苏省": "Jiangsu",
  "河南省": "Henan",
  "湖南省": "Hunan",
  "福建省": "Fujian",
  "江西省": "Jiangxi",
  "甘肃省": "Gansu",
};

const CJK_REGEX = /[\u4e00-\u9fff\u3400-\u4dbf]+/g;

export function hasCjk(value?: string | null): boolean {
  if (!value) return false;
  return /[\u4e00-\u9fff\u3400-\u4dbf]/.test(value);
}

/**
 * Translates known SafeLine Chinese labels/GeoIP/ASN strings to Indonesian/English
 * and guarantees no raw CJK characters leak into the UI.
 */
export function translateSafeLineText(
  value?: string | null,
  fallback = ""
): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;

  if (EXACT_TERM_MAP[trimmed]) {
    return EXACT_TERM_MAP[trimmed];
  }

  // Pattern: "检测到 N 攻击" -> "Terdeteksi N serangan"
  const attackMatch = trimmed.match(/^检测到\s*(\d+)\s*(?:次)?攻击$/);
  if (attackMatch) {
    return `Terdeteksi ${attackMatch[1]} serangan`;
  }

  // Pattern: "检测到攻击"
  if (trimmed === "检测到攻击") {
    return "Serangan terdeteksi";
  }

  if (!hasCjk(trimmed)) {
    return trimmed;
  }

  // Replace known tokens inside mixed strings, then strip leftover CJK
  let out = trimmed;
  for (const [zh, id] of Object.entries(EXACT_TERM_MAP)) {
    if (out.includes(zh)) {
      out = out.split(zh).join(id);
    }
  }
  out = out.replace(CJK_REGEX, "").replace(/\s{2,}/g, " ").trim();
  return out || fallback;
}

export function translateSafeLineAsn(
  asn?: string | null,
  asnOrg?: string | null
): string {
  const translated = translateSafeLineText(asnOrg, "");
  if (translated) return translated;
  if (asn) return `Jaringan AS${asn}`;
  return "ISP Tidak Diketahui";
}
