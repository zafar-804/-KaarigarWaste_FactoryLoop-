import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

interface EsgChartsProps {
  categoryDiversion: Array<{ category: string; kg: number; co2Kg: number; lots: number }>;
  zoneSupply: Array<{ zone: string; kg: number; lots: number }>;
}

export function EsgCharts({ categoryDiversion, zoneSupply }: EsgChartsProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="bg-surface border border-line rounded-lg p-5">
        <div className="mb-4">
          <h3 className="text-base font-semibold text-ink">Landfill Diversion by Category</h3>
          <p className="text-xs text-ink-soft mt-0.5">Verified net weight (kg) and estimated CO2e avoided</p>
        </div>
        {categoryDiversion.length === 0 ? (
          <div className="h-60 flex items-center justify-center text-xs text-ink-soft">
            Complete a weighbridge receipt to populate category diversion metrics.
          </div>
        ) : (
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryDiversion} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e3e6e0" vertical={false} />
                <XAxis
                  dataKey="category"
                  tick={{ fill: '#4b5550', fontSize: 11 }}
                  axisLine={{ stroke: '#dce0d9' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#6c7671', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#dce0d9',
                    borderRadius: '6px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="kg" name="Diverted (kg)" fill="#0f5d46" radius={[3, 3, 0, 0]} />
                <Bar dataKey="co2Kg" name="CO2e Saved (kg)" fill="#5c8a79" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="bg-surface border border-line rounded-lg p-5">
        <div className="mb-4">
          <h3 className="text-base font-semibold text-ink">Scrap Supply by Karachi Zone</h3>
          <p className="text-xs text-ink-soft mt-0.5">Total estimated tonnage across listed industrial estates</p>
        </div>
        {zoneSupply.length === 0 ? (
          <div className="h-60 flex items-center justify-center text-xs text-ink-soft">
            No lots listed yet.
          </div>
        ) : (
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={zoneSupply} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e3e6e0" vertical={false} />
                <XAxis
                  dataKey="zone"
                  tick={{ fill: '#4b5550', fontSize: 11 }}
                  axisLine={{ stroke: '#dce0d9' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#6c7671', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#dce0d9',
                    borderRadius: '6px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="kg" name="Volume (kg)" fill="#2a3531" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}
