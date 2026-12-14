import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';

import { Card, Text } from '../../ui/components';
import { spacing } from '../../ui/theme';
import { useColors } from '../../ui/theme-provider';

export type ChartSeries = { key: string; label: string; color: string; values: Map<string, number>; connectGaps?: boolean };

export function ProgressChart({ dates, series }: { dates: string[]; series: ChartSeries[] }) {
  const c = useColors();
  const [plotWidth, setPlotWidth] = useState(0);
  const chartWidth = Math.max(10, plotWidth);
  const height = 123;
  const x = (index: number) => dates.length === 1 ? chartWidth / 2 : 5 + index * (chartWidth - 10) / Math.max(1, dates.length - 1);
  const y = (progress: number) => 5 + (1 - progress) * (height - 10);
  const format = (date?: string) => date ? new Intl.DateTimeFormat('ru', {
    timeZone: 'UTC', day: 'numeric', month: 'short',
  }).format(new Date(date)) : '';

  if (!series.some(({ values }) => dates.some((date) => values.has(date)))) {
    return <Card><Text tone="muted">На этот период целей нет.</Text></Card>;
  }

  return (
    <Card style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        accessible accessibilityLabel="График прогресса от 0 до 100 процентов">
        <View style={{ flex: 1, minWidth: 0, height, marginRight: spacing.sm }}
          onLayout={({ nativeEvent }) => setPlotWidth(nativeEvent.layout.width)}>
          <Svg width="100%" height={height}>
            {[0, 0.5, 1].map((value) => <Line key={value} x1={0} x2={chartWidth} y1={y(value)} y2={y(value)}
              stroke={c.border} strokeWidth={1} />)}
            {series.flatMap(({ key, color, values, connectGaps }) => {
              let previous: { index: number; value: number } | undefined;
              return dates.flatMap((date, index) => {
                const value = values.get(date);
                if (value === undefined) {
                  if (!connectGaps) previous = undefined;
                  return [];
                }
                const id = `${key}:${date}`;
                const result = previous ? [
                  <Line key={`${id}:line`} x1={x(previous.index)} y1={y(previous.value)} x2={x(index)} y2={y(value)}
                    stroke={color} strokeWidth={2.5} />,
                ] : [];
                previous = { index, value };
                return [...result, <Circle key={id} cx={x(index)} cy={y(value)} r={2.8} fill={color} />];
              });
            })}
          </Svg>
        </View>
        <View style={{ height, justifyContent: 'space-between' }}>
          <Text variant="caption" tone="muted">100%</Text>
          <Text variant="caption" tone="muted">50%</Text>
          <Text variant="caption" tone="muted">0%</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="caption" tone="muted">{format(dates[0])}</Text>
        {dates.length > 1 ? <Text variant="caption" tone="muted">{format(dates.at(-1))}</Text> : null}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
        {series.map(({ key, label, color }) => <Text key={key} variant="caption" style={{ color }}>● {label}</Text>)}
      </View>
    </Card>
  );
}
