"use client";
import { useEffect, useRef } from "react";
import * as echarts from "echarts/core";
import { PieChart, LineChart, BarChart } from "echarts/charts";
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
  MarkLineComponent,
} from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import { useTheme } from "../ThemeProvider";

echarts.use([
  PieChart,
  LineChart,
  BarChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  MarkLineComponent,
  SVGRenderer,
]);

export default function EChartBox({
  option,
  height = 250,
  ariaLabel = "Analytics chart",
  onElementClick = null,
}) {
  const containerRef = useRef(null);
  const chartRef = useRef(null);
  const { theme } = useTheme();

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const chart = echarts.init(el, undefined, { renderer: "svg" });
    chartRef.current = chart;

    const ro = new ResizeObserver(() => {
      chart.resize();
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !option) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isLight = theme === "light";
    const ink = isLight ? "#181512" : "#f4f1ed";
    const dim = isLight ? "#6b6560" : "#9c9690";
    const gridLine = isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)";
    const tipBg = isLight ? "#ffffff" : "#181716";
    const tipBorder = isLight ? "rgba(0,0,0,0.14)" : "rgba(255,255,255,0.16)";

    chart.setOption(
      {
        animation: !reduced,
        backgroundColor: "transparent",
        textStyle: {
          color: ink,
          fontFamily: "Geist Variable, Arial, sans-serif",
          fontSize: 12,
        },
        tooltip: {
          backgroundColor: tipBg,
          borderColor: tipBorder,
          textStyle: { color: ink, fontSize: 12 },
          ...(option.tooltip || {}),
        },
        ...option,
        ...(option.xAxis
          ? {
              xAxis: {
                axisLine: { lineStyle: { color: gridLine } },
                axisLabel: { color: dim, fontSize: 11 },
                splitLine: { show: false },
                ...option.xAxis,
              },
            }
          : {}),
        ...(option.yAxis
          ? {
              yAxis: {
                axisLine: { show: false },
                axisLabel: { color: dim, fontSize: 11 },
                splitLine: { lineStyle: { color: gridLine } },
                ...option.yAxis,
              },
            }
          : {}),
      },
      true,
    );
  }, [option, theme]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !onElementClick) return;
    chart.off("click");
    chart.on("click", onElementClick);
    return () => {
      chart.off("click", onElementClick);
    };
  }, [onElementClick]);

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={ariaLabel}
      style={{ width: "100%", height }}
    />
  );
}
