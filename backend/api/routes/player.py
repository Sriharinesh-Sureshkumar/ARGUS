"""ARGUS Phase 4.1 -- GET /api/v1/player/{player_id} and .../similar

Phase 4.1.5: SHAP is computed lazily here, on the first request for a
given player, then cached in SHAPValue rows (see
db.crud.get_or_compute_shap). Repeat requests for the same player are
a cache hit -- just a DB read, no recomputation.
"""

import json
import logging
import time

import pandas as pd
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from api.errors import api_error
from api.schemas import PlayerDetailResponse, SHAPFeature, SimilarPlayer, SimilarPlayersResponse
from core.clustering import find_similar, load_clustering_artifacts
from db import crud
from db.session import get_db

logger = logging.getLogger(__name__)

router = APIRouter()

SIMILAR_COUNT = 5


def _analysis_not_found(analysis_id: int):
    return api_error(
        404,
        "analysis_not_found",
        f"Analysis {analysis_id} does not exist (it may have been deleted).",
        "Open History to pick an analysis, or upload the CSV again.",
    )


def _player_not_found(analysis_id: int, player_id: str):
    return api_error(
        404,
        "player_not_found",
        f"Player '{player_id}' is not in analysis {analysis_id}.",
        "Go back to the results list for this analysis and pick a player from there.",
    )


@router.get("/player/{player_id}/similar", response_model=SimilarPlayersResponse)
def get_similar_players(player_id: str, analysis_id: int = Query(...), db: Session = Depends(get_db)):
    """The players in the same analysis who play most like this one."""
    if not crud.analysis_exists(db, analysis_id):
        raise _analysis_not_found(analysis_id)
    players = crud.get_clusters(db, analysis_id)
    if all(p.player_id != player_id for p in players):
        raise _player_not_found(analysis_id, player_id)

    # Rows without stored features cannot be compared.
    players = [p for p in players if p.raw_features_json]
    row = next((i for i, p in enumerate(players) if p.player_id == player_id), None)
    similar = []
    if row is not None:
        features = pd.DataFrame([json.loads(p.raw_features_json) for p in players])
        similar = [players[i] for i in find_similar(features, row, SIMILAR_COUNT)]
    return SimilarPlayersResponse(
        analysis_id=analysis_id,
        player_id=player_id,
        players=[
            SimilarPlayer(
                player_id=p.player_id, rank=p.rank, ensemble_score=p.ensemble_score, archetype_name=p.archetype_name
            )
            for p in similar
        ],
    )


@router.get("/player/{player_id}", response_model=PlayerDetailResponse)
def get_player(player_id: str, analysis_id: int = Query(...), db: Session = Depends(get_db)):
    if not crud.analysis_exists(db, analysis_id):
        raise _analysis_not_found(analysis_id)

    player = crud.get_player(db, analysis_id, player_id)
    if player is None:
        raise _player_not_found(analysis_id, player_id)

    archetype_description = None
    if player.cluster_id is not None:
        artifacts = load_clustering_artifacts()
        entry = artifacts["archetype_names"].get(str(player.cluster_id))
        if entry:
            archetype_description = entry.get("description")

    start_time = time.time()
    shap_rows, cache_hit = crud.get_or_compute_shap(db, player.id)
    elapsed = time.time() - start_time
    logger.debug(
        "[player] player_id=%s analysis_id=%s: SHAP %s in %.2fs",
        player_id,
        analysis_id,
        "cache hit" if cache_hit else "computed",
        elapsed,
    )

    if not cache_hit:
        db.refresh(player)  # pick up the top_shap_feature/top_shap_value backfill

    shap_values = sorted(shap_rows, key=lambda s: s.feature_rank)

    return PlayerDetailResponse(
        player_id=player.player_id,
        analysis_id=player.analysis_id,
        rank=player.rank,
        ensemble_score=player.ensemble_score,
        if_score=player.if_score,
        ae_score=player.ae_score,
        is_flagged=player.is_flagged,
        cluster_id=player.cluster_id,
        archetype_name=player.archetype_name,
        archetype_description=archetype_description,
        shap_values=[SHAPFeature.model_validate(s) for s in shap_values],
        umap_x=player.umap_x,
        umap_y=player.umap_y,
    )
