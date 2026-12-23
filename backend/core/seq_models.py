"""Temporal models on raw ticks, with explicit PyTorch training loops.

A  ConvAutoencoder   unsupervised, one engagement at a time, legit players only
B  AttentionCNN      supervised, shared Conv1D encoder + attention over engagements
C  AttentionGRU      as B with a bidirectional GRU encoder

Tick tensors are (players, 30 engagements, 192 ticks, 5 channels), already
standardised. Training only: nothing here is imported by the API.
"""

import copy
import os

os.environ.setdefault("CUBLAS_WORKSPACE_CONFIG", ":4096:8")

import numpy as np
import torch
import torch.nn as nn
from sklearn.metrics import roc_auc_score

TOP_K = (1, 5, 10, 30)


def set_seed(seed):
    np.random.seed(seed)
    torch.manual_seed(seed)
    torch.backends.cudnn.benchmark = False
    torch.backends.cudnn.deterministic = True
    torch.use_deterministic_algorithms(True, warn_only=True)


def count_parameters(model):
    return sum(p.numel() for p in model.parameters() if p.requires_grad)


class ConvAutoencoder(nn.Module):
    """5 x 192 -> bottleneck -> 5 x 192; three strided convolutions, mirrored."""

    def __init__(self, width=16, bottleneck=32):
        super().__init__()
        self.shape = (2 * width, 24)
        self.encoder = nn.Sequential(
            nn.Conv1d(5, width, 5, stride=2, padding=2), nn.ReLU(),
            nn.Conv1d(width, 2 * width, 5, stride=2, padding=2), nn.ReLU(),
            nn.Conv1d(2 * width, 2 * width, 5, stride=2, padding=2), nn.ReLU(),
            nn.Flatten(), nn.Linear(2 * width * 24, bottleneck),
        )
        self.expand = nn.Linear(bottleneck, 2 * width * 24)
        self.decoder = nn.Sequential(
            nn.ReLU(),
            nn.ConvTranspose1d(2 * width, 2 * width, 4, stride=2, padding=1), nn.ReLU(),
            nn.ConvTranspose1d(2 * width, width, 4, stride=2, padding=1), nn.ReLU(),
            nn.ConvTranspose1d(width, 5, 4, stride=2, padding=1),
        )

    def forward(self, x):
        """x: (batch, 192, 5) -> reconstruction of the same shape."""
        z = self.encoder(x.transpose(1, 2))
        return self.decoder(self.expand(z).view(-1, *self.shape)).transpose(1, 2)


class AttentionPool(nn.Module):
    """Weighted average over engagements; weights sum to 1 per player."""

    def __init__(self, dim, hidden=32):
        super().__init__()
        self.score = nn.Sequential(nn.Linear(dim, hidden), nn.Tanh(), nn.Linear(hidden, 1))

    def forward(self, x):
        weights = torch.softmax(self.score(x).squeeze(-1), dim=1)
        return (weights.unsqueeze(-1) * x).sum(dim=1), weights


class _PlayerClassifier(nn.Module):
    """Encode each engagement, pool with attention, output one logit per player."""

    def __init__(self, dim, dropout):
        super().__init__()
        self.norm = nn.LayerNorm(dim)
        self.dropout = nn.Dropout(dropout)
        self.pool = AttentionPool(dim)
        self.head = nn.Linear(dim, 1)

    def encode(self, x):
        raise NotImplementedError

    def forward(self, x):
        players, engagements = x.shape[:2]
        embedded = self.encode(x.flatten(0, 1)).view(players, engagements, -1)
        pooled, weights = self.pool(self.dropout(self.norm(embedded)))
        return self.head(self.dropout(pooled)).squeeze(-1), weights


