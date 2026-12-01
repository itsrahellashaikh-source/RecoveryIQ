from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query

from app.database import supabase_client
from app.schemas.dataset_models import ImportPreview, ImportResult
from app.services.dataset_ingestion import import_dataset, preview_dataset
from app.core.permissions import require_permission


router = APIRouter(prefix="/imports", tags=["dataset-ingestion"])

_UNSET = object()
database: Any = _UNSET


def require_database():
    db = supabase_client.database if database is _UNSET else database
    if db is None:
        raise HTTPException(status_code=503, detail="Supabase is not configured")
    return db


@router.get("/preview/{dataset_key}", response_model=ImportPreview, dependencies=[Depends(require_permission("settings:manage"))])
async def preview(dataset_key: str, path: str | None = Query(default=None)):
    try:
        return preview_dataset(dataset_key, path)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Dataset CSV file not found")


@router.post("/{dataset_key}", response_model=ImportResult, dependencies=[Depends(require_permission("settings:manage"))])
async def import_one(dataset_key: str, path: str | None = Query(default=None), batch_id: str | None = Query(default=None)):
    db = require_database()
    try:
        return await import_dataset(db, dataset_key, path, batch_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Dataset CSV file not found")
