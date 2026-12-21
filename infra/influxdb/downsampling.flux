option task = {
    name: "downsample_raw_5s_to_1m",
    every: 1m,
    offset: 10s
}

from(bucket: "raw_5s")
    |> range(start: -2m, stop: -1m)
    |> filter(fn: (r) => r._measurement == "air_quality")
    |> aggregateWindow(every: 1m, fn: mean, createEmpty: false)
    |> to(bucket: "agg_1m", org: "airquality")