class AttentionCNN(_PlayerClassifier):
    def __init__(self, width=24, dropout=0.3):
        super().__init__(4 * width, dropout)
        layers, channels = [], 5
        for out, kernel in ((width, 7), (2 * width, 5), (2 * width, 5)):
            layers += [nn.Conv1d(channels, out, kernel, stride=2, padding=kernel // 2), nn.GroupNorm(4, out), nn.ReLU()]
            channels = out
        self.conv = nn.Sequential(*layers)

    def encode(self, x):
        h = self.conv(x.transpose(1, 2))
        return torch.cat([h.mean(dim=2), h.amax(dim=2)], dim=1)


class AttentionGRU(_PlayerClassifier):
    """Each GRU step reads PATCH consecutive ticks (all channels, nothing
    dropped): 48 steps instead of 192, which is what fits in 4 GB."""

    PATCH = 4

    def __init__(self, width=48, dropout=0.3):
        super().__init__(4 * width, dropout)
        self.gru = nn.GRU(5 * self.PATCH, width, batch_first=True, bidirectional=True)

    def encode(self, x):
        h, _ = self.gru(x.reshape(len(x), -1, 5 * self.PATCH))
        return torch.cat([h.mean(dim=1), h.amax(dim=1)], dim=1)


@torch.no_grad()
def engagement_errors(model, ticks, batch=2048):
    """Mean squared reconstruction error, (players, engagements)."""
    model.eval()
    flat = ticks.flatten(0, 1)
    errors = [((model(part) - part) ** 2).mean(dim=(1, 2)) for part in flat.split(batch)]
    return torch.cat(errors).view(ticks.shape[:2]).cpu().numpy()


def top_k_scores(errors, k):
    """Mean of each player's k worst-reconstructed engagements."""
    return np.sort(errors, axis=1)[:, -k:].mean(axis=1)


@torch.no_grad()
def predict_players(model, ticks, batch=128):
    """Return (logits, attention weights) as arrays."""
    model.eval()
    parts = [model(part) for part in ticks.split(batch)]
    return torch.cat([p[0] for p in parts]).cpu().numpy(), torch.cat([p[1] for p in parts]).cpu().numpy()


def train_autoencoder(ticks, legit_rows, val_ticks, *, width, bottleneck, lr, seed,
                      weight_decay=1e-4, batch=1024, max_epochs=40, patience=5):
    """Fit model A on engagements of `legit_rows`; early stopping on the
    reconstruction loss of all validation engagements (no labels used)."""
    set_seed(seed)
    model = ConvAutoencoder(width, bottleneck).to(ticks.device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=weight_decay)
    criterion = nn.MSELoss()
    engagements = ticks.shape[1]
    rows = torch.as_tensor(legit_rows, device=ticks.device)
    history, best_loss, best_state, stale = [], float("inf"), None, 0
    for epoch in range(1, max_epochs + 1):
        model.train()
        order = torch.randperm(len(rows) * engagements).to(ticks.device)
        running = 0.0
        for index in order.split(batch):
            x = ticks[rows[index // engagements], index % engagements]
            optimizer.zero_grad(set_to_none=True)
            loss = criterion(model(x), x)
            loss.backward()
            optimizer.step()
            running += loss.detach() * len(index)
        val_loss = float(engagement_errors(model, val_ticks).mean())
        history.append({"epoch": epoch, "train_loss": float(running) / len(order), "val_loss": val_loss})
        if val_loss < best_loss:
            best_loss, best_state, stale = val_loss, copy.deepcopy(model.state_dict()), 0
        else:
            stale += 1
        if stale >= patience:
            break
    model.load_state_dict(best_state)
    return model, history


def train_classifier(model_class, ticks, labels, rows, val_ticks, val_labels, *, width, dropout, lr, seed,
                     weight_decay=1e-2, batch=64, max_epochs=40, patience=6):
    """Fit model B or C on `rows`; early stopping on validation AUC-ROC."""
    set_seed(seed)
    device = ticks.device
    model = model_class(width, dropout).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=weight_decay)
    rows = torch.as_tensor(rows, device=device)
    y = torch.as_tensor(labels, dtype=torch.float32, device=device)
    positives = y[rows].sum()
    criterion = nn.BCEWithLogitsLoss(pos_weight=(len(rows) - positives) / positives)
    y_val = torch.as_tensor(val_labels, dtype=torch.float32)
    history, best_auc, best_state, stale = [], -1.0, None, 0
    for epoch in range(1, max_epochs + 1):
        model.train()
        order = torch.randperm(len(rows)).to(device)
        running = 0.0
        for index in order.split(batch):
            chosen = rows[index]
            optimizer.zero_grad(set_to_none=True)
            logits, _ = model(ticks[chosen])
            loss = criterion(logits, y[chosen])
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            running += loss.detach() * len(index)
        logits, _ = predict_players(model, val_ticks)
        val_auc = float(roc_auc_score(val_labels, logits))
        val_loss = float(criterion.cpu()(torch.from_numpy(logits), y_val))
        criterion.to(device)
        history.append({"epoch": epoch, "train_loss": float(running) / len(order),
                        "val_loss": val_loss, "val_auc": val_auc})
        if val_auc > best_auc:
            best_auc, best_state, stale = val_auc, copy.deepcopy(model.state_dict()), 0
        else:
            stale += 1
        if stale >= patience:
            break
    model.load_state_dict(best_state)
    return model, history
