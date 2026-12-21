% =========================================================================
% ThingSpeak MATLAB Analysis: CPCB / NCAP AQI Calculator & Categorizer
% Channel: AQ-001 Jaipur Air Quality
% Formula & Breakpoints strictly match docs/architecture.md
% Schedule: ThingSpeak TimeControl -> Every 15 Minutes (or React on insert)
% =========================================================================

% --- Configuration ---
readChannelID = 0000000;              % Source Channel: AQ-001 Jaipur Air Quality
readAPIKey    = 'YOUR_READ_API_KEY';  % Leave '' if channel is public

% --- 1. Read Latest Reading: Field 1 (PM2.5), Field 2 (PM10), Field 4 (CO mg/m3) ---
latest = thingSpeakRead(readChannelID, ...
    'Fields', [1, 2, 4], ...
    'NumPoints', 1, ...
    'ReadKey', readAPIKey);

if isempty(latest) || all(isnan(latest))
    fprintf('[aqi_category] No valid data available.\n');
    return;
end

pm25 = latest(1);
pm10 = latest(2);
co   = latest(3);

% --- 2. CPCB NAQI Breakpoint Tables (docs/architecture.md) ---
pm25BP = [  0,  30,   0,  50;
           30,  60,  51, 100;
           60,  90, 101, 200;
           90, 120, 201, 300;
          120, 250, 301, 400;
          250, 500, 401, 500 ];

pm10BP = [  0,  50,   0,  50;
           50, 100,  51, 100;
          100, 250, 101, 200;
          250, 350, 201, 300;
          350, 430, 301, 400;
          430, 600, 401, 500 ];

coBP   = [  0.0,  1.0,   0,  50;
            1.0,  2.0,  51, 100;
            2.0, 10.0, 101, 200;
           10.0, 17.0, 201, 300;
           17.0, 34.0, 301, 400;
           34.0, 50.0, 401, 500 ];

% --- 3. Calculate Sub-Indices & Overall AQI ---
iPM25 = calcSubIndex(pm25, pm25BP);
iPM10 = calcSubIndex(pm10, pm10BP);
iCO   = calcSubIndex(co,   coBP);
aqi   = max([iPM25, iPM10, iCO]);

% --- 4. Categorize & Assign CPCB Color Code ---
[category, hexColor] = mapCpcbCategory(aqi);

fprintf('[aqi_category] PM2.5=%.1f (I=%d) | PM10=%.1f (I=%d) | CO=%.2f (I=%d)\n', ...
    pm25, iPM25, pm10, iPM10, co, iCO);
fprintf('[aqi_category] CPCB AQI = %d | Category = %s | Color = %s\n', ...
    aqi, category, hexColor);

% --- Local Helper Functions ---
function idx = calcSubIndex(conc, bpTable)
    if isnan(conc) || conc < 0
        idx = 0;
        return;
    end
    for r = 1:size(bpTable, 1)
        bpLo = bpTable(r, 1);
        bpHi = bpTable(r, 2);
        iLo  = bpTable(r, 3);
        iHi  = bpTable(r, 4);
        if conc <= bpHi
            idx = round(((iHi - iLo) / (bpHi - bpLo)) * (conc - bpLo) + iLo);
            idx = min(500, max(0, idx));
            return;
        end
    end
    idx = 500;
end

function [cat, color] = mapCpcbCategory(aqi)
    if aqi <= 50
        cat = 'Good';                color = '#00B050';
    elseif aqi <= 100
        cat = 'Satisfactory';        color = '#92D050';
    elseif aqi <= 200
        cat = 'Moderately Polluted'; color = '#FFFF00';
    elseif aqi <= 300
        cat = 'Poor';                color = '#FF9900';
    elseif aqi <= 400
        cat = 'Very Poor';           color = '#FF0000';
    else
        cat = 'Severe';              color = '#C00000';
    end
end
