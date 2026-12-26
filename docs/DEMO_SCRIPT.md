# Demo script (75 seconds)

For recording a narrated video of the live site:
https://argus-gamma-puce.vercel.app

The silent loop at [media/demo.gif](media/demo.gif) covers the same route,
without History, and was captured automatically from the live site.

## Before recording

- Open the site a few minutes early. A sleeping backend took 193 s to
  wake; wait until the "Server is waking up" notice has gone.
- Have `sample_data/demo_players.csv` ready (124 players).
- Open one player once beforehand if you want the explanation to appear
  instantly: the first view takes several seconds, later views are cached.

## Shot list

| Time | Screen | Action | Suggested line |
|---|---|---|---|
| 0-8 s | **Upload** | Show "Drop a player-stats CSV here or browse files" | "ARGUS takes per-player aim statistics as a CSV." |
| 8-14 s | **Upload** | Choose `demo_players.csv` | "Each row is one player with 11 behaviour features." |
| 14-26 s | **Results** | Show the top three cards, then scroll the table and the **Search player ID** box | "Players are ranked by suspicion score. It is a list for human review, not a verdict." |
| 26-44 s | **Player** | Click **View details** on #1; show the score ring, **Why this player ranks high**, **Where this player sits** | "Every score comes with the features that pushed it up or down." |
| 44-54 s | **Clusters** | Click **Clusters**; point at the three archetype cards | "Players are also grouped by playing style, which says nothing about guilt." |
| 54-58 s | **History** | Click **History** | "Past analyses stay listed while the server is running." |
| 58-75 s | **Aim check** | Click **Aim check**, then **Try an example match**; scroll to the fights and drag the slider to the tallest bar | "This detector reads aim tick by tick. It shows which moments looked unusual compared with legit players, so a reviewer knows what to watch." |

Do not describe the score as a probability of cheating. The measured
ensemble AUC-ROC is 0.6035; see [MODEL_CARD.md](MODEL_CARD.md). For Aim check,
do not say it finds cheaters better than headshot share: on CS2 it did not.
