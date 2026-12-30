// Row ordering history for a single view. `keyOf` must be unique within a snapshot.
export interface OrderHistory {
  // Strict sorted keys from the current snapshot.
  target: string[]
  // Actual displayed keys mapped to their displayed ranks.
  displayed: Map<string, number>
}

const DISPLAY_WEIGHT = 2
const CONFIRMED_WEIGHT = 3

export function orderRows<T>(
  rows: T[],
  keyOf: (row: T) => string,
  compare: (a: T, b: T) => number,
  previous?: OrderHistory
): { rows: T[]; history: OrderHistory } {
  const last = previous?.displayed
  const sorted = [...rows].sort((a, b) => {
    const diff = compare(a, b)
    if (diff || !last) return diff
    // Equal values keep their visible order even if the snapshot was shuffled.
    return (last.get(keyOf(a)) ?? last.size) - (last.get(keyOf(b)) ?? last.size)
  })
  const target = sorted.map(keyOf)
  if (previous && last && sorted.length > 1 && target.some((key, i) => last.get(key) !== i)) {
    // Compare ranks only among survivors. New rows get their exact sorted slots.
    const live = new Set(target)
    const ranks = survivingRanks(last.keys(), live)
    const prior = survivingRanks(previous.target, live)
    const existing = sorted.filter((row) => last.has(keyOf(row)))
    const scored = existing.map((row, i) => {
      const key = keyOf(row)
      const from = ranks.get(key)!
      const wanted = prior.get(key)!
      // Median of displayed, previous target and current target rejects one-off reversals.
      const confirmed = Math.max(Math.min(from, i), Math.min(wanted, Math.max(from, i)))
      // Give the confirmed rank 60% weight so even adjacent swaps can settle.
      return { row, score: DISPLAY_WEIGHT * from + CONFIRMED_WEIGHT * confirmed }
    })
    scored.sort((a, b) => a.score - b.score)
    let next = 0
    target.forEach((key, i) => {
      if (last.has(key)) sorted[i] = scored[next++].row
    })
  }
  const displayed = new Map(sorted.map((row, i) => [keyOf(row), i]))
  return { rows: sorted, history: { target, displayed } }
}

function survivingRanks(keys: Iterable<string>, live: Set<string>): Map<string, number> {
  const ranks = new Map<string, number>()
  for (const key of keys) {
    if (live.has(key)) ranks.set(key, ranks.size)
  }
  return ranks
}
