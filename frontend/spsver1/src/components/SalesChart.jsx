import React, { useEffect, useRef } from 'react';
import Chart from 'chart.js/auto';

const SalesChart = ({ labels = [], values = [], label = 'Số lượng nhập kho theo ngày' }) => {
  const chartRef = useRef(null);
  const chartInstance = useRef(null);

  const hasData = Array.isArray(labels) && labels.length > 0;

  useEffect(() => {
    if (!hasData || !chartRef.current) return undefined;

    if (chartInstance.current) {
      chartInstance.current.destroy();
    }

    const ctx = chartRef.current.getContext('2d');
    if (!ctx) return undefined;

    const numericValues = Array.isArray(values) ? values.map((v) => Number(v || 0)) : [];

    chartInstance.current = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label,
            data: numericValues,
            borderColor: '#14594a',
            backgroundColor: 'rgba(20, 89, 74, 0.11)',
            pointBackgroundColor: '#14594a',
            pointBorderColor: '#ffffff',
            pointBorderWidth: 2,
            pointRadius: 4,
            pointHoverRadius: 6,
            borderWidth: 2.25,
            fill: true,
            tension: 0.28,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: 'index',
          intersect: false,
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#11201c',
            titleColor: '#eef7f3',
            bodyColor: '#ffffff',
            padding: 10,
            cornerRadius: 8,
            displayColors: false,
            callbacks: {
              label: (context) => `${label}: ${Number(context.parsed.y || 0).toLocaleString('vi-VN')} đơn vị`,
            },
          },
        },
        scales: {
          x: {
            grid: {
              display: false,
            },
            border: {
              color: '#d4e0da',
            },
            ticks: {
              color: '#4b635c',
              font: {
                family: "'Be Vietnam Pro', sans-serif",
                size: 12,
              },
            },
          },
          y: {
            beginAtZero: true,
            border: {
              display: false,
            },
            grid: {
              color: '#e6efea',
            },
            ticks: {
              precision: 0,
              color: '#4b635c',
              font: {
                family: "'IBM Plex Mono', monospace",
                size: 11,
              },
            },
          },
        },
      },
    });

    return () => {
      if (chartInstance.current) {
        chartInstance.current.destroy();
        chartInstance.current = null;
      }
    };
  }, [hasData, labels, values, label]);

  if (!hasData) {
    return (
      <div className="state-panel state-empty" role="status">
        <p className="state-title">Chưa có dữ liệu chuỗi ngày nhập kho</p>
        <p className="state-desc">Biểu đồ sẽ hiển thị khi phát sinh bản ghi nhập kho trong 7 ngày gần nhất.</p>
      </div>
    );
  }

  return (
    <div className="chart-frame" role="img" aria-label={`Biểu đồ ${label}`}>
      <canvas ref={chartRef} />
    </div>
  );
};

export default SalesChart;
