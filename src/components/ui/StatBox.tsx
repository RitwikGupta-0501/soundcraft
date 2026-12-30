import React from 'react';

interface StatBoxProps {
  label: string;
  value: React.ReactNode;
  style?: React.CSSProperties;
}

export function StatBox({ label, value, style }: StatBoxProps) {
  return (
    <div className="stat-box">
      <div className="stat-k">{label}</div>
      <div className="stat-v" style={style}>
        {value}
      </div>
    </div>
  );
}
