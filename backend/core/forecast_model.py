"""Anomaly detector: predict the next tick of normal play.

A causal Conv1D network learns, from legit players only, a distribution for
the next tick's aim movement (Laplace) and shot (Bernoulli) given the ticks
before it. A player is scored by how surprising their ticks are, or by how
far their surprise-over-time profile is from the legit one. No cheat label is
used in training or scoring. Tick tensors are the standardised ones of
core/sequences.py. Training only: nothing here is imported by the API.
"""

import copy

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from sklearn.decomposition import PCA
from sklearn.ensemble import IsolationForest

from core.seq_models import set_seed

AIM, FIRE = slice(0, 4), 4


def prepare(ticks, stats):
    """Standardised ticks -> (inputs, targets), both (batch, 192, 5).

    Angles are compressed with asinh(10 * degrees), so tiny movements matter
    and flicks do not dominate. Targets are the yaw and pitch steps, the
    change of the two crosshair-to-victim angles, and firing.
    """
    mean, std = (torch.tensor(stats[k], dtype=ticks.dtype, device=ticks.device) for k in ("mean", "std"))
    raw = ticks * std + mean
    fire = (raw[..., 4:] > 0.5).to(ticks.dtype)
    change = F.pad(raw[:, 1:, 2:4] - raw[:, :-1, 2:4], (0, 0, 1, 0))
    change = torch.remainder(change + 180, 360) - 180
    inputs = torch.cat([torch.asinh(10 * raw[..., :4]), fire], dim=-1)
    return inputs, torch.cat([torch.asinh(10 * raw[..., :2]), torch.asinh(10 * change), fire], dim=-1)


class NextTick(nn.Module):
    """Causal dilated convolutions; output t only sees ticks before t."""

    def __init__(self, width=32, dilations=(1, 2, 4, 8)):
        super().__init__()
        self.first = nn.Conv1d(5, width, 1)
        self.layers = nn.ModuleList(nn.Conv1d(width, width, 3, dilation=d) for d in dilations)
        self.head = nn.Conv1d(width, 9, 1)  # 4 locations, 4 log scales, 1 firing logit

    def forward(self, inputs):
        h = self.first(F.pad(inputs[:, :-1].transpose(1, 2), (1, 0)))
        for layer in self.layers:
            h = h + F.relu(layer(F.pad(h, (2 * layer.dilation[0], 0))))
        return self.head(h).transpose(1, 2)


def surprise(output, targets):
    """Negative log-likelihood per tick and channel."""
    log_scale = output[..., 4:8].clamp(-3, 4)
    aim = (targets[..., AIM] - output[..., :4]).abs() * torch.exp(-log_scale) + log_scale
    fire = F.binary_cross_entropy_with_logits(output[..., 8], targets[..., FIRE], reduction="none")
    return torch.cat([aim, fire.unsqueeze(-1)], dim=-1)


@torch.no_grad()
def player_surprise(model, ticks, stats, start, batch=64):
    """(profile: players x ticks x 5, engagement: players x 30 x 5)."""
    model.eval()
    profile, engagement = [], []
    for part in ticks.split(batch):
        inputs, targets = prepare(part.flatten(0, 1), stats)
        nll = surprise(model(inputs), targets)[:, start:].view(*part.shape[:2], -1, 5)
        profile.append(nll.mean(1).cpu())
        engagement.append(nll.mean(2).cpu())
    return torch.cat(profile).numpy(), torch.cat(engagement).numpy()


def train_next_tick(ticks, legit_rows, val_ticks, stats, *, width, start, lr, seed,
                    batch=1024, max_epochs=20, patience=3):
    """Fit on `legit_rows`; early stopping on unlabelled validation surprise."""
    set_seed(seed)
    model = NextTick(width).to(ticks.device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=1e-4)
    engagements = ticks.shape[1]
    rows = torch.as_tensor(legit_rows, device=ticks.device)
    history, best_loss, best_state, stale = [], float("inf"), None, 0
    for epoch in range(1, max_epochs + 1):
        model.train()
        order = torch.randperm(len(rows) * engagements).to(ticks.device)
        running = 0.0
        for index in order.split(batch):
            inputs, targets = prepare(ticks[rows[index // engagements], index % engagements], stats)
            optimizer.zero_grad(set_to_none=True)
            loss = surprise(model(inputs), targets)[:, start:].mean()
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            running += loss.detach() * len(index)
        val_loss = float(player_surprise(model, val_ticks, stats, start)[0].mean())
        history.append({"epoch": epoch, "train_loss": float(running) / len(order), "val_loss": val_loss})
        if val_loss < best_loss:
            best_loss, best_state, stale = val_loss, copy.deepcopy(model.state_dict()), 0
        else:
            stale += 1
        if stale >= patience:
            break
    model.load_state_dict(best_state)
    return model, history


def anomaly_scores(legit, players, seed):
    """Score `players` against `legit`; both are player_surprise() outputs."""
    (legit_profile, legit_eng), (profile, eng) = legit, players
    aim = eng[..., AIM].mean(-1)
    typical = np.median(legit_eng[..., AIM].mean((1, 2)))
    scores = {
        "mean_aim": aim.mean(1),
        "top5_aim": np.sort(aim, axis=1)[:, -5:].mean(1),
        "two_sided_aim": np.abs(aim.mean(1) - typical),
        "mean_all": eng.mean((1, 2)),
    }
    for name, channels in (("aim", AIM), ("all", slice(0, 5))):
        fit, new = (p[..., channels].reshape(len(p), -1) for p in (legit_profile, profile))
        mean, std = fit.mean(0), fit.std(0) + 1e-6
        fit, new = (fit - mean) / std, (new - mean) / std
        pca = PCA(20, whiten=True, random_state=seed).fit(fit)
        scores[f"profile_distance_{name}"] = np.square(pca.transform(new)).sum(1)
        forest = IsolationForest(n_estimators=300, random_state=seed, n_jobs=4).fit(fit)
        scores[f"profile_forest_{name}"] = -forest.score_samples(new)
    return scores
