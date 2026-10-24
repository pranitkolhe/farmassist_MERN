const marketService = require("../services/marketService");
const Profile = require("../models/Profile");
const Crop = require("../models/Crop");
const { getPriceBenchmark, getYieldPerAcre, toAcres } = require("../utils/cropData");

const DAY = 86400000;
const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
const fmtDate = (d) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

// GET /api/market/crops
exports.getCropList = async (req, res) => {
  const all = marketService.getCropList();
  let mine = [];
  if (req.user?.id) {
    const crops = await Crop.find({ user: req.user.id, status: "Active" }).select("cropName");
    mine = [...new Set(crops.map((c) => c.cropName))].filter((c) => all.includes(c));
  }
  res.json({ crops: all, myCrops: mine });
};

// GET /api/market?crop=Wheat
exports.getMarketData = async (req, res) => {
  try {
    const crop = String(req.query.crop || "Wheat");
    const benchmark = getPriceBenchmark(crop);

    let profile = null;
    let myCrops = [];
    if (req.user?.id) {
      [profile, myCrops] = await Promise.all([
        Profile.findOne({ user: req.user.id }).select("state district"),
        Crop.find({ user: req.user.id, status: "Active", cropName: crop }).select("area unit"),
      ]);
    }

    // Expected harvest in quintals from the farmer's own fields (1 tonne = 10 quintals)
    const myAcres = myCrops.reduce((s, c) => s + toAcres(c.area, c.unit), 0);
    const expectedQuintals = myAcres > 0 ? Math.round(myAcres * getYieldPerAcre(crop) * 10) : null;

    const live = await marketService.getMarketRecords(crop, profile?.state);

    if (!live || live.records.length === 0) {
      if (!benchmark) {
        return res.status(404).json({ message: `No market data available for ${crop} right now.` });
      }
      return res.json({
        crop,
        source: "estimate",
        message: "Live mandi prices are unavailable right now. Showing the government MSP / typical price benchmark.",
        price: benchmark.price,
        change: null,
        minPrice: null,
        maxPrice: null,
        latestDate: null,
        scope: null,
        trend: [],
        mandis: [],
        productionCost: benchmark.cost,
        expectedQuintals,
        myAcres: Number(myAcres.toFixed(2)),
        advisory: [
          "Live prices could not be loaded. Check again in a few minutes before deciding when to sell.",
        ],
      });
    }

    const { records, scope, commodity } = live;
    const latest = records[0].date;

    // Price = average modal price over the latest 7 days of arrivals
    const lastWeek = records.filter((r) => latest - r.date < 7 * DAY);
    const prevWeek = records.filter((r) => latest - r.date >= 7 * DAY && latest - r.date < 14 * DAY);
    const price = Math.round(avg(lastWeek.map((r) => r.modal)));
    const prevPrice = prevWeek.length ? avg(prevWeek.map((r) => r.modal)) : null;
    let change = prevPrice ? Number((((price - prevPrice) / prevPrice) * 100).toFixed(1)) : null;
    let changeBasis = prevPrice ? "vs previous week" : null;

    // Daily trend (average modal price per arrival date, oldest → newest)
    const byDay = new Map();
    for (const r of records) {
      const k = r.date.getTime();
      if (!byDay.has(k)) byDay.set(k, []);
      byDay.get(k).push(r.modal);
    }
    const trend = [...byDay.entries()]
      .sort((a, b) => a[0] - b[0])
      .slice(-14)
      .map(([t, prices]) => ({ date: fmtDate(new Date(t)), price: Math.round(avg(prices)), markets: prices.length }));

    // Not enough history for a week-on-week figure: compare latest day with the earliest day fetched
    if (change === null && trend.length >= 3) {
      const first = trend[0].price;
      change = Number((((trend[trend.length - 1].price - first) / first) * 100).toFixed(1));
      changeBasis = `since ${trend[0].date}`;
    }

    // Latest quote per mandi, farmer's district first, then by price
    const latestByMarket = new Map();
    for (const r of records) {
      const k = `${r.market}|${r.district}`;
      if (!latestByMarket.has(k)) latestByMarket.set(k, r);
    }
    const district = (profile?.district || "").toLowerCase();
    const mandis = [...latestByMarket.values()]
      .filter((r) => latest - r.date < 10 * DAY)
      .map((r) => ({
        name: r.market,
        district: r.district,
        state: r.state,
        price: Math.round(r.modal),
        minPrice: Math.round(r.min),
        maxPrice: Math.round(r.max),
        variety: r.variety,
        date: fmtDate(r.date),
        isLocal: Boolean(district && r.district?.toLowerCase().includes(district)),
      }))
      .sort((a, b) => Number(b.isLocal) - Number(a.isLocal) || b.price - a.price)
      .slice(0, 12);

    const topPrice = Math.max(...mandis.map((m) => m.price));
    mandis.forEach((m) => (m.isBest = m.price === topPrice));

    const recentPrices = lastWeek.map((r) => r.modal);
    const minPrice = Math.round(Math.min(...recentPrices));
    const maxPrice = Math.round(Math.max(...recentPrices));

    res.json({
      crop,
      commodity,
      source: "live",
      scope,
      scopeLabel: scope === "state" ? profile?.state : "All India",
      price,
      change,
      changeBasis,
      minPrice,
      maxPrice,
      latestDate: fmtDate(latest),
      recordsUsed: records.length,
      trend,
      mandis,
      productionCost: benchmark?.cost ?? Math.round(price * 0.65),
      msp: benchmark?.price ?? null,
      expectedQuintals,
      myAcres: Number(myAcres.toFixed(2)),
      advisory: buildAdvisory({ crop, price, change, changeBasis, mandis, trend, msp: benchmark?.price }),
    });
  } catch (error) {
    console.error("Market controller error:", error);
    res.status(500).json({ message: "Could not load market prices" });
  }
};

function buildAdvisory({ crop, price, change, changeBasis, mandis, trend, msp }) {
  const tips = [];

  if (change !== null) {
    if (change >= 3) tips.push(`${crop} prices are up ${change}% ${changeBasis}. If your produce is ready, this is a good time to sell part of it.`);
    else if (change <= -3) tips.push(`${crop} prices are down ${Math.abs(change)}% ${changeBasis}. If you can store safely, consider waiting for prices to recover.`);
    else tips.push(`${crop} prices are stable (${change > 0 ? "+" : ""}${change}% ${changeBasis}). Staggered selling over the next 1–2 weeks reduces risk.`);
  }

  if (mandis.length >= 2) {
    const best = mandis.reduce((a, b) => (b.price > a.price ? b : a));
    const local = mandis.find((m) => m.isLocal);
    const ref = local || mandis[mandis.length - 1];
    const gap = best.price - ref.price;
    if (gap > 0 && ref !== best) {
      tips.push(`${best.name} (${best.district}) is paying ₹${gap.toLocaleString("en-IN")}/qtl more than ${ref.name}. Compare this with your transport cost before choosing a mandi.`);
    }
  }

  if (msp && price < msp) {
    tips.push(`Current mandi price is below the MSP of ₹${msp.toLocaleString("en-IN")}/qtl. Check if government procurement centres are open in your area.`);
  }

  return tips;
}
