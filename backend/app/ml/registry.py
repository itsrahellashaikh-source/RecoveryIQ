import json
from datetime import datetime, timezone
from pathlib import Path


REGISTRY_PATH = Path(__file__).resolve().parents[2] / "artifacts" / "registry.json"


def load_registry() -> dict:
    if not REGISTRY_PATH.is_file():
        return {"active_models": {}, "models": []}
    return json.loads(REGISTRY_PATH.read_text(encoding="utf-8"))


def register_model(metadata: dict, model_type: str) -> dict:
    registry = load_registry()
    entry = dict(metadata)
    entry["status"] = "active"
    entry["registered_at"] = datetime.now(timezone.utc).isoformat()

    for item in registry["models"]:
        if item.get("model_type") == model_type:
            item["status"] = "rolled_back"
    registry["models"].append(entry)
    registry["active_models"][model_type] = entry["model_id"]

    REGISTRY_PATH.parent.mkdir(parents=True, exist_ok=True)
    REGISTRY_PATH.write_text(json.dumps(registry, indent=2), encoding="utf-8")
    return entry


def get_active_model(model_type: str) -> dict | None:
    registry = load_registry()
    model_id = registry["active_models"].get(model_type)
    if not model_id:
        return None
    return next((item for item in registry["models"] if item.get("model_id") == model_id), None)


def model_health(model_type: str) -> dict:
    metadata = get_active_model(model_type)
    if not metadata:
        return {"model_type": model_type, "status": "not_available", "active_model_id": None}
    artifact = Path(metadata["artifact_path"])
    return {
        "model_type": model_type,
        "status": "healthy" if artifact.is_file() else "artifact_missing",
        "active_model_id": metadata["model_id"],
        "trained_at": metadata.get("trained_at"),
        "metrics_available": bool(metadata.get("accuracy") is not None),
    }
