import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { Category } from '../data/domain'

const chartStyle = {
  borderRadius: 8,
  border: '1px solid #e4e9ed',
  fontSize: 12,
  boxShadow: '0 5px 18px #000a1b0c',
}
const axisStyle = { fill: '#657286', fontSize: 11 }

export function ActivityChart({
  data,
}: {
  data: { label: string; session: number; daily: number }[]
}) {
  return (
    <>
      <div className="chart-legend">
        <span>
          <i className="legend-swatch swatch-navy" />
          En séance
        </span>
        <span>
          <i className="legend-swatch swatch-teal" />
          Vie quotidienne
        </span>
      </div>
      <div
        className="chart"
        role="img"
        aria-label="Nombre de déplacements par semaine, en séance et dans la vie quotidienne"
      >
        <span className="chart-unit">Déplacements</span>
        <ResponsiveContainer width="100%" height={230} minWidth={0}>
          <BarChart
            data={data}
            margin={{ top: 14, right: 6, left: -24, bottom: 0 }}
            barGap={7}
          >
            <CartesianGrid
              vertical={false}
              stroke="#edf0f3"
              strokeDasharray="3 4"
            />
            <XAxis
              dataKey="label"
              tick={axisStyle}
              axisLine={false}
              tickLine={false}
              dy={10}
            />
            <YAxis
              allowDecimals={false}
              tick={axisStyle}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip contentStyle={chartStyle} cursor={{ fill: '#f4f7f8' }} />
            <Bar
              dataKey="session"
              name="En séance"
              fill="#14243b"
              radius={[4, 4, 0, 0]}
              maxBarSize={24}
              isAnimationActive={false}
            />
            <Bar
              dataKey="daily"
              name="Vie quotidienne"
              fill="#68d1bc"
              radius={[4, 4, 0, 0]}
              maxBarSize={24}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="chart-data">
        <summary>Consulter les données du graphique</summary>
        <table className="data-table">
          <caption className="sr-only">Déplacements par semaine</caption>
          <thead>
            <tr>
              <th>Semaine</th>
              <th>En séance</th>
              <th>Vie quotidienne</th>
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                <td>{row.session}</td>
                <td>{row.daily}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  )
}

export function AssistanceChart({
  data,
}: {
  data: { label: string; assistances: number | null }[]
}) {
  return (
    <>
      <div
        className="chart"
        role="img"
        aria-label="Évolution du nombre de demandes volontaires d’assistance sur la période"
      >
        <span className="chart-unit">Demandes volontaires</span>
        <ResponsiveContainer width="100%" height={220} minWidth={0}>
          <AreaChart
            data={data}
            margin={{ top: 15, right: 12, left: -24, bottom: 0 }}
          >
            <CartesianGrid
              vertical={false}
              stroke="#edf0f3"
              strokeDasharray="3 4"
            />
            <XAxis
              dataKey="label"
              tick={axisStyle}
              axisLine={false}
              tickLine={false}
              dy={10}
            />
            <YAxis
              allowDecimals={false}
              tick={axisStyle}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip contentStyle={chartStyle} />
            <Area
              type="linear"
              dataKey="assistances"
              name="Demandes volontaires"
              stroke="#239b85"
              fill="#eaf8f4"
              strokeWidth={2.5}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <details className="chart-data">
        <summary>Consulter les données du graphique</summary>
        <table className="data-table">
          <caption className="sr-only">
            Demandes volontaires par période
          </caption>
          <thead>
            <tr>
              <th>Période</th>
              <th>Demandes volontaires</th>
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                <td>{row.assistances ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  )
}

const categoryColors: Record<Category, string> = {
  obstacle: '#152b43',
  entrance: '#68d1bc',
  landmark: '#5092a7',
  other: '#c8d4df',
}
export function EventDistribution({
  data,
}: {
  data: { category: Category; label: string; count: number }[]
}) {
  const total = data.reduce((sum, entry) => sum + entry.count, 0)
  return (
    <div className="event-distribution">
      <div className="distribution-total">
        <strong>{total}</strong>
        <span>événements enregistrés</span>
      </div>
      <div className="distribution-strip" aria-hidden="true">
        {data
          .filter((entry) => entry.count)
          .map((entry) => (
            <span
              key={entry.category}
              style={{
                flex: entry.count,
                background: categoryColors[entry.category],
              }}
            />
          ))}
      </div>
      <ul>
        {data.map((entry) => (
          <li key={entry.category}>
            <span>
              <i
                className="legend-swatch"
                style={{ background: categoryColors[entry.category] }}
              />
              {entry.label}
            </span>
            <strong>
              {entry.count}{' '}
              <span className="muted">
                ({total ? Math.round((entry.count / total) * 100) : 0} %)
              </span>
            </strong>
          </li>
        ))}
      </ul>
      {!total && (
        <p className="muted">Aucun événement pour les filtres sélectionnés.</p>
      )}
    </div>
  )
}
