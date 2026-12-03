import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { AssistantChart as ChartData } from '../data/api-types'
import { formatNumber } from '../data/domain'

const colors = ['#117a69', '#243e69', '#9c641a', '#803c76']
const shortLabel = (label: string) => /^\d{4}-\d{2}-\d{2}$/.test(label) ? `${label.slice(8)}/${label.slice(5, 7)}` : label

export function AssistantChart({ chart }: { chart: ChartData }) {
  const series = chart.series.map((item, index) => ({ ...item, color: colors[index % colors.length] }))
  const scale = (unit: string) => unit === 'km' || unit === 'min' ? unit : 'nombre'
  const axes = [...new Set(series.map(item => scale(item.unit)))]
  const rows = chart.rows.map(row => ({ label: row.label, ...Object.fromEntries(series.map((item, i) => [item.key, row.values[i]])) }))
  const heading = chart.title + (chart.period ? ` · ${shortLabel(chart.period.from)} – ${shortLabel(chart.period.to)}` : '')

  return <section className="assistant-chart" aria-label="Graphique de la réponse">
    <h3>{heading}</h3>
    {axes.map(axis => {
      const metrics = series.filter(item => scale(item.unit) === axis)
      const Chart = chart.kind === 'line' ? LineChart : BarChart
      return <div key={axis} className="assistant-plot" role="img"
        aria-label={`Graphique : ${metrics.map(item => item.label).join(', ')}`}>
        <ResponsiveContainer width="100%" height={248} minWidth={0}>
          <Chart data={rows} margin={{ left: 0, right: 12, top: 10, bottom: 8 }}>
            <CartesianGrid vertical={false} stroke="#e5eceb" strokeDasharray="3 4" />
            <XAxis dataKey="label" tickFormatter={shortLabel} tick={{ fontSize: 11 }} minTickGap={20} />
            <YAxis width={48} tick={{ fontSize: 11 }} allowDecimals={axis !== 'nombre'} />
            <Tooltip labelFormatter={value => String(value)} />
            <Legend />
            {metrics.map(item => chart.kind === 'line' ?
              <Line key={item.key} dataKey={item.key} name={item.label} stroke={item.color} strokeWidth={2}
                dot={rows.length < 15} connectNulls={false} isAnimationActive={false} /> :
              <Bar key={item.key} dataKey={item.key} name={item.label} fill={item.color} radius={[4, 4, 0, 0]}
                maxBarSize={38} isAnimationActive={false} />)}
          </Chart>
        </ResponsiveContainer>
      </div>
    })}
    {chart.truncated && <p className="muted">L’affichage présente jusqu’à 31 groupes.</p>}
    <details className="chart-data">
      <summary>Consulter les données du graphique</summary>
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Périmètre</th>{series.map(item => <th key={item.key}>{item.label} ({item.unit})</th>)}</tr></thead>
          <tbody>{chart.rows.map(row => <tr key={row.label}><th scope="row">{row.label}</th>
            {series.map((item, i) => <td key={item.key}>{formatNumber(row.values[i], 2)}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </details>
  </section>
}
