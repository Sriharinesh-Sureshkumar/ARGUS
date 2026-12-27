// Quotes every text cell. A leading = + - @ is escaped so a spreadsheet does not
// run an uploaded player ID as a formula.
function textCell(value) {
  const text = String(value ?? '')
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return `"${safe.replaceAll('"', '""')}"`
}

export function downloadResults(players, sourceName) {
  const header = 'rank,player_id,suspicion_score,isolation_forest_score,autoencoder_score,play_style'
  const rows = players.map((p) =>
    [p.rank, textCell(p.player_id), p.ensemble_score, p.if_score, p.ae_score, textCell(p.archetype_name)].join(','),
  )
  const url = URL.createObjectURL(new Blob([[header, ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${sourceName.replace(/\.csv$/i, '')}_ranked.csv`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
