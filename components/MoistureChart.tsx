"use client";

import { motion, useReducedMotion } from "motion/react";
import { useId, useMemo, useState, type PointerEvent } from "react";
import { usePreferences } from "./PreferencesProvider";
import type { Field, SensorReading } from "../lib/api";

type Range = 7 | 14 | 30;

const seriesColors = ["var(--water)", "var(--leaf)", "var(--marigold)", "var(--terracotta)"];

export default function MoistureChart({
  readings,
  fields = [],
  compareFields = false,
}: {
  readings: SensorReading[];
  fields?: Field[];
  compareFields?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const { language, translate } = usePreferences();
  const dateLocale = language === "Kannada" ? "kn-IN" : language === "Hindi" ? "hi-IN" : "en-IN";
  const gradientId = `moisture-gradient-${useId().replace(/:/g, "")}`;
  const [range, setRange] = useState<Range>(14);
  const [hiddenFields, setHiddenFields] = useState<number[]>([]);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const series = useMemo(() => {
    const sorted = [...readings].sort((a, b) => new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime());
    const groups = compareFields
      ? [...new Set(sorted.map((reading) => reading.field_id))].map((id) => ({
          fieldId: id,
          label: fields.find((field) => field.id === id)?.field_name || `Field ${id}`,
          readings: sorted.filter((reading) => reading.field_id === id).slice(-range),
        }))
      : [{ fieldId: null, label: translate("Soil moisture"), readings: sorted.slice(-range) }];

    return groups
      .filter((group) => group.fieldId === null || !hiddenFields.includes(group.fieldId))
      .map((group, groupIndex) => {
        const points = group.readings.map((reading, index) => {
          const x = 34 + (index / Math.max(1, group.readings.length - 1)) * 532;
          const y = 184 - (Math.max(0, Math.min(100, reading.moisture_percent)) / 100) * 148;
          return { x, y, reading };
        });
        const line = points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x} ${point.y}`).join(" ");
        const first = points[0];
        const last = points[points.length - 1];
        const area = first && last ? `${line} L${last.x} 190 L${first.x} 190 Z` : "";
        return {
          ...group,
          points,
          line,
          area,
          color: seriesColors[groupIndex % seriesColors.length],
        };
      });
  }, [compareFields, fields, hiddenFields, range, readings, translate]);

  const maxPoints = Math.max(0, ...series.map((item) => item.points.length));
  const hovered = hoverIndex === null
    ? undefined
    : series.map((item) => item.points[hoverIndex]).find(Boolean);
  const hoverX = maxPoints > 1 ? 34 + (hoverIndex ?? 0) / (maxPoints - 1) * 532 : 300;

  function updateHover(event: PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const relative = (event.clientX - rect.left) / rect.width;
    setHoverIndex(Math.max(0, Math.min(maxPoints - 1, Math.round(relative * (maxPoints - 1)))));
  }

  return (
    <div className="moisture-chart-wrap">
      <div className="chart-toolbar">
        <div className="chart-range" aria-label={translate("Chart range")}>
          {([7, 14, 30] as const).map((value) => (
            <button key={value} type="button" className={`chip${range === value ? " chip--active" : ""}`} onClick={() => setRange(value)} aria-pressed={range === value}>
              {value} {translate("days")}
            </button>
          ))}
        </div>
        {compareFields && fields.length > 1 && (
          <div className="chart-legend">
            {fields.map((field, index) => (
              <button
                type="button"
                key={field.id}
                className="chart-legend__item"
                aria-pressed={!hiddenFields.includes(field.id)}
                onClick={() => setHiddenFields((current) => current.includes(field.id) ? current.filter((id) => id !== field.id) : [...current, field.id])}
              >
                <span style={{ background: seriesColors[index % seriesColors.length] }} />
                {field.field_name}
              </button>
            ))}
          </div>
        )}
      </div>
      {maxPoints === 0 ? (
        <div className="empty-panel">{translate("No sensor readings are available for this view.")}</div>
      ) : (
        <div className="moisture-chart-canvas">
          <svg
            viewBox="0 0 600 210"
            role="img"
            aria-label={translate("Soil moisture readings over time")}
            onPointerMove={updateHover}
            onPointerLeave={() => setHoverIndex(null)}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="var(--water)" stopOpacity=".30" />
                <stop offset="100%" stopColor="var(--water)" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[25, 50, 75].map((value) => {
              const y = 184 - value * 1.48;
              return <g key={value}><path d={`M34 ${y}H566`} className="chart-gridline" /><text x="4" y={y + 4} className="chart-axis-label">{value}</text></g>;
            })}
            {series.map((item) => (
              <g key={item.fieldId ?? "all"}>
                {!compareFields && <motion.path d={item.area} fill={`url(#${gradientId})`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: reduceMotion ? 0.1 : 0.5 }} />}
                <motion.path
                  d={item.line}
                  fill="none"
                  stroke={item.color}
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ scaleX: 0, opacity: 0 }}
                  animate={{ scaleX: 1, opacity: 1 }}
                  style={{ transformOrigin: "left" }}
                  transition={{ duration: reduceMotion ? 0.1 : 0.8, ease: "easeOut" }}
                />
                {item.points.map((point) => (
                  <circle key={point.reading.id} cx={point.x} cy={point.y} r="3.5" fill={item.color} className="chart-point">
                    <title>{`${item.label}: ${point.reading.moisture_percent}% · ${new Date(point.reading.recorded_at).toLocaleString(dateLocale)}`}</title>
                  </circle>
                ))}
              </g>
            ))}
            {hoverIndex !== null && maxPoints > 0 && <path d={`M${hoverX} 22V190`} className="chart-crosshair" />}
            <text x="34" y="207" className="chart-axis-label">{translate("Older")}</text>
            <text x="566" y="207" textAnchor="end" className="chart-axis-label">{translate("Recent")}</text>
          </svg>
          {hovered && (
            <div className="chart-tooltip" style={{ left: `${Math.min(86, Math.max(8, hoverX / 6))}%` }}>
              <strong>{hovered.reading.moisture_percent.toFixed(1)}%</strong>
              <span>{new Date(hovered.reading.recorded_at).toLocaleDateString(dateLocale, { month: "short", day: "numeric" })}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
