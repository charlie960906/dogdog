// Chart.js 圖表元件：配色、字型與原本 charts.js 相同，切換日間 / 黑夜主題時自動重畫
import { useEffect, useRef } from 'react';
import { Chart as ChartJS, registerables } from 'chart.js';
import { t } from '../lib/i18n.js';
import { useIsDark } from '../hooks/useTheme.js';

ChartJS.register(...registerables);

const LIGHT_PALETTE = ['#D96B27', '#1F5E3B', '#C87D28', '#3D7A5A', '#8C4A27', '#5D7052', '#E09F5A', '#4A5D4E'];
const DARK_PALETTE = ['#E88342', '#3B9462', '#DFA04E', '#56B27E', '#C46C3B', '#7A996C', '#F0B574', '#6B8E76'];
const SANS = '"Plus Jakarta Sans", "Noto Sans TC", sans-serif';

function themeColors(dark) {
  return {
    textColor: dark ? '#E5E0D5' : '#292524',
    mutedColor: dark ? '#9CA39D' : '#78716C',
    gridColor: dark ? 'rgba(243, 239, 230, 0.08)' : 'rgba(28, 25, 23, 0.08)',
    borderColor: dark ? '#1A221D' : '#FBF9F5',
    palette: dark ? DARK_PALETTE : LIGHT_PALETTE,
  };
}

function barConfig({ labels, datasets, horizontal = false, stacked = false }, theme) {
  const ds = datasets.map((d, idx) => ({
    ...d,
    label: t(d.label),
    backgroundColor: d.backgroundColor || theme.palette[idx % theme.palette.length],
    borderRadius: 6,
    maxBarThickness: 36,
  }));
  return {
    type: 'bar',
    data: { labels: labels.map((l) => t(l)), datasets: ds },
    options: {
      indexAxis: horizontal ? 'y' : 'x',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: ds.length > 1, labels: { color: theme.textColor, font: { family: SANS } } },
        tooltip: { titleFont: { family: SANS }, bodyFont: { family: '"JetBrains Mono", "Noto Sans TC", monospace' } },
      },
      scales: {
        x: { stacked, ticks: { color: theme.mutedColor }, grid: { color: horizontal ? theme.gridColor : 'transparent' } },
        y: { stacked, beginAtZero: true, ticks: { color: theme.mutedColor, precision: 0 }, grid: { color: horizontal ? 'transparent' : theme.gridColor } },
      },
    },
  };
}

function doughnutConfig({ labels, data, colors }, theme) {
  return {
    type: 'doughnut',
    data: {
      labels: labels.map((l) => t(l)),
      datasets: [{ data, backgroundColor: colors || labels.map((_, i) => theme.palette[i % theme.palette.length]), borderColor: theme.borderColor, borderWidth: 2 }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '62%',
      plugins: {
        legend: { position: 'bottom', labels: { color: theme.textColor, padding: 16, usePointStyle: true, font: { family: SANS, size: 12 } } },
      },
    },
  };
}

function lineConfig({ labels, datasets }, theme) {
  const ds = datasets.map((d, idx) => {
    const color = d.borderColor || theme.palette[idx % theme.palette.length];
    return { tension: 0.3, fill: d.fill ?? false, pointRadius: 4, pointHoverRadius: 6, borderWidth: 2.5, ...d, label: t(d.label), borderColor: color, backgroundColor: d.backgroundColor || `${color}24` };
  });
  return {
    type: 'line',
    data: { labels: labels.map((l) => t(l)), datasets: ds },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: ds.length > 1, labels: { color: theme.textColor, usePointStyle: true } } },
      scales: {
        x: { ticks: { color: theme.mutedColor }, grid: { color: 'transparent' } },
        y: { beginAtZero: true, ticks: { color: theme.mutedColor, precision: 0 }, grid: { color: theme.gridColor } },
      },
    },
  };
}

const BUILDERS = { bar: barConfig, doughnut: doughnutConfig, line: lineConfig };

// <Chart type="bar" data={{ labels, datasets, horizontal }} />
export default function Chart({ type, data }) {
  const canvasRef = useRef(null);
  const dark = useIsDark();
  useEffect(() => {
    if (!canvasRef.current || !data) return undefined;
    const chart = new ChartJS(canvasRef.current, BUILDERS[type](data, themeColors(dark)));
    return () => chart.destroy();
  }, [type, data, dark]);
  return <canvas ref={canvasRef}></canvas>;
}
