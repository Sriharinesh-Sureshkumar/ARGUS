# Proposal: showing a calibrated probability in the UI

Status: proposal only. Serving is unchanged. Numbers come from
`backend/notebooks/16_calibration.ipynb` and
`backend/trained_models_seq/calibration.json`.

## The problem

The app shows a suspicion score from 0 to 1, with a bar filled to that share.
It is easy to read as a probability, and it is not one. On the test set,
players scoring 0.9 or more were cheaters 38% of the time (37 players), and the
average score was 0.53 while 16.7% of players were cheaters.

## What calibration would change

Platt scaling, fitted on validation labels, maps the production score to:

| Suspicion score | Probability, if 16.7% of players cheat | If 1% cheat |
|---|---|---|
| 0.50 | 16% | 0.9% |
| 0.70 | 21% | 1.3% |
| 0.90 | 32% | 2.3% |
| 0.95 | 39% | 3.1% |
| 0.99 | 56% | 6.0% |

The 1% column rescales the odds to a different share of cheaters. It assumes
the score behaves the same way in that population, which was not tested.

## Options

| Option | For | Against |
|---|---|---|
| 1. Keep the score, add "This is not a probability" | No label use, no new number to misread | Reviewers still have no sense of scale |
| 2. Show the calibrated probability instead | Honest on data like the test set (ECE 0.003) | Wrong wherever the share of cheaters differs; 98% of test players land between 10% and 30%, so the list looks flat |
| 3. Keep the score, and show the probability in the player detail view with its assumption | Gives scale where a reviewer decides | One more number to explain |

## Trade-offs

- **It uses cheat labels.** The ensemble is trained without them. A calibrated
  number would make "unsupervised" untrue for the displayed value.
- **It depends on the share of cheaters.** That share is unknown for an
  uploaded file, and it changes the answer more than most scores do.
- **The ranking stays the same** with Platt scaling. Isotonic regression creates
  ties and lowered test AUC slightly, so Platt is preferred.
- **The high end is thin.** Only 15 test players got a calibrated production
  probability of 40% or more.

## Recommendation

Option 1 now. It is a wording change, and it removes the most likely misreading
without a number that is wrong for most uploads. Consider option 3 only if the
reviewer can enter the expected share of cheaters. If a sequence model is ever
served, repeat the calibration for it and settle the shot timing question
first (MODEL_CARD, section 4.3).
