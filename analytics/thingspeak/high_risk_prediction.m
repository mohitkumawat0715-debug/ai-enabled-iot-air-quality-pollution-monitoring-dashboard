% =========================================================================
% ThingSpeak MATLAB Analysis: 7-Day High-Risk Pollution Interval Predictor
% Channel: AQ-001 Jaipur Air Quality
% Identifies 2-hour time slots where PM2.5 > 100 ug/m3 occurs most frequently
% Schedule: ThingSpeak TimeControl -> Daily at 06:00 IST
% =========================================================================

% --- Configuration ---
readChannelID  = 0000000;              % Source Channel: AQ-001 Jaipur Air Quality
readAPIKey     = 'YOUR_READ_API_KEY';  % Leave '' if channel is public
pm25Threshold  = 100;                  % High-risk threshold (ug/m3)
minExceedRate  = 30;                   % Flag slot if >= 30% of samples exceed threshold

% --- 1. Read Last 7 Days of Field 1 (PM2.5) as Timetable ---
tt = thingSpeakRead(readChannelID, ...
    'Fields', 1, ...
    'NumDays', 7, ...
    'ReadKey', readAPIKey, ...
    'OutputFormat', 'timetable');

if isempty(tt) || height(tt) == 0
    fprintf('[high_risk_prediction] No data available in the last 7 days.\n');
    return;
end

timestamps = tt.Timestamps;
pm25Values = tt{:, 1};

% Remove NaN rows
validMask  = ~isnan(pm25Values);
timestamps = timestamps(validMask);
pm25Values = pm25Values(validMask);

% Convert timestamps to local IST (UTC+05:30) for human-readable slot labels
timestamps.TimeZone = 'Asia/Kolkata';
hrs = hour(timestamps);

% --- 2. Bin into 12 Two-Hour Slots (00-02, 02-04, ..., 22-24) ---
numSlots     = 12;
slotTotal    = zeros(numSlots, 1);
slotExceed   = zeros(numSlots, 1);
slotAvgPM25  = zeros(numSlots, 1);
slotLabels   = { ...
    'Late Night 00:00-02:00', 'Late Night 02:00-04:00', 'Early Morning 04:00-06:00', ...
    'Morning 06:00-08:00',    'Morning 08:00-10:00',    'Midday 10:00-12:00', ...
    'Afternoon 12:00-14:00',  'Afternoon 14:00-16:00',  'Evening 16:00-18:00', ...
    'Evening 18:00-20:00',    'Night 20:00-22:00',      'Night 22:00-24:00' };

for s = 1:numSlots
    hStart = (s - 1) * 2;
    hEnd   = hStart + 2;
    inSlot = (hrs >= hStart) & (hrs < hEnd);
    vals   = pm25Values(inSlot);
    slotTotal(s) = numel(vals);
    if slotTotal(s) > 0
        slotExceed(s)  = sum(vals > pm25Threshold);
        slotAvgPM25(s) = mean(vals);
    end
end

exceedRate = zeros(numSlots, 1);
hasData    = slotTotal > 0;
exceedRate(hasData) = (slotExceed(hasData) ./ slotTotal(hasData)) * 100;

% --- 3. Rank Slots & Build High-Risk Prediction Output ---
[~, order] = sort(exceedRate, 'descend');
highRiskLabels = {};

fprintf('[high_risk_prediction] 7-Day PM2.5 > %d ug/m3 Slot Analysis (%d samples):\n', ...
    pm25Threshold, numel(pm25Values));

for k = 1:numSlots
    idx = order(k);
    if slotTotal(idx) == 0
        continue;
    end
    fprintf('  %-26s | Exceedance: %5.1f%% (%d/%d) | Avg PM2.5: %5.1f ug/m3\n', ...
        slotLabels{idx}, exceedRate(idx), slotExceed(idx), slotTotal(idx), slotAvgPM25(idx));
    if exceedRate(idx) >= minExceedRate && numel(highRiskLabels) < 3
        highRiskLabels{end+1} = sprintf('%s (%.0f%%)', slotLabels{idx}, exceedRate(idx)); %#ok<AGROW>
    end
end

if isempty(highRiskLabels)
    fprintf('\nPREDICTION: Low Risk — No 2-hour window exceeded PM2.5 > %d ug/m3 >= %d%% of the time.\n', ...
        pm25Threshold, minExceedRate);
else
    fprintf('\nPREDICTION: High Risk: %s\n', strjoin(highRiskLabels, ', '));
end
