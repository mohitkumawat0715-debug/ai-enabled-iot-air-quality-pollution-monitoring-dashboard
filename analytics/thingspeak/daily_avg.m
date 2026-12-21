% =========================================================================
% ThingSpeak MATLAB Analysis: Daily Average PM2.5 & PM10 (Last 24 Hours)
% Channel: AQ-001 Jaipur Air Quality
% Schedule: ThingSpeak TimeControl -> Daily at 23:55 IST
% =========================================================================

% --- Configuration (Replace with your ThingSpeak Channel IDs & API Keys) ---
readChannelID     = 0000000;                  % Source Channel: AQ-001 Jaipur Air Quality
readAPIKey        = 'YOUR_READ_API_KEY';      % Leave '' if channel is public

summaryChannelID  = 0000001;                  % Destination Summary Channel (Daily Stats)
summaryWriteKey   = 'YOUR_SUMMARY_WRITE_KEY'; % Write API Key for Summary Channel

% --- 1. Read Last 24 Hours (1440 Minutes) of Field 1 (PM2.5) & Field 2 (PM10) ---
data = thingSpeakRead(readChannelID, ...
    'Fields', [1, 2], ...
    'NumMinutes', 1440, ...
    'ReadKey', readAPIKey, ...
    'OutputFormat', 'table');

if isempty(data) || height(data) == 0
    fprintf('[daily_avg] No telemetry records found in the last 24 hours.\n');
    return;
end

pm25 = data{:, 2}; % Field 1: PM2.5 (ug/m3)
pm10 = data{:, 3}; % Field 2: PM10  (ug/m3)

% --- 2. Compute Daily Statistics (Ignoring NaNs) ---
avgPM25 = mean(pm25, 'omitnan');
maxPM25 = max(pm25, [], 'omitnan');
avgPM10 = mean(pm10, 'omitnan');
maxPM10 = max(pm10, [], 'omitnan');
sampleCount = sum(~isnan(pm25));

fprintf('[daily_avg] Samples (24h): %d\n', sampleCount);
fprintf('[daily_avg] PM2.5 -> Avg: %.2f ug/m3 | Peak: %.2f ug/m3\n', avgPM25, maxPM25);
fprintf('[daily_avg] PM10  -> Avg: %.2f ug/m3 | Peak: %.2f ug/m3\n', avgPM10, maxPM10);

% --- 3. Write Daily Averages to Summary ThingSpeak Channel ---
% Summary Channel Mapping: Field 1 = Daily Avg PM2.5, Field 2 = Daily Avg PM10,
%                          Field 3 = Daily Peak PM2.5, Field 4 = Daily Peak PM10
if summaryChannelID > 0 && ~strcmp(summaryWriteKey, 'YOUR_SUMMARY_WRITE_KEY')
    thingSpeakWrite(summaryChannelID, ...
        [round(avgPM25, 2), round(avgPM10, 2), round(maxPM25, 2), round(maxPM10, 2)], ...
        'Fields', [1, 2, 3, 4], ...
        'WriteKey', summaryWriteKey);
    fprintf('[daily_avg] Daily summary written to Channel %d.\n', summaryChannelID);
else
    fprintf('[daily_avg] Summary channel not configured — skipped thingSpeakWrite.\n');
end
