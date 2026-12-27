import reference from './demoReference.json'

// For each measurement: the percentage of the 124 players in
// sample_data/demo_players.csv with a lower value. A fixed yardstick, so aim
// prints from different uploads can be compared.
export function getAimShares(values) {
  return Object.fromEntries(
    Object.entries(reference).map(([name, sorted]) => {
      // The reference is stored with 6 digits; round the same way.
      const value = values ? Number(values[name].toPrecision(6)) : -Infinity
      return [name, Math.round((sorted.filter((v) => v < value).length / sorted.length) * 100)]
    }),
  )
}
