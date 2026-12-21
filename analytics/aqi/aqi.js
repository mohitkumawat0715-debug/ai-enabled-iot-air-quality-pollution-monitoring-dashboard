// CPCB NAQI (India) Air Quality Index Calculator (Node.js / Node-RED reference)
// Single-source breakpoints loaded from analytics/aqi/aqi_breakpoints.json.

const fs = require('fs');
const path = require('path');

const CONFIG = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'aqi_breakpoints.json'), 'utf8')
);

function calcSubIndex(conc, pollutant) {
  if (conc === null || conc === undefined || !Number.isFinite(conc) || conc < 0) {
    return 0;
  }
  const table = CONFIG.pollutants[pollutant].breakpoints;
  for (const bp of table) {
    if (conc <= bp.bpHi) {
      const span = bp.bpHi - bp.bpLo;
      if (span <= 0) return bp.iHi;
      const val = ((bp.iHi - bp.iLo) / span) * (conc - bp.bpLo) + bp.iLo;
      return Math.max(0, Math.min(500, Math.round(val)));
    }
  }
  return 500;
}

function classifyAqi(aqi) {
  const clamped = Math.max(0, Math.min(500, Math.round(aqi)));
  for (const band of CONFIG.categories) {
    if (clamped >= band.min && clamped <= band.max) {
      return {
        category: band.category,
        color: band.color,
        health_impact: band.health_impact,
      };
    }
  }
  const last = CONFIG.categories[CONFIG.categories.length - 1];
  return {
    category: last.category,
    color: last.color,
    health_impact: last.health_impact,
  };
}

function calculateAqi(pm25, pm10 = 0, co = 0) {
  const subIndices = {
    pm25: calcSubIndex(Number(pm25), 'pm25'),
    pm10: calcSubIndex(Number(pm10), 'pm10'),
    co: calcSubIndex(Number(co), 'co'),
  };

  let dominantPollutant = 'pm25';
  for (const key of ['pm10', 'co']) {
    if (subIndices[key] > subIndices[dominantPollutant]) {
      dominantPollutant = key;
    }
  }

  const overallAqi = subIndices[dominantPollutant];
  const band = classifyAqi(overallAqi);

  return {
    aqi: overallAqi,
    category: band.category,
    color: band.color,
    health_impact: band.health_impact,
    dominant_pollutant: dominantPollutant,
    sub_indices: subIndices,
  };
}

module.exports = { calculateAqi, calcSubIndex, classifyAqi };

if (require.main === module) {
  console.log(JSON.stringify(calculateAqi(112.4, 186.2, 2.4), null, 2));
}
