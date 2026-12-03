"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

// Categorical slots 1-2 of the reference palette; direct text stays in the text ink.
const BLUE = "#257de0";
const ORANGE = "#f47230";
const AXIS = { fontSize: 12, fill: "#666666" };

export type Day = { day: string; visits: number; unique_visitors: number; video_views: number };
export type VideoStat = { label: string; views: number; watch_through: number };
export type FunnelRow = { stage: string; n: number };

export function TrafficChart({ data }: { data: Day[] }) {
  return (
    <div role="img" aria-label="Daily stall visits and video views" className="h-64 w-full">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
          <CartesianGrid stroke="#e5e5e5" vertical={false} />
          <XAxis
            dataKey="day"
            tick={AXIS}
            tickFormatter={(d: string) => d.slice(5)}
            minTickGap={24}
          />
          <YAxis tick={AXIS} allowDecimals={false} />
          <Tooltip />
          <Legend />
          <Line
            type="monotone"
            dataKey="visits"
            name="Stall visits"
            stroke={BLUE}
            strokeWidth={2}
            dot={false}
          />
          <Line
            type="monotone"
            dataKey="video_views"
            name="Video views"
            stroke={ORANGE}
            strokeWidth={2}
            dot={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function WatchThroughChart({ data }: { data: VideoStat[] }) {
  const rows = data.map((d) => ({ ...d, pct: Math.round(d.watch_through * 100) }));
  return (
    <div role="img" aria-label="Watch-through rate by video kind" className="h-56 w-full">
      <ResponsiveContainer>
        <BarChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
          <CartesianGrid stroke="#e5e5e5" vertical={false} />
          <XAxis dataKey="label" tick={AXIS} />
          <YAxis tick={AXIS} domain={[0, 100]} unit="%" />
          <Tooltip formatter={(v) => `${v}%`} />
          <Bar
            dataKey="pct"
            name="Watch-through"
            fill={BLUE}
            radius={[4, 4, 0, 0]}
            maxBarSize={56}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function FunnelChart({ data }: { data: FunnelRow[] }) {
  return (
    <div role="img" aria-label="Funnel from stall visits to funded orders" className="h-64 w-full">
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 24, bottom: 0, left: 24 }}>
          <CartesianGrid stroke="#e5e5e5" horizontal={false} />
          <XAxis type="number" tick={AXIS} allowDecimals={false} />
          <YAxis type="category" dataKey="stage" tick={AXIS} width={110} />
          <Tooltip />
          <Bar dataKey="n" name="Count" fill={BLUE} radius={[0, 4, 4, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
