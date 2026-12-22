"""The 11 model input features. Kept free of heavy imports so the serving
path can use it without loading PyTorch."""

# FINAL feature set (Phase 1.3) — order matches scaler.pkl and every
# saved split array. Do not reorder.
FEATURE_ORDER = [
    "peak_yaw_delta",
    "peak_pitch_delta",
    "mean_yaw_delta",
    "snap_count",
    "min_cv_yaw",
    "min_cv_pitch",
    "cv_yaw_std",
    "cv_pitch_std",
    "fire_on_target_rate",
    "yaw_jerk",
    "engagement_firing_rate",
]
